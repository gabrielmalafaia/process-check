/* ============================================================
   v11 (R12): migração migrarV11. Só pelo editor do Apps Script, por Admin, tudo sob trava.
   Ordem: 1) cópia de segurança e conferência do cabeçalho, 2) abas e colunas novas, 3) Feedback_Imediato vira Crítico (uma vez só, com marca),
   4) ver_cronologia no Site Leader, 5) padrões de feedback, 6) Nota_Importantes_Pct dos últimos 30 dias, 7) informa a intenção do relatório agendado
   (não grava), 8) cache, log e relatório.
   Cabeçalho divergente nas abas lidas por posição: nada além das cópias é gravado e o relatório traz {ok:false, divergencias}.
   Idempotente: a segunda execução devolve todas as contagens zeradas. Não cria gatilhos (só informa o estado deles).
   ============================================================ */

/** Prazo entre passos: passado esse tempo, a migração para e reporta o estado parcial (rode de novo para continuar). */
const V11_PRAZO_MS = 5 * 60 * 1000;
/** Abas copiadas por inteiro, como estão, antes de mexer (aba bkp_v11_<aba>_<aaaammdd>). */
const V11_ABAS_BACKUP = ['Cad_Processos_Perguntas', 'Cad_Perfis', 'Configuracoes', 'Metas'];
/** Do histórico a cópia leva só estas colunas (por valores), para não duplicar a aba inteira. */
const V11_HIST_BACKUP_COLS = ['ID_Auditoria', 'Timestamp', 'Nota_Importantes_Pct'];
/** Abas com aba ou colunas novas na v11 (o cabeçalho vem de ABAS). */
const V11_ABAS_ESQUEMA = ['Metas', 'Metas_Ajustes', 'Auditorias_Nao_Finalizadas', 'Auditorias_Historico', 'Cad_Processos_Perguntas'];
/** Abas que os passos 3, 4 e 6 leem ou gravam por posição: o cabeçalho delas também é conferido. */
const V11_ABAS_POSICAO = ['Cad_Processos_Perguntas', 'Cad_Perfis', 'Auditorias_Historico', 'Configuracoes', 'Metas'];
/** Posições (1 = primeira) que a v11 acrescentou em abas antigas: cabeçalho vazio ali não é divergência. */
const V11_COLS_NOVAS = { Metas: [13, 14, 15], Auditorias_Historico: [17] };
/** Abas pequenas: o formato de texto é refeito sempre (o histórico nunca é reformatado). */
const V11_ABAS_PEQUENAS = ['Metas', 'Metas_Ajustes', 'Auditorias_Nao_Finalizadas'];
/** Marca em Configuracoes: a conversão de Feedback_Imediato em Crítico já foi feita (não reconverte o que o usuário tirou depois). */
const V11_CHAVE_CRITICOS = 'V11_CRITICOS_CONVERTIDOS';
/** Padrões gravados em Configuracoes quando a chave não existe. A nota de corte (FB_NOTA_CORTE_PCT) fica de fora: sem valor, ela segue a nota média. */
function v11ListaPadroesFb_() { return [['FEEDBACK_MIN_AUDITORIAS', FB_MIN], ['FB_JANELA_DIAS', FB_JANELA], ['FB_PRAZO_DIAS', FB_PRAZO_DIAS], ['FB_MIN_CRITICOS', FB_MIN_CRITICOS_PADRAO]]; }

/** Nota só dos itens Importantes (não críticos) entre os avaliados (ok true/false); sem Importante avaliado: ''. */
function notaImportantes_(avaliados) {
  const imp = avaliados.filter(function (r) { return !r.critico; });
  return imp.length ? Math.round(imp.filter(function (r) { return r.ok; }).length / imp.length * 1000) / 10 : '';
}

/** Cópia do histórico: só ID, Timestamp e Nota_Importantes_Pct, por valores. O intervalo inteiro vai formatado como texto ANTES dos valores (nada vira fórmula). */
function v11CopiarHistorico_(ss, orig, nome) {
  const n = orig.getLastRow(), col = ABAS.Auditorias_Historico.indexOf('Nota_Importantes_Pct') + 1;
  const ids = orig.getRange(1, 1, n, 2).getValues();
  const notas = orig.getMaxColumns() >= col ? orig.getRange(1, col, n, 1).getValues() : ids.map(function () { return ['']; });
  const v = ids.map(function (l, i) { return [l[0], l[1] instanceof Date ? fmt_(l[1]) : l[1], notas[i][0]]; });
  v[0] = V11_HIST_BACKUP_COLS.slice();
  const c = ss.insertSheet(nome);
  if (c.getMaxRows() < n) c.insertRowsAfter(c.getMaxRows(), n - c.getMaxRows());
  c.getRange(1, 1, n, 3).setNumberFormat('@');
  c.getRange(1, 1, n, 3).setValues(v);
}
/** Passo 1: cópias de segurança. Pula só a aba que já tem cópia do MESMO dia; de outro dia cria uma nova. */
function v11Backups_(ss) {
  const dia = hoje_().replace(/-/g, ''), existentes = {}, criadas = [], puladas = [];
  ss.getSheets().forEach(function (s) { existentes[s.getName()] = 1; });
  V11_ABAS_BACKUP.concat(['Auditorias_Historico']).forEach(function (n) {
    const orig = ss.getSheetByName(n), nome = 'bkp_v11_' + n + '_' + dia;
    if (!orig || orig.getLastRow() < 1) return;
    if (existentes[nome]) { puladas.push(n); return; }
    if (n === 'Auditorias_Historico') v11CopiarHistorico_(ss, orig, nome); else orig.copyTo(ss).setName(nome);
    criadas.push(nome);
  });
  return { criados: criadas.length, abas: criadas, puladas: puladas };
}
/** Confere a linha 1 das abas lidas por posição contra ABAS. Divergência: célula não vazia diferente, ou vazia no meio de colunas antigas. */
function v11Divergencias_(ss) {
  const out = [], vistas = {};
  V11_ABAS_ESQUEMA.concat(V11_ABAS_POSICAO).forEach(function (n) {
    const s = ss.getSheetByName(n);
    if (vistas[n] || !s || s.getLastRow() < 1) return;
    vistas[n] = 1;
    const esp = ABAS[n], novas = V11_COLS_NOVAS[n] || [], larg = Math.min(Math.max(s.getLastColumn(), esp.length), s.getMaxColumns());
    const cab = s.getRange(1, 1, 1, larg).getValues()[0].map(function (x) { return String(x == null ? '' : x).trim(); });
    let ult = -1;
    cab.forEach(function (x, i) { if (x !== '') ult = i; });
    esp.forEach(function (nome, i) {
      const ach = cab[i] === undefined ? '' : cab[i];
      if (ach === nome) return;
      if (ach === '' && ult >= 0 && (i > ult || novas.indexOf(i + 1) > -1)) return; // faltando no fim (o passo 2 completa) ou posição nova
      out.push({ aba: n, coluna: i + 1, esperado: nome, achado: ach });
    });
  });
  return out;
}
/** Posições novas da v11 já dentro da faixa usada, com cabeçalho vazio; "dados" diz se a coluna tem conteúdo (código v11 publicado antes da migração). */
function v11CabecalhosVazios_(s, n) {
  const lc = s.getLastColumn(), lr = s.getLastRow(), out = [];
  (V11_COLS_NOVAS[n] || []).forEach(function (c) {
    if (c > lc || String(s.getRange(1, c).getValue()).trim() !== '') return;
    const dados = lr > 1 && s.getRange(2, c, lr - 1, 1).getValues().some(function (r) { return String(r[0]).trim() !== ''; });
    out.push({ coluna: c, dados: dados });
  });
  return out;
}
/** Passo 2: cria as abas, completa os cabeçalhos pelo esquema existente e escreve o nome das posições novas que estavam vazias. */
function v11Esquema_(ss) {
  const rel = { abasCriadas: 0, colunasAcrescentadas: 0, detalhe: {}, reparadas: [] };
  V11_ABAS_ESQUEMA.forEach(function (n) {
    const ant = ss.getSheetByName(n), tinha = !!ant && ant.getLastRow() > 0, colsAntes = tinha ? ant.getLastColumn() : 0;
    const vazios = tinha ? v11CabecalhosVazios_(ant, n) : [];
    const s = garantirAba_(n), add = tinha ? Math.max(0, s.getLastColumn() - colsAntes) : 0, rep = [];
    vazios.forEach(function (v) {
      s.getRange(1, v.coluna).setValue(ABAS[n][v.coluna - 1]).setFontWeight('bold');
      if (v.dados) rep.push({ aba: n, coluna: v.coluna, nome: ABAS[n][v.coluna - 1] });
    });
    if (!tinha) rel.abasCriadas++;
    rel.colunasAcrescentadas += add;
    rel.reparadas = rel.reparadas.concat(rep);
    if (!tinha || add || rep.length) rel.detalhe[n] = tinha ? [add ? add + ' coluna(s)' : '', rep.length ? rep.length + ' reparada(s)' : ''].filter(Boolean).join(', ') : 'criada';
    if (n !== 'Auditorias_Historico' && (V11_ABAS_PEQUENAS.indexOf(n) > -1 || !tinha || add || rep.length)) formatarTexto_(s, n);
  });
  return rel;
}
/** Acrescenta linhas [chave, valor, comoTexto] ao fim de Configuracoes, numa gravação só; comoTexto = a célula do valor fica como texto (data não vira data da planilha). */
function v11AnexarConfig_(linhas) {
  const s = aba_('Configuracoes'), r = s.getLastRow() + 1, fim = r + linhas.length - 1;
  if (fim > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), fim - s.getMaxRows());
  linhas.forEach(function (l, i) { if (l[2]) s.getRange(r + i, 2).setNumberFormat('@'); });
  s.getRange(r, 1, linhas.length, 2).setValues(linhas.map(function (l) { return [l[0], l[1]]; }));
}
/** Feedback_Imediato = Sim passa a Requisito_Critico = Sim, numa gravação só da coluna. Devolve quantas mudaram. */
function v11ConverterCriticos_() {
  const s = aba_('Cad_Processos_Perguntas'), n = s.getLastRow() - 1;
  if (n < 1) return 0;
  const cC = ABAS.Cad_Processos_Perguntas.indexOf('Requisito_Critico') + 1, cI = ABAS.Cad_Processos_Perguntas.indexOf('Feedback_Imediato') + 1;
  const crit = s.getRange(2, cC, n, 1).getValues(), imed = s.getRange(2, cI, n, 1).getValues();
  let mudou = 0;
  const novo = crit.map(function (l, i) {
    if (String(imed[i][0]).trim() !== 'Sim' || String(l[0]).trim() === 'Sim') return l;
    mudou++; return ['Sim'];
  });
  if (mudou) s.getRange(2, cC, n, 1).setValues(novo);
  return mudou;
}
/** Passo 3: converte uma vez só e grava a marca V11_CRITICOS_CONVERTIDOS (data, texto). Com a marca, não roda (conta 0). */
function v11Criticos_() {
  const marcada = lerBruto_('Configuracoes').some(function (r) { return String(r.Parametro || '').trim() === V11_CHAVE_CRITICOS; });
  if (marcada) return 0;
  const mudou = v11ConverterCriticos_();
  v11AnexarConfig_([[V11_CHAVE_CRITICOS, hoje_(), true]]);
  return mudou;
}
/** Passo 4: acrescenta ver_cronologia ao Site Leader gravado, se faltar. */
function v11PerfilSiteLeader_() {
  let n = 0;
  lerBruto_('Cad_Perfis').forEach(function (r) {
    if (String(r.Perfil).trim() !== 'Site Leader') return;
    const p = String(r.Permissoes || '').split(',').filter(Boolean);
    if (p.indexOf('ver_cronologia') > -1) return;
    aba_('Cad_Perfis').getRange(r._row, 3).setNumberFormat('@').setValue(p.concat(['ver_cronologia']).join(','));
    n++;
  });
  return n;
}
/** Passo 5: padrões de feedback e FB_CRIT_INICIO (data de hoje, como texto), só das chaves que faltam, numa gravação só. FB_CRIT_INICIO vazio ou inválido: preenche a mesma linha. */
function v11PadroesFb_() {
  const tem = {};
  lerBruto_('Configuracoes').forEach(function (r) { tem[String(r.Parametro || '').trim()] = r; });
  const linhas = v11ListaPadroesFb_().filter(function (x) { return !tem[x[0]]; }).map(function (x) { return [x[0], x[1], false]; }), padroes = linhas.length;
  const ini = tem.FB_CRIT_INICIO;
  let gravado = 0, invalido = 0;
  if (!ini) { linhas.push(['FB_CRIT_INICIO', hoje_(), true]); gravado = 1; }
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ini.Valor == null ? '' : ini.Valor).trim().slice(0, 10))) {
    aba_('Configuracoes').getRange(ini._row, 2).setNumberFormat('@').setValue(hoje_());
    invalido = 1;
  }
  if (linhas.length) v11AnexarConfig_(linhas);
  return { padroesGravados: padroes, critInicioGravado: gravado, critInicioInvalido: invalido };
}
/** Nota de um JSON antigo: item com imed === true conta como crítico (fica fora da nota dos Importantes). Ilegível: null. */
function v11NotaDoJson_(texto) {
  let det = null;
  try { det = JSON.parse(texto); } catch (e) { det = null; }
  if (!Array.isArray(det)) return null;
  return notaImportantes_(det.filter(function (d) { return d && (d.ok === true || d.ok === false); }).map(function (d) { return d.imed === true ? Object.assign({}, d, { critico: true }) : d; }));
}
/** Passo 6: Nota_Importantes_Pct das auditorias dos últimos FB_JANELA dias, só nas células vazias, numa gravação só da coluna. */
function v11NotasImportantes_() {
  const rel = { calculadas: 0, ilegiveis: 0, semImportante: 0 };
  const s = aba_('Auditorias_Historico'), n = s.getLastRow() - 1, col = ABAS.Auditorias_Historico.indexOf('Nota_Importantes_Pct') + 1;
  if (n < 1 || s.getLastColumn() < col) return rel;
  const lo = addDias_(hoje_(), -(FB_JANELA - 1)) + ' 00:00:00', ts = s.getRange(2, 2, n, 1).getValues().map(function (r) { return tsStr_(r[0]); });
  let a = -1, b = -1;
  for (let i = 0; i < n; i++) if (ts[i] >= lo) { if (a < 0) a = i; b = i; }
  if (a < 0) return rel;
  const span = b - a + 1, r0 = a + 2, notas = s.getRange(r0, col, span, 1).getValues();
  const faltam = [];
  for (let i = 0; i < span; i++) if (ts[a + i] >= lo && String(notas[i][0]).trim() === '') faltam.push(i);
  if (!faltam.length) return rel;
  const js = s.getRange(r0, 12, span, 1).getValues();
  faltam.forEach(function (i) {
    const v = v11NotaDoJson_(js[i][0]);
    if (v === null) rel.ilegiveis++;
    else if (v === '') rel.semImportante++;
    else { notas[i] = [v]; rel.calculadas++; }
  });
  if (rel.calculadas) s.getRange(r0, col, span, 1).setValues(notas);
  return rel;
}
/** Passo 7: só informa (não grava nada): destinatários ativos do relatório e o valor atual de REL_AGENDA_LIGADA (null = nunca gravada). */
function v11AgendaRelatorio_() {
  const p = PropertiesService.getScriptProperties().getProperty('REL_AGENDA_LIGADA');
  const ativos = lerBruto_('Cad_Relatorio_Email').filter(function (r) { return String(r.Email || '').trim() !== '' && String(r.Ativo) !== 'Não'; }).length;
  return { destinatariosAtivos: ativos, agendaPropriedade: p === undefined ? null : p };
}
/** Resumo curto das divergências para o log. */
function v11ResumoDivergencias_(div) {
  return div.length + ' divergência(s): ' + div.slice(0, 8).map(function (d) { return d.aba + ' col ' + d.coluna + ' esperado ' + d.esperado + ' achado "' + d.achado + '"'; }).join('; ');
}
/** Passo 8 (parte de dados): avisos e estado dos gatilhos, só leitura. */
function v11Informes_(rel) {
  // pendência imediata antiga aberta passa a receber também os críticos novos: só aviso
  rel.avisos = { pendenciasImediatasAbertas: lerBruto_('Feedback_Pendencias').filter(function (p) { return String(p.Chave || '').indexOf(FB_IMED) === 0 && String(p.Status) !== 'Concluida'; }).length };
  rel.gatilhos = estadoGatilhos_(true).map(function (g) { return { id: g.id, funcao: g.funcao, estado: g.estado, qtd: g.qtd }; });
}
/** Texto do log final: cópias, esquema, reparos, divergências e aviso de pendências imediatas (cortado em 900). */
function v11DetalheFinal_(rel) {
  const e = rel.esquema, f = rel.feedback, n = rel.notas;
  return ('Cópias ' + rel.backups.criados + ' [' + rel.backups.abas.join(', ') + '] puladas [' + rel.backups.puladas.join(', ') + ']; abas ' + e.abasCriadas + '; colunas ' + e.colunasAcrescentadas +
    ' ' + JSON.stringify(e.detalhe) + '; reparadas ' + JSON.stringify(e.reparadas) + '; críticas ' + rel.criticos.convertidos + '; perfil ' + rel.perfil.siteLeaderAtualizado +
    '; padrões ' + f.padroesGravados + '; início ' + f.critInicioGravado + '/' + f.critInicioInvalido + '; notas ' + n.calculadas + ' (ilegíveis ' + n.ilegiveis + ', sem importante ' + n.semImportante + ')' +
    '; destinatários ativos ' + rel.relatorio.destinatariosAtivos + '; agenda ' + rel.relatorio.agendaPropriedade +
    '; pendências imediatas abertas ' + rel.avisos.pendenciasImediatasAbertas + '; ' + (Date.now() - rel.t0) + ' ms').slice(0, 900);
}
/** Roda os passos em ordem; cada um devolve false para parar. rel.passo = último passo iniciado. */
function v11Executar_(ss, rel, t0, log) {
  const passos = [
    function () {
      rel.backups = v11Backups_(ss);
      const div = v11Divergencias_(ss);
      if (!div.length) return true;
      rel.ok = false; rel.divergencias = div;
      log('Migração v11 interrompida: cabeçalho divergente', v11ResumoDivergencias_(div));
      return false;
    },
    function () { rel.esquema = v11Esquema_(ss); return true; },
    function () { rel.criticos = { convertidos: v11Criticos_() }; return true; },
    function () { rel.perfil = { siteLeaderAtualizado: v11PerfilSiteLeader_() }; return true; },
    function () { rel.feedback = v11PadroesFb_(); return true; },
    function () { rel.notas = v11NotasImportantes_(); return true; },
    function () { rel.relatorio = v11AgendaRelatorio_(); return true; },
    function () { v11Informes_(rel); rel.t0 = t0; log('Migração v11', v11DetalheFinal_(rel)); delete rel.t0; return true; }
  ];
  for (let i = 0; i < passos.length; i++) {
    if (i > 0 && Date.now() - t0 > V11_PRAZO_MS) {
      rel.ok = false; rel.prazoEsgotado = true;
      log('Migração v11 parcial até o passo ' + rel.passo, 'Prazo de ' + Math.round(V11_PRAZO_MS / 60000) + ' min esgotado; rode de novo para continuar');
      return;
    }
    rel.passo = i + 1;
    if (!passos[i]()) return;
  }
}
/** Atualização para a v11 (idempotente). Rode no editor, como Admin. Devolve as contagens por passo; erro no meio: log do passo e relança. */
function migrarV11() {
  const efetivo = soEditor_();
  manutencao_();
  const ss = SpreadsheetApp.getActive(), t0 = Date.now(), rel = { ok: true, passo: 0 };
  const ator = { nome: 'Editor do projeto', email: efetivo, perfil: 'Editor', hub: '*' };
  const log = function (acao, detalhe) { registrar_(ator, acao, 'migrarV11', detalhe, '*'); };
  comLock_(function () {
    try {
      log('Migração v11 iniciada', 'Início ' + agora_());
      v11Executar_(ss, rel, t0, log);
    } catch (e) {
      rel.ok = false; rel.erro = String(e && e.message || e).slice(0, 200);
      try { log('Migração v11 parcial até o passo ' + rel.passo, rel.erro); } catch (e2) { /* o log não pode esconder o erro original, que é relançado abaixo */ }
      throw e;
    } finally {
      rel.ms = Date.now() - t0;
      limparCache_();
    }
  });
  return rel;
}
