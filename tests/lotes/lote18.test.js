/* Lote 18 (v11, bloco K / R4 e R11): matriz de testes das regras de auditoria por líder (src/Regras.gs).
   Comportamento novo (decisão do usuário, prevalece sobre a v9):
   - as auditorias que o líder fez sempre aparecem para ele, mesmo com "Ver o próprio time" desmarcado;
   - "Ver outros" ganha a opção 'todos' (todos os times, sem depender de quem ele pode auditar);
   - auditar continua restrito à regra (negarAuditoria_ não muda).
   Funções puras são chamadas por A.ctx.<funcao>(...) e o resultado é copiado por A.J(...). */
const { teste, eq, lanca, resumo } = require('./harness');
const { novo } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const AP = novo();
const pur = (fn, ...args) => AP.J(AP.ctx[fn](...args));

// ---------- regraDeLinha_ ----------
console.log('K1: regraDeLinha_');
const LIN = (o) => Object.assign({ Email: 'x@x.com', Proprio_Time: 'Sim', Outros_Times: 'Não', Times: '', Turnos: '', Cores: '', Processos: '', Ver_Proprio: 'Sim', Ver_Outros: 'proprias' }, o || {});
const MATRIZ_LINHA = [
  ['linha padrão válida', {}, { ok: true, proprio: true, outros: false, verProprio: true, verOutros: 'proprias' }],
  ['Ver_Outros time é válido', { Ver_Outros: 'time' }, { ok: true, verOutros: 'time' }],
  ['Ver_Outros todos é válido (novo)', { Ver_Outros: 'todos' }, { ok: true, verOutros: 'todos' }],
  ['Ver_Outros com espaços é aparado', { Ver_Outros: '  todos ' }, { ok: true, verOutros: 'todos' }],
  ['Ver_Outros vazio é inválido', { Ver_Outros: '' }, { ok: false }],
  ['Ver_Outros desconhecido é inválido', { Ver_Outros: 'tudo' }, { ok: false }],
  ['Ver_Outros com caixa diferente é inválido', { Ver_Outros: 'Todos' }, { ok: false }],
  ['Proprio_Time vazio é inválido', { Proprio_Time: '' }, { ok: false }],
  ['Proprio_Time Nao sem acento é inválido', { Proprio_Time: 'Nao' }, { ok: false }],
  ['Outros_Times Talvez é inválido', { Outros_Times: 'Talvez' }, { ok: false }],
  ['Ver_Proprio inválido', { Ver_Proprio: 'sim' }, { ok: false }],
  ['Outros Sim e Ver_Proprio Não', { Outros_Times: 'Sim', Ver_Proprio: 'Não' }, { ok: true, outros: true, verProprio: false }],
  ['Times em lista com barra', { Outros_Times: 'Sim', Times: 'Dora Lider| Ana Lider ' }, { ok: true, times: ['Dora Lider', 'Ana Lider'] }],
  ['Turno válido', { Turnos: 'T1|T2' }, { ok: true, turnos: ['T1', 'T2'] }],
  ['Turno desconhecido é inválido', { Turnos: 'T1|T9' }, { ok: false }],
  ['Processo válido', { Processos: 'Expedição' }, { ok: true, processos: ['Expedição'] }],
  ['Processo desconhecido é inválido', { Processos: 'Inexistente' }, { ok: false }],
  ['Cor e símbolo canônicos', { Cores: 'Azul/Triângulo' }, { ok: true, cores: ['Azul/Triângulo'] }],
  ['Cor fora do formato canônico é inválida', { Cores: 'azul/triangulo' }, { ok: false }],
  ['Cor desconhecida é inválida', { Cores: 'Dourado/Estrela' }, { ok: false }],
  ['valores nulos viram inválido sem quebrar', { Proprio_Time: null, Outros_Times: undefined, Ver_Outros: null }, { ok: false }]
];
MATRIZ_LINHA.forEach(([nome, o, esperado]) => teste('regraDeLinha_: ' + nome, () => {
  const r = pur('regraDeLinha_', LIN(o));
  eq(r.existe, true);
  Object.keys(esperado).forEach((k) => eq(r[k], esperado[k], k));
}));

// ---------- negarAuditoria_ ----------
console.log('K2: negarAuditoria_ (auditar não muda)');
const CARLOS = 'Carlos Lider', DORA = 'Dora Lider';
const U = (o) => Object.assign({ nome: CARLOS, escopo: { modo: 'time' } }, o || {});
const RG = (o) => Object.assign({ existe: true, ok: true, proprio: true, outros: true, times: [], turnos: [], cores: [], processos: [], verProprio: true, verOutros: 'proprias' }, o || {});
const col = (n, l, t) => ({ n, l, t });
const ANA = col('Ana Souza', CARLOS, 'T1'), BRUNO = col('Bruno Lima', CARLOS, 'T1'), CARLA = col('Carla Dias', DORA, 'T2'), DAVI = col('Davi Reis', DORA, 'T3');
const AL = (o) => Object.assign({ processo: 'Expedição', turno: 'T1', doca: '', cs: '', colabs: [ANA] }, o || {});
// [nome, usuário, regra, alvo, campo negado (null = pode)]
const MATRIZ_AUDITAR = [
  // próprio time
  ['próprio time, regra aberta', U(), RG(), AL(), null],
  ['próprio time com acento e caixa diferentes', U(), RG(), AL({ colabs: [col('Ana Souza', 'CARLOS LÍDER', 'T1')] }), null],
  ['próprio time com espaço duplo no nome do dono', U(), RG(), AL({ colabs: [col('Ana Souza', 'Carlos  Lider', 'T1')] }), null],
  ['próprio time, proprio=false', U(), RG({ proprio: false }), AL(), 'colaborador'],
  ['próprio time, proprio=false e outros=false', U(), RG({ proprio: false, outros: false }), AL(), 'colaborador'],
  ['próprio time, só proprio', U(), RG({ outros: false }), AL(), null],
  ['dois colaboradores do próprio time', U(), RG({ outros: false }), AL({ colabs: [ANA, BRUNO] }), null],
  // outros times sem e com lista
  ['outro time, outros=true sem lista', U(), RG(), AL({ turno: 'T2', colabs: [CARLA] }), null],
  ['outro time, outros=false', U(), RG({ outros: false }), AL({ turno: 'T2', colabs: [CARLA] }), 'colaborador'],
  ['outro time, proprio=false e outros=true', U(), RG({ proprio: false }), AL({ turno: 'T2', colabs: [CARLA] }), null],
  ['outro time na lista', U(), RG({ times: [DORA] }), AL({ turno: 'T2', colabs: [CARLA] }), null],
  ['outro time na lista, sem acento e caixa', U(), RG({ times: ['dora líder'] }), AL({ turno: 'T2', colabs: [CARLA] }), null],
  ['outro time fora da lista', U(), RG({ times: ['Outro Lider'] }), AL({ turno: 'T2', colabs: [CARLA] }), 'colaborador'],
  ['lista de times não afeta o próprio time', U(), RG({ times: ['Outro Lider'] }), AL(), null],
  ['lista com vários times, um deles é o do alvo', U(), RG({ times: ['Outro Lider', DORA] }), AL({ turno: 'T2', colabs: [CARLA] }), null],
  ['misto: próprio e outro time, ambos permitidos', U(), RG(), AL({ turno: 'T1', colabs: [ANA, CARLA] }), null],
  ['misto: próprio permitido e outro fora da lista', U(), RG({ times: ['Outro Lider'] }), AL({ colabs: [ANA, CARLA] }), 'colaborador'],
  ['misto: próprio bloqueado e outro permitido', U(), RG({ proprio: false }), AL({ colabs: [ANA, CARLA] }), 'colaborador'],
  ['misto: outros=false e dois times', U(), RG({ outros: false }), AL({ colabs: [ANA, CARLA] }), 'colaborador'],
  // turnos
  ['turno permitido', U(), RG({ turnos: ['T1'] }), AL(), null],
  ['turno do alvo fora da lista', U(), RG({ turnos: ['T2'] }), AL(), 'turno'],
  ['vários turnos, um bate', U(), RG({ turnos: ['T2', 'T1'] }), AL(), null],
  ['turno do alvo ok, turno de um colaborador fora', U(), RG({ turnos: ['T1'] }), AL({ colabs: [ANA, col('Eva Nunes', CARLOS, 'T2')] }), 'turno'],
  ['colaborador sem turno cadastrado', U(), RG({ turnos: ['T1'] }), AL({ colabs: [col('Sem Turno', CARLOS, '')] }), 'turno'],
  ['sem lista de turnos, colaborador sem turno passa', U(), RG(), AL({ colabs: [col('Sem Turno', CARLOS, '')] }), null],
  ['turno do alvo vazio com lista de turnos', U(), RG({ turnos: ['T1'] }), AL({ turno: '' }), 'turno'],
  ['turnos e outro time no mesmo turno', U(), RG({ turnos: ['T2'] }), AL({ turno: 'T2', colabs: [CARLA] }), null],
  ['turnos permitem, mas time não', U(), RG({ turnos: ['T2'], times: ['Outro Lider'] }), AL({ turno: 'T2', colabs: [CARLA] }), 'colaborador'],
  // cores e símbolos
  ['doca com cor permitida', U(), RG({ cores: ['Azul/Triângulo'] }), AL({ doca: '36', cs: 'Azul/Triângulo' }), null],
  ['doca com cor fora da lista', U(), RG({ cores: ['Azul/Triângulo'] }), AL({ doca: '01', cs: 'Verde/Bolinha' }), 'doca'],
  ['doca sem cor cadastrada com lista de cores', U(), RG({ cores: ['Azul/Triângulo'] }), AL({ doca: '99', cs: '' }), 'doca'],
  ['sem doca, lista de cores não se aplica', U(), RG({ cores: ['Azul/Triângulo'] }), AL(), null],
  ['doca sem lista de cores', U(), RG(), AL({ doca: '01', cs: 'Verde/Bolinha' }), null],
  ['várias cores, uma bate', U(), RG({ cores: ['Rosa/Estrela', 'Verde/Bolinha'] }), AL({ doca: '01', cs: 'Verde/Bolinha' }), null],
  ['mesma cor com outro símbolo', U(), RG({ cores: ['Azul/Triângulo'] }), AL({ doca: '36', cs: 'Azul/Bolinha' }), 'doca'],
  // processos
  ['processo permitido', U(), RG({ processos: ['Expedição'] }), AL(), null],
  ['processo fora da lista', U(), RG({ processos: ['Recebimento'] }), AL(), 'processo'],
  ['vários processos, um bate', U(), RG({ processos: ['Recebimento', 'Expedição'] }), AL(), null],
  ['processo vazio com lista de processos', U(), RG({ processos: ['Expedição'] }), AL({ processo: '' }), 'processo'],
  ['processo vazio sem lista (formulário de pessoas)', U(), RG(), AL({ processo: '' }), null],
  ['processo de Indução, sem doca', U(), RG({ processos: ['Indução'] }), AL({ processo: 'Indução' }), null],
  // ordem das checagens
  ['processo nega antes de turno', U(), RG({ processos: ['Recebimento'], turnos: ['T2'] }), AL(), 'processo'],
  ['turno nega antes de doca', U(), RG({ turnos: ['T2'], cores: ['Azul/Triângulo'] }), AL({ doca: '01', cs: 'Verde/Bolinha' }), 'turno'],
  ['doca nega antes de colaborador', U(), RG({ cores: ['Azul/Triângulo'], outros: false, proprio: false }), AL({ doca: '01', cs: 'Verde/Bolinha' }), 'colaborador'],
  ['critérios combinam com E: todos satisfeitos', U(), RG({ processos: ['Expedição'], turnos: ['T1'], cores: ['Verde/Bolinha'], times: [CARLOS] }), AL({ doca: '01', cs: 'Verde/Bolinha' }), null],
  // regra inválida e nenhum dos dois marcados
  ['regra inválida', U(), RG({ ok: false }), AL(), 'colaborador'],
  ['regra inválida mesmo com tudo aberto', U(), RG({ ok: false, proprio: true, outros: true }), AL({ turno: 'T2', colabs: [CARLA] }), 'colaborador'],
  ['nenhum dos dois marcados', U(), RG({ proprio: false, outros: false }), AL({ colabs: [CARLA] }), 'colaborador'],
  ['regra inválida é checada antes de nenhum marcado', U(), RG({ ok: false, proprio: false, outros: false }), AL(), 'colaborador'],
  // homônimo
  ['homônimo nega', U(), RG(), AL({ homonimo: true }), 'colaborador'],
  ['homônimo nega mesmo com regra aberta e outro time', U(), RG(), AL({ homonimo: true, turno: 'T2', colabs: [CARLA] }), 'colaborador'],
  ['homônimo falso não interfere', U(), RG(), AL({ homonimo: false }), null],
  // colaborador sem líder
  ['colaborador sem líder cadastrado', U(), RG(), AL({ colabs: [col('Orfao', '', 'T1')] }), 'colaborador'],
  ['colaborador com líder só espaços', U(), RG(), AL({ colabs: [col('Orfao', '   ', 'T1')] }), 'colaborador'],
  ['colaborador sem líder junto de um do próprio time', U(), RG(), AL({ colabs: [ANA, col('Orfao', '', 'T1')] }), 'colaborador'],
  ['colaborador com líder nulo', U(), RG(), AL({ colabs: [col('Orfao', null, 'T1')] }), 'colaborador'],
  // escopo diferente de time: sempre pode
  ['escopo todos sempre pode', U({ escopo: { modo: 'todos' } }), RG({ ok: false }), AL({ colabs: [CARLA] }), null],
  ['escopo proprias sempre pode', U({ escopo: { modo: 'proprias' } }), RG({ proprio: false, outros: false }), AL({ homonimo: true }), null],
  ['escopo todos ignora processos da regra', U({ escopo: { modo: 'todos' } }), RG({ processos: ['Recebimento'] }), AL(), null],
  // casos do usuário
  ['caso do usuário: T1 sem ver o próprio time audita o T2', U(), RG({ verProprio: false, verOutros: 'todos' }), AL({ turno: 'T2', colabs: [CARLA] }), null],
  ['caso do usuário: T1 sem ver o próprio time audita o próprio time', U(), RG({ verProprio: false, verOutros: 'todos' }), AL(), null],
  ['verOutros todos não amplia o que audita', U(), RG({ outros: false, verOutros: 'todos' }), AL({ turno: 'T2', colabs: [CARLA] }), 'colaborador'],
  ['verProprio não limita o que audita', U(), RG({ verProprio: false }), AL(), null]
];
MATRIZ_AUDITAR.forEach(([nome, u, regra, alvo, campo]) => teste('negarAuditoria_: ' + nome, () => {
  const r = pur('negarAuditoria_', u, regra, alvo);
  if (campo === null) { eq(r, null); return; }
  ok(r && r.campo === campo, 'esperava negar por ' + campo + ', veio ' + JSON.stringify(r));
  ok(typeof r.msg === 'string' && r.msg.length > 0, 'mensagem ausente');
  ok(!/Ana Souza|Carla Dias|Dora Lider|Davi Reis/.test(r.msg), 'a mensagem não pode repetir nomes');
}));
teste('K2: a matriz de auditar tem cerca de 60 casos', () => ok(MATRIZ_AUDITAR.length >= 58, String(MATRIZ_AUDITAR.length)));

// ---------- visaoLider_ ----------
console.log('K3: visaoLider_ (ver)');
const A_ = (o) => Object.assign({ nome: CARLOS, email: 'carlos@x.com' }, o || {});
const AUD = (o) => Object.assign({ email: 'aud1@x.com', resp: 'Audi Um', colabs: [ANA] }, o || {});
const EU = { email: 'carlos@x.com', resp: 'Carlos Lider' };
const ls_ = (r) => r.colabs.map((c) => c.l).concat(String(r.lider || '').split(';').map((x) => x.trim())).filter((x, i, arr) => x && arr.indexOf(x) === i);
const NOMES = (v) => ({ colabs: v.colabs.map((c) => c.n), lids: v.lids });
// [nome, usuário, regra, auditoria, colaboradores visíveis, líderes visíveis]
const MATRIZ_VER = [
  // padrão e próprio time
  ['padrão: vê o próprio time de auditoria alheia', A_(), RG({ outros: false }), AUD(), ['Ana Souza'], [CARLOS]],
  ['padrão: não vê outro time de auditoria alheia', A_(), RG({ outros: false }), AUD({ colabs: [CARLA] }), [], []],
  ['verProprio=false: não vê o próprio time de auditoria alheia', A_(), RG({ verProprio: false }), AUD(), [], []],
  ['verProprio=false: auditoria alheia mista mostra só o outro time (todos)', A_(), RG({ verProprio: false, verOutros: 'todos' }), AUD({ colabs: [ANA, CARLA] }), ['Carla Dias'], [DORA]],
  // 2a: as que ele fez sempre aparecem
  ['2a: fez auditoria no próprio time, verProprio=false (novo)', A_(), RG({ verProprio: false }), AUD(EU), ['Ana Souza'], [CARLOS]],
  ['2a: fez auditoria em outro time, verProprio=false', A_(), RG({ verProprio: false }), AUD(Object.assign({}, EU, { colabs: [CARLA] })), ['Carla Dias'], [DORA]],
  ['2a: fez auditoria mista, verProprio=false, vê os dois (novo)', A_(), RG({ verProprio: false }), AUD(Object.assign({}, EU, { colabs: [ANA, CARLA] })), ['Ana Souza', 'Carla Dias'], [CARLOS, DORA]],
  ['2a: fez auditoria, verProprio=true', A_(), RG(), AUD(Object.assign({}, EU, { colabs: [ANA, CARLA] })), ['Ana Souza', 'Carla Dias'], [CARLOS, DORA]],
  ['2a: fez auditoria, verProprio=false e outros=false', A_(), RG({ verProprio: false, outros: false }), AUD(Object.assign({}, EU, { colabs: [ANA, CARLA] })), ['Ana Souza', 'Carla Dias'], [CARLOS, DORA]],
  ['2a: identifica por e-mail quando há e-mail', A_(), RG({ verProprio: false }), AUD({ email: 'carlos@x.com', resp: 'Outro Nome' }), ['Ana Souza'], [CARLOS]],
  ['2a: e-mail de outra pessoa não vale, mesmo com o mesmo nome em resp', A_(), RG({ verProprio: false }), AUD({ email: 'aud1@x.com', resp: 'Carlos Lider' }), [], []],
  ['2a: sem e-mail, identifica pelo nome sem acento', A_(), RG({ verProprio: false }), AUD({ email: '', resp: 'CARLOS LÍDER' }), ['Ana Souza'], [CARLOS]],
  ['2a: sem e-mail e com outro nome não vale', A_(), RG({ verProprio: false }), AUD({ email: '', resp: 'Audi Um' }), [], []],
  // verOutros: proprias
  ['proprias: outro time de auditoria alheia fica oculto', A_(), RG({ verOutros: 'proprias' }), AUD({ colabs: [CARLA] }), [], []],
  ['proprias: mesmo com outros=true e lista', A_(), RG({ verOutros: 'proprias', times: [DORA] }), AUD({ colabs: [CARLA] }), [], []],
  // verOutros: time (igual à v9)
  ['time: outro time permitido por outros=true sem lista', A_(), RG({ verOutros: 'time' }), AUD({ colabs: [CARLA] }), ['Carla Dias'], [DORA]],
  ['time: outro time na lista', A_(), RG({ verOutros: 'time', times: [DORA] }), AUD({ colabs: [CARLA] }), ['Carla Dias'], [DORA]],
  ['time: outro time fora da lista', A_(), RG({ verOutros: 'time', times: ['Outro Lider'] }), AUD({ colabs: [CARLA] }), [], []],
  ['time: outros=false não vê', A_(), RG({ verOutros: 'time', outros: false }), AUD({ colabs: [CARLA] }), [], []],
  ['time: lista sem acento e caixa', A_(), RG({ verOutros: 'time', times: ['DORA LÍDER'] }), AUD({ colabs: [CARLA] }), ['Carla Dias'], [DORA]],
  ['time: mistura de times, só o da lista', A_(), RG({ verOutros: 'time', times: [DORA] }), AUD({ colabs: [CARLA, col('Fulano', 'Terceiro Lider', 'T1')] }), ['Carla Dias'], [DORA]],
  // verOutros: todos (novo)
  ['todos: outro time de auditoria alheia', A_(), RG({ verOutros: 'todos' }), AUD({ colabs: [CARLA] }), ['Carla Dias'], [DORA]],
  ['todos: independe de outros=false', A_(), RG({ verOutros: 'todos', outros: false }), AUD({ colabs: [CARLA] }), ['Carla Dias'], [DORA]],
  ['todos: independe da lista de times', A_(), RG({ verOutros: 'todos', times: ['Outro Lider'] }), AUD({ colabs: [CARLA] }), ['Carla Dias'], [DORA]],
  ['todos: vê vários times', A_(), RG({ verOutros: 'todos', outros: false }), AUD({ colabs: [CARLA, DAVI, col('Fulano', 'Terceiro Lider', 'T1')] }), ['Carla Dias', 'Davi Reis', 'Fulano'], [DORA, 'Terceiro Lider']],
  ['todos: não vê o próprio time de auditoria alheia com verProprio=false', A_(), RG({ verOutros: 'todos', verProprio: false }), AUD(), [], []],
  ['todos: vê o próprio time de auditoria alheia com verProprio=true', A_(), RG({ verOutros: 'todos' }), AUD(), ['Ana Souza'], [CARLOS]],
  ['todos: colaborador sem líder cadastrado aparece', A_(), RG({ verOutros: 'todos' }), AUD({ colabs: [col('Orfao', '', 'T1')] }), ['Orfao'], []],
  // regra ilegível não amplia (regraVisao_ devolve o padrão restrito)
  ['regra ilegível: sem verProprio, só proprias', A_(), RG({ verProprio: false, outros: false, verOutros: 'proprias' }), AUD(), [], []],
  ['regra ilegível: auditoria que ele fez ainda aparece', A_(), RG({ verProprio: false, outros: false, verOutros: 'proprias' }), AUD(EU), ['Ana Souza'], [CARLOS]],
  // caso do usuário
  ['caso do usuário: não vê o próprio time na auditoria de outra pessoa', A_(), RG({ verProprio: false, verOutros: 'todos' }), AUD(), [], []],
  ['caso do usuário: vê o T2 na auditoria de outra pessoa', A_(), RG({ verProprio: false, verOutros: 'todos' }), AUD({ colabs: [CARLA] }), ['Carla Dias'], [DORA]],
  ['caso do usuário: vê a que ele mesmo fez no próprio time', A_(), RG({ verProprio: false, verOutros: 'todos' }), AUD(EU), ['Ana Souza'], [CARLOS]]
];
MATRIZ_VER.forEach(([nome, a, regra, r, colabs, lids]) => teste('visaoLider_: ' + nome, () => {
  const v = pur('visaoLider_', a, regra, r, ls_(r));
  eq(NOMES(v), { colabs, lids });
}));
teste('K3: a matriz de ver tem cerca de 30 casos', () => ok(MATRIZ_VER.length >= 30, String(MATRIZ_VER.length)));
teste('visaoLider_ não altera a auditoria recebida', () => {
  const r = AUD({ colabs: [ANA, CARLA] }), antes = JSON.stringify(r);
  pur('visaoLider_', A_(), RG({ verProprio: false }), r, ls_(r));
  eq(JSON.stringify(r), antes);
});

// ---------- VER_OUTROS e salvarRegraLider ----------
console.log('K4: VER_OUTROS e validação de salvarRegraLider');
teste('VER_OUTROS aceita proprias, time e todos', () => eq(pur('regraDeLinha_', LIN({ Ver_Outros: 'todos' })).ok, true));
const SL = novo();
SL.as('owner@x.com');
SL.call('salvarPerfil', { nome: 'LiderAud', desc: 't', perms: ['auditar', 'ver_nomes'], telas: ['matriz', 'form', 'auditorias', 'colab'], escopo: { modo: 'time', processos: [], turnos: [] } }, true);
SL.ctx.anexar_('Cad_Usuarios', ['carlosa@x.com', 'Carlos Lider', 'LiderAud', 'Sim']);
SL.run('limparCache_()');
const BASE = { email: 'carlosa@x.com', proprio: true, outros: true, verProprio: false, verOutros: 'proprias', times: [], turnos: [], cores: [], processos: [] };
teste('salvarRegraLider aceita verOutros=todos e grava na planilha', () => {
  SL.as('sl@x.com');
  const r = SL.call('salvarRegraLider', Object.assign({}, BASE, { verOutros: 'todos' }));
  eq(r.ok, true, JSON.stringify(r));
  const g = SL.call('regraDe_', 'carlosa@x.com', true);
  eq([g.ok, g.verOutros, g.verProprio], [true, 'todos', false]);
  eq(r.dados.lideres.find((l) => l.email === 'carlosa@x.com').regra.verOutros, 'todos');
});
teste('salvarRegraLider continua recusando valores desconhecidos de verOutros', () => {
  SL.as('sl@x.com');
  ['tudo', 'Todos', '', null, 1].forEach((v) => eq(SL.call('salvarRegraLider', Object.assign({}, BASE, { verOutros: v })).ok, false, String(v)));
  eq(SL.call('regraDe_', 'carlosa@x.com', true).verOutros, 'todos', 'a regra gravada não mudou');
});

// ---------- integração com o relatório (auditorias_ via A.call('relatorio', ...)) ----------
console.log('K5: integração com o relatório');
function montar() {
  const A = novo();
  A.as('owner@x.com');
  A.call('salvarPerfil', { nome: 'LiderAud', desc: 't', perms: ['auditar', 'ver_nomes'], telas: ['matriz', 'form', 'auditorias', 'colab'], escopo: { modo: 'time', processos: [], turnos: [] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['carlosa@x.com', 'Carlos Lider', 'LiderAud', 'Sim']);
  A.ctx.anexar_('Cad_Usuarios', ['dora@x.com', 'Dora Lider', 'LiderAud', 'Sim']);
  A.run('limparCache_()');
  return A;
}
const regraDe = (A, email, o) => {
  const d = Object.assign({ p: 'Sim', o: 'Sim', t: '', vp: 'Sim', vo: 'proprias' }, o || {});
  const aba = A.sheets.Cad_Regras_Lider; for (let i = aba.d.length - 1; i > 0; i--) if (aba.d[i][0] === email) aba.d.splice(i, 1);
  A.ctx.anexar_('Cad_Regras_Lider', [email, d.p, d.o, d.t, '', '', '', d.vp, d.vo, 'teste', '']); A.run('limparCache_()');
};
const vistas = (A, email) => { A.run('limparCache_()'); A.as(email); return A.call('relatorio', 'auditorias', A.F()).linhas.map((l) => l.id); };
const gravar = (A) => {
  regraDe(A, 'carlosa@x.com', { vp: 'Sim', vo: 'proprias' }); // regra aberta só para gravar; cada teste aplica a regra dele depois
  const g = (email, proc, f) => { const r = A.audit(email, proc, { conf: 10, f }); ok(r && r.id, JSON.stringify(r)); return r.id; };
  return {
    outroT1: g('aud1@x.com', 'Expedição', { doca: '01', colaboradores: ['Ana Souza'] }),   // auditor de fora, time do Carlos
    outroT2: g('aud1@x.com', 'Expedição', { doca: '07', colaboradores: ['Carla Dias'] }),  // auditor de fora, time da Dora
    doraT2: g('dora@x.com', 'Expedição', { doca: '07', colaboradores: ['Davi Reis'] }),    // a Dora no próprio time
    carlosT1: g('carlosa@x.com', 'Expedição', { doca: '01', colaboradores: ['Bruno Lima'] }), // o Carlos no próprio time
    carlosT2: g('carlosa@x.com', 'Expedição', { doca: '07', colaboradores: ['Carla Dias'] })  // o Carlos no time da Dora
  };
};
teste('relatório: caso do usuário (T1, todos os turnos, sem ver o próprio time, vê todos os times)', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { p: 'Sim', o: 'Sim', vp: 'Não', vo: 'todos' });
  const v = vistas(A, 'carlosa@x.com');
  ok(!v.includes(id.outroT1), 'não vê o próprio time na auditoria feita por outra pessoa');
  ok(v.includes(id.outroT2) && v.includes(id.doraT2), 'vê os outros times');
  ok(v.includes(id.carlosT1), 'a auditoria que ele fez no próprio time aparece (novo)');
  ok(v.includes(id.carlosT2), 'a auditoria que ele fez em outro time aparece');
});
teste('relatório: auditoria feita por ele no próprio time aparece com verProprio=false mesmo com verOutros=proprias', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'proprias' });
  const v = vistas(A, 'carlosa@x.com');
  ok(v.includes(id.carlosT1) && v.includes(id.carlosT2), 'as que ele fez');
  ok(!v.includes(id.outroT1) && !v.includes(id.outroT2) && !v.includes(id.doraT2), 'nenhuma das alheias');
});
teste('relatório: verOutros=todos vê os times da Dora mesmo com outros=Não', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { o: 'Não', vo: 'todos' });
  const v = vistas(A, 'carlosa@x.com');
  ok(v.includes(id.doraT2) && v.includes(id.outroT2), 'times alheios aparecem sem depender de auditar');
  ok(v.includes(id.outroT1), 'verProprio=Sim: o próprio time também');
});
teste('relatório: verOutros=todos ignora a lista de times', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { t: 'Outro Lider', vo: 'todos' });
  ok(vistas(A, 'carlosa@x.com').includes(id.doraT2));
});
teste('relatório: verOutros=time continua limitado à lista de times', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { t: 'Outro Lider', vo: 'time' });
  const v = vistas(A, 'carlosa@x.com');
  ok(!v.includes(id.doraT2) && !v.includes(id.outroT2), 'fora da lista');
});
teste('relatório: regra ilegível não amplia (só o que ele fez)', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { vp: 'Talvez', vo: 'todos' });
  const v = vistas(A, 'carlosa@x.com');
  ok(v.includes(id.carlosT1) && v.includes(id.carlosT2), 'as que ele fez');
  ok(!v.includes(id.outroT1) && !v.includes(id.outroT2) && !v.includes(id.doraT2), 'nada além disso');
});
teste('relatório: a Dora não herda a regra do Carlos', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'todos' });
  const v = vistas(A, 'dora@x.com');
  ok(v.includes(id.doraT2) && v.includes(id.outroT2) && v.includes(id.carlosT2), 'padrão da Dora: o próprio time');
  ok(!v.includes(id.outroT1) && !v.includes(id.carlosT1), 'sem acesso ao time do Carlos');
});
teste('relatório: a visão recortada some do detalhe (colaboradores e líderes só os visíveis)', () => {
  const A = montar(); const id = gravar(A); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'todos' });
  A.run('limparCache_()'); A.as('carlosa@x.com');
  const l = A.call('relatorio', 'auditorias', A.F()).linhas.find((x) => x.id === id.outroT2);
  ok(l, 'linha presente'); ok(String(l.lider).indexOf('Carlos Lider') < 0, 'o líder do próprio time não vaza');
});

// ---------- correções da revisão do bloco K (itens 13 e 14) ----------
console.log('K6: homônimo em auditoria antiga (sem e-mail) e auditoria sem líder cadastrado');
const ANTIGA = (o) => AUD(Object.assign({ email: '', resp: 'Carlos Lider' }, o || {}));
teste('visaoLider_ sem e-mail e com homônimo (5º parâmetro): não é "minha" e falha fechada', () => {
  const r = ANTIGA();
  eq(NOMES(pur('visaoLider_', A_(), RG({ verProprio: false }), r, ls_(r), true)), { colabs: [], lids: [] });
  eq(NOMES(pur('visaoLider_', A_(), RG({ verProprio: false }), r, ls_(r), false)), { colabs: ['Ana Souza'], lids: [CARLOS] }, 'sem homônimo continua minha');
  eq(NOMES(pur('visaoLider_', A_(), RG({ verProprio: false }), r, ls_(r))), { colabs: ['Ana Souza'], lids: [CARLOS] }, 'sem o parâmetro continua minha');
});
teste('visaoLider_ com homônimo: a auditoria antiga cai nas regras normais (verProprio e verOutros)', () => {
  const r = ANTIGA({ colabs: [ANA, CARLA] });
  eq(NOMES(pur('visaoLider_', A_(), RG({ verProprio: true, verOutros: 'proprias' }), r, ls_(r), true)), { colabs: ['Ana Souza'], lids: [CARLOS] });
  eq(NOMES(pur('visaoLider_', A_(), RG({ verProprio: false, verOutros: 'todos' }), r, ls_(r), true)), { colabs: ['Carla Dias'], lids: [DORA] });
});
teste('visaoLider_ com homônimo: auditoria com e-mail continua identificada pelo e-mail', () => {
  const r = AUD({ email: 'carlos@x.com', resp: 'Carlos Lider' });
  eq(NOMES(pur('visaoLider_', A_(), RG({ verProprio: false }), r, ls_(r), true)), { colabs: ['Ana Souza'], lids: [CARLOS] });
});
/** apaga o e-mail (coluna 13) das auditorias antigas, como as gravadas antes da v7 */
const semEmail = (A, ids) => { const h = A.hist(); for (let r = 1; r < h.d.length; r++) if (ids.indexOf(String(h.d[r][0])) > -1) h.d[r][12] = ''; };
const semLider = (A, id) => {
  const h = A.hist(), x = A.sheets.Auditorias_Colaboradores;
  for (let r = 1; r < h.d.length; r++) if (String(h.d[r][0]) === id) h.d[r][5] = '';
  for (let r = 1; r < x.d.length; r++) if (String(x.d[r][0]) === id) x.d[r][2] = '';
};
teste('relatório: auditoria antiga (sem e-mail) de dois líderes homônimos não é "minha" para nenhum (falha fechada)', () => {
  const A = montar(); A.ctx.anexar_('Cad_Usuarios', ['carlosb@x.com', 'Carlos Lider', 'LiderAud', 'Sim']); A.run('limparCache_()');
  const id = gravar(A);
  const b = A.audit('carlosb@x.com', 'Expedição', { conf: 10, f: { doca: '01', colaboradores: ['Eva Nunes'] } }); ok(b && b.id, JSON.stringify(b));
  semEmail(A, [id.carlosT1, id.carlosT2, b.id]); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'proprias' });
  const v = vistas(A, 'carlosa@x.com');
  ok(!v.includes(id.carlosT1) && !v.includes(id.carlosT2) && !v.includes(b.id), 'sem e-mail e com homônimo: nada é "minha": ' + JSON.stringify(v));
});
teste('relatório: o mesmo cenário sem homônimo continua tratando a auditoria antiga como "minha" (controle)', () => {
  const A = montar(); const id = gravar(A); semEmail(A, [id.carlosT1, id.carlosT2]); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'proprias' });
  const v = vistas(A, 'carlosa@x.com'); ok(v.includes(id.carlosT1) && v.includes(id.carlosT2), 'sem homônimo ainda é minha');
});
teste('relatório: homônimo inativo não conta (só usuário ativo do mesmo Hub)', () => {
  const A = montar(); A.ctx.anexar_('Cad_Usuarios', ['carlosb@x.com', 'Carlos Lider', 'LiderAud', 'Não']); A.run('limparCache_()');
  const id = gravar(A); semEmail(A, [id.carlosT1]); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'proprias' });
  ok(vistas(A, 'carlosa@x.com').includes(id.carlosT1), 'homônimo inativo não impede');
});
teste('relatório: auditoria sem líder cadastrado aparece quando a regra mostra o colaborador (verOutros=todos)', () => {
  const A = montar(); const id = gravar(A); semLider(A, id.outroT1); regraDe(A, 'carlosa@x.com', { vp: 'Sim', vo: 'todos' });
  // o colaborador ficou sem líder: com 'todos' ele é visível; antes a auditoria sumia por não haver líder visível
  const v = vistas(A, 'carlosa@x.com'); ok(v.includes(id.outroT1), 'auditoria sem líder deveria aparecer com todos');
});
teste('relatório: a própria auditoria sem líder cadastrado aparece mesmo com verProprio=Não e verOutros=proprias', () => {
  const A = montar(); const id = gravar(A); semLider(A, id.carlosT1); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'proprias' });
  ok(vistas(A, 'carlosa@x.com').includes(id.carlosT1), 'a que ele fez aparece');
});
teste('relatório: auditoria sem líder cadastrado continua oculta quando a regra não mostra nada (nem colaborador nem líder)', () => {
  const A = montar(); const id = gravar(A); semLider(A, id.outroT1); regraDe(A, 'carlosa@x.com', { vp: 'Não', vo: 'proprias' });
  ok(!vistas(A, 'carlosa@x.com').includes(id.outroT1), 'nada visível: oculta');
});

resumo();
