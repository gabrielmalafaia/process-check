/* Lote 17 (v11, bloco G / R10): gatilhos visíveis.
   Fase RED: descreve o comportamento novo; deve falhar até a implementação em src/EmailRelatorio.gs, src/Log.gs e src/Online.gs
   (estadoGatilhos_, ULT_EXEC_REL / ULT_EXEC_NOTURNO / ULT_EXEC_LOG, REL_AGENDA_LIGADA, reinstalarGatilhos, registro de adiamento e bloqueio no log,
   campos gatilhos e gatilhosFalta em listarEmailRel e gatilhosFalta no pulso).
   Formas assumidas (a especificação não fixa todas):
   - estadoGatilhos_() devolve uma lista, nesta ordem: { id: 'rel', funcao: 'enviarRelatoriosAgendados', hora: 22 },
     { id: 'noturno', funcao: 'passoNoturno', hora: 22 }, { id: 'log', funcao: 'arquivarLog', hora: 3 }; cada item tem também
     estado ('ligado' | 'desligado' | 'desconhecido'), qtd (número de gatilhos; 0 quando desconhecido) e ultima ({ em, ok, detalhe } ou null);
   - listarEmailRel e as respostas de emailRelOut_ trazem `gatilhos` (essa lista) e `gatilhosFalta` (booleano) só para Admin global;
   - o pulso traz `gatilhosFalta` (booleano) só para quem tem email_rel e é global;
   - reinstalarGatilhos devolve a resposta de emailRelOut_ mais `criados` (funções criadas), ou { ok: false, msg }. */
// relógio controlado (fuso do script = UTC no simulador); precisa vir antes do simulador, que captura o Date
let AGORA = Date.parse('2026-11-27T22:30:00Z');
const DataReal = Date;
global.Date = class extends DataReal { constructor(...a) { if (a.length) super(...a); else super(AGORA); } static now() { return AGORA; } };
const em = (iso) => { AGORA = Date.parse(iso); };
const { teste, eq, lanca, resumo } = require('./harness');
const { novo } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const FN = { rel: 'enviarRelatoriosAgendados', noturno: 'passoNoturno', log: 'arquivarLog' };
const HORA = { rel: 22, noturno: 22, log: 3 };
const MSG_CONSULTA = 'Não foi possível consultar os gatilhos do Google agora; nada foi alterado. Tente de novo em instantes.';
const FORMATO_EM = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

function amb() { em('2026-11-27T22:30:00Z'); const A = novo(); A.as('owner@x.com'); A.efetivo = 'owner@x.com'; A.triggers = []; return A; }
/** roda como o Apps Script roda o gatilho: sem usuário ativo, dono como usuário efetivo */
const comoGatilho = (A) => { A.email = ''; A.efetivo = 'owner@x.com'; };
const props = (A) => A.ctx.PropertiesService.getScriptProperties();
const ult = (A, chave) => { const v = props(A).getProperty(chave); return v ? JSON.parse(v) : null; };
const logAtiv = (A) => A.call('lerBruto_', 'Log_Atividade');
const logDe = (A, acao) => logAtiv(A).filter((l) => l.Acao === acao);
const gatDe = (A, fn) => A.triggers.filter((t) => t.getHandlerFunction() === fn);
const estado = (A) => A.J(A.run('estadoGatilhos_()'));
const item = (A, id) => estado(A).find((x) => x.id === id);
const instala = (A, id, vezes) => { for (let i = 0; i < (vezes || 1); i++) A.ctx.ScriptApp.newTrigger(FN[id]).timeBased().everyDays(1).atHour(HORA[id]).create(); };
/** a consulta ao ScriptApp falha; devolve a função que restaura */
function consultaFalha(A) { const o = A.ctx.ScriptApp.getProjectTriggers; A.ctx.ScriptApp.getProjectTriggers = () => { throw new Error('Serviço indisponível'); }; return () => { A.ctx.ScriptApp.getProjectTriggers = o; }; }
function criacaoFalha(A, msg) { const o = A.ctx.ScriptApp.newTrigger; A.ctx.ScriptApp.newTrigger = () => { throw new Error(msg); }; return () => { A.ctx.ScriptApp.newTrigger = o; }; }
/** dois Hubs com isolamento ligado: sl2@x.com é Site Leader do H2 (perfil com email_rel, mas não global) */
function doisHubs() {
  const A = amb();
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']); A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  A.ctx.anexar_('Cad_Usuarios', ['sl2@x.com', 'Sandra Dois', 'Site Leader', 'Sim', 'H2']); A.run('limparCache_()');
  return A;
}

console.log('G1: estadoGatilhos_');
teste('estadoGatilhos_ sem gatilhos: três itens desligados, quantidade 0, sem última execução', () => {
  const A = amb();
  eq(estado(A), [
    { id: 'rel', funcao: 'enviarRelatoriosAgendados', hora: 22, estado: 'desligado', qtd: 0, ultima: null },
    { id: 'noturno', funcao: 'passoNoturno', hora: 22, estado: 'desligado', qtd: 0, ultima: null },
    { id: 'log', funcao: 'arquivarLog', hora: 3, estado: 'desligado', qtd: 0, ultima: null }]);
});
teste('estadoGatilhos_ com gatilhos: ligado e quantidade; duplicados aparecem como 2', () => {
  const A = amb(); instala(A, 'rel'); instala(A, 'noturno', 2);
  eq(estado(A).map((x) => [x.id, x.estado, x.qtd]), [['rel', 'ligado', 1], ['noturno', 'ligado', 2], ['log', 'desligado', 0]]);
});
teste('estadoGatilhos_ com a consulta ao ScriptApp falhando: desconhecido nos três, sem lançar erro', () => {
  const A = amb(); instala(A, 'rel'); const volta = consultaFalha(A);
  try { eq(estado(A).map((x) => [x.estado, x.qtd]), [['desconhecido', 0], ['desconhecido', 0], ['desconhecido', 0]]); } finally { volta(); }
});
teste('estadoGatilhos_ devolve a última execução gravada na propriedade de cada rotina', () => {
  const A = amb(); const r = { em: '2026-11-26 22:00:05', ok: false, detalhe: 'falha de teste' };
  props(A).setProperty('ULT_EXEC_REL', JSON.stringify(r));
  eq(item(A, 'rel').ultima, r); eq(item(A, 'noturno').ultima, null); eq(item(A, 'log').ultima, null);
});
teste('estadoGatilhos_ com a propriedade ilegível (JSON inválido) devolve { ilegivel: true } e conta a falha', () => {
  // v11 (revisão do bloco G, item 8): antes devolvia null e a tela mostrava "Sem execução registrada", escondendo o problema
  const A = amb(); props(A).setProperty('ULT_EXEC_LOG', '{quebrado'); eq(item(A, 'log').ultima, { ilegivel: true });
  ok(Number(props(A).getProperty('LOG_FALHAS')) >= 1, 'falha não contada');
});

console.log('G2: última execução gravada ao final de cada rotina');
teste('enviarRelatoriosAgendados grava ULT_EXEC_REL com em, ok e detalhe', () => {
  const A = amb(); comoGatilho(A);
  A.call('enviarRelatoriosAgendados');
  const u = ult(A, 'ULT_EXEC_REL'); ok(u, 'sem ULT_EXEC_REL');
  ok(FORMATO_EM.test(u.em), u.em); eq(u.em, '2026-11-27 22:30:00'); eq(u.ok, true); eq(typeof u.detalhe, 'string');
});
teste('enviarRelatoriosAgendados com falha de envio grava ok:false e a falha vai ao Log_Atividade no Hub global', () => {
  const A = amb(); A.as('owner@x.com'); A.call('salvarEmailRel', { email: 'ana@x.com', freq: 'Diario', idioma: 'pt' }); A.run('limparCache_()');
  A.mailFalhaPara = 'ana@x.com'; comoGatilho(A);
  const r = A.call('enviarRelatoriosAgendados'); A.mailFalhaPara = '';
  eq(r.falhas.length, 1); eq(ult(A, 'ULT_EXEC_REL').ok, false);
  const l = logDe(A, 'Agendamento com falhas'); eq(l.length, 1); eq([l[0].Hub, l[0].Email, l[0].Nome, l[0].Perfil], ['*', 'sistema', 'Sistema', 'Sistema']);
});
teste('enviarRelatoriosAgendados: erro inesperado no envio em lote também grava ok:false e registra no log', () => {
  const A = amb(); comoGatilho(A); A.run("enviarLote_ = function () { throw new Error('quebrou o lote'); }");
  A.call('enviarRelatoriosAgendados');
  eq(ult(A, 'ULT_EXEC_REL').ok, false); ok(/quebrou o lote/.test(ult(A, 'ULT_EXEC_REL').detalhe), ult(A, 'ULT_EXEC_REL').detalhe);
  ok(logDe(A, 'Agendamento com falhas').length >= 1, 'sem registro no log');
});
teste('passoNoturno grava ULT_EXEC_NOTURNO ok:true quando os passos terminam', () => {
  const A = amb(); comoGatilho(A);
  eq(A.call('passoNoturno'), { ok: true });
  const u = ult(A, 'ULT_EXEC_NOTURNO'); ok(u && FORMATO_EM.test(u.em), JSON.stringify(u)); eq(u.ok, true);
});
teste('passoNoturno com um passo falhando grava ok:false e registra no Log_Atividade (Sistema, Hub global)', () => {
  const A = amb(); comoGatilho(A); A.run("reenviarAvisosMetas_ = function () { throw new Error('sem cota'); }");
  eq(A.call('passoNoturno'), { ok: true });
  const u = ult(A, 'ULT_EXEC_NOTURNO'); eq(u.ok, false); ok(/reenvio de avisos de meta/.test(u.detalhe), u.detalhe);
  const l = logDe(A, 'Passo noturno com falhas'); eq(l.length, 1); eq([l[0].Hub, l[0].Email, l[0].Perfil], ['*', 'sistema', 'Sistema']);
});
teste('arquivarLog grava ULT_EXEC_LOG ok:true', () => {
  const A = amb(); comoGatilho(A);
  A.call('arquivarLog');
  const u = ult(A, 'ULT_EXEC_LOG'); ok(u && FORMATO_EM.test(u.em), JSON.stringify(u)); eq(u.ok, true);
});
teste('arquivarLog com erro do arquivo grava ok:false com o erro no detalhe e registra no log', () => {
  const A = amb(); comoGatilho(A); A.run("arquivarLogCore_ = function () { return { movidos: 0, apagadosArquivo: 0, erro: 'Arquivo indisponível: teste' }; }");
  A.call('arquivarLog');
  const u = ult(A, 'ULT_EXEC_LOG'); eq(u.ok, false); ok(/Arquivo indisponível: teste/.test(u.detalhe), u.detalhe);
  const l = logDe(A, 'Falha ao arquivar o log'); eq(l.length, 1); eq(l[0].Hub, '*');
});
teste('arquivarLog que lança erro: grava ok:false, registra e repete o erro para o Apps Script', () => {
  const A = amb(); comoGatilho(A); A.run("arquivarLogCore_ = function () { throw new Error('planilha travada'); }");
  lanca(() => A.call('arquivarLog'), /planilha travada/);
  eq(ult(A, 'ULT_EXEC_LOG').ok, false); ok(logDe(A, 'Falha ao arquivar o log').length === 1, 'sem registro');
});
teste('a gravação da última execução nunca derruba a rotina (propriedade falha) e a falha é contada', () => {
  const A = amb(); comoGatilho(A);
  const orig = A.ctx.PropertiesService.getScriptProperties;
  A.ctx.PropertiesService.getScriptProperties = () => { const p = orig(); return { getProperty: p.getProperty, deleteProperty: p.deleteProperty, setProperty: (k, v) => { if (/^ULT_EXEC_/.test(k)) throw new Error('cota de propriedades'); p.setProperty(k, v); } }; };
  try {
    eq(A.call('passoNoturno'), { ok: true }); ok(A.call('arquivarLog') !== undefined); A.call('enviarRelatoriosAgendados');
  } finally { A.ctx.PropertiesService.getScriptProperties = orig; }
  ok(Number(props(A).getProperty('LOG_FALHAS')) >= 3, 'falhas não contadas: ' + props(A).getProperty('LOG_FALHAS'));
  eq(ult(A, 'ULT_EXEC_NOTURNO'), null);
});

console.log('G2b: adiamentos e bloqueios no Log_Atividade');
teste('gatilho antes das 22h: adiado, registrado no log (Sistema, Hub global) e sem ULT_EXEC', () => {
  const A = amb(); em('2026-11-27T10:00:00Z'); comoGatilho(A);
  eq(A.call('passoNoturno'), { adiado: true }); eq(A.call('enviarRelatoriosAgendados'), { enviados: 0, falhas: [], adiado: true });
  const l = logDe(A, 'Rotina agendada adiada'); eq(l.length, 2);
  eq([l[0].Hub, l[0].Email, l[0].Nome, l[0].Perfil], ['*', 'sistema', 'Sistema', 'Sistema']);
  eq(l.map((x) => x.Alvo).sort(), ['Passo noturno', 'Relatório por e-mail']);
  eq([ult(A, 'ULT_EXEC_REL'), ult(A, 'ULT_EXEC_NOTURNO')], [null, null]);
});
teste('segunda execução dentro de 1 hora: lança Acesso negado. e registra o bloqueio no log', () => {
  const A = amb(); comoGatilho(A);
  eq(A.call('passoNoturno'), { ok: true });
  em('2026-11-27T22:40:00Z');
  lanca(() => A.call('passoNoturno'), /^Acesso negado\.$/);
  const l = logDe(A, 'Rotina agendada bloqueada'); eq(l.length, 1);
  eq([l[0].Hub, l[0].Email, l[0].Perfil, l[0].Alvo], ['*', 'sistema', 'Sistema', 'Passo noturno']);
});
teste('relatório: ULT_AGENDADO continua gravado antes do envio e o bloqueio de 1 hora também é registrado', () => {
  const A = amb(); comoGatilho(A);
  let antes = null; A.run("enviarLote_ = function () { return []; }");
  A.call('enviarRelatoriosAgendados'); antes = props(A).getProperty('ULT_AGENDADO'); eq(antes, String(AGORA));
  lanca(() => A.call('enviarRelatoriosAgendados'), /^Acesso negado\.$/);
  eq(logDe(A, 'Rotina agendada bloqueada').map((x) => x.Alvo), ['Relatório por e-mail']);
});
teste('usuário comum chamando a rotina continua com Acesso negado. e não gera registro de bloqueio', () => {
  const A = amb(); A.as('aud1@x.com');
  lanca(() => A.call('passoNoturno'), /^Acesso negado\.$/); lanca(() => A.call('enviarRelatoriosAgendados'), /^Acesso negado\.$/);
  eq(logDe(A, 'Rotina agendada bloqueada').length, 0);
});

console.log('G3: intenção REL_AGENDA_LIGADA');
teste('alternarAgendamentoRel grava Sim ao ligar e Não ao desligar', () => {
  const A = amb(); eq(props(A).getProperty('REL_AGENDA_LIGADA'), null);
  A.call('alternarAgendamentoRel', true); eq(props(A).getProperty('REL_AGENDA_LIGADA'), 'Sim');
  A.call('alternarAgendamentoRel', false); eq(props(A).getProperty('REL_AGENDA_LIGADA'), 'Não');
});
teste('alternarAgendamentoRel com a consulta falhando não muda a intenção', () => {
  const A = amb(); A.call('alternarAgendamentoRel', false); const volta = consultaFalha(A);
  try { lanca(() => A.call('alternarAgendamentoRel', true), /consultar os gatilhos/); } finally { volta(); }
  eq(props(A).getProperty('REL_AGENDA_LIGADA'), 'Não');
});

console.log('G4: reinstalarGatilhos');
teste('reinstalarGatilhos: acesso negado a quem não tem email_rel e a quem não é Admin global', () => {
  const A = amb(); A.as('aud1@x.com'); lanca(() => A.call('reinstalarGatilhos'), /permissão/);
  const H = doisHubs(); H.as('sl2@x.com'); lanca(() => H.call('reinstalarGatilhos'), /Admin global/);
  eq(H.triggers.length, 0);
});
teste('reinstalarGatilhos com a intenção desligada (ou sem intenção): cria passo noturno e arquivamento, não o relatório', () => {
  const A = amb(); A.call('alternarAgendamentoRel', false); A.triggers = [];
  const r = A.call('reinstalarGatilhos'); eq(r.ok, true);
  eq([gatDe(A, FN.rel).length, gatDe(A, FN.noturno).length, gatDe(A, FN.log).length], [0, 1, 1]);
  eq(r.criados.sort(), ['arquivarLog', 'passoNoturno']);
  const B = amb(); eq(B.call('reinstalarGatilhos').ok, true); eq(gatDe(B, FN.rel).length, 0, 'sem intenção gravada, relatório não é criado');
});
teste('reinstalarGatilhos com a intenção Sim: cria os três, nos horários 22h, 22h e 3h', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim');
  const r = A.call('reinstalarGatilhos'); eq(r.ok, true);
  ['rel', 'noturno', 'log'].forEach((id) => { eq(gatDe(A, FN[id]).length, 1, id); eq(gatDe(A, FN[id])[0].hora, HORA[id], id); });
  eq(r.gatilhos.map((x) => x.estado), ['ligado', 'ligado', 'ligado']);
  eq(r.criados.length, 3);
});
teste('reinstalarGatilhos chamado de novo não duplica nem apaga; duplicados antigos ficam como estão', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'noturno', 2);
  A.call('reinstalarGatilhos'); const r = A.call('reinstalarGatilhos');
  eq(r.criados, []); eq([gatDe(A, FN.rel).length, gatDe(A, FN.noturno).length, gatDe(A, FN.log).length], [1, 2, 1]);
  eq(r.gatilhos.find((x) => x.id === 'noturno').qtd, 2);
});
teste('reinstalarGatilhos cria só o que falta (relatório sumiu, os outros existem)', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'noturno'); instala(A, 'log');
  const r = A.call('reinstalarGatilhos'); eq(r.criados, ['enviarRelatoriosAgendados']); eq(A.triggers.length, 3);
});
teste('reinstalarGatilhos com a consulta falhando (null): não cria nada e devolve mensagem', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); const volta = consultaFalha(A); let r;
  try { r = A.call('reinstalarGatilhos'); } finally { volta(); }
  eq(r.ok, false); eq(r.msg, MSG_CONSULTA); eq(A.triggers.length, 0);
});
teste('reinstalarGatilhos com autorização revogada: mensagem manda o dono rodar agendarPassoNoturno no editor', () => {
  const A = amb(); const volta = criacaoFalha(A, 'Authorization is required to perform that action.'); let r;
  try { r = A.call('reinstalarGatilhos'); } finally { volta(); }
  eq(r.ok, false); ok(/dono da planilha/.test(r.msg) && /editor do Apps Script/.test(r.msg) && /agendarPassoNoturno/.test(r.msg), r.msg);
  eq(A.triggers.length, 0);
});
teste('reinstalarGatilhos registra no log o que criou', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); A.call('reinstalarGatilhos');
  const l = logDe(A, 'Gatilhos reinstalados'); eq(l.length, 1); eq(l[0].Email, 'owner@x.com');
  ok(/enviarRelatoriosAgendados/.test(l[0].Alvo + l[0].Detalhe), JSON.stringify(l[0]));
});
teste('reinstalarGatilhos limpa o selo em cache e a chamada seguinte do pulso já mostra a situação nova', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'noturno');
  eq(A.call('pulso').gatilhosFalta, true); A.call('reinstalarGatilhos'); eq(A.call('pulso').gatilhosFalta, false);
});

console.log('G5: resposta de listarEmailRel e selo do pulso');
teste('listarEmailRel (Admin global) traz a lista de gatilhos e o aviso de gatilho faltando', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'noturno');
  const r = A.call('listarEmailRel'); eq(r.gatilhos.map((x) => [x.id, x.estado]), [['rel', 'desligado'], ['noturno', 'ligado'], ['log', 'desligado']]); eq(r.gatilhosFalta, true);
});
teste('sem intenção Sim não há aviso de gatilho faltando (gatilho do relatório desligado de propósito)', () => {
  const A = amb(); A.call('alternarAgendamentoRel', false);
  eq(A.call('listarEmailRel').gatilhosFalta, false);
  const B = amb(); eq(B.call('listarEmailRel').gatilhosFalta, false, 'sem a propriedade (instalação antiga) também não avisa');
});
teste('intenção Sim com o passo noturno sumido também avisa; consulta desconhecida não avisa', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'rel'); eq(A.call('listarEmailRel').gatilhosFalta, true);
  const volta = consultaFalha(A); let r; try { r = A.call('listarEmailRel'); } finally { volta(); }
  eq(r.gatilhos.map((x) => x.estado), ['desconhecido', 'desconhecido', 'desconhecido']); eq(r.gatilhosFalta, false);
});
teste('as respostas de salvarEmailRel, excluirEmailRel e alternarAgendamentoRel também trazem os gatilhos', () => {
  const A = amb(); eq(A.call('alternarAgendamentoRel', true).gatilhos.length, 3);
  eq(A.call('salvarEmailRel', { email: 'sl@x.com', freq: 'Diario', idioma: 'pt' }).gatilhos.length, 3);
});
teste('Admin de Hub (não global) não recebe gatilhos nem aviso em listarEmailRel', () => {
  const H = doisHubs(); H.as('sl2@x.com'); const r = H.call('listarEmailRel');
  eq(r.ok, true); eq(r.gatilhos, undefined); eq(r.gatilhosFalta, undefined);
});
teste('pulso: gatilhosFalta só para quem tem email_rel e é global', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim');
  eq(A.call('pulso').gatilhosFalta, true);
  A.as('aud1@x.com'); eq(A.call('pulso').gatilhosFalta, undefined);
  const H = doisHubs(); props(H).setProperty('REL_AGENDA_LIGADA', 'Sim'); H.as('sl2@x.com'); eq(H.call('pulso').gatilhosFalta, undefined);
});
teste('pulso: o selo usa cache de 10 minutos (a consulta de gatilhos não se repete a cada pulso)', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'rel'); instala(A, 'noturno');
  eq(A.call('pulso').gatilhosFalta, false);
  A.triggers = []; // sumiram, mas o selo já está em cache
  eq(A.call('pulso').gatilhosFalta, false);
  A.cache.clear(); eq(A.call('pulso').gatilhosFalta, true);
});
teste('pulso: consulta de gatilhos falhando não derruba o pulso e não acende o selo', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); const volta = consultaFalha(A); let r;
  try { r = A.call('pulso'); } finally { volta(); }
  eq(r.ok, true); ok(!r.gatilhosFalta, 'não deve avisar quando não sabe');
});

/* ============================================================
   Correções da revisão do bloco G (itens 1 a 11 e 15)
   ============================================================ */
/** registra em __falhas os rótulos passados a falhaLog_ (a função original continua sendo chamada) */
function espiaFalhaLog(A) { A.run("var __falhas = []; (function () { var o = falhaLog_; falhaLog_ = function (w, e) { __falhas.push(String(w)); return o(w, e); }; })()"); return () => A.J(A.run('__falhas')); }
/** conta chamadas a getProjectTriggers e, em cada uma, se o lock do script estava tomado */
function espiaGatilhos(A) { const o = A.ctx.ScriptApp.getProjectTriggers, reg = { n: 0, lock: [] }; A.ctx.ScriptApp.getProjectTriggers = () => { reg.n++; reg.lock.push(A.run('LOCK_COM_')); return o(); }; return reg; }
/** registra se o lock estava tomado em cada leitura e gravação de uma propriedade */
function espiaPropriedade(A, chave) {
  const orig = A.ctx.PropertiesService.getScriptProperties, reg = { get: [], set: [] };
  A.ctx.PropertiesService.getScriptProperties = () => { const p = orig(); return { getProperty: (k) => { if (k === chave) reg.get.push(A.run('LOCK_COM_')); return p.getProperty(k); }, setProperty: (k, v) => { if (k === chave) reg.set.push(A.run('LOCK_COM_')); p.setProperty(k, v); }, deleteProperty: p.deleteProperty }; };
  return reg;
}
const linhasPerm = (A) => A.call('lerBruto_', 'Log_Permissoes');

console.log('G6 (item 1): limpeza de rascunhos no arquivamento');
function comLogParaArquivar(A) { A.ctx.anexar_('Log_Atividade', [A.run('agora_()'), 'H', 'x@x.com', 'X', 'P', 'Acao', 'alvo', 'det']); }
const QUEBRA_RASCUNHO = (msg) => "encerrarRascunhosNoturno_ = function () {}; (function () { var o = lerBruto_; lerBruto_ = function (n) { if (n === 'Auditorias_Rascunho') throw new Error(" + msg + "); return o.apply(this, arguments); }; })()";
teste('arquivarLog: falha na limpeza de rascunhos vencidos é registrada e preenche rel.erro (ULT_EXEC_LOG ok:false)', () => {
  const A = amb(); comoGatilho(A); comLogParaArquivar(A); const falhas = espiaFalhaLog(A);
  A.run(QUEBRA_RASCUNHO("'rascunho quebrou'"));
  const rel = A.call('arquivarLog');
  eq(rel.erro, 'Falha ao limpar rascunhos: rascunho quebrou');
  ok(falhas().indexOf('limpeza de rascunhos vencidos') > -1, JSON.stringify(falhas()));
  const u = ult(A, 'ULT_EXEC_LOG'); eq(u.ok, false); ok(/Falha ao limpar rascunhos: rascunho quebrou/.test(u.detalhe), u.detalhe);
  eq(logDe(A, 'Falha ao arquivar o log').length, 1);
});
teste('arquivarLog: a mensagem da falha de rascunhos é cortada em 160 caracteres', () => {
  const A = amb(); comoGatilho(A); comLogParaArquivar(A);
  A.run(QUEBRA_RASCUNHO("'x'.repeat(400)"));
  eq(A.call('arquivarLog').erro, 'Falha ao limpar rascunhos: ' + 'x'.repeat(160));
});
teste('arquivarLog: falha do arquivo antigo é contada mesmo quando rel.erro já está preenchido (e o erro dos rascunhos é mantido)', () => {
  const A = amb(); comoGatilho(A); comLogParaArquivar(A); const falhas = espiaFalhaLog(A);
  A.run(QUEBRA_RASCUNHO("'rascunho quebrou'")); A.run("arquivoLog_ = function () { throw new Error('arquivo fora'); }");
  const rel = A.call('arquivarLog');
  eq(rel.erro, 'Falha ao limpar rascunhos: rascunho quebrou');
  ok(falhas().some((x) => /arquivo antigo/.test(x)), 'falha do arquivo antigo não contada: ' + JSON.stringify(falhas()));
});
teste('arquivarLog: falha só do arquivo antigo continua preenchendo rel.erro e agora também é contada', () => {
  const A = amb(); comoGatilho(A); comLogParaArquivar(A); const falhas = espiaFalhaLog(A);
  A.run("encerrarRascunhosNoturno_ = function () {}; arquivoLog_ = function () { throw new Error('arquivo fora'); }");
  eq(A.call('arquivarLog').erro, 'Não foi possível limpar o arquivo antigo: arquivo fora');
  ok(falhas().some((x) => /arquivo antigo/.test(x)), JSON.stringify(falhas()));
});

console.log('G6 (item 2): erro inesperado no portão ou na leitura de destinatários');
teste('enviarRelatoriosAgendados: linhasEmailRel_ lançando erro grava ULT_EXEC_REL ok:false, registra e relança', () => {
  const A = amb(); comoGatilho(A); props(A).setProperty('ULT_EXEC_REL', JSON.stringify({ em: '2026-11-26 22:00:00', ok: true, detalhe: 'ontem' }));
  const falhas = espiaFalhaLog(A); A.run("linhasEmailRel_ = function () { throw new Error('planilha fora'); }");
  lanca(() => A.call('enviarRelatoriosAgendados'), /planilha fora/);
  const u = ult(A, 'ULT_EXEC_REL'); eq(u.ok, false); ok(/^Erro: planilha fora/.test(u.detalhe), u.detalhe); eq(u.em, '2026-11-27 22:30:00');
  ok(falhas().length >= 1, 'sem falhaLog_'); eq(logDe(A, 'Rotina agendada com erro').map((x) => [x.Alvo, x.Hub, x.Email]), [['Relatório por e-mail', '*', 'sistema']]);
});
teste('passoNoturno: erro inesperado no portão grava ULT_EXEC_NOTURNO ok:false, registra e relança', () => {
  const A = amb(); comoGatilho(A); const falhas = espiaFalhaLog(A); A.run("portaoAgendado_ = function () { throw new Error('portão quebrou'); }");
  lanca(() => A.call('passoNoturno'), /portão quebrou/);
  const u = ult(A, 'ULT_EXEC_NOTURNO'); eq(u.ok, false); ok(/^Erro: portão quebrou/.test(u.detalhe), u.detalhe);
  ok(falhas().length >= 1, 'sem falhaLog_'); eq(logDe(A, 'Rotina agendada com erro').map((x) => x.Alvo), ['Passo noturno']);
});
teste('lock indisponível no portão (Sistema ocupado): a tela não fica com o sucesso de ontem', () => {
  const A = amb(); comoGatilho(A); props(A).setProperty('ULT_EXEC_NOTURNO', JSON.stringify({ em: '2026-11-26 22:00:00', ok: true, detalhe: 'Concluído' }));
  const orig = A.ctx.LockService.getScriptLock; A.ctx.LockService.getScriptLock = () => ({ waitLock() { throw new Error('timeout'); }, releaseLock() {} });
  try { lanca(() => A.call('passoNoturno'), /Sistema ocupado/); } finally { A.ctx.LockService.getScriptLock = orig; }
  eq(ult(A, 'ULT_EXEC_NOTURNO').ok, false);
});
teste('Acesso negado. de usuário com outra identidade continua sem log e sem ULT_EXEC', () => {
  const A = amb(); A.as('aud1@x.com');
  lanca(() => A.call('passoNoturno'), /^Acesso negado\.$/); lanca(() => A.call('enviarRelatoriosAgendados'), /^Acesso negado\.$/);
  eq([ult(A, 'ULT_EXEC_REL'), ult(A, 'ULT_EXEC_NOTURNO')], [null, null]);
  eq([logDe(A, 'Rotina agendada com erro').length, logDe(A, 'Rotina agendada bloqueada').length], [0, 0]);
});
teste('bloqueio de 1 hora (Acesso negado. legítimo) não grava ULT_EXEC nem o evento de erro', () => {
  const A = amb(); comoGatilho(A); A.call('passoNoturno'); const antes = ult(A, 'ULT_EXEC_NOTURNO');
  em('2026-11-27T22:40:00Z'); lanca(() => A.call('passoNoturno'), /^Acesso negado\.$/);
  eq(ult(A, 'ULT_EXEC_NOTURNO'), antes); eq(logDe(A, 'Rotina agendada com erro').length, 0);
});

console.log('G6 (item 3): ramo de compatibilidade (sem gatilho do passo noturno) no relatório');
teste('enviarRelatoriosAgendados sem gatilho passoNoturno: passos com falha geram o mesmo fechamento (log e ULT_EXEC_NOTURNO)', () => {
  const A = amb(); comoGatilho(A); A.run("passoNoturnoCore_ = function () { return ['passo X', 'passo Y']; }");
  A.call('enviarRelatoriosAgendados');
  const u = ult(A, 'ULT_EXEC_NOTURNO'); eq(u.ok, false); eq(u.detalhe, 'Falhas: passo X; passo Y');
  const l = logDe(A, 'Passo noturno com falhas'); eq(l.length, 1); eq([l[0].Alvo, l[0].Hub], ['2 passo(s)', '*']);
  eq(ult(A, 'ULT_EXEC_REL').ok, true);
});
teste('enviarRelatoriosAgendados sem gatilho passoNoturno e sem falhas: ULT_EXEC_NOTURNO Concluído', () => {
  const A = amb(); comoGatilho(A); A.run("passoNoturnoCore_ = function () { return []; }");
  A.call('enviarRelatoriosAgendados'); const u = ult(A, 'ULT_EXEC_NOTURNO'); eq([u.ok, u.detalhe], [true, 'Concluído']);
  eq(logDe(A, 'Passo noturno com falhas').length, 0);
});
teste('enviarRelatoriosAgendados: passoNoturnoCore_ lançando erro não impede o ULT_EXEC_REL e é contado', () => {
  const A = amb(); comoGatilho(A); const falhas = espiaFalhaLog(A); A.run("passoNoturnoCore_ = function () { throw new Error('núcleo quebrou'); }");
  const r = A.call('enviarRelatoriosAgendados'); eq(r.enviados, 0);
  eq(ult(A, 'ULT_EXEC_REL').ok, true); ok(falhas().some((x) => /passo noturno/i.test(x)), JSON.stringify(falhas()));
  const n = ult(A, 'ULT_EXEC_NOTURNO'); eq(n.ok, false); ok(/núcleo quebrou/.test(n.detalhe), n.detalhe);
});
teste('enviarRelatoriosAgendados com o gatilho do passo noturno presente não roda o núcleo; consulta desconhecida também não', () => {
  const A = amb(); comoGatilho(A); instala(A, 'noturno'); A.run("var __n = 0; passoNoturnoCore_ = function () { __n++; return []; }");
  A.call('enviarRelatoriosAgendados'); eq(A.run('__n'), 0);
  const B = amb(); comoGatilho(B); B.run("var __n = 0; passoNoturnoCore_ = function () { __n++; return []; }"); const volta = consultaFalha(B);
  try { B.call('enviarRelatoriosAgendados'); } finally { volta(); } eq(B.run('__n'), 0);
});

console.log('G6 (item 4): logSistema_ só no Log_Atividade');
teste('logSistema_ não grava em Log_Permissoes e grava uma linha de Sistema no Log_Atividade (Hub global)', () => {
  const A = amb(); const p0 = linhasPerm(A).length, a0 = logAtiv(A).length;
  A.run("logSistema_('Teste de sistema', 'alvo', 'detalhe')");
  eq(linhasPerm(A).length, p0, 'Log_Permissoes não pode receber linha de Sistema');
  const l = logAtiv(A); eq(l.length, a0 + 1); eq([l[l.length - 1].Hub, l[l.length - 1].Email, l[l.length - 1].Acao], ['*', 'sistema', 'Teste de sistema']);
});
teste('adiamento, bloqueio e falhas das rotinas não deixam linha de Sistema em Log_Permissoes', () => {
  const A = amb(); em('2026-11-27T10:00:00Z'); comoGatilho(A); A.call('passoNoturno');
  em('2026-11-27T22:30:00Z'); A.call('passoNoturno'); em('2026-11-27T22:40:00Z'); lanca(() => A.call('passoNoturno'), /Acesso negado/);
  eq(linhasPerm(A).filter((l) => /Sistema/.test(Object.values(l).join(' '))).length, 0);
});

console.log('G6 (item 5): no máximo uma linha por hora por rotina e evento');
teste('cinco chamadas adiadas seguidas geram uma única linha; uma hora depois, outra', () => {
  const A = amb(); em('2026-11-27T10:00:00Z'); comoGatilho(A);
  for (let i = 0; i < 5; i++) eq(A.call('passoNoturno'), { adiado: true });
  eq(logDe(A, 'Rotina agendada adiada').length, 1);
  em('2026-11-27T10:59:00Z'); A.call('passoNoturno'); eq(logDe(A, 'Rotina agendada adiada').length, 1, 'ainda dentro da hora');
  em('2026-11-27T11:01:00Z'); A.call('passoNoturno'); eq(logDe(A, 'Rotina agendada adiada').length, 2);
});
teste('o limite é por rotina: relatório e passo noturno adiados geram uma linha cada', () => {
  const A = amb(); em('2026-11-27T10:00:00Z'); comoGatilho(A);
  for (let i = 0; i < 3; i++) { A.call('passoNoturno'); A.call('enviarRelatoriosAgendados'); }
  eq(logDe(A, 'Rotina agendada adiada').map((x) => x.Alvo).sort(), ['Passo noturno', 'Relatório por e-mail']);
});
teste('cinco bloqueios seguidos geram uma única linha e todos continuam lançando Acesso negado.', () => {
  const A = amb(); comoGatilho(A); A.call('passoNoturno'); em('2026-11-27T22:40:00Z');
  for (let i = 0; i < 5; i++) lanca(() => A.call('passoNoturno'), /^Acesso negado\.$/);
  eq(logDe(A, 'Rotina agendada bloqueada').length, 1);
});
teste('cache indisponível: registra a falha, não grava o evento e a rotina segue', () => {
  const A = amb(); em('2026-11-27T10:00:00Z'); comoGatilho(A); const falhas = espiaFalhaLog(A);
  const orig = A.ctx.CacheService.getScriptCache; A.ctx.CacheService.getScriptCache = () => ({ get() { throw new Error('cache fora'); }, put() { throw new Error('cache fora'); }, remove() {} });
  try { eq(A.call('passoNoturno'), { adiado: true }); } finally { A.ctx.CacheService.getScriptCache = orig; }
  eq(logDe(A, 'Rotina agendada adiada').length, 0); ok(falhas().length >= 1, 'falha do cache não contada');
});

console.log('G6 (item 6): o limite de 1 hora é lido e gravado sob o lock do script');
teste('portaoAgendado_ lê e grava a propriedade da última execução com o lock tomado', () => {
  const A = amb(); comoGatilho(A); const reg = espiaPropriedade(A, 'ULT_NOTURNO');
  A.call('passoNoturno');
  ok(reg.get.length >= 1 && reg.get.every((x) => x === true), 'leitura fora do lock: ' + JSON.stringify(reg.get));
  ok(reg.set.length === 1 && reg.set[0] === true, 'gravação fora do lock: ' + JSON.stringify(reg.set));
});
teste('duas chamadas seguidas: a segunda vê a gravação da primeira e é bloqueada (comportamento mantido)', () => {
  const A = amb(); comoGatilho(A); A.call('enviarRelatoriosAgendados'); lanca(() => A.call('enviarRelatoriosAgendados'), /^Acesso negado\.$/);
});

console.log('G6 (item 7): alternarAgendamentoRel quando a intenção não é gravada');
function propriedadeFalha(A, chave) { const o = A.ctx.PropertiesService.getScriptProperties; A.ctx.PropertiesService.getScriptProperties = () => { const p = o(); return { getProperty: p.getProperty, deleteProperty: p.deleteProperty, setProperty: (k, v) => { if (k === chave) throw new Error('cota de propriedades'); p.setProperty(k, v); } }; }; return () => { A.ctx.PropertiesService.getScriptProperties = o; }; }
teste('alternarAgendamentoRel: se REL_AGENDA_LIGADA não grava, registra a falha e devolve a resposta normal com aviso em msg', () => {
  const A = amb(); const falhas = espiaFalhaLog(A); const volta = propriedadeFalha(A, 'REL_AGENDA_LIGADA'); let r;
  try { r = A.call('alternarAgendamentoRel', true); } finally { volta(); }
  eq(r.ok, true); eq(r.agendado, true); eq(r.gatilhos.length, 3); ok(/intenção não foi gravada/.test(r.msg), String(r.msg));
  eq([gatDe(A, FN.rel).length, gatDe(A, FN.noturno).length], [1, 1]);
  ok(falhas().some((x) => /intenção/.test(x)), JSON.stringify(falhas()));
});
teste('alternarAgendamentoRel gravando normalmente não traz msg', () => { const A = amb(); eq(A.call('alternarAgendamentoRel', true).msg, undefined); });
teste('alternarAgendamentoRel: falha do log depois da mudança não vira erro (regSeguro_)', () => {
  const A = amb(); A.run("registrar_ = function () { throw new Error('log fora'); }");
  const r = A.call('alternarAgendamentoRel', true); eq(r.ok, true); eq(r.agendado, true); eq(props(A).getProperty('REL_AGENDA_LIGADA'), 'Sim');
  ok(Number(props(A).getProperty('LOG_FALHAS')) >= 1, 'falha do log não contada');
});

console.log('G6 (item 9): emailRelOut_ com a consulta de estado falhando');
teste('listarEmailRel carrega com gatilhos = [] e gatilhosErro = true quando estadoGatilhos_ lança', () => {
  const A = amb(); const falhas = espiaFalhaLog(A); A.run("estadoGatilhos_ = function () { throw new Error('estado quebrou'); }");
  const r = A.call('listarEmailRel'); eq(r.ok, true); eq(r.gatilhos, []); eq(r.gatilhosErro, true); eq(r.gatilhosFalta, undefined);
  ok(Array.isArray(r.linhas) && Array.isArray(r.candidatos), 'a tela deveria carregar'); ok(falhas().some((x) => /gatilhos/.test(x)), JSON.stringify(falhas()));
});
teste('sem falha, gatilhosErro não vem na resposta', () => { const A = amb(); eq(A.call('listarEmailRel').gatilhosErro, undefined); });

console.log('G6 (item 10): desempenho, uma consulta e fora do lock');
teste('estadoGatilhos_ faz uma única consulta a getProjectTriggers', () => { const A = amb(); instala(A, 'rel'); const g = espiaGatilhos(A); estado(A); eq(g.n, 1); });
teste('consulta falhando: desconhecido nos três com uma única tentativa', () => {
  const A = amb(); let n = 0; A.ctx.ScriptApp.getProjectTriggers = () => { n++; throw new Error('Serviço indisponível'); };
  eq(estado(A).map((x) => x.estado), ['desconhecido', 'desconhecido', 'desconhecido']); eq(n, 1);
});
teste('listarEmailRel (Admin global) consulta os gatilhos uma única vez e deriva agendado do estado', () => {
  const A = amb(); instala(A, 'rel'); instala(A, 'noturno'); const g = espiaGatilhos(A);
  const r = A.call('listarEmailRel'); eq(g.n, 1); eq(r.agendado, true);
  const B = amb(); eq(B.call('listarEmailRel').agendado, false);
});
teste('listarEmailRel de Admin de Hub (sem seção de gatilhos) ainda informa agendado', () => {
  const H = doisHubs(); instala(H, 'rel'); H.as('sl2@x.com'); eq(H.call('listarEmailRel').agendado, true);
});
teste('o selo do menu (pulso) não lê ULT_EXEC_*', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); props(A).setProperty('ULT_EXEC_REL', '{"em":"x","ok":true,"detalhe":""}');
  const lidas = []; const o = A.ctx.PropertiesService.getScriptProperties; A.ctx.PropertiesService.getScriptProperties = () => { const p = o(); return { getProperty: (k) => { lidas.push(k); return p.getProperty(k); }, setProperty: p.setProperty, deleteProperty: p.deleteProperty }; };
  try { eq(A.call('pulso').gatilhosFalta, true); } finally { A.ctx.PropertiesService.getScriptProperties = o; }
  eq(lidas.filter((k) => /^ULT_EXEC_/.test(k)), []);
});
function espiaCachePut(A) { const o = A.ctx.CacheService.getScriptCache, reg = []; A.ctx.CacheService.getScriptCache = () => { const c = o(); return { get: c.get, remove: c.remove, removeAll: c.removeAll, getAll: c.getAll, put: (k, v, t) => { reg.push([k, v, t]); return c.put(k, v, t); } }; }; return reg; }
teste('selo com estado desconhecido fica em cache por 60 s; com estado conhecido, 10 min', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); const puts = espiaCachePut(A); const volta = consultaFalha(A);
  try { A.call('pulso'); } finally { volta(); }
  eq(puts.filter((p) => p[0] === 'gat:falta').map((p) => p[2]), [60]);
  const B = amb(); const pb = espiaCachePut(B); B.call('pulso'); eq(pb.filter((p) => p[0] === 'gat:falta').map((p) => p[2]), [600]);
});
teste('salvarEmailRel e excluirEmailRel montam a resposta (e consultam os gatilhos) fora do lock', () => {
  const A = amb(); const g = espiaGatilhos(A);
  A.call('salvarEmailRel', { email: 'sl@x.com', freq: 'Diario', idioma: 'pt' }); ok(g.n >= 1 && g.lock.every((x) => x === false), 'salvar dentro do lock: ' + JSON.stringify(g.lock));
  const B = amb(); B.call('salvarEmailRel', { email: 'sl@x.com', freq: 'Diario', idioma: 'pt' }); const h = espiaGatilhos(B);
  const r = B.call('excluirEmailRel', 'sl@x.com'); ok(h.n >= 1 && h.lock.every((x) => x === false), 'excluir dentro do lock: ' + JSON.stringify(h.lock)); eq(r.ok, true); eq(r.linhas.length, 0);
});
teste('salvarEmailRel e excluirEmailRel mantêm as mensagens de recusa', () => {
  const A = amb();
  eq(A.call('salvarEmailRel', { email: 'nao@x.com', freq: 'Diario', idioma: 'pt' }), { ok: false, msg: 'Usuário não cadastrado ou inativo.' });
  eq(A.call('excluirEmailRel', 'nao@x.com'), { ok: false, msg: 'Destinatário não encontrado. Clique em Atualizar.' });
});

console.log('G6 (item 11): horas nomeadas');
teste('GATILHOS_ROTINAS usa HORA_ENVIO_REL e HORA_ARQUIVO_LOG; agendarArquivoLog usa a mesma constante', () => {
  const A = amb(); eq(A.run('HORA_ARQUIVO_LOG'), 3); eq(A.run('HORA_ENVIO_REL'), 22);
  eq(A.J(A.run('GATILHOS_ROTINAS')).map((r) => r.hora), [22, 22, 3]);
  A.run('agendarArquivoLog()'); const t = gatDe(A, 'arquivarLog'); eq(t.length, 1); eq(t[0].hora, A.run('HORA_ARQUIVO_LOG'));
});

console.log('G6 (item 15): lacunas de teste');
teste('reinstalarGatilhos com falha parcial (criou um, o segundo falhou): registra "Parcial" e devolve a mensagem', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); const o = A.ctx.ScriptApp.newTrigger; let n = 0;
  A.ctx.ScriptApp.newTrigger = (fn) => { if (++n === 2) throw new Error('limite de gatilhos'); return o(fn); };
  let r; try { r = A.call('reinstalarGatilhos'); } finally { A.ctx.ScriptApp.newTrigger = o; }
  eq(r.ok, false); ok(/Não foi possível criar os gatilhos agora/.test(r.msg), r.msg); eq(A.triggers.length, 1);
  const l = logDe(A, 'Gatilhos reinstalados'); eq(l.length, 1); eq(l[0].Alvo, 'enviarRelatoriosAgendados'); ok(/^Parcial: limite de gatilhos/.test(l[0].Detalhe), l[0].Detalhe);
});
teste('gatilhoFaltando_ não avisa pela falta só do gatilho de arquivamento (comportamento atual)', () => {
  const A = amb(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'rel'); instala(A, 'noturno');
  eq(item(A, 'log').estado, 'desligado'); eq(A.call('listarEmailRel').gatilhosFalta, false); eq(A.call('pulso').gatilhosFalta, false);
});

console.log('G6 (item 16): só Admin e Site Leader ligam/desligam o agendamento e reinstalam gatilhos');
/** perfil personalizado com email_rel (e a tela da Visão Geral), global, sem as funções de agendamento */
function comGestorRel() {
  const A = amb();
  const r = A.call('salvarPerfil', { nome: 'GestorRel', desc: 't', perms: ['email_rel'], telas: ['geral'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true); eq(r.ok, true, JSON.stringify(r));
  A.ctx.anexar_('Cad_Usuarios', ['gest@x.com', 'Gabi Gestora', 'GestorRel', 'Sim']); A.run('limparCache_()');
  return A;
}
teste('perfil personalizado com email_rel: negado em alternarAgendamentoRel e reinstalarGatilhos, mas lista, salva e exclui destinatários', () => {
  const A = comGestorRel(); A.as('gest@x.com');
  lanca(() => A.call('alternarAgendamentoRel', true), /permissão|Acesso negado/); lanca(() => A.call('alternarAgendamentoRel', false), /permissão|Acesso negado/);
  lanca(() => A.call('reinstalarGatilhos'), /permissão|Acesso negado/);
  eq(A.triggers.length, 0); eq(props(A).getProperty('REL_AGENDA_LIGADA'), null);
  const l = A.call('listarEmailRel'); eq(l.ok, true); eq(l.podeAgenda, false);
  eq(A.call('salvarEmailRel', { email: 'sl@x.com', freq: 'Diario', idioma: 'pt' }).ok, true);
  eq(A.call('excluirEmailRel', 'sl@x.com').ok, true);
});
teste('Admin (owner) e Site Leader conseguem ligar, desligar e reinstalar (Hubs desligados) e recebem podeAgenda = true', () => {
  const A = amb(); eq(A.call('listarEmailRel').podeAgenda, true);
  eq(A.call('alternarAgendamentoRel', true).agendado, true); eq(A.call('alternarAgendamentoRel', false).agendado, false); eq(A.call('reinstalarGatilhos').ok, true);
  const S = amb(); S.as('sl@x.com'); eq(S.call('listarEmailRel').podeAgenda, true);
  eq(S.call('alternarAgendamentoRel', true).agendado, true); eq(S.call('reinstalarGatilhos').ok, true);
});
teste('com Hubs ligados o exigirGlobal_ continua valendo: Site Leader de Hub é negado e podeAgenda = false', () => {
  const H = doisHubs(); H.as('sl2@x.com');
  lanca(() => H.call('alternarAgendamentoRel', true), /Admin global/); lanca(() => H.call('reinstalarGatilhos'), /Admin global/);
  eq(H.call('listarEmailRel').podeAgenda, false);
});

console.log('G6 (item 17): diagnostico() mostra as colunas Hub (somente leitura)');
const copiaAbas = (A) => JSON.stringify(Object.keys(A.sheets).map((n) => A.sheets[n].d));
teste('diagnostico: hubColunas traz cada aba de HUB_ABAS com esperada, achada, ok e semHub; cabeçalho deslocado vira ok:false', () => {
  const A = amb(); A.audit('aud1@x.com', 'Recebimento', { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } }); A.audit('aud1@x.com', 'Expedição', { conf: 9, nc: 1, f: { doca: '01', colaboradores: ['Bruno Lima'] } });
  A.as('owner@x.com'); const hab = A.J(A.run('HUB_ABAS'));
  let r = A.call('diagnostico'); ok(Array.isArray(r.hubColunas), 'sem hubColunas');
  eq(r.hubColunas.map((x) => x.aba).sort(), Object.keys(hab).sort());
  r.hubColunas.forEach((x) => { eq(x.esperada, hab[x.aba], x.aba); eq(x.achada, x.esperada, 'cabeçalho Hub na posição esperada em ' + x.aba); eq(x.ok, true, x.aba); });
  const h = A.hist(), linhas = h.d.length - 1; ok(linhas >= 2, 'sem auditorias');
  eq(r.hubColunas.find((x) => x.aba === 'Auditorias_Historico').semHub, linhas, 'Hub desligado: nenhuma linha tem Hub');
  h.d[1][15] = 'H1'; r = A.call('diagnostico'); eq(r.hubColunas.find((x) => x.aba === 'Auditorias_Historico').semHub, linhas - 1);
  // desloca: insere uma coluna antes do Hub (cabeçalho com nome, dados vazios): o Hub passa para a coluna 17
  h.d.forEach((l, i) => l.splice(15, 0, i === 0 ? 'Extra' : ''));
  const antes = copiaAbas(A); r = A.call('diagnostico'); eq(copiaAbas(A), antes, 'diagnostico não pode gravar');
  const x = r.hubColunas.find((y) => y.aba === 'Auditorias_Historico'); eq([x.esperada, x.achada, x.ok], [16, 17, false]); eq(x.semHub, linhas, 'coluna esperada vazia nas linhas com dados');
  eq(r.hubColunas.filter((y) => !y.ok).map((y) => y.aba), ['Auditorias_Historico']);
});
teste('diagnostico: aba sem coluna Hub tem achada 0; continua negado a quem não passa em manutencao_', () => {
  const A = amb(); const h = A.hist(); h.d[0].splice(15, 1);
  eq(A.call('diagnostico').hubColunas.find((y) => y.aba === 'Auditorias_Historico').achada, 0);
  A.as('aud1@x.com'); lanca(() => A.call('diagnostico'), /./);
});

resumo();
