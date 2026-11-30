/* Lote 13 (v11, bloco E / R5): janela de horário por processo.
   Valor: HH:MM-HH:MM|dias ISO (1 = segunda ... 7 = domingo). Linhas JANELA_<processo> (global) e JANELA_<processo>@<ID_Hub> (exceção do Hub; LIVRE = sem janela).
   O servidor recusa a auditoria nova e o rascunho novo fora da janela; atualizar rascunho existente é livre. Quem tem auditar_fora_janela passa (com log).
   Fase RED: estes testes descrevem o comportamento novo e devem falhar até a implementação. */
// Relógio fixo: o resultado não pode depender da hora real. Rascunho com janela vence na virada do dia (UTC, fuso do script), então
// os testes que recuam 3 h a partir de agora falhavam entre 00:00 e 03:00 UTC. LOTE13_AGORA (ISO) troca o instante para provar outras horas.
const AGORA_FIXA = Date.parse(process.env.LOTE13_AGORA || '2026-03-04T12:00:00Z');
let TIQUE = 0; // avança 1 ms por leitura: o servidor monta a versão do cache com Date.now() + sorteio (bumpHv_), então relógio parado repete versão e dá cache velho
const DataReal = Date;
const agoraTick = () => AGORA_FIXA + (TIQUE++);
global.Date = class extends DataReal { constructor(...a) { if (a.length) super(...a); else super(agoraTick()); } static now() { return agoraTick(); } };
const { teste, eq, lanca, resumo } = require('./harness');
const { novo, cenario } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const existe = (A, nome) => ok(typeof A.ctx[nome] === 'function', 'função ' + nome + ' inexistente');
/** Negado = lançou erro ou devolveu { ok:false }. Só vale depois de existe(): função ausente não conta como negação. */
const negou = (fn) => { try { const r = fn(); return !!r && r.ok === false; } catch (e) { return true; } };
const copia = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));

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
const logDe = (A, acao) => (A.sheets.Log_Atividade ? A.sheets.Log_Atividade.d.slice(1).filter((l) => String(l[5]) === acao) : []);
const linhasRasc = (A) => (A.sheets.Auditorias_Rascunho ? A.sheets.Auditorias_Rascunho.d.slice(1).filter((r) => r.some((x) => x !== '' && x !== undefined)) : []);
const nHist = (A) => A.hist().d.slice(1).filter((r) => r.some((x) => x !== '' && x !== undefined)).length;

// ---------- relógio ----------
const DIA_MIN = 1440;
const pad2 = (n) => String(n).padStart(2, '0');
const hm = (m) => { const x = ((m % DIA_MIN) + DIA_MIN) % DIA_MIN; return pad2(Math.floor(x / 60)) + ':' + pad2(x % 60); };
const agoraMin = () => { const d = new Date(); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
/** Janela de todos os dias que começa daqui a `de` minutos e dura `dur` minutos (relativa ao agora em UTC; cruza a meia-noite sem problema). */
const jan = (de, dur) => { const n = agoraMin(); return hm(n + de) + '-' + hm(n + de + dur); };
const FECHADA = () => jan(120, 60);   // abre daqui a 2 h: agora está fora
const ABERTA = () => jan(-60, 120);   // abriu há 1 h e fecha daqui a 1 h: agora está dentro
const msgJanela = (txt) => 'Fora da janela de horário deste processo (' + txt.slice(0, 5) + ' às ' + txt.slice(6, 11) + ').';
/** Troca agoraSP_ por um relógio fixo (dia ISO e minuto do dia) durante fn. */
function comRelogio(A, dia, min, fn) {
  const orig = A.ctx.agoraSP_; ok(typeof orig === 'function', 'agoraSP_ inexistente');
  A.ctx.agoraSP_ = () => ({ ymd: '2026-03-02', dia: dia, min: min });
  try { return fn(); } finally { A.ctx.agoraSP_ = orig; }
}

// ---------- auditoria e rascunho ----------
const DOCA = { Recebimento: '36', Expedição: '01' };
function auditar(A, proc, email) {
  const ant = A.email; A.as(email || 'aud1@x.com');
  try {
    return A.call('salvarAuditoria', { processo: proc, doca: DOCA[proc] || '36', colaboradores: ['Ana Souza'], observacoes: '', respostas: A.perg(proc).map((x) => ({ k: x._row, ok: true })) });
  } finally { A.as(ant); }
}
const rascPayload = (proc, chave) => ({ processo: proc || 'Recebimento', chave: chave || '36', estado: { colaboradores: [], lider: '', turno: '', obs: '', resp: {} } });
/** Chama salvarRascunho e devolve a mensagem de recusa (erro lançado, erros.processo, msg ou texto) ou null se gravou. */
function recusaRasc(A, email, proc, chave) {
  const ant = A.email; A.as(email || 'aud1@x.com');
  try {
    const r = A.call('salvarRascunho', rascPayload(proc, chave));
    if (r && typeof r === 'object' && r.ok === false) return String((r.erros && r.erros.processo) || r.msg || 'recusado');
    return null;
  } catch (e) { return String(e && e.message); } finally { A.as(ant); }
}
/** Força o início do rascunho do auditor (coluna 2) para `inicioMs`. */
function ajustaInicio(A, inicioMs, email, proc) {
  const s = A.sheets.Auditorias_Rascunho, l = s.d.slice(1).findIndex((r) => String(r[2]) === (email || 'aud1@x.com') && String(r[3]) === (proc || 'Recebimento')) + 1;
  ok(l > 0, 'rascunho não foi gravado'); s.d[l][1] = new Date(inicioMs).toISOString().slice(0, 19).replace('T', ' '); A.run('limparCache_()');
}
function perfilForaOk(A) {
  A.as('owner@x.com');
  const r = A.call('salvarPerfil', { nome: 'ForaOk', desc: 't', perms: ['auditar', 'auditar_fora_janela'], telas: ['matriz', 'form'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true);
  ok(r.ok === true, 'perfil ForaOk: ' + JSON.stringify(r));
  novoUsuario(A, 'foraok@x.com', 'Fora Ok', 'ForaOk', 'H1');
}
const HORA = 3600000;
/** Unidade de recuo dos rascunhos: 60 min, encolhida logo depois da meia-noite para que o início do rascunho caia sempre no MESMO dia (rascunho com janela vence na virada do dia). */
const U_MIN = Math.max(1, Math.min(60, Math.floor(agoraMin() / 4)));
const U_MS = U_MIN * 60000;

// ======================================================================
console.log('E1: funções puras lerJanela_, agoraSP_ e janelaAberta_');
const ler = (A, t) => { existe(A, 'lerJanela_'); return A.ctx.lerJanela_(t); };
const TODOS_DIAS = [1, 2, 3, 4, 5, 6, 7];
teste('lerJanela_ lê início, fim em minutos e dias; sem |dias vale todos os dias', () => {
  const A = base(); eq(copia(ler(A, '08:00-18:00|1,2,3,4,5')), { ini: 480, fim: 1080, dias: [1, 2, 3, 4, 5] });
  eq(copia(ler(A, '08:00-18:00')), { ini: 480, fim: 1080, dias: TODOS_DIAS });
  eq(copia(ler(A, '00:00-23:59|7')), { ini: 0, fim: 1439, dias: [7] });
});
teste('lerJanela_ aceita espaços nas pontas e dias fora de ordem', () => {
  const A = base(); eq(copia(ler(A, '  08:00-18:00|3,1  ')).dias.slice().sort(), [1, 3]);
});
teste('lerJanela_ devolve null para vazio, null, undefined, LIVRE e espaços', () => {
  const A = base(); ['', '   ', null, undefined, 'LIVRE'].forEach((v) => eq(ler(A, v), null, 'valor ' + String(v)));
});
teste('lerJanela_ devolve null para valores inválidos: 24:00, 12:60, início = fim, dia 0, dia 8, dia repetido, texto, formato quebrado', () => {
  const A = base();
  ['24:00-06:00', '08:00-24:00', '12:60-13:00', '08:00-12:60', '08:00-08:00', '00:00-00:00', '08:00-18:00|0', '08:00-18:00|8', '08:00-18:00|1,1', '08:00-18:00|1,,2', '08:00-18:00|',
    'abc', '8:00-18:00', '08:00 18:00', '08:00-18:00|a', '08:00-18:00|1;2', '-08:00-18:00', '08:00-', '-18:00', 12, {}, []].forEach((v) => eq(ler(A, v), null, 'valor ' + JSON.stringify(v)));
});
teste('janelaAberta_: início inclusivo e fim exclusivo (08:00-18:00)', () => {
  const A = base(); existe(A, 'janelaAberta_'); const j = ler(A, '08:00-18:00'); const ab = (min) => A.ctx.janelaAberta_(j, { ymd: '2026-03-02', dia: 1, min: min });
  eq([ab(479), ab(480), ab(481), ab(1079), ab(1080), ab(1081)], [false, true, true, true, false, false]);
});
teste('janelaAberta_ com j nulo é sempre aberta', () => { const A = base(); existe(A, 'janelaAberta_'); eq(A.ctx.janelaAberta_(null, { ymd: '2026-03-02', dia: 3, min: 0 }), true); });
teste('janelaAberta_ respeita os dias: segunda a sexta fechada no sábado e no domingo', () => {
  const A = base(); existe(A, 'janelaAberta_'); const j = ler(A, '08:00-18:00|1,2,3,4,5');
  eq(TODOS_DIAS.map((d) => A.ctx.janelaAberta_(j, { ymd: '2026-03-02', dia: d, min: 600 })), [true, true, true, true, true, false, false]);
});
teste('janelaAberta_ meia-noite (22:00-06:00|1): abre na segunda 22:00 e vai até terça 05:59; 06:00 de terça já está fechada', () => {
  const A = base(); existe(A, 'janelaAberta_'); const j = ler(A, '22:00-06:00|1'); const ab = (dia, min) => A.ctx.janelaAberta_(j, { ymd: '2026-03-02', dia: dia, min: min });
  eq([ab(1, 21 * 60 + 59), ab(1, 22 * 60), ab(1, 23 * 60 + 59)], [false, true, true]);
  eq([ab(2, 0), ab(2, 5 * 60 + 59), ab(2, 6 * 60), ab(2, 12 * 60)], [true, true, false, false]);
});
teste('janelaAberta_ meia-noite usa o dia em que começa: segunda 03:00 NÃO está aberta (era da noite de domingo, que não está nos dias)', () => {
  const A = base(); existe(A, 'janelaAberta_'); const j = ler(A, '22:00-06:00|1'); eq(A.ctx.janelaAberta_(j, { ymd: '2026-03-02', dia: 1, min: 180 }), false);
});
teste('janelaAberta_ meia-noite na virada de domingo (|7): domingo 23:00 e segunda 02:00 abertos, segunda 23:00 fechado', () => {
  const A = base(); existe(A, 'janelaAberta_'); const j = ler(A, '22:00-06:00|7'); const ab = (dia, min) => A.ctx.janelaAberta_(j, { ymd: '2026-03-02', dia: dia, min: min });
  eq([ab(7, 23 * 60), ab(1, 120), ab(1, 23 * 60)], [true, true, false]);
});
teste('agoraSP_ devolve { ymd, dia (1..7), min } no fuso do script (UTC no simulador)', () => {
  const A = base(); existe(A, 'agoraSP_');
  const r = copia(A.ctx.agoraSP_(new Date('2026-03-02T10:05:30Z'))); eq(r, { ymd: '2026-03-02', dia: 1, min: 605 });
  eq(copia(A.ctx.agoraSP_(new Date('2026-03-08T23:59:59Z'))), { ymd: '2026-03-08', dia: 7, min: 1439 });
  eq(copia(A.ctx.agoraSP_(new Date('2026-03-03T00:00:00Z'))), { ymd: '2026-03-03', dia: 2, min: 0 });
});

// ======================================================================
console.log('E2: janelasHub_ e getJanelas (resolução Hub > global; inválido ignorado; isolamento)');
const jans = (A, email, arg) => { A.as(email); return A.call('getJanelas', arg); };
teste('janelasHub_ devolve o texto efetivo por processo, vazio para sem janela', () => {
  const A = base(); existe(A, 'janelasHub_'); cfg(A, 'JANELA_Recebimento', '08:00-18:00|1,2,3'); A.as('owner@x.com');
  const j = copia(A.run('janelasHub_()')); eq(j.Recebimento, '08:00-18:00|1,2,3'); eq(j.Expedição || '', '');
});
teste('resolução: exceção do Hub > global (H1 com exceção, H2 só global)', () => {
  const A = doisHubs(); existe(A, 'getJanelas'); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); cfg(A, 'JANELA_Recebimento@H1', '09:00-12:00|1,2');
  const h1 = jans(A, 'sl@x.com'), h2 = jans(A, 'sl2@x.com');
  eq(h1.ok, true); eq(h1.efetivo.Recebimento, '09:00-12:00|1,2'); eq(h2.efetivo.Recebimento, '08:00-18:00'); eq([h1.hub, h2.hub], ['H1', 'H2']);
  eq(h1.global.Recebimento, '08:00-18:00'); eq(h1.doHub.Recebimento, '09:00-12:00|1,2'); eq(h2.doHub.Recebimento || '', '');
});
teste('exceção do Hub inválida é ignorada (vale o global); global inválido vale como sem janela', () => {
  const A = doisHubs(); existe(A, 'getJanelas'); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); cfg(A, 'JANELA_Recebimento@H1', '25:00-26:00');
  cfg(A, 'JANELA_Expedição', 'lixo'); cfg(A, 'JANELA_Expedição@H1', '08:00-08:00');
  const e = jans(A, 'sl@x.com').efetivo; eq(e.Recebimento, '08:00-18:00'); eq(e.Expedição || '', '');
});
teste('LIVRE no Hub: o Hub fica sem janela mesmo com janela no global, e o outro Hub continua com ela', () => {
  const A = doisHubs(); existe(A, 'getJanelas'); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); cfg(A, 'JANELA_Recebimento@H1', 'LIVRE');
  eq(jans(A, 'sl@x.com').efetivo.Recebimento || '', ''); eq(jans(A, 'sl2@x.com').efetivo.Recebimento, '08:00-18:00'); eq(jans(A, 'sl@x.com').doHub.Recebimento, 'LIVRE');
});
teste('isolamento: o Hub 2 não vê chave com @ nem a exceção do Hub 1, mesmo pedindo H1 por parâmetro', () => {
  const A = doisHubs(); existe(A, 'getJanelas'); cfg(A, 'JANELA_Recebimento@H1', '09:11-12:34'); cfg(A, 'JANELA_Expedição@H2', '07:00-15:00');
  const r = jans(A, 'sl2@x.com', 'H1'); const txt = JSON.stringify(r);
  eq(r.ok, true); ok(txt.indexOf('@') < 0, 'apareceu chave com @: ' + txt); ok(txt.indexOf('09:11') < 0, 'vazou a janela do H1'); eq(r.doHub.Expedição, '07:00-15:00'); eq(r.hub, 'H2');
});
teste('getJanelas exige config: Auditor é negado; Analista e Site Leader recebem; podeGlobal/podeHub coerentes', () => {
  const A = doisHubs(); existe(A, 'getJanelas'); A.as('aud1@x.com'); lanca(() => A.call('getJanelas'));
  const sl = jans(A, 'sl@x.com'), ana = jans(A, 'ana@x.com'), adm = jans(A, 'owner@x.com');
  eq([sl.podeGlobal, sl.podeHub], [false, true]); eq([ana.podeGlobal, ana.podeHub], [false, false]); eq(adm.podeGlobal, true);
});
teste('com Hubs desligados: hub vazio, podeHub falso, podeGlobal verdadeiro para quem tem config; exceção de Hub na planilha é ignorada', () => {
  const A = base(); existe(A, 'getJanelas'); cfg(A, 'JANELA_Recebimento@H1', '08:00-18:00'); const r = jans(A, 'ana@x.com');
  eq(r.hub, ''); eq([r.podeGlobal, r.podeHub], [true, false]); eq(r.efetivo.Recebimento || '', '');
});
teste('getJanelas só devolve os processos da lista oficial (linha JANELA_ de processo inventado é ignorada)', () => {
  const A = base(); existe(A, 'getJanelas'); cfg(A, 'JANELA_Inventado', '08:00-18:00'); const r = jans(A, 'owner@x.com');
  ok(!('Inventado' in r.global) && !('Inventado' in r.efetivo), 'processo fora da lista apareceu');
});

// ======================================================================
console.log('E3: salvarJanelas (permissões, validação, remoção, LIVRE, log, desfazer)');
const salvar = (A, email, p) => { A.as(email); return A.call('salvarJanelas', p); };
teste('Admin global grava o padrão: linhas JANELA_<processo> na planilha e efetivo atualizado', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas');
  const r = salvar(A, 'owner@x.com', { escopo: 'global', valores: { Recebimento: '08:00-18:00|1,2,3,4,5', Expedição: '06:00-14:00' } }); eq(r.ok, true, JSON.stringify(r));
  eq(cfgDe(A, 'JANELA_Recebimento'), ['08:00-18:00|1,2,3,4,5']); eq(cfgDe(A, 'JANELA_Expedição'), ['06:00-14:00']); eq(jans(A, 'sl2@x.com').efetivo.Recebimento, '08:00-18:00|1,2,3,4,5');
});
teste('global em branco remove a linha (sem janela)', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); cfg(A, 'JANELA_Recebimento', '08:00-18:00');
  const r = salvar(A, 'owner@x.com', { escopo: 'global', valores: { Recebimento: '' } }); eq(r.ok, true, JSON.stringify(r)); eq(cfgDe(A, 'JANELA_Recebimento'), []);
});
teste('global não aceita LIVRE (erro no campo, nada gravado)', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); const antes = JSON.stringify(linhasCfg(A));
  const r = salvar(A, 'owner@x.com', { escopo: 'global', valores: { Recebimento: 'LIVRE' } }); eq(r.ok, false); eq(Object.keys(r.erros || {}), ['Recebimento']); eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('valores inválidos devolvem erros por processo (texto não vazio) e nada é gravado, nem os válidos do mesmo pedido', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); const antes = JSON.stringify(linhasCfg(A));
  const r = salvar(A, 'owner@x.com', { escopo: 'global', valores: { Recebimento: '24:00-06:00', Expedição: '08:00-18:00|1,1', Separação: '08:00-18:00|0', Sorting: '08:00-08:00', Compra: 'abc', Indução: '08:00-18:00' } });
  eq(r.ok, false); eq(Object.keys(r.erros || {}).sort(), ['Compra', 'Expedição', 'Recebimento', 'Separação', 'Sorting']);
  Object.keys(r.erros).forEach((k) => ok(typeof r.erros[k] === 'string' && r.erros[k].length > 0)); eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('valor que não é texto (número, objeto, lista) é erro do campo, sem lançar exceção', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); const r = salvar(A, 'owner@x.com', { escopo: 'global', valores: { Recebimento: 800, Expedição: { a: 1 }, Compra: ['08:00-09:00'] } });
  eq(r.ok, false); eq(Object.keys(r.erros || {}).sort(), ['Compra', 'Expedição', 'Recebimento']);
});
teste('processo desconhecido é ignorado (nada gravado para ele) e os válidos são gravados', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); const r = salvar(A, 'owner@x.com', { escopo: 'global', valores: { Inventado: '08:00-18:00', Recebimento: '08:00-18:00' } });
  eq(r.ok, true, JSON.stringify(r)); eq(cfgDe(A, 'JANELA_Inventado'), []); eq(cfgDe(A, 'JANELA_Recebimento'), ['08:00-18:00']);
});
teste('pedido inválido (sem escopo, escopo estranho, valores nulo ou lista) é recusado sem gravar', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); const antes = JSON.stringify(linhasCfg(A));
  [null, undefined, {}, { escopo: 'todos', valores: { Recebimento: '08:00-18:00' } }, { escopo: 'global' }, { escopo: 'global', valores: null }, { escopo: 'global', valores: ['08:00-18:00'] }, { escopo: 'global', valores: 'x' }]
    .forEach((p) => ok(negou(() => salvar(A, 'owner@x.com', p)), 'deveria recusar ' + JSON.stringify(p)));
  eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('Site Leader grava a exceção do próprio Hub; vale só no H1; Analista (Hubs ligados) é negada no escopo hub', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); const antes = JSON.stringify(linhasCfg(A));
  ok(negou(() => salvar(A, 'ana@x.com', { escopo: 'hub', valores: { Recebimento: '08:00-18:00' } })), 'Analista deveria ser negada'); eq(JSON.stringify(linhasCfg(A)), antes);
  const r = salvar(A, 'sl@x.com', { escopo: 'hub', valores: { Recebimento: '09:00-17:00|1,2,3' } }); eq(r.ok, true, JSON.stringify(r));
  eq(cfgDe(A, 'JANELA_Recebimento@H1'), ['09:00-17:00|1,2,3']); eq(cfgDe(A, 'JANELA_Recebimento'), []); eq(jans(A, 'sl2@x.com').efetivo.Recebimento || '', '');
});
teste('Site Leader e Analista (Hubs ligados) não gravam o padrão global; Auditor é negado nos dois escopos', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); const antes = JSON.stringify(linhasCfg(A)); const v = { Recebimento: '08:00-18:00' };
  ['sl@x.com', 'ana@x.com'].forEach((e) => ok(negou(() => salvar(A, e, { escopo: 'global', valores: v })), e + ' não é Admin global'));
  ['global', 'hub'].forEach((esc) => ok(negou(() => salvar(A, 'aud1@x.com', { escopo: esc, valores: v })), 'Auditor deveria ser negado'));
  eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('Site Leader do H2 não altera o H1: a exceção vai para @H2 (o Hub vem do servidor, não do pedido)', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas');
  const r = salvar(A, 'sl2@x.com', { escopo: 'hub', hub: 'H1', hubId: 'H1', valores: { Recebimento: '10:00-11:00' } }); eq(r.ok, true, JSON.stringify(r));
  eq(cfgDe(A, 'JANELA_Recebimento@H2'), ['10:00-11:00']); eq(cfgDe(A, 'JANELA_Recebimento@H1'), []);
});
teste('chave forjada no valor (Recebimento@H1, JANELA_Recebimento@H1) é processo desconhecido: ignorada', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); salvar(A, 'sl2@x.com', { escopo: 'hub', valores: { 'Recebimento@H1': '10:00-11:00', 'JANELA_Recebimento@H1': '10:00-11:00', Expedição: '07:00-08:00' } });
  eq(cfgDe(A, 'JANELA_Recebimento@H1'), []); eq(cfgDe(A, 'JANELA_Recebimento@H1@H2'), []); eq(cfgDe(A, 'JANELA_Expedição@H2'), ['07:00-08:00']);
});
teste('Hub: em branco remove a exceção (volta ao global); LIVRE grava LIVRE e o Hub fica sem janela', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); cfg(A, 'JANELA_Recebimento@H1', '09:00-12:00');
  eq(salvar(A, 'sl@x.com', { escopo: 'hub', valores: { Recebimento: '' } }).ok, true); eq(cfgDe(A, 'JANELA_Recebimento@H1'), []); eq(jans(A, 'sl@x.com').efetivo.Recebimento, '08:00-18:00');
  eq(salvar(A, 'sl@x.com', { escopo: 'hub', valores: { Recebimento: 'LIVRE' } }).ok, true); eq(cfgDe(A, 'JANELA_Recebimento@H1'), ['LIVRE']); eq(jans(A, 'sl@x.com').efetivo.Recebimento || '', '');
  eq(cfgDe(A, 'JANELA_Recebimento'), ['08:00-18:00'], 'o global não muda');
});
teste('o Hub só mexe nos processos enviados: os outros ficam como estavam', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); cfg(A, 'JANELA_Expedição@H1', '07:00-08:00'); salvar(A, 'sl@x.com', { escopo: 'hub', valores: { Recebimento: '09:00-10:00' } });
  eq(cfgDe(A, 'JANELA_Expedição@H1'), ['07:00-08:00']);
});
teste('com Hubs desligados o Analista grava o padrão e o escopo hub é negado', () => {
  const A = base(); existe(A, 'salvarJanelas'); eq(salvar(A, 'ana@x.com', { escopo: 'global', valores: { Recebimento: '08:00-18:00' } }).ok, true); eq(cfgDe(A, 'JANELA_Recebimento'), ['08:00-18:00']);
  ok(negou(() => salvar(A, 'ana@x.com', { escopo: 'hub', valores: { Recebimento: '08:00-17:00' } })), 'sem Hubs não existe exceção de Hub');
});
teste('o log registra "Janelas de horário salvas" com o usuário e o escopo; recusa não registra', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); salvar(A, 'owner@x.com', { escopo: 'global', valores: { Recebimento: '99:00-10:00' } }); eq(logDe(A, 'Janelas de horário salvas').length, 0);
  salvar(A, 'sl@x.com', { escopo: 'hub', valores: { Recebimento: '09:00-10:00' } }); const l = logDe(A, 'Janelas de horário salvas'); eq(l.length, 1); eq(l[0][2], 'sl@x.com'); eq(l[0][1], 'H1'); eq(l[0][6], 'H1');
  salvar(A, 'owner@x.com', { escopo: 'global', valores: { Recebimento: '08:00-18:00' } }); eq(logDe(A, 'Janelas de horário salvas').length, 2); eq(logDe(A, 'Janelas de horário salvas')[1][6], 'global');
});
teste('falha no meio da gravação desfaz tudo: a aba Configuracoes volta ao que era', () => {
  const A = doisHubs(); existe(A, 'salvarJanelas'); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); A.as('owner@x.com'); const antes = JSON.stringify(A.sheets.Configuracoes.d);
  const S = A.sheets.Configuracoes, oa = S.appendRow, og = S.getRange; let n = 0;
  const marca = () => { n++; if (n === 2) throw new Error('falha simulada'); };
  S.appendRow = (l) => { oa(l); marca(); };
  S.getRange = (...a) => { const R = og(...a), sv = R.setValue, ss = R.setValues; R.setValue = (v) => { sv(v); marca(); return R; }; R.setValues = (v) => { ss(v); marca(); return R; }; return R; };
  let neg; try { neg = negou(() => A.call('salvarJanelas', { escopo: 'global', valores: { Recebimento: '09:00-10:00', Expedição: '09:00-10:00', Compra: '09:00-10:00' } })); } finally { S.appendRow = oa; S.getRange = og; }
  ok(n >= 2, 'deveria fazer ao menos 2 escritas (n = ' + n + ')'); ok(neg, 'deveria falhar com erro'); eq(JSON.stringify(S.d), antes);
});
teste('getJanelas e salvarJanelas existem como funções públicas e getJanelas exige config', () => {
  const A = base(); existe(A, 'getJanelas'); existe(A, 'salvarJanelas'); A.as('aud1@x.com'); lanca(() => A.call('getJanelas'));
});

// ======================================================================
console.log('E4: bootstrap leva janelas (efetivo do Hub) e tz');
teste('bootstrap traz tz (fuso do script) e janelas só dos processos que o usuário pode auditar', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); cfg(A, 'JANELA_Expedição', '07:00-09:00'); A.as('aud1@x.com'); const b = A.call('bootstrap', false);
  eq(b.tz, 'UTC'); ok(b.janelas && typeof b.janelas === 'object', 'bootstrap sem janelas'); eq(b.janelas.Recebimento, '08:00-18:00'); eq(b.janelas.Expedição, '07:00-09:00');
});
teste('bootstrap: perfil que só audita Recebimento não recebe a janela dos outros processos', () => {
  const A = base(); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); cfg(A, 'JANELA_Expedição', '07:00-09:00'); A.as('owner@x.com');
  const r = A.call('salvarPerfil', { nome: 'SoRec', desc: 't', perms: ['auditar'], telas: ['matriz', 'form'], escopo: { modo: 'todos', processos: ['Recebimento'], turnos: [] } }, true); eq(r.ok, true, JSON.stringify(r));
  novoUsuario(A, 'sorec@x.com', 'So Rec', 'SoRec'); A.as('sorec@x.com'); const b = A.call('bootstrap', false);
  eq(b.janelas.Recebimento, '08:00-18:00'); ok(!b.janelas.Expedição, 'vazou a janela de Expedição: ' + JSON.stringify(b.janelas));
});
teste('bootstrap: cada Hub recebe a sua janela e nunca a exceção do outro', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento@H1', '09:00-10:00'); cfg(A, 'JANELA_Recebimento@H2', '13:00-14:00');
  A.as('aud1@x.com'); const h1 = A.call('bootstrap', false); A.as('aud3@x.com'); const h2 = A.call('bootstrap', false);
  eq(h1.janelas.Recebimento, '09:00-10:00'); eq(h2.janelas.Recebimento, '13:00-14:00'); ok(JSON.stringify(h1).indexOf('13:00-14:00') < 0, 'vazou a janela do H2'); ok(JSON.stringify(h2).indexOf('09:00-10:00') < 0, 'vazou a janela do H1');
});
teste('bootstrap sem nenhuma janela: janelas é objeto sem valores (ou só vazios)', () => {
  const A = base(); A.as('aud1@x.com'); const b = A.call('bootstrap', false); ok(b.janelas && typeof b.janelas === 'object'); eq(Object.keys(b.janelas).filter((k) => b.janelas[k] !== ''), []);
});

// ======================================================================
console.log('E5: salvarAuditoria fora da janela');
teste('sem janela configurada: a auditoria grava como sempre', () => {
  const A = doisHubs(); const r = auditar(A, 'Recebimento'); eq(r.ok, true, JSON.stringify(r));
});
teste('dentro da janela: grava', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', ABERTA()); const r = auditar(A, 'Recebimento'); eq(r.ok, true, JSON.stringify(r));
});
teste('fora da janela: recusa com a mensagem exata em erros.processo, nada gravado no histórico', () => {
  const A = doisHubs(); const j = FECHADA(); cfg(A, 'JANELA_Recebimento', j); const n = nHist(A); const r = auditar(A, 'Recebimento');
  eq(r.ok, false); eq(r.erros.processo, msgJanela(j)); eq(nHist(A), n, 'gravou mesmo fora da janela');
});
teste('a janela vale por processo: Recebimento fechada não bloqueia Expedição', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); eq(auditar(A, 'Expedição').ok, true); eq(auditar(A, 'Recebimento').ok, false);
});
teste('exceção do Hub aberta vence o global fechado; global aberto com exceção fechada recusa', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); cfg(A, 'JANELA_Recebimento@H1', ABERTA()); eq(auditar(A, 'Recebimento').ok, true);
  const B = doisHubs(); cfg(B, 'JANELA_Recebimento', ABERTA()); const j = FECHADA(); cfg(B, 'JANELA_Recebimento@H1', j); const r = auditar(B, 'Recebimento'); eq(r.ok, false); eq(r.erros.processo, msgJanela(j));
});
teste('LIVRE no Hub libera mesmo com global fechado', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); cfg(A, 'JANELA_Recebimento@H1', 'LIVRE'); eq(auditar(A, 'Recebimento').ok, true);
});
teste('exceção de outro Hub não vale: janela fechada só em @H2 não bloqueia o H1', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento@H2', FECHADA()); eq(auditar(A, 'Recebimento').ok, true);
});
teste('valor inválido na planilha não bloqueia ninguém (ignorado)', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', '24:00-25:00'); cfg(A, 'JANELA_Expedição', 'lixo'); eq(auditar(A, 'Recebimento').ok, true); eq(auditar(A, 'Expedição').ok, true);
});
teste('relógio fixo: sexta 10:00 aberta, sábado 10:00 fechada (08:00-18:00|1,2,3,4,5)', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', '08:00-18:00|1,2,3,4,5');
  comRelogio(A, 5, 600, () => eq(auditar(A, 'Recebimento').ok, true));
  comRelogio(A, 6, 600, () => { const r = auditar(A, 'Recebimento'); eq(r.ok, false); eq(r.erros.processo, 'Fora da janela de horário deste processo (08:00 às 18:00).'); });
});
teste('relógio fixo: fim exclusivo (18:00 fechada) e início inclusivo (08:00 aberta)', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', '08:00-18:00');
  comRelogio(A, 2, 480, () => eq(auditar(A, 'Recebimento').ok, true)); comRelogio(A, 2, 1080, () => eq(auditar(A, 'Recebimento').ok, false)); comRelogio(A, 2, 479, () => eq(auditar(A, 'Recebimento').ok, false));
});
teste('Admin global (auditar_fora_janela por padrão) grava fora da janela e o log registra "Auditoria fora da janela" com o ID', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); const r = auditar(A, 'Recebimento', 'owner@x.com'); eq(r.ok, true, JSON.stringify(r));
  const l = logDe(A, 'Auditoria fora da janela'); eq(l.length, 1); ok(JSON.stringify(l[0]).indexOf(r.id) >= 0, 'o log não traz o ID da auditoria'); eq(l[0][2], 'owner@x.com');
});
teste('uso dentro da janela não gera registro de "fora da janela"', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', ABERTA()); auditar(A, 'Recebimento', 'owner@x.com'); eq(logDe(A, 'Auditoria fora da janela').length, 0);
});
teste('cada auditoria fora da janela com a permissão gera uma linha de log (sem limite de 10 min)', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); auditar(A, 'Recebimento', 'owner@x.com'); auditar(A, 'Recebimento', 'owner@x.com'); eq(logDe(A, 'Auditoria fora da janela').length, 2);
});
teste('perfil custom com auditar_fora_janela passa; Auditor, Analista e Site Leader (sem a permissão) são recusados', () => {
  const A = doisHubs(); perfilForaOk(A); cfg(A, 'JANELA_Recebimento', FECHADA());
  eq(auditar(A, 'Recebimento', 'foraok@x.com').ok, true);
  ['aud1@x.com', 'ana@x.com', 'sl@x.com'].forEach((e) => { const r = auditar(A, 'Recebimento', e); eq(r.ok, false, e); ok(r.erros && /Fora da janela de horário/.test(r.erros.processo), e); });
});
teste('chamada direta forjada: campos extras no payload (foraJanela, hub, ignorarJanela) não liberam', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); A.as('aud1@x.com'); const n = nHist(A);
  const r = A.call('salvarAuditoria', { processo: 'Recebimento', doca: '36', colaboradores: ['Ana Souza'], observacoes: '', foraJanela: true, ignorarJanela: true, auditar_fora_janela: true, hub: 'H9', janela: 'LIVRE', respostas: A.perg('Recebimento').map((x) => ({ k: x._row, ok: true })) });
  eq(r.ok, false); eq(nHist(A), n);
});
teste('Hub forjado no payload é ignorado: o Hub vem do servidor (janela fechada no H1 recusa mesmo com hub:H2 e LIVRE no H2)', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento@H1', FECHADA()); cfg(A, 'JANELA_Recebimento@H2', 'LIVRE'); A.as('aud1@x.com');
  const r = A.call('salvarAuditoria', { processo: 'Recebimento', doca: '36', colaboradores: ['Ana Souza'], observacoes: '', hub: 'H2', hubId: 'H2', respostas: A.perg('Recebimento').map((x) => ({ k: x._row, ok: true })) }); eq(r.ok, false);
});

// ======================================================================
console.log('E6: log da recusa com limite de 1 vez a cada 10 minutos por usuário e processo');
const ACAO_REC = 'Auditoria recusada fora da janela';
teste('duas recusas seguidas do mesmo usuário e processo geram só 1 linha de log', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); auditar(A, 'Recebimento'); auditar(A, 'Recebimento'); auditar(A, 'Recebimento');
  const l = logDe(A, ACAO_REC); eq(l.length, 1); eq(l[0][2], 'aud1@x.com');
});
teste('outro processo do mesmo usuário gera outra linha; outro usuário no mesmo processo também', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); cfg(A, 'JANELA_Expedição', FECHADA());
  auditar(A, 'Recebimento'); auditar(A, 'Expedição'); eq(logDe(A, ACAO_REC).length, 2);
  auditar(A, 'Recebimento', 'aud2@x.com'); auditar(A, 'Recebimento', 'aud2@x.com'); eq(logDe(A, ACAO_REC).length, 3);
});
teste('o log da recusa traz o nome do processo', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); auditar(A, 'Recebimento'); ok(JSON.stringify(logDe(A, ACAO_REC)[0]).indexOf('Recebimento') >= 0, 'sem o processo no log');
});
teste('a recusa continua valendo mesmo sem novo log (a segunda tentativa também é recusada)', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); eq(auditar(A, 'Recebimento').ok, false); eq(auditar(A, 'Recebimento').ok, false);
});

// ======================================================================
console.log('E7: rascunho novo fora da janela; atualizar rascunho existente; rascunho iniciado dentro da janela');
const MSG_RE = /Fora da janela de horário deste processo \(\d{2}:\d{2} às \d{2}:\d{2}\)\./;
teste('rascunho novo fora da janela sem permissão: recusa com a mensagem e nada gravado', () => {
  const A = doisHubs(); const j = FECHADA(); cfg(A, 'JANELA_Recebimento', j); const n = linhasRasc(A).length; const m = recusaRasc(A);
  ok(m !== null && m.indexOf(msgJanela(j)) >= 0, 'mensagem: ' + m); eq(linhasRasc(A).length, n);
});
teste('rascunho novo dentro da janela ou sem janela grava', () => {
  const A = doisHubs(); eq(recusaRasc(A), null); cfg(A, 'JANELA_Expedição', ABERTA()); eq(recusaRasc(A, 'aud1@x.com', 'Expedição', '01'), null);
});
teste('a janela vale por processo no rascunho: Recebimento fechada não impede rascunho de Expedição', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); eq(recusaRasc(A, 'aud1@x.com', 'Expedição', '01'), null); ok(recusaRasc(A) !== null);
});
teste('atualizar rascunho existente (mesmo processo e chave) passa mesmo fora da janela', () => {
  const A = doisHubs(); eq(recusaRasc(A), null); cfg(A, 'JANELA_Recebimento', FECHADA()); const n = linhasRasc(A).length;
  A.as('aud1@x.com'); const p = rascPayload(); p.estado.obs = 'novo texto'; A.call('salvarRascunho', p); eq(linhasRasc(A).length, n); ok(JSON.stringify(linhasRasc(A)).indexOf('novo texto') >= 0, 'não atualizou');
});
teste('outra chave (outra doca) é rascunho NOVO: recusado fora da janela mesmo havendo rascunho na doca 36', () => {
  const A = doisHubs(); eq(recusaRasc(A), null); cfg(A, 'JANELA_Recebimento', FECHADA()); ok(recusaRasc(A, 'aud1@x.com', 'Recebimento', '01') !== null);
});
teste('rascunho de outro auditor não libera: o rascunho existente é por usuário', () => {
  const A = doisHubs(); eq(recusaRasc(A, 'aud2@x.com'), null); cfg(A, 'JANELA_Recebimento', FECHADA()); ok(recusaRasc(A, 'aud1@x.com') !== null);
});
teste('quem tem auditar_fora_janela cria rascunho novo fora da janela', () => {
  const A = doisHubs(); perfilForaOk(A); cfg(A, 'JANELA_Recebimento', FECHADA()); eq(recusaRasc(A, 'foraok@x.com'), null); eq(recusaRasc(A, 'owner@x.com', 'Recebimento', '01'), null);
});
teste('Analista e Site Leader (sem a permissão) também são recusados no rascunho novo', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); ['ana@x.com', 'sl@x.com'].forEach((e) => ok(recusaRasc(A, e) !== null, e));
});
teste('rascunho iniciado dentro da janela e finalizado fora: a auditoria grava', () => {
  const A = doisHubs(); eq(recusaRasc(A), null); ajustaInicio(A, Date.now() - 3 * U_MS);
  cfg(A, 'JANELA_Recebimento', jan(-4 * U_MIN, 2 * U_MIN)); // janela de 4 a 2 unidades atrás: o início (3 atrás) estava dentro; agora está fechada
  const r = auditar(A, 'Recebimento'); eq(r.ok, true, JSON.stringify(r));
});
teste('rascunho iniciado FORA da janela (antes de abrir) não libera a finalização', () => {
  const A = doisHubs(); eq(recusaRasc(A), null); ajustaInicio(A, Date.now() - 3 * U_MS);
  cfg(A, 'JANELA_Recebimento', jan(-2 * U_MIN, U_MIN)); // janela de 2 a 1 unidade atrás: o início (3 atrás) estava fora
  const r = auditar(A, 'Recebimento'); eq(r.ok, false); ok(MSG_RE.test(r.erros.processo), r.erros.processo);
});
teste('rascunho vencido (mais de 3 dias, RASCUNHO_DIAS) não libera, mesmo que o início estivesse dentro da janela', () => {
  const A = doisHubs(); eq(recusaRasc(A), null); ajustaInicio(A, Date.now() - 4 * 24 * HORA); // 4 dias atrás, mesmo horário de agora
  cfg(A, 'JANELA_Recebimento', FECHADA()); eq(auditar(A, 'Recebimento').ok, false);
  const B = doisHubs(); eq(recusaRasc(B), null); ajustaInicio(B, Date.now() - 4 * 24 * HORA); cfg(B, 'JANELA_Recebimento', ABERTA()); eq(auditar(B, 'Recebimento').ok, true, 'dentro da janela agora, grava');
});
teste('rascunho de outro processo ou de outra doca não libera a finalização', () => {
  const A = doisHubs(); eq(recusaRasc(A, 'aud1@x.com', 'Expedição', '01'), null); eq(recusaRasc(A, 'aud1@x.com', 'Recebimento', '01'), null);
  ajustaInicio(A, Date.now() - HORA, 'aud1@x.com', 'Expedição'); cfg(A, 'JANELA_Recebimento', FECHADA());
  eq(auditar(A, 'Recebimento').ok, false, 'a auditoria é da doca 36: o rascunho da doca 01 não vale');
});
teste('rascunho de outro auditor não libera a finalização', () => {
  const A = doisHubs(); eq(recusaRasc(A, 'aud2@x.com'), null); cfg(A, 'JANELA_Recebimento', FECHADA()); eq(auditar(A, 'Recebimento').ok, false);
});
teste('o rascunho liberado não vale para a auditoria seguinte: depois de finalizada, a próxima fora da janela é recusada', () => {
  const A = doisHubs(); eq(recusaRasc(A), null); ajustaInicio(A, Date.now() - 3 * U_MS); cfg(A, 'JANELA_Recebimento', jan(-4 * U_MIN, 2 * U_MIN));
  eq(auditar(A, 'Recebimento').ok, true); eq(auditar(A, 'Recebimento').ok, false);
});

// ======================================================================
console.log('E8: invariantes e chamadas diretas');
teste('a recusa por janela vem antes de gravar qualquer linha: histórico, detalhes e rascunhos intactos', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', FECHADA()); const n = nHist(A), r0 = linhasRasc(A).length; auditar(A, 'Recebimento'); eq(nHist(A), n); eq(linhasRasc(A).length, r0);
});
teste('a recusa de janela não vaza a janela de outro Hub na mensagem', () => {
  const A = doisHubs(); const j = FECHADA(); cfg(A, 'JANELA_Recebimento@H1', j); cfg(A, 'JANELA_Recebimento@H2', '03:33-04:44'); const r = auditar(A, 'Recebimento');
  eq(r.erros.processo, msgJanela(j)); ok(JSON.stringify(r).indexOf('03:33') < 0);
});
teste('processo inválido na chamada direta continua dando o erro de sempre (sem consultar janela)', () => {
  const A = doisHubs(); A.as('aud1@x.com'); const r = A.call('salvarAuditoria', { processo: 'Inventado', respostas: [] }); eq(r.ok, false); eq(r.erros.processo, 'Selecione o processo.');
});
teste('Auditor negado em salvarJanelas/getJanelas por chamada direta: nada lido nem gravado', () => {
  const A = doisHubs(); existe(A, 'getJanelas'); existe(A, 'salvarJanelas'); cfg(A, 'JANELA_Recebimento@H1', '09:00-10:00'); A.as('aud1@x.com'); lanca(() => A.call('getJanelas')); const antes = JSON.stringify(linhasCfg(A));
  ok(negou(() => A.call('salvarJanelas', { escopo: 'hub', valores: { Recebimento: 'LIVRE' } }))); eq(JSON.stringify(linhasCfg(A)), antes);
});
teste('fuso: com o relógio no dia 7 às 23:59 a janela 22:00-06:00|7 está aberta e às 06:00 de segunda está fechada', () => {
  const A = doisHubs(); cfg(A, 'JANELA_Recebimento', '22:00-06:00|7');
  comRelogio(A, 7, 1439, () => eq(auditar(A, 'Recebimento').ok, true)); comRelogio(A, 1, 359, () => eq(auditar(A, 'Recebimento').ok, true)); comRelogio(A, 1, 360, () => eq(auditar(A, 'Recebimento').ok, false));
});
teste('revisão: reenvio (mesmo clientId) de auditoria gravada dentro da janela, feito depois que ela fecha, devolve a auditoria já gravada', () => {
  const A = doisHubs(); A.as('aud1@x.com');
  const p = { processo: 'Recebimento', doca: '36', colaboradores: ['Ana Souza'], observacoes: '', respostas: A.perg('Recebimento').map((x) => ({ k: x._row, ok: true })), clientId: 'reenvio-janela-01' };
  const r1 = A.call('salvarAuditoria', p); eq(r1.ok, true, JSON.stringify(r1)); const n = nHist(A);
  cfg(A, 'JANELA_Recebimento', FECHADA()); A.as('aud1@x.com'); const r2 = A.call('salvarAuditoria', p);
  eq(r2.ok, true, JSON.stringify(r2)); eq(r2.repetida, true); eq(r2.id, r1.id); eq(nHist(A), n); eq(logDe(A, 'Auditoria recusada fora da janela').length, 0);
});
teste('revisão: rascunho vencido (mais de RASCUNHO_DIAS) conta como novo e é recusado fora da janela', () => {
  const A = doisHubs(); ok(recusaRasc(A, 'aud1@x.com', 'Recebimento', '36') === null, 'devia gravar sem janela');
  const s = A.sheets.Auditorias_Rascunho, i = s.d.findIndex((l, k) => k > 0 && String(l[2]) === 'aud1@x.com'); s.d[i][1] = '2020-01-01 08:00:00'; A.run('limparCache_()');
  cfg(A, 'JANELA_Recebimento', FECHADA()); ok(/Fora da janela de horário deste processo/.test(String(recusaRasc(A, 'aud1@x.com', 'Recebimento', '36'))), 'vencido renovado fora da janela devia ser recusado');
});

resumo();
