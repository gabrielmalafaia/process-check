/* Lote 20 (v11, R12): migração migrarV11 (src/MigracaoV11.gs).
   Contrato assumido (a especificação não fixa todos os nomes):
   - só roda no editor (soEditor_) e por Admin (manutencao_); tudo sob trava; nunca cria gatilhos;
   - cópias de segurança em abas bkp_v11_<aba>_<aaaammdd>: cópia fiel de Cad_Processos_Perguntas, Cad_Perfis, Configuracoes e Metas;
     de Auditorias_Historico só ID, Timestamp e Nota_Importantes_Pct (valores, em texto). Pula só se já houver cópia da MESMA aba no MESMO dia;
   - antes do passo 2 o cabeçalho (linha 1) é conferido contra ABAS: divergência devolve {ok:false, divergencias:[{aba, coluna, esperado, achado}]} sem gravar nada;
   - passo 3 grava V11_CRITICOS_CONVERTIDOS em Configuracoes e não roda de novo; passo 7 só informa (nunca grava REL_AGENDA_LIGADA);
   - relatório (todas as contagens são números; na segunda execução ficam zeradas):
     backups.criados, esquema.abasCriadas, esquema.colunasAcrescentadas, criticos.convertidos, perfil.siteLeaderAtualizado,
     feedback.padroesGravados, feedback.critInicioGravado, feedback.critInicioInvalido, notas.calculadas;
     informativos (não zeram): avisos.pendenciasImediatasAbertas, gatilhos (estado de cada rotina, só leitura).
   - o golden tests/golden/esquema.json congela o esquema (abas, colunas, permissões, telas e perfis-base) desta versão;
     não há baseline da v10 no repositório, então ele é o ponto de partida das próximas versões. */
const fs = require('fs');
const path = require('path');
const { teste, eq, lanca, resumo } = require('./harness');
const { novo, cenario } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const copia = (x) => JSON.parse(JSON.stringify(x));

// ---------- montagem ----------
const bkps = (A) => Object.keys(A.sheets).filter((n) => n.indexOf('bkp_v11_') === 0).sort();
const dados = (A, aba) => copia(A.sheets[aba].d);
/** Células vazias lidas da planilha viram '' (o simulador guarda linhas curtas): compara conteúdo, não o jeito de guardar. */
const norm = (d, w) => d.map((l) => Array.from({ length: w }, (_, i) => (l[i] === undefined || l[i] === null ? '' : l[i])));
const cabecalho = (A, aba) => A.J(A.run('ABAS'))[aba];
const hojeDig = (A) => A.hojeStr.replace(/-/g, '');
/** Foto da planilha inteira, sem os logs (a migração sempre registra uma linha neles). */
const foto = (A) => { const o = {}; Object.keys(A.sheets).filter((n) => !/^Log_/.test(n)).forEach((n) => { o[n] = copia(A.sheets[n].d); }); return o; };
const cfg = (A) => { const o = {}; A.sheets.Configuracoes.d.slice(1).forEach((l) => { if (l[0] !== '' && l[0] !== undefined) o[l[0]] = l[1]; }); return o; };
const props = (A) => A.ctx.PropertiesService.getScriptProperties();
const permsSL = (A) => String(A.call('lerBruto_', 'Cad_Perfis').find((r) => r.Perfil === 'Site Leader').Permissoes).split(',');

/** Deixa a planilha como a v10 a deixava: sem Metas 13-15, sem Metas_Ajustes, sem Auditorias_Nao_Finalizadas, sem a coluna 17 do histórico e sem ver_cronologia no Site Leader. */
function comoV10(A) {
  const m = A.sheets.Metas; m.d = m.d.map((r) => r.slice(0, 12));
  delete A.sheets.Metas_Ajustes; delete A.sheets.Auditorias_Nao_Finalizadas;
  A.hist().d.forEach((r) => { if (r.length > 16) r.length = 16; });
  const pf = A.call('lerBruto_', 'Cad_Perfis').find((r) => r.Perfil === 'Site Leader');
  A.sheets.Cad_Perfis.d[pf._row - 1][2] = String(pf.Permissoes).split(',').filter((p) => p !== 'ver_cronologia').join(',');
  A.run('ABA_MEMO_ = {}; limparCache_()');
}
/** Planilha v10 com 6 auditorias, uma meta, perguntas com Feedback_Imediato = Sim e um destinatário de relatório ativo. */
function baseV10() {
  const A = cenario(); A.as('owner@x.com');
  A.ctx.anexar_('Metas', ['MET-1', 'Pessoa', 'aud1@x.com', 5, '', A.dia(0), A.dia(7), 'meta', 'owner@x.com', '2026-11-01 10:00:00', 'Sim', '']);
  const pg = A.sheets.Cad_Processos_Perguntas.d;
  pg[1][8] = 'Sim'; // já era crítica
  pg[2][8] = 'Sim'; pg[3][8] = 'Sim'; // viram críticas
  A.call('salvarEmailRel', { email: 'ana@x.com', freq: 'Semanal', idioma: 'pt', ativo: true });
  comoV10(A);
  A.as('owner@x.com'); A.efetivo = 'owner@x.com';
  return A;
}
/** Linhas do histórico no formato lido da planilha: [linha, objeto lido do JSON] */
const notaEsperada = (linha) => {
  const av = JSON.parse(linha[11]).filter((d) => d.ok === true || d.ok === false), imp = av.filter((d) => d.critico !== true);
  return imp.length ? Math.round(imp.filter((d) => d.ok).length / imp.length * 1000) / 10 : '';
};
/** Conta as chamadas de gravação (setValue/setValues) numa aba durante fn. */
function escritas(A, aba, fn) {
  const s = A.sheets[aba], orig = s.getRange; let n = 0;
  s.getRange = (...a) => { const R = orig(...a); return Object.assign({}, R, { setValue: (v) => { n++; return R.setValue(v); }, setValues: (v) => { n++; return R.setValues(v); } }); };
  try { fn(); } finally { s.getRange = orig; }
  return n;
}
const ZERADO = { backups: { criados: 0 }, esquema: { abasCriadas: 0, colunasAcrescentadas: 0 }, criticos: { convertidos: 0 }, perfil: { siteLeaderAtualizado: 0 }, feedback: { padroesGravados: 0, critInicioGravado: 0, critInicioInvalido: 0 }, notas: { calculadas: 0 } };
const contagens = (r) => ({ backups: { criados: r.backups.criados }, esquema: { abasCriadas: r.esquema.abasCriadas, colunasAcrescentadas: r.esquema.colunasAcrescentadas }, criticos: { convertidos: r.criticos.convertidos }, perfil: { siteLeaderAtualizado: r.perfil.siteLeaderAtualizado }, feedback: { padroesGravados: r.feedback.padroesGravados, critInicioGravado: r.feedback.critInicioGravado, critInicioInvalido: r.feedback.critInicioInvalido }, notas: { calculadas: r.notas.calculadas } });

// ---------- acesso ----------
console.log('Acesso');
teste('negado a quem não está no editor (navegador: ativo diferente do efetivo), mesmo sendo Admin; nada é alterado', () => {
  const A = baseV10(); const antes = foto(A);
  ['owner@x.com', 'aud1@x.com', 'ana@x.com', 'sl@x.com', 'estranho@x.com'].forEach((e) => { A.as(e); A.efetivo = 'owner@x.com'; if (e === 'owner@x.com') A.efetivo = 'outra@x.com'; lanca(() => A.call('migrarV11'), /Acesso negado/); });
  eq(foto(A), antes, 'a planilha mudou'); eq(bkps(A), []);
});
teste('negado no editor a quem não é Admin (Auditor, Analista, Site Leader)', () => {
  const A = baseV10(); const antes = foto(A);
  ['aud1@x.com', 'ana@x.com', 'sl@x.com'].forEach((e) => { A.as(e); A.efetivo = e; lanca(() => A.call('migrarV11'), /Acesso negado/); });
  eq(foto(A), antes, 'a planilha mudou'); eq(bkps(A), []);
});
teste('o Admin no editor passa', () => {
  const A = baseV10(); const r = A.call('migrarV11'); eq(r.ok, true);
});

// ---------- passos ----------
console.log('Passos da migração (planilha v10)');
const FIEIS = ['Cad_Processos_Perguntas', 'Cad_Perfis', 'Configuracoes', 'Metas'];
const nomeBkp = (A, n) => 'bkp_v11_' + n + '_' + hojeDig(A);
const inserir = (A, nome, d) => { A.ctx.SpreadsheetApp.getActive().insertSheet(nome); A.sheets[nome].d = d; };
const semBkp = (A) => { const o = foto(A); Object.keys(o).filter((n) => n.indexOf('bkp_v11_') === 0).forEach((n) => delete o[n]); return o; };
const tsTxt = (x) => String(x).replace('T', ' ').slice(0, 19);
teste('passo 1: cópia de segurança das cinco abas, com o conteúdo de antes da migração, e só uma vez por dia', () => {
  const A = baseV10(); const orig = {}; FIEIS.concat(['Auditorias_Historico']).forEach((n) => { orig[n] = dados(A, n); });
  const r = A.call('migrarV11'); eq(r.backups.criados, 5); eq(r.backups.puladas, []);
  eq(bkps(A), ['Auditorias_Historico', 'Cad_Perfis', 'Cad_Processos_Perguntas', 'Configuracoes', 'Metas'].map((n) => nomeBkp(A, n)));
  FIEIS.forEach((n) => { const w = Math.max(...orig[n].map((l) => l.length)); eq(norm(dados(A, nomeBkp(A, n)), w), norm(orig[n], w), 'cópia de ' + n); });
  eq(A.sheets[nomeBkp(A, 'Metas')].d[0].length, 12, 'a cópia de Metas é de antes das colunas novas');
  const nomes = bkps(A).length; const r2 = A.call('migrarV11'); eq(r2.backups.criados, 0); eq(r2.backups.puladas.length, 5); eq(bkps(A).length, nomes);
});
teste('passo 1: do histórico só ID, Timestamp e Nota_Importantes_Pct, por valores, com tudo formatado como texto (nada vira fórmula)', () => {
  const A = baseV10(); const h = A.hist().d; h[1][0] = '=SOMA(1;2)'; h[2][16] = 91.5;
  const orig = dados(A, 'Auditorias_Historico'); A.call('migrarV11');
  const c = A.sheets[nomeBkp(A, 'Auditorias_Historico')], v = c.d;
  eq(v[0], ['ID_Auditoria', 'Timestamp', 'Nota_Importantes_Pct']); eq(v.length, orig.length);
  v.slice(1).forEach((l, i) => { eq(l[0], orig[i + 1][0], 'ID ' + i); eq(tsTxt(l[1]), tsTxt(orig[i + 1][1]), 'Timestamp ' + i); });
  eq(v[1][0], '=SOMA(1;2)', 'texto com = preservado como texto'); eq(v[2][2], 91.5); eq(v[1][2], '');
  ['1,1', '2,1', '2,2', '2,3', v.length + ',3'].forEach((k) => eq(c.fmt[k], '@', 'formato texto em ' + k));
  eq(v.every((l) => l.length === 3), true, 'só três colunas');
});
teste('passo 1: texto começando com = em Configuracoes é preservado na cópia fiel', () => {
  const A = baseV10(); A.ctx.anexar_('Configuracoes', ['NOTA_X', '=HYPERLINK("http://x";"y")']); A.run('limparCache_()');
  A.call('migrarV11'); const c = A.sheets[nomeBkp(A, 'Configuracoes')].d;
  eq(c.find((l) => l[0] === 'NOTA_X')[1], '=HYPERLINK("http://x";"y")'); eq(typeof c.find((l) => l[0] === 'NOTA_X')[1], 'string');
});
teste('passo 1: cópia da mesma aba no mesmo dia é pulada e reportada; de outro dia, cria nova', () => {
  const A = baseV10(); inserir(A, nomeBkp(A, 'Metas'), [['velha']]); inserir(A, 'bkp_v11_Cad_Perfis_20200101', [['antiga']]);
  const r = A.call('migrarV11'); eq(r.backups.criados, 4); eq(r.backups.puladas, ['Metas']);
  eq(A.sheets[nomeBkp(A, 'Metas')].d, [['velha']], 'a do dia fica como estava');
  ok(A.sheets[nomeBkp(A, 'Cad_Perfis')], 'cria nova para o dia'); eq(A.sheets.bkp_v11_Cad_Perfis_20200101.d, [['antiga']]);
  ok(r.backups.abas.indexOf(nomeBkp(A, 'Cad_Perfis')) > -1);
});
teste('passo 1: o nome vale por aba e dia (bkp_v11_Metas_Extra_<hoje> não confunde com a cópia de Metas)', () => {
  const A = baseV10(); inserir(A, 'bkp_v11_Metas_Extra_' + hojeDig(A), [['x']]);
  const r = A.call('migrarV11'); eq(r.backups.criados, 5, 'a cópia de Metas é criada'); eq(r.backups.puladas, []);
});
teste('passo 2: abas e colunas novas da v11 pelo esquema existente, sem tocar nos dados', () => {
  const A = baseV10(); const metas = dados(A, 'Metas'), hist = dados(A, 'Auditorias_Historico');
  const r = A.call('migrarV11');
  eq(r.esquema.abasCriadas, 2); eq(r.esquema.colunasAcrescentadas, 3 + 1); eq(r.esquema.reparadas, []);
  ['Metas_Ajustes', 'Auditorias_Nao_Finalizadas'].forEach((n) => eq(A.sheets[n].d[0], cabecalho(A, n), 'cabeçalho de ' + n));
  eq(A.sheets.Metas.d[0], cabecalho(A, 'Metas')); eq(cabecalho(A, 'Metas').length, 15);
  eq(A.sheets.Auditorias_Historico.d[0][16], 'Nota_Importantes_Pct');
  eq(A.sheets.Metas.d[1].slice(0, 12), metas[1].slice(0, 12), 'meta preservada');
  A.hist().d.slice(1).forEach((l, i) => eq(l.slice(0, 16), hist[i + 1].slice(0, 16), 'auditoria ' + i + ' preservada'));
  eq(A.sheets.Metas.fmt['1,13'] || A.sheets.Metas.fmt['2,13'], '@', 'colunas novas de Metas são texto');
});
teste('passo 2: cabeçalho parcial de Auditorias_Nao_Finalizadas é completado, e colunasAcrescentadas é medida pela planilha', () => {
  const A = baseV10(); inserir(A, 'Auditorias_Nao_Finalizadas', [cabecalho(A, 'Auditorias_Nao_Finalizadas').slice(0, 3), ['R1', '2026-11-01', 'Recebimento']]);
  const r = A.call('migrarV11'); eq(r.esquema.abasCriadas, 1, 'só Metas_Ajustes'); eq(r.esquema.colunasAcrescentadas, 3 + 1 + 6);
  eq(A.sheets.Auditorias_Nao_Finalizadas.d[0], cabecalho(A, 'Auditorias_Nao_Finalizadas')); eq(A.sheets.Auditorias_Nao_Finalizadas.d[1].slice(0, 3), ['R1', '2026-11-01', 'Recebimento']);
  eq(A.sheets.Auditorias_Nao_Finalizadas.fmt['2,9'], '@');
});
teste('passo 2: as abas pequenas são sempre formatadas como texto, mesmo sem coluna nova; o histórico nunca', () => {
  const A = cenario(); A.as('owner@x.com'); A.efetivo = 'owner@x.com';
  ['Metas', 'Metas_Ajustes', 'Auditorias_Nao_Finalizadas'].forEach((n) => { A.sheets[n].fmt = {}; }); A.hist().fmt = {};
  A.call('migrarV11');
  eq(A.sheets.Metas.fmt['2,13'], '@'); eq(A.sheets.Metas_Ajustes.fmt['2,2'], '@'); eq(A.sheets.Auditorias_Nao_Finalizadas.fmt['2,9'], '@');
  eq(Object.keys(A.hist().fmt).length, 0, 'o histórico não é reformatado');
});
teste('passo 3: Feedback_Imediato = Sim vira Requisito_Critico = Sim (conta só as que mudaram)', () => {
  const A = baseV10(); const antes = dados(A, 'Cad_Processos_Perguntas');
  const r = A.call('migrarV11'); eq(r.criticos.convertidos, 2);
  const dep = A.sheets.Cad_Processos_Perguntas.d;
  eq(dep[1][3], 'Sim'); eq(dep[2][3], 'Sim'); eq(dep[3][3], 'Sim'); eq(dep[4][3], antes[4][3], 'sem a marcação, fica como estava');
  eq(dep.slice(1).map((l) => l[8]), antes.slice(1).map((l) => l[8]), 'a coluna Feedback_Imediato é preservada');
  eq(dep.slice(1).map((l) => l.slice(0, 3)), antes.slice(1).map((l) => l.slice(0, 3)));
});
teste('passo 3: grava V11_CRITICOS_CONVERTIDOS (data, texto) e, com a marca, não roda de novo (Crítico tirado continua tirado)', () => {
  const A = baseV10(); const r = A.call('migrarV11'); eq(r.criticos.convertidos, 2);
  eq(String(cfg(A).V11_CRITICOS_CONVERTIDOS), A.hojeStr);
  const linha = A.sheets.Configuracoes.d.findIndex((l) => l[0] === 'V11_CRITICOS_CONVERTIDOS') + 1; eq(A.sheets.Configuracoes.fmt[linha + ',2'], '@');
  const pg = A.sheets.Cad_Processos_Perguntas.d; pg[2][3] = 'Não'; pg[3][3] = 'Não'; // o usuário tirou o Crítico depois da migração
  const r2 = A.call('migrarV11'); eq(r2.criticos.convertidos, 0);
  eq([pg[2][3], pg[3][3]], ['Não', 'Não'], 'não reconverte'); eq(pg[2][8], 'Sim', 'Feedback_Imediato não é alterado');
});
teste('passo 4: ver_cronologia entra no Site Leader gravado; os outros perfis não mudam', () => {
  const A = baseV10(); const outros = A.call('lerBruto_', 'Cad_Perfis').filter((r) => r.Perfil !== 'Site Leader').map((r) => r.Permissoes);
  ok(permsSL(A).indexOf('ver_cronologia') < 0);
  const r = A.call('migrarV11'); eq(r.perfil.siteLeaderAtualizado, 1);
  ok(permsSL(A).indexOf('ver_cronologia') > -1);
  eq(A.call('lerBruto_', 'Cad_Perfis').filter((p) => p.Perfil !== 'Site Leader').map((p) => p.Permissoes), outros);
  A.as('sl@x.com'); eq(A.call('bootstrap').user.perms.indexOf('ver_cronologia') > -1, true, 'o Site Leader passa a ter a permissão');
});
teste('passo 5: padrões FB_* e FB_CRIT_INICIO só se faltarem; FB_CRIT_INICIO = data da migração, gravado como texto', () => {
  const A = baseV10(); A.ctx.anexar_('Configuracoes', ['FB_PRAZO_DIAS', 10]); A.run('limparCache_()');
  const r = A.call('migrarV11'); eq(r.feedback.padroesGravados, 3); eq(r.feedback.critInicioGravado, 1);
  const c = cfg(A);
  eq(c.FB_PRAZO_DIAS, 10, 'valor existente preservado'); eq(c.FEEDBACK_MIN_AUDITORIAS, 3); eq(c.FB_JANELA_DIAS, 30); eq(c.FB_MIN_CRITICOS, 1);
  eq(String(c.FB_CRIT_INICIO), A.hojeStr);
  const linha = A.sheets.Configuracoes.d.findIndex((l) => l[0] === 'FB_CRIT_INICIO') + 1;
  eq(A.sheets.Configuracoes.fmt[linha + ',2'], '@', 'texto, não data'); eq(typeof A.sheets.Configuracoes.d[linha - 1][1], 'string');
  eq(A.run('critInicio_()'), A.hojeStr, 'o código lê a data gravada');
  eq(A.run('paramsHub_()').prazo, 10); eq(A.run('paramsHub_()').janela, 30);
  eq(c.FB_NOTA_CORTE_PCT, undefined, 'a nota de corte do feedback continua seguindo a nota média (não é congelada)');
});
teste('passo 5: FB_CRIT_INICIO já gravado não é sobrescrito', () => {
  const A = baseV10(); A.sheets.Configuracoes.d.push(['FB_CRIT_INICIO', '2026-01-15']); A.run('limparCache_()');
  const r = A.call('migrarV11'); eq(r.feedback.critInicioGravado, 0); eq(String(cfg(A).FB_CRIT_INICIO), '2026-01-15');
});
teste('passo 5: FB_CRIT_INICIO com linha e Valor vazio ou inválido é preenchido na mesma linha com hoje', () => {
  ['', 'abc', '2026-13'].forEach((valor) => {
    const A = baseV10(); A.sheets.Configuracoes.d.push(['FB_CRIT_INICIO', valor]); A.run('limparCache_()');
    const n0 = A.sheets.Configuracoes.d.filter((l) => l[0] === 'FB_CRIT_INICIO').length;
    const r = A.call('migrarV11'); eq(r.feedback.critInicioInvalido, 1, 'valor [' + valor + ']'); eq(r.feedback.critInicioGravado, 0);
    eq(A.sheets.Configuracoes.d.filter((l) => l[0] === 'FB_CRIT_INICIO').length, n0, 'não duplica a chave');
    const l = A.sheets.Configuracoes.d.find((x) => x[0] === 'FB_CRIT_INICIO'); eq(String(l[1]), A.hojeStr); eq(typeof l[1], 'string');
    eq(A.run('critInicio_()'), A.hojeStr);
    eq(A.call('migrarV11').feedback.critInicioInvalido, 0, 'a segunda execução não mexe');
  });
});
teste('passo 6: Nota_Importantes_Pct calculada para os últimos 30 dias, só em células vazias; fora da janela fica vazia', () => {
  const A = baseV10(); const velha = A.audit('aud1@x.com', 'Recebimento', { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } }).id;
  A.retro(velha, 45); A.hist().d.forEach((r) => { if (r.length > 16) r.length = 16; }); A.run('ABA_MEMO_ = {}; limparCache_()');
  const r = A.call('migrarV11'); eq(r.notas.calculadas, 6);
  const h = A.hist().d.slice(1);
  const dentro = h.filter((l) => !String(l[0]).startsWith('AUD-' + A.dia(-45).replace(/-/g, '').slice(0, 6)) && String(l[1]).slice(0, 10) >= A.dia(-29) || l[1] instanceof Date && l[1].toISOString().slice(0, 10) >= A.dia(-29));
  eq(dentro.length, 6);
  dentro.forEach((l) => eq(l[16], notaEsperada(l), 'nota de ' + l[0]));
  eq(h.filter((l) => !dentro.includes(l)).map((l) => l[16]), [undefined], 'a antiga continua vazia');
  ok(dentro.some((l) => l[16] === 77.8), 'a de Expedição com 2 NC: 7 de 9 Importantes = 77,8');
});
teste('passo 6: células já preenchidas são preservadas e as vazias são calculadas', () => {
  const A = cenario(); A.as('owner@x.com'); A.efetivo = 'owner@x.com';
  const h = A.hist().d;
  ok(h.slice(1).every((l) => l[16] !== undefined && l[16] !== ''), 'o seed já grava a nota em todas');
  h[1][16] = 55.5; [2, 3, 4, 5, 6].forEach((i) => { h[i][16] = ''; });
  const r = A.call('migrarV11'); eq(r.notas.calculadas, 5);
  eq(h[1][16], 55.5, 'preservada');
  [2, 3, 4, 5, 6].forEach((i) => eq(h[i][16], notaEsperada(h[i]), 'linha ' + i));
});
teste('passo 6: auditoria sem item Importante avaliado fica vazia e a migração não a conta', () => {
  const A = cenario(); A.as('owner@x.com'); A.efetivo = 'owner@x.com';
  const h = A.hist().d; h[1][16] = '';
  h[1][11] = JSON.stringify(JSON.parse(h[1][11]).map((d) => Object.assign({}, d, { critico: true })));
  const r = A.call('migrarV11'); eq(r.notas.calculadas, 0); eq(h[1][16], ''); eq(r.notas.semImportante, 1); eq(r.notas.ilegiveis, 0);
});
teste('passo 6: JSON ilegível não derruba a migração; a linha fica vazia', () => {
  const A = baseV10(); A.hist().d[2][11] = '{quebrado';
  const r = A.call('migrarV11'); eq(r.ok, true); eq(r.notas.calculadas, 5); eq(r.notas.ilegiveis, 1); eq(r.notas.semImportante, 0); ok(A.hist().d[2][16] === undefined || A.hist().d[2][16] === '');
});
teste('passo 6: item com imed === true no JSON antigo conta como crítico (fora da nota dos Importantes)', () => {
  const A = cenario(); A.as('owner@x.com'); A.efetivo = 'owner@x.com';
  const h = A.hist().d; h[1][16] = '';
  const item = (ok, extra) => Object.assign({ id: 'X', desc: 'd', ok: ok, critico: false }, extra || {});
  h[1][11] = JSON.stringify([item(true), item(true), item(true), item(false, { imed: true })]);
  h[2][16] = ''; h[2][11] = JSON.stringify([item(false, { imed: true }), item(false, { critico: true })]);
  const r = A.call('migrarV11'); eq(h[1][16], 100, 'o imediato reprovado não derruba a nota dos Importantes');
  eq(h[2][16], '', 'só críticos e imediatos: sem Importante'); eq(r.notas.calculadas, 1); eq(r.notas.semImportante, 1);
});
teste('passo 7: só informa os destinatários ativos e o valor atual; REL_AGENDA_LIGADA não é gravada', () => {
  const A = baseV10(); eq(props(A).getProperty('REL_AGENDA_LIGADA'), null);
  const r = A.call('migrarV11'); eq(r.relatorio.destinatariosAtivos, 1); eq(r.relatorio.agendaPropriedade, null);
  eq(props(A).getProperty('REL_AGENDA_LIGADA'), null, 'a migração não liga o agendamento');
});
teste('passo 7: sem destinatário ativo, ou com a propriedade já gravada (inclusive Não), só informa e nada muda', () => {
  const A = baseV10(); A.sheets.Cad_Relatorio_Email.d.forEach((l, i) => { if (i > 0) l[3] = 'Não'; }); A.run('limparCache_()');
  const r = A.call('migrarV11'); eq(r.relatorio.destinatariosAtivos, 0); eq(props(A).getProperty('REL_AGENDA_LIGADA'), null);
  const B = baseV10(); props(B).setProperty('REL_AGENDA_LIGADA', 'Não');
  const rb = B.call('migrarV11'); eq(rb.relatorio.destinatariosAtivos, 1); eq(rb.relatorio.agendaPropriedade, 'Não'); eq(props(B).getProperty('REL_AGENDA_LIGADA'), 'Não');
  const C = cenario(); C.as('owner@x.com'); C.efetivo = 'owner@x.com'; eq(C.call('migrarV11').relatorio.destinatariosAtivos, 0, 'sem nenhum destinatário');
});
teste('não cria gatilhos; só informa o estado das três rotinas e avisa das pendências imediatas abertas', () => {
  const A = baseV10(); A.triggers = [];
  A.ctx.anexar_('Feedback_Pendencias', ['FBK-1', 'IMED|AUD-1|1', 'Ana Souza', 'T1', 'T1', '2026-11-01', '2026-11-01', 1, 'AUD-1', 90, '2026-11-01 10:00:00', 'Aberta', '', '', '', '', '', '', '', '']);
  A.ctx.anexar_('Feedback_Pendencias', ['FBK-2', 'IMED|AUD-2|1', 'Bruno Lima', 'T1', 'T1', '2026-11-01', '2026-11-01', 1, 'AUD-2', 90, '2026-11-01 10:00:00', 'Concluida', '', '', '', '', '', '', '', '']);
  A.ctx.anexar_('Feedback_Pendencias', ['FBK-3', 'Carla Dias|AUD-3|AUD-4', 'Carla Dias', 'T2', 'T2', '2026-11-01', '2026-11-01', 3, 'AUD-3|AUD-4', 90, '2026-11-01 10:00:00', 'Aberta', '', '', '', '', '', '', '', '']);
  const r = A.call('migrarV11');
  eq(A.triggers.length, 0); eq(r.gatilhos.map((g) => g.id), ['rel', 'noturno', 'log']); eq(r.gatilhos.map((g) => g.estado), ['desligado', 'desligado', 'desligado']);
  eq(r.avisos.pendenciasImediatasAbertas, 1);
  const fim = A.call('lerBruto_', 'Log_Permissoes').find((l) => l.Acao === 'Migração v11').Detalhe;
  ok(/pendências imediatas abertas 1/.test(fim), 'o log traz o aviso: ' + fim);
});
teste('passo 8: limpa o cache e registra no log; o relatório traz ok', () => {
  const A = baseV10(); A.run('lerAba_("Cad_Perfis")'); ok([...A.cache.keys()].some((k) => /Cad_Perfis/.test(k)), 'cache aquecido');
  const r = A.call('migrarV11'); eq(r.ok, true);
  ok(![...A.cache.keys()].some((k) => /^aba:.*Cad_Perfis/.test(k)) || A.run('lerAba_("Cad_Perfis")').some((p) => p.Perfil === 'Site Leader'), 'cache limpo');
  A.as('owner@x.com'); A.efetivo = 'owner@x.com';
  eq(A.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === 'Migração v11').length, 1);
  eq(A.call('lerBruto_', 'Log_Permissoes').filter((l) => l.Acao === 'Migração v11').length, 1);
});

// ---------- cabeçalho, falhas e prazo ----------
console.log('Cabeçalho, falhas e prazo');
const logs = (A, acao) => A.call('lerBruto_', 'Log_Permissoes').filter((l) => l.Acao === acao);
teste('cabeçalho trocado ou vazio no meio: nada é gravado (só as cópias e o log) e as divergências são listadas', () => {
  const A = baseV10(); A.sheets.Cad_Processos_Perguntas.d[0][2] = 'Item'; A.sheets.Cad_Perfis.d[0][2] = ''; A.sheets.Metas.d[0][12] = 'Freq';
  const antes = semBkp(A); const r = A.call('migrarV11');
  eq(r.ok, false);
  eq(r.divergencias.slice().sort((a, b) => (a.aba < b.aba ? -1 : 1)), [
    { aba: 'Cad_Perfis', coluna: 3, esperado: 'Permissoes', achado: '' },
    { aba: 'Cad_Processos_Perguntas', coluna: 3, esperado: 'Descricao_Item', achado: 'Item' },
    { aba: 'Metas', coluna: 13, esperado: 'Frequencia', achado: 'Freq' }]);
  eq(semBkp(A), antes, 'nem o passo 2 gravou');
  eq(A.sheets.Metas_Ajustes, undefined); eq(A.sheets.Metas.d[0].length, 13);
  eq(logs(A, 'Migração v11 interrompida: cabeçalho divergente').length, 1); eq(logs(A, 'Migração v11').length, 0);
  ok(/Cad_Perfis/.test(logs(A, 'Migração v11 interrompida: cabeçalho divergente')[0].Detalhe), 'o resumo cita a aba');
  ok(bkps(A).length > 0, 'as cópias de segurança podem vir antes');
});
teste('cabeçalho divergente no histórico (lido por posição) também interrompe', () => {
  const A = baseV10(); A.hist().d[0][8] = 'Nota'; const r = A.call('migrarV11');
  eq(r.ok, false); eq(r.divergencias, [{ aba: 'Auditorias_Historico', coluna: 9, esperado: 'Pontuacao_Pct', achado: 'Nota' }]);
});
teste('posições novas com cabeçalho vazio mas com dados (código v11 antes da migração): o passo 2 escreve o nome e reporta em esquema.reparadas', () => {
  const A = baseV10(); const m = A.sheets.Metas.d; m[1][12] = 'Semanal'; m[1][13] = 'Meta'; m[1][14] = '1,3'; A.hist().d[2][16] = 88.8;
  eq(A.sheets.Metas.d[0].length, 12);
  const r = A.call('migrarV11'); eq(r.ok, true);
  eq(r.esquema.reparadas.slice().sort((a, b) => (a.aba + a.coluna < b.aba + b.coluna ? -1 : 1)), [
    { aba: 'Auditorias_Historico', coluna: 17, nome: 'Nota_Importantes_Pct' },
    { aba: 'Metas', coluna: 13, nome: 'Frequencia' }, { aba: 'Metas', coluna: 14, nome: 'Modo' }, { aba: 'Metas', coluna: 15, nome: 'Dias_Semana' }]);
  eq(A.sheets.Metas.d[0], cabecalho(A, 'Metas')); eq(A.hist().d[0][16], 'Nota_Importantes_Pct');
  eq(m[1].slice(12, 15), ['Semanal', 'Meta', '1,3'], 'dados preservados'); eq(A.hist().d[2][16], 88.8);
  eq(A.call('migrarV11').esquema.reparadas, [], 'a segunda execução não repara de novo');
});
teste('falha no meio: o cache é limpo, o log diz até que passo foi, e o erro é relançado', () => {
  const A = baseV10(); A.run('lerAba_("Cad_Perfis")');
  ok(A.cache.has(A.run('chaveAba_("Cad_Perfis")')), 'cache aquecido');
  A.ctx.v11PerfilSiteLeader_ = () => { throw new Error('quebrou no meio'); };
  lanca(() => A.call('migrarV11'), /quebrou no meio/);
  eq(A.cache.has(A.run('chaveAba_("Cad_Perfis")')), false, 'cache limpo');
  eq(logs(A, 'Migração v11 iniciada').length, 1); eq(logs(A, 'Migração v11 parcial até o passo 4').length, 1);
  ok(/quebrou no meio/.test(logs(A, 'Migração v11 parcial até o passo 4')[0].Detalhe)); eq(logs(A, 'Migração v11').length, 0);
  eq(A.sheets.Cad_Processos_Perguntas.d[1][3], 'Sim', 'o que já tinha sido gravado fica gravado (passo 3)');
});
teste('prazo de 5 minutos entre passos: para e reporta o estado parcial, sem lançar erro', () => {
  const A = baseV10(); eq(A.run('V11_PRAZO_MS'), 5 * 60 * 1000);
  const Real = A.ctx.Date; let salto = 0; A.ctx.Date = class extends Real { static now() { return Real.now() + salto; } };
  const orig = A.ctx.v11Esquema_; A.ctx.v11Esquema_ = (ss) => { const x = orig(ss); salto = 6 * 60 * 1000; return x; };
  const r = A.call('migrarV11');
  eq(r.ok, false); eq(r.prazoEsgotado, true); eq(r.passo, 2); eq(r.criticos, undefined, 'o passo 3 não rodou'); ok(r.ms >= 6 * 60 * 1000, 'ms medido');
  eq(logs(A, 'Migração v11 parcial até o passo 2').length, 1); eq(logs(A, 'Migração v11').length, 0);
  eq(A.sheets.Cad_Processos_Perguntas.d[1][3], 'Sim'); eq(A.sheets.Cad_Processos_Perguntas.d[4][3] === 'Sim', false);
});
teste('execução completa: iniciada e final no log (com cópias e detalhe), rel.passo = 8 e rel.ms numérico', () => {
  const A = baseV10(); const r = A.call('migrarV11');
  eq(r.passo, 8); ok(typeof r.ms === 'number' && r.ms >= 0); eq(logs(A, 'Migração v11 iniciada').length, 1);
  const d = logs(A, 'Migração v11')[0].Detalhe;
  ok(d.indexOf(nomeBkp(A, 'Metas')) > -1, 'nomes das cópias: ' + d); ok(/Metas_Ajustes/.test(d), 'detalhe do esquema'); ok(d.length <= 900);
});

// ---------- idempotência e lote ----------
console.log('Idempotência e escrita em lote');
teste('duas execuções seguidas: a segunda zera todas as contagens e não muda nenhuma aba (exceto o log)', () => {
  const A = baseV10(); const r1 = A.call('migrarV11');
  ok(r1.backups.criados === 5 && r1.esquema.abasCriadas === 2 && r1.criticos.convertidos === 2 && r1.notas.calculadas === 6, JSON.stringify(contagens(r1)));
  const meio = foto(A); const r2 = A.call('migrarV11');
  eq(contagens(r2), ZERADO); eq(foto(A), meio, 'a segunda execução mudou a planilha');
  eq(props(A).getProperty('REL_AGENDA_LIGADA'), null);
});
teste('planilha já na v11 (recém-criada): tudo zerado, só as cópias de segurança e o FB_CRIT_INICIO', () => {
  const A = cenario(); A.as('owner@x.com'); A.efetivo = 'owner@x.com';
  const r = A.call('migrarV11'); eq(r.esquema, { abasCriadas: 0, colunasAcrescentadas: 0, detalhe: r.esquema.detalhe, reparadas: [] }); eq(r.criticos.convertidos, 0); eq(r.perfil.siteLeaderAtualizado, 0); eq(r.notas.calculadas, 0);
  eq(r.backups.criados, 5); eq(r.feedback.critInicioGravado, 1);
});
teste('escrita em lote: nas perguntas e nas notas a gravação é uma chamada só, não uma por linha', () => {
  const A = baseV10(); const pg = A.sheets.Cad_Processos_Perguntas.d; let esperadas = 2; for (let i = 5; i < 45; i++) { pg[i][8] = 'Sim'; if (pg[i][3] !== 'Sim') esperadas++; }
  const h = A.hist(); for (let i = 0; i < 60; i++) { const l = h.d[1].slice(0, 16); l[0] = 'AUD-X' + i; h.d.push(l); } h.maxR = Math.max(h.maxR, h.d.length + 5);
  let r; const nP = escritas(A, 'Cad_Processos_Perguntas', () => { r = A.call('migrarV11'); });
  eq(r.criticos.convertidos, esperadas); ok(esperadas > 30, 'cenário com muitas linhas'); ok(nP <= 1, 'perguntas: ' + nP + ' gravações');
  const A2 = baseV10(); const h2 = A2.hist(); for (let i = 0; i < 60; i++) { const l = h2.d[1].slice(0, 16); l[0] = 'AUD-X' + i; h2.d.push(l); } h2.maxR = Math.max(h2.maxR, h2.d.length + 5);
  let r2; const nH = escritas(A2, 'Auditorias_Historico', () => { r2 = A2.call('migrarV11'); });
  eq(r2.notas.calculadas, 66); ok(nH <= 2, 'histórico: ' + nH + ' gravações (cabeçalho + notas)');
});

// ---------- leitura tolerante ----------
console.log('Leitura tolerante sem migração');
teste('planilha v10 sem migrar: relatórios, bootstrap e metas continuam lendo, sem erro', () => {
  const A = baseV10(); A.as('owner@x.com');
  ['geral', 'auditorias', 'auditores', 'proc', 'doca', 'colab', 'tend'].forEach((t) => { const r = A.call('relatorio', t, A.F(), {}); ok(r && !r.__erro, t); });
  eq(A.call('relatorio', 'auditorias', A.F(), { pagina: 1 }).total, 6);
  const b = A.call('bootstrap'); eq(b.user.ok, true);
  A.as('aud1@x.com'); A.call('minhasMetas');
  A.as('sl@x.com'); ok(A.call('bootstrap').user.perms.indexOf('ver_cronologia') < 0, 'sem migrar, o Site Leader ainda não tem a permissão gravada');
  eq(bkps(A), [], 'ler não cria cópia');
});

// ---------- golden do esquema ----------
console.log('Golden do esquema');
const GOLDEN = path.join(__dirname, '..', 'golden', 'esquema.json');
const esquemaAtual = (A) => {
  const perfis = A.J(A.run('perfisBase_()')), p = {};
  Object.keys(perfis).forEach((n) => { p[n] = { perms: perfis[n].perms, telas: perfis[n].telas }; });
  return { abas: A.J(A.run('ABAS')), permissoes: A.J(A.run('PERM_IDS')), telas: A.J(A.run('TELA_IDS')), perfisBase: p, hubAbas: A.J(A.run('HUB_ABAS')), textoCols: A.J(A.run('TEXTO_COLS')), colunasNumericas: A.J(A.run('COLUNAS_NUMERICAS')) };
};
if (process.env.GERAR_GOLDEN) { fs.writeFileSync(GOLDEN, JSON.stringify(esquemaAtual(novo()), null, 1) + '\n'); console.log('golden gravado: ' + GOLDEN); }
const G = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
teste('golden: as colunas congeladas de cada aba são prefixo das atuais (só se acrescenta ao final)', () => {
  const at = esquemaAtual(novo());
  Object.keys(G.abas).forEach((n) => { ok(at.abas[n], 'aba sumiu: ' + n); eq(at.abas[n].slice(0, G.abas[n].length), G.abas[n], 'colunas de ' + n); });
});
teste('golden: nenhuma permissão, tela ou perfil-base some, e nenhum perfil-base perde permissão ou tela', () => {
  const at = esquemaAtual(novo());
  G.permissoes.forEach((p) => ok(at.permissoes.indexOf(p) > -1, 'permissão sumiu: ' + p));
  G.telas.forEach((t) => ok(at.telas.indexOf(t) > -1, 'tela sumiu: ' + t));
  Object.keys(G.perfisBase).forEach((n) => {
    ok(at.perfisBase[n], 'perfil-base sumiu: ' + n);
    G.perfisBase[n].perms.forEach((p) => ok(at.perfisBase[n].perms.indexOf(p) > -1, n + ' perdeu a permissão ' + p));
    G.perfisBase[n].telas.forEach((t) => ok(at.perfisBase[n].telas.indexOf(t) > -1, n + ' perdeu a tela ' + t));
  });
});
teste('golden: HUB_ABAS não muda de posição, e TEXTO_COLS e COLUNAS_NUMERICAS só crescem', () => {
  const at = esquemaAtual(novo());
  Object.keys(G.hubAbas).forEach((n) => eq(at.hubAbas[n], G.hubAbas[n], 'posição do Hub em ' + n));
  Object.keys(G.textoCols).forEach((n) => G.textoCols[n].forEach((c) => ok((at.textoCols[n] || []).indexOf(c) > -1, 'coluna de texto sumiu: ' + n + ' ' + c)));
  Object.keys(G.colunasNumericas).forEach((k) => ok(at.colunasNumericas[k], 'coluna numérica sumiu: ' + k));
});
teste('invariante: para toda aba de HUB_ABAS, a posição gravada do Hub é a do cabeçalho Hub em ABAS', () => {
  const at = esquemaAtual(novo());
  Object.keys(at.hubAbas).forEach((n) => { ok(at.abas[n], 'aba fora de ABAS: ' + n); eq(at.abas[n].indexOf('Hub') + 1, at.hubAbas[n], 'Hub de ' + n); });
});
teste('golden: o próprio golden confere com o esquema atual (aviso para regravar com GERAR_GOLDEN=1 ao acrescentar de propósito)', () => {
  eq(esquemaAtual(novo()), G);
});

resumo();
