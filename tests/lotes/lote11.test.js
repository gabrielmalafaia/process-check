/* Lote 11 (v11, bloco C / R8): dois pesos por pergunta (Crítico x Importante), feedback imediato unificado no Crítico,
   parâmetros de feedback por Hub, data e hora nas auditorias da pendência e cadastro sem Feedback_Imediato.
   Fase RED: estes testes descrevem o comportamento novo e devem falhar até a implementação. */
const { teste, eq, lanca, resumo } = require('./harness');
const { novo, cenario } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const existe = (A, nome) => ok(typeof A.ctx[nome] === 'function', 'função ' + nome + ' inexistente');
/** Negado = lançou erro ou devolveu { ok:false }. Só vale depois de existe(): função ausente não conta como negação. */
const negou = (fn) => { try { const r = fn(); return !!r && r.ok === false; } catch (e) { return true; } };

// ---------- montagem ----------
const base = () => { const A = novo(); A.as('owner@x.com'); A.call('migrarV10'); return A; };
const novoUsuario = (A, email, nome, perfil, hub) => { A.as('owner@x.com'); A.ctx.anexar_('Cad_Usuarios', [email, nome, perfil, 'Sim', hub || '']); A.run('limparCache_()'); };
function doisHubs() {
  const A = cenario();
  A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
  A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  novoUsuario(A, 'sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2');
  novoUsuario(A, 'aud3@x.com', 'Audi Tres', 'Auditor', 'H2');
  return A;
}
/** Grava (ou troca) uma linha de Configuracoes e limpa o cache. */
function cfg(A, chave, valor) {
  const s = A.sheets.Configuracoes, i = s.d.findIndex((l, n) => n > 0 && String(l[0]) === chave);
  if (i > 0) s.d[i][1] = valor; else s.appendRow([chave, valor]);
  A.run('limparCache_()');
}
const linhasCfg = (A) => A.sheets.Configuracoes.d.slice(1).filter((l) => l[0] !== '' && l[0] !== undefined).map((l) => [String(l[0]), String(l[1])]);
const cfgDe = (A, chave) => linhasCfg(A).filter((l) => l[0] === chave).map((l) => l[1]);
/** Vetor de respostas: todos conformes, com as exceções {posição: false|null}. */
const vet = (n, ex) => Array.from({ length: n }, (_, i) => (ex && i in ex ? ex[i] : true));
/** Audita com um vetor de respostas (posição = ordem dos itens do processo no cadastro). */
function audv(A, proc, v, f, email) {
  const ant = A.email; A.as(email || 'aud1@x.com');
  try {
    const r = A.call('salvarAuditoria', Object.assign({ processo: proc, respostas: A.perg(proc).map((x, i) => ({ k: x._row, ok: v[i] === undefined ? null : v[i] })), observacoes: '' }, f || {}));
    ok(r.ok === true, 'a auditoria deveria gravar: ' + JSON.stringify(r)); return r;
  } finally { A.as(ant); }
}
const rec = (A, v, colabs, f, email) => audv(A, 'Recebimento', v, Object.assign({ doca: '36', colaboradores: colabs }, f || {}), email);
const linhaHist = (A, id) => A.hist().d.slice(1).find((l) => String(l[0]) === id);
const pend = (A) => (A.sheets.Feedback_Pendencias ? A.sheets.Feedback_Pendencias.d.slice(1).filter((r) => r.some((x) => x !== '' && x !== undefined)) : []);
const doColab = (A, nome) => pend(A).filter((p) => p[2] === nome);
const lista = (A, email) => { A.as(email || 'sl@x.com'); return A.call('listarFeedbacks'); };
const gatilho = (A) => { A.as('owner@x.com'); A.run('limparCache_()'); A.run('bumpHv_()'); return A.run('gerarPendenciasFeedback_()'); };
const logDe = (A, acao) => (A.sheets.Log_Atividade ? A.sheets.Log_Atividade.d.slice(1).filter((l) => String(l[5]) === acao) : []);
/** Expedição com 25 itens: 20 críticos e 5 importantes (posições 5..9). Reprovar 2 importantes dá nota geral 92 e importantes 60. */
function expedicao25(A) {
  const s = A.sheets.Cad_Processos_Perguntas; let n = 0;
  s.d.forEach((l, i) => { if (i > 0 && l[0] === 'Expedição') { l[3] = n < 5 ? 'Sim' : 'Não'; n++; } });
  for (let k = 11; k <= 25; k++) A.ctx.anexar_('Cad_Processos_Perguntas', ['Expedição', 'Sub3', 'Expedição extra ' + k, 'Sim']);
  A.run('limparCache_()');
}
const marcarImed = (A, proc, desc, v) => { const s = A.sheets.Cad_Processos_Perguntas; s.d.forEach((l, i) => { if (i > 0 && l[0] === proc && l[2] === desc) l[8] = v; }); A.run('limparCache_()'); };
const iso = (ts) => (ts instanceof Date ? ts.toISOString() : String(ts).replace(' ', 'T'));
const hora = (ts) => iso(ts).slice(11, 16);
const dia = (ts) => iso(ts).slice(0, 10);

console.log('C1: Nota_Importantes_Pct gravada na coluna 17');
teste('mista: crítico conforme + 2 importantes (1 conforme) grava 50 na coluna 17; a nota da coluna 9 continua 66,7', () => {
  const A = base(); const r = rec(A, vet(10, { 2: false, 3: null, 4: null, 5: null, 6: null, 7: null, 8: null, 9: null }), ['Ana Souza']);
  const l = linhaHist(A, r.id); eq(Number(l[16]), 50, 'Nota_Importantes_Pct'); eq(l[8], 66.7, 'nota exibida'); eq(r.pct, 66.7);
});
teste('N/A não conta: importantes conforme, conforme, N/A, não conforme = 66,7 (e não 50)', () => {
  const A = base(); const r = rec(A, vet(10, { 3: null, 4: false, 5: null, 6: null, 7: null, 8: null, 9: null }), ['Ana Souza']);
  eq(Number(linhaHist(A, r.id)[16]), 66.7);
});
teste('só críticos avaliados (importantes todos N/A): coluna 17 vazia, nota da coluna 9 = 100', () => {
  const A = base(); const r = rec(A, vet(10, { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null, 7: null, 8: null, 9: null }), ['Ana Souza']);
  const l = linhaHist(A, r.id); eq(l[16], ''); eq(l[8], 100);
});
teste('crítico reprovado não mexe na nota dos importantes: importantes 100, nota exibida 90, Critico_NC = S', () => {
  const A = base(); const r = rec(A, vet(10, { 0: false }), ['Ana Souza']);
  const l = linhaHist(A, r.id); eq(Number(l[16]), 100); eq(l[8], 90); eq(l[14], 'S');
});
teste('todos os importantes não conformes: coluna 17 = 0 (e não vazio)', () => {
  const A = base(); const r = rec(A, vet(10, { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false, 7: false, 8: false, 9: false }), ['Ana Souza']);
  const l = linhaHist(A, r.id); eq(l[16] === '' ? 'vazio' : Number(l[16]), 0);
});
teste('arredondamento a 0,1 como a nota atual: 1 de 3 importantes conformes = 33,3', () => {
  const A = base(); const r = rec(A, vet(10, { 2: false, 3: false, 4: null, 5: null, 6: null, 7: null, 8: null, 9: null }), ['Ana Souza']);
  eq(Number(linhaHist(A, r.id)[16]), 33.3);
});
teste('com Hubs ligados o Hub continua na coluna 16 e a nota na 17 (8 de 9 importantes = 88,9)', () => {
  const A = doisHubs(); const r = rec(A, vet(10, { 2: false }), ['Ana Souza']);
  const l = linhaHist(A, r.id); eq(l[15], 'H1'); eq(Number(l[16]), 88.9);
});

console.log('C2: JSON de detalhes sem imed');
teste('item marcado como Feedback_Imediato = Sim na planilha não grava imed no JSON da auditoria nova', () => {
  const A = base(); marcarImed(A, 'Recebimento', 'Recebimento item 1', 'Sim'); marcarImed(A, 'Recebimento', 'Recebimento item 3', 'Sim');
  const r = rec(A, vet(10, { 0: false, 2: false }), ['Ana Souza']);
  const det = JSON.parse(linhaHist(A, r.id)[11]);
  ok(det.length === 10 && det.every((d) => !('imed' in d)), 'ainda há imed: ' + JSON.stringify(det.filter((d) => 'imed' in d)));
  eq(det.filter((d) => d.critico).map((d) => d.ok), [false], 'critico e ok continuam no JSON');
});
teste('item importante marcado e reprovado (crítico conforme) não gera nenhuma pendência', () => {
  const A = base(); marcarImed(A, 'Recebimento', 'Recebimento item 3', 'Sim');
  rec(A, vet(10, { 2: false }), ['Bruno Lima']); eq(pend(A).length, 0);
});

console.log('C3: crítico reprovado gera pendência na hora (FB_MIN_CRITICOS padrão)');
teste('um crítico reprovado gera 1 pendência por colaborador, Chave CRIT|id|nome, aberta, critico e imediato, motivos = itens críticos reprovados', () => {
  const A = base(); marcarImed(A, 'Expedição', 'Expedição item 4', 'Sim');
  const r = audv(A, 'Expedição', vet(10, { 0: false, 3: false }), { doca: '01', colaboradores: ['Ana Souza', 'Bruno Lima'] });
  const ps = pend(A); eq(ps.length, 2); eq(ps.map((p) => p[1]).sort(), ['CRIT|' + r.id + '|Ana Souza', 'CRIT|' + r.id + '|Bruno Lima']);
  ps.forEach((p) => { eq(p[11], 'Aberta'); eq(p[8], r.id); eq(p[7], 1); });
  const l = lista(A, 'sl@x.com').pendencias;
  eq(l.length, 2); l.forEach((p) => { eq(p.critico, true); eq(p.imediato, true); eq(p.motivos.map((m) => m.desc), ['Expedição item 1']); });
});
teste('motivos: dois críticos reprovados da mesma auditoria aparecem uma vez cada', () => {
  const A = base(); expedicao25(A);
  audv(A, 'Expedição', vet(25, { 0: false, 1: false }), { doca: '07', colaboradores: ['Davi Reis'] });
  eq(lista(A, 'sl@x.com').pendencias[0].motivos.map((m) => m.desc), ['Expedição item 1', 'Expedição item 2']);
});
teste('regravar não duplica: reenvio do mesmo formulário (clientId), gatilho e listagem deixam 1 pendência', () => {
  const A = base();
  const r = rec(A, vet(10, { 0: false }), ['Ana Souza'], { clientId: 'abcdef12345' }); eq(doColab(A, 'Ana Souza').length, 1);
  const r2 = rec(A, vet(10, { 0: false }), ['Ana Souza'], { clientId: 'abcdef12345' }); eq(r2.id, r.id);
  gatilho(A); lista(A, 'sl@x.com'); eq(doColab(A, 'Ana Souza').length, 1); eq(pend(A).length, 1);
});
teste('negativos: crítico conforme com importante reprovado e crítico reprovado sem colaborador (só doca) não geram pendência', () => {
  const A = base();
  rec(A, vet(10, { 1: false, 2: false }), ['Ana Souza']); eq(pend(A).length, 0);
  A.as('aud2@x.com'); const r = A.call('salvarAuditoria', { processo: 'Separação', doca: 'A-10', lider: 'Dora Lider', turno: 'T2', respostas: A.perg('Separação').map((x, i) => ({ k: x._row, ok: i !== 0 })), observacoes: '' });
  eq(r.ok, true, JSON.stringify(r)); eq(pend(A).length, 0);
});
teste('o Auditor não enxerga a pendência (listarFeedbacks nega) e a resposta de salvarAuditoria não muda', () => {
  const A = base(); const r = rec(A, vet(10, { 0: false }), ['Ana Souza']);
  eq(Object.keys(r).sort(), ['id', 'ok', 'pct', 'status']); A.as('aud1@x.com'); lanca(() => A.call('listarFeedbacks'));
  eq(pend(A).length, 1, 'a pendência precisa existir para o teste valer');
});
teste('pendência antiga IMED| continua imediato: true, critico: false', () => {
  const A = base(); const hoje = A.hojeStr;
  A.sheets.Feedback_Pendencias.appendRow(['FBK-velho', 'IMED|AUD-1|Ana Souza', 'Ana Souza', 'Carlos Lider', 'T1', hoje, hoje, 1, 'AUD-1', 90, hoje + ' 10:00:00', 'Aberta', '', '', '', '', '', '', '', '']);
  const p = lista(A, 'sl@x.com').pendencias.find((x) => x.colaborador === 'Ana Souza');
  eq(p.imediato, true); eq(p.critico, false);
});

console.log('C4: caminho da nota (gatilho) separado do caminho dos críticos');
teste('nota geral 92 (acima da média 90) com importantes 60: a auditoria conta e 3 delas geram a pendência do gatilho', () => {
  const A = base(); expedicao25(A);
  for (let i = 0; i < 3; i++) { const r = audv(A, 'Expedição', vet(25, { 5: false, 6: false }), { doca: '07', colaboradores: ['Davi Reis'] }); eq(r.pct, 92); eq(Number(linhaHist(A, r.id)[16]), 60); }
  eq(gatilho(A), 1); const p = doColab(A, 'Davi Reis'); eq(p.length, 1); eq(p[0][7], 3); eq(Number(p[0][9]), 90);
  ok(String(p[0][1]).indexOf('CRIT|') !== 0, 'não é pendência de crítico');
});
teste('auditoria com crítico reprovado não entra no caminho da nota, mesmo com nota baixa (FB_MIN_CRITICOS = 50 isola o gatilho)', () => {
  const A = base(); cfg(A, 'FB_MIN_CRITICOS', 50);
  rec(A, vet(10, { 0: false, 1: false }), ['Carla Dias']); rec(A, vet(10, { 0: false, 1: false }), ['Carla Dias']);
  rec(A, vet(10, { 1: false, 2: false, 3: false, 4: false }), ['Carla Dias']);
  eq(gatilho(A), 0); eq(doColab(A, 'Carla Dias').length, 0);
});
teste('três auditorias sem crítico reprovado e nota baixa continuam gerando a pendência do gatilho (Qtd 3)', () => {
  const A = base(); for (let i = 0; i < 3; i++) rec(A, vet(10, { 1: false, 2: false, 3: false, 4: false }), ['Eva Nunes']);
  eq(gatilho(A), 1); eq(doColab(A, 'Eva Nunes')[0][7], 3);
});
teste('Nota_Importantes_Pct vazia ou não numérica usa a nota da coluna 9; número válido manda', () => {
  const A = base(); const ids = [1, 2, 3].map(() => rec(A, vet(10, { 1: false, 2: false, 3: false, 4: false }), ['Bruno Lima']).id);
  linhaHist(A, ids[2])[16] = 95; eq(gatilho(A), 0, 'importantes 95 acima da média: só 2 contam');
  linhaHist(A, ids[2])[16] = 'abc'; eq(gatilho(A), 1, 'texto: usa a coluna 9 (60)'); eq(doColab(A, 'Bruno Lima')[0][7], 3);
  const B = base(); const i2 = [1, 2, 3].map(() => rec(B, vet(10, { 1: false, 2: false, 3: false, 4: false }), ['Bruno Lima']).id);
  linhaHist(B, i2[0])[16] = ''; eq(gatilho(B), 1, 'vazio: usa a coluna 9');
});
teste('auditoria já coberta por uma pendência não conta de novo no gatilho', () => {
  const A = base(); for (let i = 0; i < 3; i++) rec(A, vet(10, { 1: false, 2: false, 3: false, 4: false }), ['Eva Nunes']);
  gatilho(A); A.sheets.Feedback_Pendencias.d.forEach((l, i) => { if (i > 0 && l[2] === 'Eva Nunes') l[11] = 'Concluida'; }); A.run('limparCache_()');
  eq(gatilho(A), 0); eq(doColab(A, 'Eva Nunes').length, 1);
});

console.log('C5: pendência aberta recebe o crítico novo');
const critAna = (A, colab) => rec(A, vet(10, { 0: false }), [colab || 'Ana Souza']);
teste('pendência Aberta: o crítico novo entra (IDs com "|id", Qtd + 1, Janela_Fim = hoje) e não cria segunda', () => {
  const A = base(); const a = critAna(A), b = critAna(A);
  const p = doColab(A, 'Ana Souza'); eq(p.length, 1); eq(p[0][8], a.id + '|' + b.id); eq(p[0][7], 2); eq(String(p[0][6]).slice(0, 10), A.hojeStr); eq(p[0][11], 'Aberta');
});
teste('Janela_Fim avança para hoje quando a pendência era antiga', () => {
  const A = base(); critAna(A); const p0 = doColab(A, 'Ana Souza')[0]; p0[6] = A.dia(-5); A.run('limparCache_()');
  critAna(A); eq(String(doColab(A, 'Ana Souza')[0][6]).slice(0, 10), A.hojeStr);
});
teste('pendência Designada também recebe o crítico novo e continua Designada', () => {
  const A = base(); const a = critAna(A); const id = doColab(A, 'Ana Souza')[0][0];
  A.as('sl@x.com'); eq(A.call('designarFeedback', id, 'aud2@x.com').ok, true);
  const b = critAna(A); const p = doColab(A, 'Ana Souza'); eq(p.length, 1); eq(p[0][8], a.id + '|' + b.id); eq(p[0][7], 2); eq(p[0][11], 'Designada'); eq(p[0][12], 'aud2@x.com');
});
teste('pendência Concluída não recebe: o crítico novo abre pendência nova só com o seu ID', () => {
  const A = base(); const a = critAna(A); const id = doColab(A, 'Ana Souza')[0][0];
  A.as('sl@x.com'); A.call('designarFeedback', id, 'aud2@x.com'); A.as('aud2@x.com');
  eq(A.call('registrarFeedback', id, 'Conversamos sobre o item crítico e combinamos o plano.').ok, true);
  const b = critAna(A); const p = doColab(A, 'Ana Souza'); eq(p.length, 2);
  eq(p[0][11], 'Concluida'); eq(p[0][8], a.id); eq(p[1][11], 'Aberta'); eq(p[1][8], b.id); eq(p[1][7], 1);
});
teste('colaboradores diferentes não se misturam: crítico de outro colaborador abre a sua própria pendência', () => {
  const A = base(); critAna(A, 'Ana Souza'); critAna(A, 'Bruno Lima'); eq(pend(A).length, 2);
});

console.log('C6: FB_MIN_CRITICOS = 2');
const doisCrit = () => { const A = base(); cfg(A, 'FB_MIN_CRITICOS', 2); return A; };
teste('o primeiro crítico não gera; o segundo gera uma pendência com os dois IDs (Qtd 2) rotulada como crítico', () => {
  const A = doisCrit(); const a = critAna(A); eq(pend(A).length, 0); const b = critAna(A);
  const p = pend(A); eq(p.length, 1); eq(p[0][8].split('|').sort(), [a.id, b.id].sort()); eq(p[0][7], 2);
  eq(lista(A, 'sl@x.com').pendencias[0].critico, true);
});
teste('depois de registrar o feedback, um crítico novo sozinho não gera; o segundo gera só com os dois novos', () => {
  const A = doisCrit(); critAna(A); critAna(A); const id = pend(A)[0][0];
  A.as('sl@x.com'); A.call('designarFeedback', id, 'aud2@x.com'); A.as('aud2@x.com'); eq(A.call('registrarFeedback', id, 'Conversamos sobre os dois itens críticos reprovados e combinamos como evitar que se repitam.').ok, true);
  const c = critAna(A); eq(pend(A).length, 1, 'um só não gera'); const d = critAna(A);
  const p = pend(A); eq(p.length, 2); eq(p[1][8].split('|').sort(), [c.id, d.id].sort());
});
teste('feedback registrado zera a contagem de crítico antigo ainda não coberto por pendência', () => {
  const A = doisCrit(); const a = critAna(A, 'Eva Nunes'); A.retro(a.id, 3);
  A.sheets.Feedback_Registros.appendRow(['FBR-x', 'FBK-x', 'Eva Nunes', 'T1', 'T1', 'aud2@x.com', 'Audi Dois', 'sl@x.com', A.dia(-3) + ' 09:00:00', 'Conversa anterior.', A.dia(-1) + ' 12:00:00', '', 'h', '']);
  A.run('limparCache_()'); critAna(A, 'Eva Nunes'); eq(pend(A).length, 0, 'o crítico anterior ao registro não conta');
  critAna(A, 'Eva Nunes'); eq(pend(A).length, 1, 'dois depois do registro geram');
});
teste('FB_CRIT_INICIO mais recente que o crítico antigo: ele não conta', () => {
  const A = doisCrit(); cfg(A, 'FB_CRIT_INICIO', A.dia(-1)); const a = critAna(A, 'Eva Nunes'); A.retro(a.id, 5); critAna(A, 'Eva Nunes'); eq(pend(A).length, 0);
  critAna(A, 'Eva Nunes'); eq(pend(A).length, 1, 'dois depois do início geram');
});
teste('sem registro nem FB_CRIT_INICIO: crítico fora da janela (30 dias) não conta', () => {
  const A = doisCrit(); const a = critAna(A, 'Eva Nunes'); A.retro(a.id, 40); critAna(A, 'Eva Nunes'); eq(pend(A).length, 0);
});
teste('FB_MIN_CRITICOS inválido (0, texto, 51, 1,5) é ignorado e vale o padrão 1', () => {
  ['0', 'abc', '51', '1.5'].forEach((v) => { const A = base(); cfg(A, 'FB_MIN_CRITICOS', v); critAna(A); eq(pend(A).length, 1, 'valor ' + v); });
});

console.log('C7: parâmetros de feedback (resolução, permissões, isolamento)');
const CHAVES = ['FEEDBACK_MIN_AUDITORIAS', 'FB_JANELA_DIAS', 'FB_PRAZO_DIAS', 'FB_NOTA_CORTE_PCT', 'FB_MIN_CRITICOS'];
const TODOS = { FEEDBACK_MIN_AUDITORIAS: 4, FB_JANELA_DIAS: 20, FB_PRAZO_DIAS: 5, FB_NOTA_CORTE_PCT: 85.5, FB_MIN_CRITICOS: 2 };
const params = (A, email) => { A.as(email); return A.call('getParamsFeedback'); };
teste('paramsHub_ devolve os padrões sem nada configurado ({min:3, janela:30, prazo:7, corte:média, minCrit:1})', () => {
  const A = base(); existe(A, 'paramsHub_'); eq(A.run('paramsHub_()'), { min: 3, janela: 30, prazo: 7, corte: 90, minCrit: 1 });
});
teste('resolução: valor do Hub > global > padrão (H1 com exceção, H2 só global)', () => {
  const A = doisHubs(); existe(A, 'getParamsFeedback');
  cfg(A, 'FEEDBACK_MIN_AUDITORIAS', 4); cfg(A, 'FEEDBACK_MIN_AUDITORIAS@H1', 2); cfg(A, 'FB_PRAZO_DIAS', 10);
  const h1 = params(A, 'sl@x.com'), h2 = params(A, 'sl2@x.com');
  eq(Number(h1.efetivo.FEEDBACK_MIN_AUDITORIAS), 2); eq(Number(h2.efetivo.FEEDBACK_MIN_AUDITORIAS), 4);
  eq(Number(h1.efetivo.FB_PRAZO_DIAS), 10); eq(Number(h1.efetivo.FB_JANELA_DIAS), 30); eq(Number(h1.efetivo.FB_MIN_CRITICOS), 1); eq(Number(h1.efetivo.FB_NOTA_CORTE_PCT), 90);
  eq(h1.hub, 'H1'); eq(h2.hub, 'H2'); eq(String(h1.doHub.FEEDBACK_MIN_AUDITORIAS), '2'); eq(String(h2.doHub.FEEDBACK_MIN_AUDITORIAS), '');
  eq(String(h1.global.FEEDBACK_MIN_AUDITORIAS), '4');
});
teste('valor inválido na planilha é ignorado (nunca 0): Hub inválido cai no global, global inválido cai no padrão', () => {
  const A = doisHubs(); existe(A, 'getParamsFeedback');
  cfg(A, 'FB_JANELA_DIAS', 15); cfg(A, 'FB_JANELA_DIAS@H1', 'abc'); cfg(A, 'FB_PRAZO_DIAS', 500); cfg(A, 'FB_PRAZO_DIAS@H1', 0);
  cfg(A, 'FB_NOTA_CORTE_PCT@H1', 120); cfg(A, 'FB_NOTA_CORTE_PCT', 0); cfg(A, 'FEEDBACK_MIN_AUDITORIAS@H1', 3.5); cfg(A, 'FB_MIN_CRITICOS@H1', 51);
  const e = params(A, 'sl@x.com').efetivo;
  eq(Number(e.FB_JANELA_DIAS), 15); eq(Number(e.FB_PRAZO_DIAS), 7); eq(Number(e.FB_NOTA_CORTE_PCT), 90); eq(Number(e.FEEDBACK_MIN_AUDITORIAS), 3); eq(Number(e.FB_MIN_CRITICOS), 1);
});
teste('nota de corte aceita decimal e 100; recusa negativo e acima de 100', () => {
  const A = doisHubs(); existe(A, 'getParamsFeedback');
  [['55.5', 55.5], ['100', 100], ['-5', 90], ['100.1', 90]].forEach((c) => { cfg(A, 'FB_NOTA_CORTE_PCT@H1', c[0]); eq(Number(params(A, 'sl@x.com').efetivo.FB_NOTA_CORTE_PCT), c[1], 'valor ' + c[0]); });
});
teste('isolamento: o Hub 2 não vê as exceções do Hub 1 (nem chave com @ nem valor), mesmo pedindo H1 por parâmetro', () => {
  const A = doisHubs(); existe(A, 'getParamsFeedback'); cfg(A, 'FB_PRAZO_DIAS@H1', 11); cfg(A, 'FB_JANELA_DIAS@H2', 12);
  A.as('sl2@x.com'); const r = A.call('getParamsFeedback', 'H1'); const txt = JSON.stringify(r);
  eq(r.ok, true); ok(txt.indexOf('@') < 0, 'apareceu chave com @: ' + txt); ok(!/\b11\b/.test(JSON.stringify(r.doHub)), 'vazou o 11 do H1');
  eq(String(r.doHub.FB_JANELA_DIAS), '12'); eq(String(r.doHub.FB_PRAZO_DIAS), ''); eq(Number(r.efetivo.FB_PRAZO_DIAS), 7);
});
teste('getParamsFeedback exige a permissão config: Auditor é negado; Analista e Site Leader recebem; podeGlobal/podeHub coerentes', () => {
  const A = doisHubs(); existe(A, 'getParamsFeedback'); A.as('aud1@x.com'); lanca(() => A.call('getParamsFeedback'));
  const sl = params(A, 'sl@x.com'), ana = params(A, 'ana@x.com'), adm = params(A, 'owner@x.com');
  eq(sl.ok, true); eq([sl.podeGlobal, sl.podeHub], [false, true]); eq(ana.ok, true); eq([ana.podeGlobal, ana.podeHub], [false, false]); eq(adm.podeGlobal, true);
});
teste('com Hubs desligados: doHub vazio, hub vazio, podeHub falso, podeGlobal verdadeiro para quem tem config', () => {
  const A = base(); existe(A, 'getParamsFeedback'); cfg(A, 'FB_PRAZO_DIAS@H1', 9);
  const r = params(A, 'ana@x.com'); eq(r.hub, ''); eq(Object.keys(r.doHub).filter((k) => String(r.doHub[k]) !== '').length, 0); eq([r.podeGlobal, r.podeHub], [true, false]);
});
teste('Analista não salva escopo hub (negado, nada gravado); Site Leader salva e o valor aparece só no efetivo do seu Hub', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); const antes = JSON.stringify(linhasCfg(A));
  A.as('ana@x.com'); ok(negou(() => A.call('salvarParamsFeedback', { escopo: 'hub', valores: { FB_PRAZO_DIAS: 4 } })), 'Analista deveria ser negada');
  eq(JSON.stringify(linhasCfg(A)), antes);
  A.as('sl@x.com'); const r = A.call('salvarParamsFeedback', { escopo: 'hub', valores: { FB_PRAZO_DIAS: 4, FB_JANELA_DIAS: 14 } }); eq(r.ok, true, JSON.stringify(r));
  eq(cfgDe(A, 'FB_PRAZO_DIAS@H1'), ['4']); eq(cfgDe(A, 'FB_JANELA_DIAS@H1'), ['14']);
  const e = params(A, 'sl@x.com').efetivo; eq([Number(e.FB_PRAZO_DIAS), Number(e.FB_JANELA_DIAS)], [4, 14]); eq(Number(params(A, 'sl2@x.com').efetivo.FB_PRAZO_DIAS), 7);
});
teste('Site Leader e Analista (Hubs ligados) não salvam escopo global; Admin global salva os cinco valores', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); const antes = JSON.stringify(linhasCfg(A));
  A.as('sl@x.com'); ok(negou(() => A.call('salvarParamsFeedback', { escopo: 'global', valores: TODOS })), 'Site Leader deveria ser negado'); eq(JSON.stringify(linhasCfg(A)), antes);
  A.as('ana@x.com'); ok(negou(() => A.call('salvarParamsFeedback', { escopo: 'global', valores: TODOS })), 'Analista com Hubs ligados não é Admin global'); eq(JSON.stringify(linhasCfg(A)), antes);
  A.as('owner@x.com'); const r = A.call('salvarParamsFeedback', { escopo: 'global', valores: TODOS }); eq(r.ok, true, JSON.stringify(r));
  CHAVES.forEach((k) => eq(cfgDe(A, k).map(Number), [TODOS[k]], k));
  eq(Number(params(A, 'sl2@x.com').efetivo.FB_NOTA_CORTE_PCT), 85.5);
});
teste('global: valor fora da faixa devolve erros por campo, vazio ou texto também, e nada é gravado', () => {
  const A = base(); existe(A, 'salvarParamsFeedback'); A.as('owner@x.com'); const antes = JSON.stringify(linhasCfg(A));
  const ruim = { FEEDBACK_MIN_AUDITORIAS: 0, FB_JANELA_DIAS: 366, FB_PRAZO_DIAS: 3.5, FB_NOTA_CORTE_PCT: 0, FB_MIN_CRITICOS: 51 };
  const r = A.call('salvarParamsFeedback', { escopo: 'global', valores: ruim }); eq(r.ok, false); eq(Object.keys(r.erros || {}).sort(), CHAVES.slice().sort());
  Object.keys(r.erros).forEach((k) => ok(typeof r.erros[k] === 'string' && r.erros[k].length > 0));
  const r2 = A.call('salvarParamsFeedback', { escopo: 'global', valores: Object.assign({}, TODOS, { FB_PRAZO_DIAS: '' }) }); eq(r2.ok, false); eq(Object.keys(r2.erros || {}), ['FB_PRAZO_DIAS'], 'global não aceita vazio');
  const r3 = A.call('salvarParamsFeedback', { escopo: 'global', valores: Object.assign({}, TODOS, { FB_NOTA_CORTE_PCT: 'abc' }) }); eq(r3.ok, false); eq(Object.keys(r3.erros || {}), ['FB_NOTA_CORTE_PCT']);
  eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('limites aceitos: 1 e 50, 1 e 365, 1 e 90, nota 100 e 0,1', () => {
  const A = base(); existe(A, 'salvarParamsFeedback'); A.as('owner@x.com');
  eq(A.call('salvarParamsFeedback', { escopo: 'global', valores: { FEEDBACK_MIN_AUDITORIAS: 1, FB_JANELA_DIAS: 1, FB_PRAZO_DIAS: 1, FB_NOTA_CORTE_PCT: 100, FB_MIN_CRITICOS: 1 } }).ok, true);
  eq(A.call('salvarParamsFeedback', { escopo: 'global', valores: { FEEDBACK_MIN_AUDITORIAS: 50, FB_JANELA_DIAS: 365, FB_PRAZO_DIAS: 90, FB_NOTA_CORTE_PCT: 0.1, FB_MIN_CRITICOS: 50 } }).ok, true);
});
teste('Hubs desligados: escopo hub negado; escopo global vale para quem tem config (Analista)', () => {
  const A = base(); existe(A, 'salvarParamsFeedback'); A.as('ana@x.com');
  ok(negou(() => A.call('salvarParamsFeedback', { escopo: 'hub', valores: { FB_PRAZO_DIAS: 4 } })), 'sem Hubs não há escopo hub');
  eq(A.call('salvarParamsFeedback', { escopo: 'global', valores: TODOS }).ok, true);
});
teste('valor vazio no escopo hub remove a exceção do Hub (volta ao global) sem mexer no global nem no outro Hub', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); cfg(A, 'FB_PRAZO_DIAS', 10); cfg(A, 'FB_PRAZO_DIAS@H1', 3); cfg(A, 'FB_PRAZO_DIAS@H2', 6);
  A.as('sl@x.com'); const r = A.call('salvarParamsFeedback', { escopo: 'hub', valores: { FB_PRAZO_DIAS: '' } }); eq(r.ok, true, JSON.stringify(r));
  eq(cfgDe(A, 'FB_PRAZO_DIAS@H1'), []); eq(cfgDe(A, 'FB_PRAZO_DIAS'), ['10']); eq(cfgDe(A, 'FB_PRAZO_DIAS@H2'), ['6']);
  eq(Number(params(A, 'sl@x.com').efetivo.FB_PRAZO_DIAS), 10);
});
teste('escopo hub: valor inválido devolve erros por campo e não grava nem os campos válidos', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); A.as('sl@x.com'); const antes = JSON.stringify(linhasCfg(A));
  const r = A.call('salvarParamsFeedback', { escopo: 'hub', valores: { FB_PRAZO_DIAS: 4, FB_JANELA_DIAS: 0, FB_NOTA_CORTE_PCT: 101 } });
  eq(r.ok, false); eq(Object.keys(r.erros || {}).sort(), ['FB_JANELA_DIAS', 'FB_NOTA_CORTE_PCT']); eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('chamada direta forjada: p.hub e chaves com @ enviados pelo navegador são ignorados; grava só no Hub do acesso', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); A.as('sl@x.com');
  const r = A.call('salvarParamsFeedback', { escopo: 'hub', hub: 'H2', valores: { FB_PRAZO_DIAS: 9, 'FB_JANELA_DIAS@H2': 11, 'FB_MIN_CRITICOS@H2': 5 } }); eq(r.ok, true, JSON.stringify(r));
  eq(cfgDe(A, 'FB_PRAZO_DIAS@H1'), ['9']); eq(cfgDe(A, 'FB_PRAZO_DIAS@H2'), []); eq(cfgDe(A, 'FB_JANELA_DIAS@H2'), []); eq(cfgDe(A, 'FB_MIN_CRITICOS@H2'), []);
  eq(linhasCfg(A).filter((l) => /@H2/.test(l[0])).length, 0);
});
teste('Site Leader do Hub 2 não altera nem apaga a exceção do Hub 1 mesmo mandando p.hub = H1', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); cfg(A, 'FB_PRAZO_DIAS@H1', 3); A.as('sl2@x.com');
  A.call('salvarParamsFeedback', { escopo: 'hub', hub: 'H1', valores: { FB_PRAZO_DIAS: '' } }); eq(cfgDe(A, 'FB_PRAZO_DIAS@H1'), ['3']);
  eq(A.call('salvarParamsFeedback', { escopo: 'hub', hub: 'H1', valores: { FB_PRAZO_DIAS: 8 } }).ok, true); eq(cfgDe(A, 'FB_PRAZO_DIAS@H1'), ['3']); eq(cfgDe(A, 'FB_PRAZO_DIAS@H2'), ['8']);
});
teste('escopo ausente/inválido e valores que não são objeto são recusados sem gravar', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); A.as('owner@x.com'); const antes = JSON.stringify(linhasCfg(A));
  [undefined, null, {}, { escopo: 'outro', valores: TODOS }, { escopo: 'global' }, { escopo: 'global', valores: 'x' }, { escopo: 'global', valores: null }].forEach((p) => ok(negou(() => A.call('salvarParamsFeedback', p)), JSON.stringify(p)));
  eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('o salvamento fica no log: "Parâmetros de feedback salvos" (global e hub, com o Hub e o e-mail de quem salvou)', () => {
  const A = doisHubs(); existe(A, 'salvarParamsFeedback'); eq(logDe(A, 'Parâmetros de feedback salvos').length, 0);
  A.as('owner@x.com'); A.call('salvarParamsFeedback', { escopo: 'global', valores: TODOS }); eq(logDe(A, 'Parâmetros de feedback salvos').length, 1);
  A.as('sl@x.com'); A.call('salvarParamsFeedback', { escopo: 'hub', valores: { FB_PRAZO_DIAS: 4 } }); const l = logDe(A, 'Parâmetros de feedback salvos'); eq(l.length, 2); eq(l[1][1], 'H1'); eq(l[1][2], 'sl@x.com');
});
teste('falha no meio da gravação desfaz tudo: a aba Configuracoes volta ao que era', () => {
  const A = base(); existe(A, 'salvarParamsFeedback'); cfg(A, 'FB_PRAZO_DIAS', 6); A.as('owner@x.com'); const antes = JSON.stringify(A.sheets.Configuracoes.d);
  const S = A.sheets.Configuracoes, oa = S.appendRow, og = S.getRange; let n = 0;
  const marca = () => { n++; if (n === 2) throw new Error('falha simulada'); };
  S.appendRow = (l) => { oa(l); marca(); };
  S.getRange = (...a) => { const R = og(...a), sv = R.setValue, ss = R.setValues; R.setValue = (v) => { sv(v); marca(); return R; }; R.setValues = (v) => { ss(v); marca(); return R; }; return R; };
  let neg; try { neg = negou(() => A.call('salvarParamsFeedback', { escopo: 'global', valores: TODOS })); } finally { S.appendRow = oa; S.getRange = og; }
  ok(n >= 2, 'a gravação deveria fazer ao menos 2 escritas na aba Configuracoes (n = ' + n + ')'); ok(neg, 'deveria falhar com erro');
  eq(JSON.stringify(S.d), antes);
});

console.log('C8: o gatilho e a designação usam os parâmetros do Hub');
const pendHub = (A, hub) => pend(A).filter((p) => p[19] === hub);
teste('mínimo e nota de corte do Hub 1: Carla (2 auditorias abaixo de 70... a 60 e 50) gera pendência com Nota_Corte 70; sem a exceção nada é gerado', () => {
  const A = doisHubs(); A.as('owner@x.com'); eq(A.run('gerarFeedbackTodosHubs_()'), 0, 'padrão: mínimo 3 e ninguém chega');
  eq(pend(A).length, 0); cfg(A, 'FEEDBACK_MIN_AUDITORIAS@H1', 2); cfg(A, 'FB_NOTA_CORTE_PCT@H1', 70);
  eq(A.run('gerarFeedbackTodosHubs_()'), 1); const p = pendHub(A, 'H1'); eq(p.length, 1); eq(p[0][2], 'Carla Dias'); eq(p[0][7], 2); eq(Number(p[0][9]), 70);
});
teste('exceção do Hub 2 não muda o gatilho do Hub 1', () => {
  const A = doisHubs(); cfg(A, 'FEEDBACK_MIN_AUDITORIAS@H2', 2); cfg(A, 'FB_NOTA_CORTE_PCT@H2', 70); A.as('owner@x.com'); eq(A.run('gerarFeedbackTodosHubs_()'), 0); eq(pend(A).length, 0);
  cfg(A, 'FEEDBACK_MIN_AUDITORIAS@H1', 2); cfg(A, 'FB_NOTA_CORTE_PCT@H1', 70); eq(A.run('gerarFeedbackTodosHubs_()'), 1, 'controle: com a exceção do H1 gera');
});
teste('janela do Hub: com FB_JANELA_DIAS@H1 = 10 a auditoria de 12 dias atrás sai da conta; com 30 volta', () => {
  const A = doisHubs(); cfg(A, 'FEEDBACK_MIN_AUDITORIAS@H1', 2); cfg(A, 'FB_NOTA_CORTE_PCT@H1', 70); A.retro(A.ids.a6, 12); cfg(A, 'FB_JANELA_DIAS@H1', 10);
  A.as('owner@x.com'); eq(A.run('gerarFeedbackTodosHubs_()'), 0, 'janela curta: só 1 auditoria');
  cfg(A, 'FB_JANELA_DIAS@H1', 30); eq(A.run('gerarFeedbackTodosHubs_()'), 1);
});
teste('mínimo global vale para o Hub sem exceção (FEEDBACK_MIN_AUDITORIAS = 2 global, corte 70 do Hub)', () => {
  const A = doisHubs(); cfg(A, 'FEEDBACK_MIN_AUDITORIAS', 2); cfg(A, 'FB_NOTA_CORTE_PCT@H1', 70); A.as('owner@x.com'); eq(A.run('gerarFeedbackTodosHubs_()'), 1);
});
teste('prazo da designação usa FB_PRAZO_DIAS do Hub; listarFeedbacks devolve prazoDias, minimo e janela efetivos de cada Hub', () => {
  const A = doisHubs(); cfg(A, 'FB_PRAZO_DIAS@H1', 3); cfg(A, 'FB_JANELA_DIAS@H1', 20); cfg(A, 'FEEDBACK_MIN_AUDITORIAS@H1', 4);
  rec(A, vet(10, { 0: false }), ['Ana Souza']); const l = lista(A, 'sl@x.com'); eq([l.prazoDias, l.minimo, l.janela], [3, 4, 20]);
  const id = l.pendencias.find((p) => p.colaborador === 'Ana Souza').id; A.as('sl@x.com'); const d = A.call('designarFeedback', id, 'aud2@x.com'); eq(d.ok, true);
  eq(d.pendencias.find((p) => p.id === id).prazo, A.dia(3)); eq(String(pend(A).find((p) => p[0] === id)[16]).slice(0, 10), A.dia(3));
  const l2 = lista(A, 'sl2@x.com'); eq([l2.prazoDias, l2.minimo, l2.janela], [7, 3, 30]);
});
teste('sem exceção o prazo continua 7 dias', () => {
  const A = base(); critAna(A); const id = pend(A)[0][0]; A.as('sl@x.com'); eq(A.call('designarFeedback', id, 'aud2@x.com').pendencias[0].prazo, A.dia(7));
});

console.log('C9: data e hora em cada auditoria da pendência');
teste('listarFeedbacks: cada auditoria traz data yyyy-MM-dd e hora HH:mm iguais às do histórico (pendência de crítico)', () => {
  const A = base(); const r = critAna(A); const l = lista(A, 'sl@x.com').pendencias[0]; eq(l.auditorias.length, 1);
  const ts = linhaHist(A, r.id)[1]; eq(l.auditorias[0].data, dia(ts)); eq(l.auditorias[0].hora, hora(ts)); ok(/^\d{2}:\d{2}$/.test(l.auditorias[0].hora));
});
teste('pendências do gatilho: todas as auditorias listadas têm data e hora; meusFeedbacks também', () => {
  const A = cenario(); cfg(A, 'FEEDBACK_MIN_AUDITORIAS', 2); const l = lista(A, 'sl@x.com'); ok(l.pendencias.length > 0, 'sem pendências');
  l.pendencias.forEach((p) => { ok(p.auditorias.length > 0); p.auditorias.forEach((x) => { ok(/^\d{4}-\d{2}-\d{2}$/.test(x.data), 'data ' + x.data); ok(/^\d{2}:\d{2}$/.test(x.hora), 'hora ' + x.hora); }); });
  const id = l.pendencias[0].id; A.as('sl@x.com'); A.call('designarFeedback', id, 'aud2@x.com'); A.as('aud2@x.com');
  const m = A.call('meusFeedbacks').find((x) => x.id === id); ok(m && m.auditorias.length > 0);
  m.auditorias.forEach((x) => { ok(/^\d{4}-\d{2}-\d{2}$/.test(x.data)); ok(/^\d{2}:\d{2}$/.test(x.hora), 'hora ' + x.hora); });
});
teste('a hora mostrada é a do carimbo da auditoria (carimbo às 08:05 sai 08:05)', () => {
  const A = base(); const r = critAna(A); const h = A.hist(); const i = h.d.findIndex((x) => x[0] === r.id);
  h.d[i][1] = new Date(A.hojeStr + 'T08:05:09Z'); A.run('limparCache_()');
  const a = lista(A, 'sl@x.com').pendencias[0].auditorias[0]; eq(a.hora, '08:05'); eq(a.data, A.hojeStr);
});

console.log('C10: cadastro de perguntas sem Feedback_Imediato');
const pergunta = (A, email, desc) => { A.as(email); return A.call('listarCadastro', 'Cad_Processos_Perguntas').find((x) => x.Descricao_Item === desc); };
const celulaImed = (A, desc) => String(A.sheets.Cad_Processos_Perguntas.d.slice(1).find((x) => x[2] === desc)[8] || '');
['sl@x.com', 'owner@x.com'].forEach((email) => {
  teste('o cadastro não envia Feedback_Imediato para ' + email + ' (listarCadastro e bootstrap) e o Sim da planilha fica', () => {
    const A = base(); marcarImed(A, 'Recebimento', 'Recebimento item 5', 'Sim');
    A.as(email); const lst = A.call('listarCadastro', 'Cad_Processos_Perguntas'); ok(lst.length > 0 && lst.every((x) => !('Feedback_Imediato' in x)), 'listarCadastro enviou a coluna');
    const b = A.call('bootstrap', false); ok(b.db.Cad_Processos_Perguntas.every((x) => !('Feedback_Imediato' in x)), 'bootstrap enviou a coluna');
    eq(celulaImed(A, 'Recebimento item 5'), 'Sim');
  });
  teste(email + ' edita a pergunta (sem a coluna) e o Sim da planilha é preservado', () => {
    const A = base(); marcarImed(A, 'Recebimento', 'Recebimento item 5', 'Sim');
    const o = pergunta(A, email, 'Recebimento item 5'); const r = A.call('salvarCadastro', 'Cad_Processos_Perguntas', Object.assign({}, o, { Descricao_EN: 'Item five' }), o);
    eq(r.ok, true, JSON.stringify(r)); eq(celulaImed(A, 'Recebimento item 5'), 'Sim');
    ok((r.linhas || []).every((x) => !('Feedback_Imediato' in x)), 'a resposta trouxe a coluna');
  });
  teste(email + ' não muda o valor enviando Feedback_Imediato forjado (chamada direta)', () => {
    const A = base(); marcarImed(A, 'Recebimento', 'Recebimento item 5', 'Sim');
    const o = pergunta(A, email, 'Recebimento item 5');
    A.call('salvarCadastro', 'Cad_Processos_Perguntas', Object.assign({}, o, { Feedback_Imediato: 'Não' }), o);
    eq(celulaImed(A, 'Recebimento item 5'), 'Sim', 'forjar Não');
    const o2 = pergunta(A, email, 'Recebimento item 6');
    A.call('salvarCadastro', 'Cad_Processos_Perguntas', Object.assign({}, o2, { Feedback_Imediato: 'Sim' }), o2);
    eq(celulaImed(A, 'Recebimento item 6'), '', 'forjar Sim em pergunta sem marcação');
  });
});
teste('mover pergunta marcada não devolve a coluna Feedback_Imediato ao Site Leader e preserva o Sim', () => {
  const A = base(); marcarImed(A, 'Recebimento', 'Recebimento item 5', 'Sim'); const o = pergunta(A, 'sl@x.com', 'Recebimento item 5');
  const r = A.call('moverCadastro', 'Cad_Processos_Perguntas', o._row, o, -1); eq(r.ok, true, JSON.stringify(r)); ok((r.linhas || []).every((x) => !('Feedback_Imediato' in x)), 'mover devolveu a coluna');
  eq(celulaImed(A, 'Recebimento item 5'), 'Sim');
});

console.log('C11: revisão do bloco C (reconciliação do crítico perdido, teto de 365 dias, escrita única)');
/** Audita com gerarFbCritico_ falhando (como uma falha de planilha na hora): a auditoria grava e a falha só vai para o log. */
function critPerdido(A, colab) {
  const orig = A.ctx.gerarFbCritico_;
  A.ctx.gerarFbCritico_ = () => { throw new Error('falha simulada'); };
  try { return critAna(A, colab); } finally { A.ctx.gerarFbCritico_ = orig; }
}
teste('mínimo 1: crítico que não virou pendência na hora entra no gatilho seguinte, uma vez só', () => {
  const A = base(); cfg(A, 'FB_CRIT_INICIO', A.dia(-2));
  const r = critPerdido(A, 'Ana Souza'); eq(pend(A).length, 0, 'a falha simulada não gera');
  gatilho(A); const p = doColab(A, 'Ana Souza'); eq(p.length, 1); eq(p[0][8], r.id); eq(p[0][1], 'CRIT|' + r.id + '|Ana Souza');
  gatilho(A); eq(pend(A).length, 1, 'o segundo gatilho não duplica');
});
teste('reconciliação: o crítico perdido entra na pendência aberta do colaborador', () => {
  const A = base(); cfg(A, 'FB_CRIT_INICIO', A.dia(-2));
  const a = critAna(A, 'Ana Souza'); const b = critPerdido(A, 'Ana Souza'); eq(pend(A).length, 1);
  gatilho(A); const p = doColab(A, 'Ana Souza'); eq(p.length, 1); eq(p[0][8].split('|').sort(), [a.id, b.id].sort()); eq(p[0][7], 2);
});
teste('reconciliação: sem FB_CRIT_INICIO (antes da migração) nada é reconciliado', () => {
  const A = base(); critPerdido(A, 'Ana Souza'); gatilho(A); eq(pend(A).length, 0);
});
teste('reconciliação: com FB_MIN_CRITICOS 2 o gatilho não reconcilia (a contagem do próximo crítico já inclui o perdido)', () => {
  const A = base(); cfg(A, 'FB_CRIT_INICIO', A.dia(-2)); cfg(A, 'FB_MIN_CRITICOS', 2);
  const a = critPerdido(A, 'Ana Souza'); gatilho(A); eq(pend(A).length, 0);
  const b = critAna(A, 'Ana Souza'); const p = pend(A); eq(p.length, 1); eq(p[0][8].split('|').sort(), [a.id, b.id].sort());
});
teste('reconciliação: colaborador inativo não recebe pendência', () => {
  const A = base(); cfg(A, 'FB_CRIT_INICIO', A.dia(-2)); critPerdido(A, 'Ana Souza');
  const s = A.sheets.Cad_Pessoas, cAt = s.d[0].indexOf('Status_Ativo'); ok(cAt > -1, 'coluna Status_Ativo');
  s.d.forEach((l, i) => { if (i > 0 && l[0] === 'Ana Souza') l[cAt] = 'Não'; }); A.run('limparCache_()');
  gatilho(A); eq(doColab(A, 'Ana Souza').length, 0);
});
teste('teto de 365 dias: FB_CRIT_INICIO antigo não faz contar crítico de mais de um ano', () => {
  const A = base(); cfg(A, 'FB_MIN_CRITICOS', 2); cfg(A, 'FB_CRIT_INICIO', A.dia(-400));
  const a = critAna(A, 'Eva Nunes'); A.retro(a.id, 380); critAna(A, 'Eva Nunes'); eq(pend(A).length, 0);
});
teste('mínimo 2 com dois colaboradores na mesma auditoria: cada um conta só os próprios críticos', () => {
  const A = base(); cfg(A, 'FB_MIN_CRITICOS', 2);
  critAna(A, 'Ana Souza');
  audv(A, 'Expedição', vet(10, { 0: false }), { doca: '01', colaboradores: ['Ana Souza', 'Bruno Lima'] });
  eq(doColab(A, 'Ana Souza').length, 1); eq(doColab(A, 'Bruno Lima').length, 0);
});
teste('pendência aberta que recebe o crítico: dia e IDs gravados como texto e Qtd como número', () => {
  const A = base(); critAna(A, 'Ana Souza'); const b = critAna(A, 'Ana Souza');
  const p = doColab(A, 'Ana Souza'); eq(p.length, 1); eq(p[0][7], 2); ok(String(p[0][8]).endsWith('|' + b.id)); eq(typeof p[0][6], 'string');
});

resumo();
