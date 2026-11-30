/* Lote 15 (v11, bloco F / R2 e parte de R10): meta de rotina (Diaria ou Semanal), modos Livre, Rodizio e Todos, ajustes por pessoa e dispensas.
   Fase RED: descreve o comportamento novo; deve falhar até a implementação em src/Metas.gs (regraPessoa_, dispensado_, diasRotina_,
   salvarAjusteMeta, excluirAjusteMeta, avisoRotina, naoCumpriram_, campos novos de salvarMeta, minhasMetas e metasProgresso_).
   Formas assumidas (a especificação não fixa todas):
   - meta das funções puras = saída de metaOut_ ({ id, qtd, processos[], ini, fim, ativa, freq, modo, dias[] });
   - ajustes das funções puras = linhas de Metas_Ajustes como objetos com os nomes das colunas (Dias_Semana e Processos em texto 'a,b');
   - entradas de salvarAjusteMeta: { id, idMeta, tipo, email, de, ate, processos[], modo, qtd, dias[], motivo }. */
const { teste, eq, lanca, resumo } = require('./harness');
const { novo } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const naoVazia = (r) => r.some((x) => x !== '' && x !== undefined);
const diaTxt = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v));

// ---------- calendário ----------
const add = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const segundaDe = (ymd) => add(ymd, -((new Date(ymd + 'T00:00:00Z').getUTCDay() + 6) % 7));
const S0 = '2026-03-02'; // segunda-feira (funções puras recebem "hoje" explícito, então datas fixas não dependem do relógio)
const REC = 'Recebimento', EXP = 'Expedição', IND = 'Indução';

// ---------- funções puras ----------
const AP = novo();
const pur = (fn, ...args) => AP.J(AP.ctx[fn](...args));
const EM = 'aud1@x.com';
const mk = (o) => Object.assign({ id: 'M1', tipo: 'Perfil', alvo: 'Auditor', qtd: 1, processos: [], ini: S0, fim: '', ativa: true, freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5] }, o || {});
const aj = (o) => Object.assign({ ID_Ajuste: 'AJ1', ID_Meta: 'M1', Tipo: 'Pessoa', Email: EM, De: '', Ate: '', Processos: '', Modo: '', Quantidade: '', Dias_Semana: '', Motivo: '', Criado_Por: 'Ana', Criado_Em: '2026-03-01 10:00:00', Hub: '' }, o || {});
const disp = (de, ate, o) => aj(Object.assign({ ID_Ajuste: 'DP' + de + ate, Tipo: 'Dispensa', De: de, Ate: ate }, o || {}));
let seqTs = 0;
const au = (dia, proc) => ({ dia, proc, ts: dia + ' 10:' + String(Math.floor(++seqTs / 60) % 60).padStart(2, '0') + ':' + String(seqTs % 60).padStart(2, '0') });
const dr = (meta, ajustes, auds, de, ate, hoje) => pur('diasRotina_', meta, ajustes, EM, auds, de, ate, hoje);
const un = (lista, dia) => { const u = lista.find((x) => x.dia === dia); ok(!!u, 'unidade ' + dia + ' ausente em ' + JSON.stringify(lista.map((x) => x.dia))); return u; };
/** Unidade de um dia só, calculada com todas as auditorias dadas. */
const um = (meta, ajustes, auds, dia, hoje) => un(dr(meta, ajustes, auds, dia, dia, hoje), dia);
const HJ = add(S0, 3); // quinta-feira da primeira semana

console.log('F1: regraPessoa_');
teste('regraPessoa_ sem ajuste devolve procs, modo, qtd e dias da própria meta', () => {
  eq(pur('regraPessoa_', mk({ qtd: 2, modo: 'Rodizio', processos: [REC, EXP], dias: [1, 3] }), [], EM, S0), { procs: [REC, EXP], modo: 'Rodizio', qtd: 2, dias: [1, 3] });
});
teste('regraPessoa_ ajuste Pessoa vigente troca só os campos preenchidos e os vazios herdam da meta', () => {
  const r = pur('regraPessoa_', mk({ qtd: 1, modo: 'Livre', processos: [REC], dias: [1, 2, 3, 4, 5] }), [aj({ Quantidade: '3', Dias_Semana: '1,3,5' })], EM, S0);
  eq(r, { procs: [REC], modo: 'Livre', qtd: 3, dias: [1, 3, 5] });
});
teste('regraPessoa_ ajuste com Processos e Modo converte o texto em lista', () => {
  const r = pur('regraPessoa_', mk(), [aj({ Processos: REC + ',' + EXP, Modo: 'Todos' })], EM, S0);
  eq([r.procs, r.modo, r.qtd, r.dias], [[REC, EXP], 'Todos', 1, [1, 2, 3, 4, 5]]);
});
teste('regraPessoa_ ajuste só vale entre De e Ate (bordas inclusivas)', () => {
  const a = [aj({ Quantidade: '4', De: add(S0, 1), Ate: add(S0, 2) })];
  eq([S0, add(S0, 1), add(S0, 2), add(S0, 3)].map((d) => pur('regraPessoa_', mk(), a, EM, d).qtd), [1, 4, 4, 1]);
});
teste('regraPessoa_ ajuste com De e Ate vazios vale sempre', () => {
  eq(pur('regraPessoa_', mk(), [aj({ Quantidade: '5' })], EM, add(S0, 200)).qtd, 5);
});
teste('regraPessoa_ com dois ajustes vigentes usa o mais recente por Criado_Em', () => {
  const a = [aj({ ID_Ajuste: 'N', Quantidade: '7', Criado_Em: '2026-03-01 12:00:00' }), aj({ ID_Ajuste: 'V', Quantidade: '2', Criado_Em: '2026-03-01 09:00:00' })];
  eq(pur('regraPessoa_', mk(), a, EM, S0).qtd, 7);
  eq(pur('regraPessoa_', mk(), a.slice().reverse(), EM, S0).qtd, 7, 'a ordem da lista não pode decidir');
});
teste('regraPessoa_ ignora ajuste de outra pessoa, de outra meta e do tipo Dispensa', () => {
  const a = [aj({ Email: 'aud2@x.com', Quantidade: '9' }), aj({ ID_Meta: 'OUTRA', Quantidade: '8' }), aj({ Tipo: 'Dispensa', Quantidade: '6' })];
  eq(pur('regraPessoa_', mk(), a, EM, S0).qtd, 1);
});
teste('regraPessoa_ compara o e-mail sem diferença de caixa', () => {
  eq(pur('regraPessoa_', mk(), [aj({ Email: 'AUD1@X.COM', Quantidade: '5' })], EM, S0).qtd, 5);
});

console.log('F2: dispensado_');
teste('dispensado_ vale dentro de De..Ate com bordas inclusivas', () => {
  const d = [disp(add(S0, 1), add(S0, 2))];
  eq([S0, add(S0, 1), add(S0, 2), add(S0, 3)].map((x) => pur('dispensado_', d, 'M1', EM, x)), [false, true, true, false]);
});
teste('dispensado_ com ID_Meta * vale para qualquer meta', () => {
  eq(pur('dispensado_', [disp(S0, S0, { ID_Meta: '*' })], 'QUALQUER', EM, S0), true);
});
teste('dispensado_ com Email * vale para qualquer pessoa do Hub', () => {
  eq(pur('dispensado_', [disp(S0, S0, { Email: '*' })], 'M1', 'outro@x.com', S0), true);
});
teste('dispensado_ não vale para outra meta nem para outra pessoa', () => {
  const d = [disp(S0, S0)];
  eq([pur('dispensado_', d, 'M2', EM, S0), pur('dispensado_', d, 'M1', 'aud2@x.com', S0)], [false, false]);
});
teste('dispensado_ ignora ajuste do tipo Pessoa e lista vazia', () => {
  eq([pur('dispensado_', [aj({ De: S0, Ate: S0 })], 'M1', EM, S0), pur('dispensado_', [], 'M1', EM, S0)], [false, false]);
});

console.log('F3: diasRotina_ status e unidades (Diario)');
teste('diasRotina_ Diario devolve uma unidade por dia, em ordem crescente, com dia, status, feito, qtd, falta e repetidas', () => {
  const l = dr(mk({ qtd: 2 }), [], [], S0, add(S0, 4), add(S0, 10));
  eq(l.map((u) => u.dia), [0, 1, 2, 3, 4].map((n) => add(S0, n)));
  eq(Object.keys(l[0]).sort(), ['dia', 'falta', 'feito', 'qtd', 'repetidas', 'status']);
  eq([l[0].feito, l[0].qtd], [0, 2]);
});
teste('status fora: dia antes do Início', () => eq(um(mk(), [], [], add(S0, -1), add(S0, 10)).status, 'fora'));
teste('status fora: dia depois do Fim, mesmo sendo futuro', () => {
  eq(um(mk({ fim: add(S0, 4) }), [], [], add(S0, 5), add(S0, 10)).status, 'fora');
  eq(um(mk({ fim: add(S0, 4) }), [], [], add(S0, 5), HJ).status, 'fora');
});
teste('status fora: meta inativa', () => eq(um(mk({ ativa: false }), [], [], add(S0, 1), add(S0, 10)).status, 'fora'));
teste('status inativo: dia da semana não marcado (sábado no padrão, quarta quando só 1,2,4,5)', () => {
  eq(um(mk(), [], [], add(S0, 5), add(S0, 10)).status, 'inativo');
  eq(um(mk({ dias: [1, 2, 4, 5] }), [], [], add(S0, 2), add(S0, 10)).status, 'inativo');
});
teste('status dispensado: dia coberto por Dispensa da pessoa', () => eq(um(mk(), [disp(add(S0, 1), add(S0, 1))], [], add(S0, 1), add(S0, 10)).status, 'dispensado'));
teste('status dispensado: Dispensa de outra pessoa não dispensa', () => eq(um(mk(), [disp(add(S0, 1), add(S0, 1), { Email: 'aud2@x.com' })], [], add(S0, 1), add(S0, 10)).status, 'negativo'));
teste('status futuro: dia ativo depois de hoje, dentro da vigência', () => eq(um(mk({ fim: add(S0, 30) }), [], [], add(S0, 4), HJ).status, 'futuro'));
teste('status pendente: hoje ainda sem a quantidade', () => eq(um(mk(), [], [], HJ, HJ).status, 'pendente'));
teste('status positivo: hoje com a quantidade cumprida deixa de ser pendente', () => eq(um(mk(), [], [au(HJ, REC)], HJ, HJ).status, 'positivo'));
teste('status positivo e negativo em dias passados', () => {
  const l = dr(mk(), [], [au(S0, REC)], S0, add(S0, 1), HJ);
  eq([un(l, S0).status, un(l, add(S0, 1)).status], ['positivo', 'negativo']);
});
teste('Diario Livre conta feito contra qtd: 1 de 2 é negativo', () => {
  const u = um(mk({ qtd: 2 }), [], [au(S0, REC)], S0, HJ);
  eq([u.status, u.feito, u.qtd], ['negativo', 1, 2]);
});
teste('Diario Livre: excedente conta no dia mas não passa para o dia seguinte', () => {
  const l = dr(mk(), [], [au(S0, REC), au(S0, REC), au(S0, EXP)], S0, add(S0, 1), HJ);
  eq([un(l, S0).status, un(l, S0).feito, un(l, add(S0, 1)).status, un(l, add(S0, 1)).feito], ['positivo', 3, 'negativo', 0]);
});
teste('Diario Livre: repetir o mesmo processo vale', () => eq(um(mk({ qtd: 2 }), [], [au(S0, REC), au(S0, REC)], S0, HJ).status, 'positivo'));
teste('Diario Livre com lista: só processos da lista contam; lista vazia aceita qualquer', () => {
  eq(um(mk({ processos: [REC] }), [], [au(S0, EXP)], S0, HJ).status, 'negativo');
  eq(um(mk({ processos: [REC] }), [], [au(S0, REC)], S0, HJ).status, 'positivo');
  eq(um(mk({ processos: [] }), [], [au(S0, 'Sorting')], S0, HJ).status, 'positivo');
});
teste('Diario: auditoria de outro dia não conta no dia', () => eq(um(mk(), [], [au(add(S0, 1), REC)], S0, HJ).status, 'negativo'));
teste('Diario: auditoria em dia dispensado não conta e o dia continua dispensado', () => {
  const u = um(mk(), [disp(S0, S0)], [au(S0, REC)], S0, HJ);
  eq([u.status, u.feito], ['dispensado', 0]);
});
teste('Diario: auditoria em dia inativo não conta e o dia continua inativo', () => eq(um(mk(), [], [au(add(S0, 5), REC)], add(S0, 5), add(S0, 10)).status, 'inativo'));
teste('Fim vazio: meta segue valendo (dia futuro distante é futuro, não fora)', () => {
  eq(um(mk({ fim: '' }), [], [], add(S0, 100), HJ).status, 'futuro');
  eq(um(mk({ fim: '' }), [], [], add(S0, 1), add(S0, 200)).status, 'negativo');
});
teste('ajuste Pessoa vigente muda a quantidade só nos dias dele', () => {
  const a = [aj({ Quantidade: '2', De: S0, Ate: S0 })];
  const l = dr(mk(), a, [au(S0, REC), au(add(S0, 1), REC)], S0, add(S0, 1), HJ);
  eq([un(l, S0).qtd, un(l, S0).status, un(l, add(S0, 1)).qtd, un(l, add(S0, 1)).status], [2, 'negativo', 1, 'positivo']);
});
teste('ajuste Pessoa com Dias_Semana só segunda torna a terça inativa', () => {
  const a = [aj({ Dias_Semana: '1' })];
  eq(um(mk(), a, [], add(S0, 1), add(S0, 10)).status, 'inativo');
  eq(um(mk(), a, [], S0, add(S0, 10)).status, 'negativo');
});

console.log('F4: diasRotina_ modo Todos no dia');
const TODOS = (o) => mk(Object.assign({ modo: 'Todos', processos: [REC, EXP] }, o || {}));
teste('Todos: dia positivo só se todos os processos da lista foram auditados no dia', () => {
  const u = um(TODOS(), [], [au(S0, REC), au(S0, EXP)], S0, HJ);
  eq([u.status, u.falta], ['positivo', []]);
});
teste('Todos: faltando um processo o dia passado é negativo e falta lista o que ficou', () => {
  const u = um(TODOS(), [], [au(S0, REC)], S0, HJ);
  eq([u.status, u.falta], ['negativo', [EXP]]);
});
teste('Todos: hoje com processos pendentes é pendente e falta lista os pendentes', () => {
  const u = um(TODOS(), [], [au(HJ, EXP)], HJ, HJ);
  eq([u.status, u.falta], ['pendente', [REC]]);
});
teste('Todos: cobrir os processos não basta se feito < qtd', () => {
  eq(um(TODOS({ qtd: 3 }), [], [au(S0, REC), au(S0, EXP)], S0, HJ).status, 'negativo');
  eq(um(TODOS({ qtd: 3 }), [], [au(S0, REC), au(S0, EXP), au(S0, REC)], S0, HJ).status, 'positivo');
});
teste('Todos com um só processo é válido', () => eq(um(TODOS({ processos: [REC] }), [], [au(S0, REC)], S0, HJ).status, 'positivo'));
teste('Todos: a cobertura não atravessa o dia (cada dia recomeça)', () => {
  const l = dr(TODOS(), [], [au(S0, REC), au(add(S0, 1), EXP)], S0, add(S0, 1), HJ);
  eq([un(l, S0).status, un(l, add(S0, 1)).status], ['negativo', 'negativo']);
});
teste('Todos: ajuste Pessoa com Processos próprios troca a lista exigida', () => {
  eq(um(TODOS(), [aj({ Processos: REC })], [au(S0, REC)], S0, HJ).status, 'positivo');
});
teste('Todos em dia inativo ou dispensado segue inativo ou dispensado', () => {
  eq(um(TODOS(), [], [], add(S0, 5), add(S0, 10)).status, 'inativo');
  eq(um(TODOS(), [disp(S0, S0)], [], S0, add(S0, 10)).status, 'dispensado');
});

console.log('F5: diasRotina_ modo Rodizio');
const ROD = (o) => mk(Object.assign({ modo: 'Rodizio', processos: [REC, EXP, IND] }, o || {}));
teste('Rodizio: cada processo novo do ciclo conta e positivo exige feito >= qtd', () => {
  const l = dr(ROD(), [], [au(S0, REC), au(add(S0, 1), EXP)], S0, add(S0, 1), HJ);
  eq([un(l, S0).status, un(l, S0).feito, un(l, add(S0, 1)).status], ['positivo', 1, 'positivo']);
});
teste('Rodizio: repetir processo antes de cobrir a lista é repetida, não conta e o dia fica negativo', () => {
  const l = dr(ROD(), [], [au(S0, REC), au(add(S0, 1), REC)], S0, add(S0, 1), HJ);
  const u = un(l, add(S0, 1));
  eq([u.status, u.feito, u.repetidas], ['negativo', 0, [REC]]);
});
teste('Rodizio: repetida e nova no mesmo dia, só a nova conta', () => {
  const u = um(ROD({ qtd: 2 }), [], [au(S0, REC), au(S0, REC), au(S0, EXP)], S0, HJ);
  eq([u.status, u.feito, u.repetidas], ['positivo', 2, [REC]]);
});
teste('Rodizio: dia pulado não zera o ciclo (continua com o progresso)', () => {
  const l = dr(ROD(), [], [au(S0, REC), au(add(S0, 2), REC), au(add(S0, 2), EXP)], S0, add(S0, 2), HJ);
  eq([un(l, S0).status, un(l, add(S0, 1)).status], ['positivo', 'negativo']);
  const d3 = un(l, add(S0, 2));
  eq([d3.status, d3.feito, d3.repetidas], ['positivo', 1, [REC]]);
});
teste('Rodizio: ao cobrir a lista o ciclo zera e o mesmo processo volta a contar (mesmo dia)', () => {
  const u = um(ROD({ qtd: 4 }), [], [au(S0, REC), au(S0, EXP), au(S0, IND), au(S0, REC)], S0, HJ);
  eq([u.status, u.feito, u.repetidas], ['positivo', 4, []]);
});
teste('Rodizio: ciclo zerado em um dia vale no dia seguinte', () => {
  const a = [au(S0, REC), au(S0, EXP), au(S0, IND), au(add(S0, 1), REC)];
  const u = um(ROD(), [], a, add(S0, 1), HJ);
  eq([u.status, u.repetidas], ['positivo', []]);
});
teste('Rodizio: processo fora da lista não conta e não é repetida', () => {
  const u = um(ROD(), [], [au(S0, 'Sorting'), au(S0, 'Sorting')], S0, HJ);
  eq([u.status, u.feito, u.repetidas], ['negativo', 0, []]);
});
teste('Rodizio: processo fora da lista não interfere no ciclo', () => {
  const l = dr(ROD(), [], [au(S0, REC), au(S0, 'Sorting'), au(add(S0, 1), REC)], S0, add(S0, 1), HJ);
  eq(un(l, add(S0, 1)).repetidas, [REC]);
});
teste('Rodizio: hoje com ciclo em andamento é pendente e falta lista o que resta do ciclo', () => {
  const u = um(ROD({ qtd: 2 }), [], [au(HJ, REC)], HJ, HJ);
  eq([u.status, u.falta], ['pendente', [EXP, IND]]);
});
teste('Rodizio: hoje só com repetida continua pendente e traz a repetida', () => {
  const l = dr(ROD(), [], [au(S0, REC), au(HJ, REC)], S0, HJ, HJ);
  const u = un(l, HJ);
  eq([u.status, u.feito, u.repetidas], ['pendente', 0, [REC]]);
});
teste('Rodizio com um só processo é válido: cada auditoria zera o ciclo e conta', () => {
  const l = dr(ROD({ processos: [REC] }), [], [au(S0, REC), au(add(S0, 1), REC)], S0, add(S0, 1), HJ);
  eq([un(l, S0).status, un(l, add(S0, 1)).status], ['positivo', 'positivo']);
});
teste('Rodizio: auditoria em dia dispensado não entra no ciclo', () => {
  const l = dr(ROD({ processos: [REC, EXP] }), [disp(S0, S0)], [au(S0, REC), au(add(S0, 1), REC)], S0, add(S0, 1), HJ);
  eq([un(l, S0).status, un(l, add(S0, 1)).status, un(l, add(S0, 1)).repetidas], ['dispensado', 'positivo', []]);
});
teste('Rodizio: auditoria em dia inativo não entra no ciclo', () => {
  const sab = add(S0, 5), seg = add(S0, 7);
  const l = dr(ROD({ processos: [REC, EXP] }), [], [au(sab, REC), au(seg, REC)], sab, seg, add(S0, 20));
  eq([un(l, sab).status, un(l, seg).status, un(l, seg).repetidas], ['inativo', 'positivo', []]);
});
teste('Rodizio: ciclo começa no Início da meta (auditoria anterior ao Início não torna repetida)', () => {
  const ini = add(S0, 3), l = dr(ROD({ ini, processos: [REC, EXP] }), [], [au(add(S0, 1), REC), au(ini, REC)], ini, ini, add(S0, 10));
  eq([un(l, ini).status, un(l, ini).repetidas], ['positivo', []]);
});

console.log('F6: janela de 35 dias');
const HOJE_J = add(S0, 120), INI_J = S0;
const rj = (auds) => um(ROD({ ini: INI_J, processos: [REC, EXP] }), [], auds, HOJE_J, HOJE_J);
teste('janela: auditoria anterior a hoje - 35 não entra no ciclo do Rodizio', () => {
  const u = rj([au(add(HOJE_J, -36), REC), au(HOJE_J, REC)]);
  eq([u.status, u.repetidas], ['positivo', []]);
});
teste('janela: auditoria em hoje - 35 já entra no ciclo (começa em max(Início, hoje - 35))', () => {
  const u = rj([au(add(HOJE_J, -35), REC), au(HOJE_J, REC)]);
  eq([u.status, u.repetidas], ['pendente', [REC]]);
});
teste('janela: constante ROTINA_JANELA_DIAS vale 35', () => eq(AP.run('ROTINA_JANELA_DIAS'), 35));

console.log('F7: diasRotina_ Semanal');
const SEM = (o) => mk(Object.assign({ freq: 'Semanal', qtd: 3, dias: [1, 3, 5] }, o || {}));
const HS = add(S0, 16); // quarta-feira da terceira semana
const W1 = S0, W2 = add(S0, 7), W3 = add(S0, 14), W4 = add(S0, 21);
teste('Semanal: unidades são semanas ISO identificadas pela segunda-feira', () => {
  eq(dr(SEM(), [], [], add(S0, 2), add(S0, 9), HS).map((u) => u.dia), [W1, W2]);
});
teste('Semanal: auditorias nos dias ativos somam na semana e dão positivo', () => {
  const u = um(SEM(), [], [au(W1, REC), au(add(W1, 2), REC), au(add(W1, 4), EXP)], W1, HS);
  eq([u.status, u.feito, u.qtd], ['positivo', 3, 3]);
});
teste('Semanal: só contam auditorias dos dias ativos (terça, sábado e domingo ficam de fora)', () => {
  const u = um(SEM(), [], [au(W1, REC), au(add(W1, 1), REC), au(add(W1, 2), REC), au(add(W1, 5), REC), au(add(W1, 6), REC)], W1, HS);
  eq([u.status, u.feito], ['negativo', 2]);
});
teste('Semanal: semana corrente incompleta é pendente, passada é negativa, posterior é futura', () => {
  const l = dr(SEM(), [], [au(add(W3, 0), REC)], W2, W4, HS);
  eq([un(l, W2).status, un(l, W3).status, un(l, W4).status], ['negativo', 'pendente', 'futuro']);
});
teste('Semanal: excedente da semana não passa para a seguinte', () => {
  const a = [1, 2, 3, 4].map(() => au(W1, REC));
  const l = dr(SEM({ qtd: 2 }), [], a, W1, W2, HS);
  eq([un(l, W1).status, un(l, W1).feito, un(l, W2).status, un(l, W2).feito], ['positivo', 4, 'negativo', 0]);
});
teste('Semanal: semana inteira antes do Início é fora', () => eq(um(SEM({ ini: W2 }), [], [], W1, HS).status, 'fora'));
teste('Semanal: semana inteira depois do Fim é fora; a semana que contém o Fim não', () => {
  const m = SEM({ fim: add(W2, 2) });
  eq([um(m, [], [], W3, HS).status, um(m, [], [], W2, HS).status], ['fora', 'negativo']);
});
teste('Semanal: meta inativa é fora', () => eq(um(SEM({ ativa: false }), [], [], W1, HS).status, 'fora'));
teste('Semanal Livre com lista de processos só conta os da lista', () => {
  eq(um(SEM({ qtd: 1, processos: [REC] }), [], [au(W1, EXP)], W1, HS).status, 'negativo');
});
teste('Semanal: ajuste Pessoa com Dias_Semana altera quais dias contam', () => {
  const a = [aj({ Dias_Semana: '6' })];
  eq(um(SEM({ qtd: 1 }), a, [au(add(W1, 5), REC)], W1, HS).status, 'positivo');
  eq(um(SEM({ qtd: 1 }), a, [au(W1, REC)], W1, HS).status, 'negativo');
});

console.log('F8: dispensa em meta semanal (proporcional, arredonda para cima)');
const S5 = (o) => SEM(Object.assign({ qtd: 5, dias: [1, 2, 3, 4, 5] }, o || {}));
teste('Semanal: dispensa de 2 dos 5 dias ativos reduz 5 para 3', () => {
  const u = um(S5(), [disp(W1, add(W1, 1))], [], W1, HS);
  eq([u.qtd, u.status], [3, 'negativo']);
});
teste('Semanal: com a quantidade reduzida a semana fecha positiva', () => {
  const u = um(S5(), [disp(W1, add(W1, 1))], [au(add(W1, 2), REC), au(add(W1, 3), REC), au(add(W1, 4), REC)], W1, HS);
  eq([u.qtd, u.feito, u.status], [3, 3, 'positivo']);
});
teste('Semanal: arredonda para cima (qtd 3, dispensando 1, 2, 3 e 4 dos 5 dias dá 3, 2, 2 e 1)', () => {
  const m = S5({ qtd: 3 });
  const q = (n) => um(m, [disp(W1, add(W1, n - 1))], [], W1, HS).qtd;
  eq([q(1), q(2), q(3), q(4)], [3, 2, 2, 1]);
});
teste('Semanal: Dispensa com Email * e ID_Meta * também reduz', () => {
  eq(um(S5(), [disp(W1, add(W1, 1), { Email: '*', ID_Meta: '*' })], [], W1, HS).qtd, 3);
});
teste('Semanal: dispensa em dia não ativo (sábado e domingo) não reduz a quantidade', () => {
  const u = um(S5(), [disp(add(W1, 5), add(W1, 6))], [], W1, HS);
  eq([u.qtd, u.status], [5, 'negativo']);
});
teste('Semanal: semana com todos os dias ativos dispensados fica dispensado', () => {
  eq(um(S5(), [disp(W1, add(W1, 4))], [au(W1, REC)], W1, HS).status, 'dispensado');
});
teste('Semanal: a proporção usa só os dias ativos dentro da vigência (Início na quarta: 3 dias, 1 dispensado)', () => {
  const m = S5({ qtd: 3, ini: add(W1, 2) });
  eq(um(m, [disp(add(W1, 4), add(W1, 4))], [], W1, HS).qtd, 2);
});

console.log('F9: Semanal em modo Rodizio (ciclo atravessa semanas)');
const SROD = (o) => SEM(Object.assign({ modo: 'Rodizio', qtd: 1, processos: [REC, EXP] }, o || {}));
teste('Semanal Rodizio: o ciclo atravessa as semanas (repetida na semana 2, nova na 3)', () => {
  const l = dr(SROD(), [], [au(W1, REC), au(add(W2, 2), REC), au(W3, EXP)], W1, W3, HS);
  eq([un(l, W1).status, un(l, W2).status, un(l, W2).repetidas, un(l, W3).status, un(l, W3).repetidas], ['positivo', 'negativo', [REC], 'positivo', []]);
});
teste('Semanal Rodizio: auditoria em dia não ativo não entra no ciclo', () => {
  const l = dr(SROD(), [], [au(add(W1, 5), REC), au(add(W2, 0), REC)], W1, W2, HS);
  eq([un(l, W2).status, un(l, W2).repetidas], ['positivo', []]);
});
teste('Semanal Rodizio: feito só soma as contadas (repetida fora)', () => {
  const u = um(SROD({ qtd: 2 }), [], [au(W1, REC), au(add(W1, 2), REC), au(add(W1, 4), EXP)], W1, HS);
  eq([u.status, u.feito, u.repetidas], ['positivo', 2, [REC]]);
});

// ============================================================
//  Servidor
// ============================================================
const nega = (fn, re) => lanca(fn, re || /permiss|negado/i);
function doisHubs() {
  const A = novo();
  A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
  A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  [['sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2'], ['aud3@x.com', 'Audi Tres', 'Auditor', 'H2']].forEach((u) => A.ctx.anexar_('Cad_Usuarios', [u[0], u[1], u[2], 'Sim', u[3]]));
  A.run('limparCache_()');
  return A;
}
const FORM = { [REC]: { doca: '36', colaboradores: ['Ana Souza'] }, [EXP]: { doca: '01', colaboradores: ['Ana Souza'] }, [IND]: { colaboradores: ['Bruno Lima'] }, 'Separação': { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } };
/** Auditoria finalizada de `email`, `atras` dias antes de hoje (0 = hoje). */
function audS(A, email, proc, atras) {
  const r = A.audit(email, proc, { conf: 10, f: FORM[proc] });
  ok(r && r.id, 'auditoria não gravada: ' + JSON.stringify(r));
  if (atras) A.retro(r.id, atras);
  return r.id;
}
const META = (A, o) => Object.assign({ tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 1, processos: [], ini: A.dia(-10), fim: '', freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5, 6, 7], desc: '' }, o || {});
/** Cria a meta como o usuário dado e devolve o ID (lido da planilha, para não depender do retorno). */
function criaMeta(A, o, quem) {
  const ant = A.email; A.as(quem || 'ana@x.com');
  try {
    const r = A.call('salvarMeta', META(A, o));
    eq(r.ok, true, 'salvarMeta recusou: ' + JSON.stringify(r));
  } finally { A.as(ant); }
  const l = A.sheets.Metas.d.filter(naoVazia); return String(l[l.length - 1][0]);
}
const linhaMeta = (A, id) => A.sheets.Metas.d.find((l, i) => i > 0 && String(l[0]) === id);
const salvaMeta = (A, o, quem) => { A.as(quem || 'ana@x.com'); return A.call('salvarMeta', META(A, o)); };
const AJ = (A, o) => Object.assign({ tipo: 'Dispensa', idMeta: '*', email: '*', de: A.dia(0), ate: A.dia(0), motivo: 'Feriado' }, o || {});
// v11: só Site Leader e Admin gerem ajustes e dispensas (decisão do usuário), por isso o padrão é o Site Leader
const salvaAj = (A, o, quem) => { A.as(quem || 'sl@x.com'); return A.call('salvarAjusteMeta', AJ(A, o)); };
const linhasAj = (A) => A.sheets.Metas_Ajustes.d.slice(1).filter(naoVazia);
const CA = { id: 0, meta: 1, tipo: 2, email: 3, de: 4, ate: 5, procs: 6, modo: 7, qtd: 8, dias: 9, motivo: 10, por: 11, em: 12, hub: 13 };
const logs = (A) => A.sheets.Log_Atividade.d.slice(1).filter(naoVazia);
const rel = (A) => A.call('relatorio', 'auditores', A.F(), {});
const metaRel = (A, id) => { const m = rel(A).metas.find((x) => x.id === id); ok(!!m, 'meta ' + id + ' ausente do relatório'); return m; };
const IDS = (ls) => ls.map((l) => String(l[0]));

console.log('F10: salvarMeta com freq, modo e dias');
teste('salvarMeta grava Frequencia, Modo e Dias_Semana nas colunas 13 a 15 e aceita Fim vazio na rotina', () => {
  const A = novo(); const id = criaMeta(A, { freq: 'Diario', modo: 'Rodizio', processos: [REC, EXP], dias: [1, 2, 3, 4, 5], fim: '' });
  const l = linhaMeta(A, id);
  eq([String(l[12]), String(l[13]), String(l[14]), diaTxt(l[6])], ['Diario', 'Rodizio', '1,2,3,4,5', '']);
});
teste('salvarMeta devolve as metas com freq, modo e dias (números) e a meta de rotina sem Fim passa pelos filtros', () => {
  const A = novo(); const r = salvaMeta(A, { freq: 'Semanal', modo: 'Livre', dias: [2, 4], fim: '' });
  eq(r.ok, true, JSON.stringify(r));
  const m = r.metas.find((x) => x.freq === 'Semanal'); ok(!!m, 'meta de rotina sem Fim ausente do retorno');
  eq([m.freq, m.modo, m.dias], ['Semanal', 'Livre', [2, 4]]);
});
teste('salvarMeta recusa frequência inválida (erro em freq)', () => {
  const A = novo(); const r = salvaMeta(A, { freq: 'Mensal' });
  eq(r.ok, false); ok(r.erros && r.erros.freq, 'esperava erros.freq: ' + JSON.stringify(r));
});
teste('salvarMeta recusa modo inválido (erro em modo)', () => {
  const A = novo(); const r = salvaMeta(A, { modo: 'Aleatorio' });
  eq(r.ok, false); ok(r.erros && r.erros.modo, 'esperava erros.modo: ' + JSON.stringify(r));
});
[['lista vazia', []], ['dia 0', [0, 1]], ['dia 8', [1, 8]], ['dia repetido', [1, 1, 2]], ['dia não inteiro', [1.5]], ['dia texto', ['seg']]].forEach(([nome, dias]) => {
  teste('salvarMeta recusa dias da semana inválidos (' + nome + ')', () => {
    const A = novo(); const r = salvaMeta(A, { dias });
    eq(r.ok, false); ok(r.erros && r.erros.dias, 'esperava erros.dias: ' + JSON.stringify(r));
  });
});
teste('salvarMeta recusa dias que não sejam lista (texto solto)', () => {
  const A = novo(); const r = salvaMeta(A, { dias: '1,2,3' });
  eq(r.ok, false); ok(r.erros && r.erros.dias, JSON.stringify(r));
});
teste('salvarMeta recusa Todos no dia com frequência Semanal (erro em modo)', () => {
  const A = novo(); const r = salvaMeta(A, { freq: 'Semanal', modo: 'Todos', processos: [REC] });
  eq(r.ok, false); ok(r.erros && r.erros.modo, JSON.stringify(r)); eq(A.sheets.Metas.d.filter(naoVazia).length, 1, 'nada gravado');
});
teste('salvarMeta aceita Todos na Diaria e Rodizio na Semanal', () => {
  const A = novo();
  eq(salvaMeta(A, { freq: 'Diario', modo: 'Todos', processos: [REC] }).ok, true);
  eq(salvaMeta(A, { freq: 'Semanal', modo: 'Rodizio', processos: [REC, EXP] }).ok, true);
});
teste('salvarMeta recusa Rodizio sem processos (erro em processos)', () => {
  const A = novo(); const r = salvaMeta(A, { modo: 'Rodizio', processos: [] });
  eq(r.ok, false); ok(r.erros && r.erros.processos, JSON.stringify(r));
});
teste('salvarMeta recusa Todos sem processos (erro em processos)', () => {
  const A = novo(); const r = salvaMeta(A, { modo: 'Todos', processos: [] });
  eq(r.ok, false); ok(r.erros && r.erros.processos, JSON.stringify(r));
});
teste('salvarMeta aceita Rodizio e Todos com um único processo', () => {
  const A = novo();
  eq(salvaMeta(A, { modo: 'Rodizio', processos: [REC] }).ok, true);
  eq(salvaMeta(A, { modo: 'Todos', processos: [EXP] }).ok, true);
});
teste('salvarMeta recusa processo inexistente na meta de rotina', () => {
  const A = novo(); const r = salvaMeta(A, { modo: 'Rodizio', processos: ['Inexistente'] });
  eq(r.ok, false); ok(r.erros && r.erros.processos, JSON.stringify(r));
});
teste('salvarMeta: Fim vazio só vale em rotina; meta de período (freq vazia) continua exigindo Fim', () => {
  const A = novo(); const r = salvaMeta(A, { freq: '', modo: '', dias: [], fim: '' });
  eq(r.ok, false); ok(r.erros && r.erros.fim, JSON.stringify(r));
});
teste('salvarMeta em rotina: Fim informado menor que o Início é recusado e Fim inválido também', () => {
  const A = novo();
  const r = salvaMeta(A, { fim: A.dia(-20) }); eq(r.ok, false); ok(r.erros && r.erros.fim, JSON.stringify(r));
  const r2 = salvaMeta(A, { fim: '2026-02-30' }); eq(r2.ok, false); ok(r2.erros && r2.erros.fim, JSON.stringify(r2));
});
teste('salvarMeta em rotina: Início continua obrigatório e a quantidade segue de 1 a 9999', () => {
  const A = novo();
  const r = salvaMeta(A, { ini: '' }); eq(r.ok, false); ok(r.erros && r.erros.ini, JSON.stringify(r));
  [0, 10000, 1.5, ''].forEach((qtd) => { const q = salvaMeta(A, { qtd }); eq(q.ok, false); ok(q.erros && q.erros.qtd, 'qtd ' + qtd); });
});
teste('salvarMeta: freq, modo e dias inválidos juntos devolvem um erro por campo', () => {
  const A = novo(); const r = salvaMeta(A, { freq: 'X', modo: 'Y', dias: [] });
  eq(r.ok, false); ok(r.erros.freq && r.erros.dias, JSON.stringify(r));
});
teste('salvarMeta antiga (sem freq) continua igual: colunas 13 a 15 vazias e Fim obrigatório', () => {
  const A = novo(); A.as('ana@x.com');
  const r = A.call('salvarMeta', { tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 5, processos: [], ini: A.dia(-9), fim: A.dia(5), desc: 'Meta de teste' });
  eq(r.ok, true, JSON.stringify(r));
  const l = A.sheets.Metas.d.filter(naoVazia).pop();
  eq([l[12] || '', l[13] || '', l[14] || ''], ['', '', '']);
  // sem auditorias, no 10º de 15 dias, o statusMeta_ antigo (inalterado) dá em_risco
  const m = r.metas.find((x) => x.tipo === 'Pessoa'); eq([m.alvos[0].status, m.freq || ''], ['em_risco', '']);
  ok(m.alvos[0].hoje === undefined, 'meta antiga não ganha o bloco hoje');
});
teste('salvarMeta: usuário sem a permissão metas é negado', () => {
  const A = novo(); A.as('aud1@x.com'); nega(() => A.call('salvarMeta', META(A)));
});
teste('salvarMeta na edição preserva o Hub (coluna 12), o autor e a data de criação e troca as colunas 13 a 15', () => {
  const A = doisHubs(); const id = criaMeta(A, { freq: 'Diario', modo: 'Livre', processos: [] });
  const antes = linhaMeta(A, id).slice(0, 12).map(String);
  eq(antes[11], 'H1');
  const r = salvaMeta(A, { id, freq: 'Semanal', modo: 'Rodizio', processos: [REC, EXP], dias: [1, 3, 5], qtd: 4 });
  eq(r.ok, true, JSON.stringify(r));
  const l = linhaMeta(A, id);
  eq([String(l[11]), String(l[8]), String(l[9]), String(l[3])], ['H1', antes[8], antes[9], '4']);
  eq([String(l[12]), String(l[13]), String(l[14])], ['Semanal', 'Rodizio', '1,3,5']);
  eq(A.sheets.Metas.d.filter((x, i) => i > 0 && naoVazia(x)).length, 1, 'edição não duplica a linha');
});
teste('salvarMeta na edição de meta antiga mantém as colunas 1 a 12 como antes', () => {
  const A = doisHubs(); A.as('ana@x.com');
  A.call('salvarMeta', { tipo: 'Perfil', alvo: 'Auditor', qtd: 4, processos: [EXP], ini: A.dia(-9), fim: A.dia(5), desc: 'x' });
  const id = String(A.sheets.Metas.d.filter(naoVazia).pop()[0]); const antes = linhaMeta(A, id).slice(0, 12).map(String);
  A.call('salvarMeta', { id, tipo: 'Perfil', alvo: 'Auditor', qtd: 4, processos: [EXP], ini: A.dia(-9), fim: A.dia(5), desc: 'x' });
  eq(linhaMeta(A, id).slice(0, 12).map(String).filter((v, i) => i !== 9), antes.filter((v, i) => i !== 9));
});
teste('salvarMeta de meta nova recebe o Hub do carimbo normal (H2 para o Site Leader do Hub Dois)', () => {
  const A = doisHubs(); const id = criaMeta(A, { tipo: 'Pessoa', alvo: 'aud3@x.com' }, 'sl2@x.com');
  eq(String(linhaMeta(A, id)[11]), 'H2');
});

console.log('F11: salvarAjusteMeta');
teste('salvarAjusteMeta: sem a permissão metas é negado', () => {
  const A = novo(); A.as('aud1@x.com'); nega(() => A.call('salvarAjusteMeta', AJ(A)));
});
teste('salvarAjusteMeta: Dispensa para todos ("*") grava a linha com Hub carimbado, autor e data', () => {
  const A = doisHubs(); const r = salvaAj(A);
  eq(r.ok, true, JSON.stringify(r)); ok(Array.isArray(r.ajustes) && r.ajustes.length === 1, 'ajustes: ' + JSON.stringify(r.ajustes));
  const l = linhasAj(A); eq(l.length, 1);
  eq([String(l[0][CA.meta]), String(l[0][CA.tipo]), String(l[0][CA.email]), diaTxt(l[0][CA.de]), String(l[0][CA.motivo]), String(l[0][CA.hub])], ['*', 'Dispensa', '*', A.dia(0), 'Feriado', 'H1']);
  ok(String(l[0][CA.id]) !== '' && String(l[0][CA.por]) !== '' && String(l[0][CA.em]) !== '', 'ID, Criado_Por e Criado_Em preenchidos');
});
teste('salvarAjusteMeta: grava no Log_Atividade quem fez', () => {
  const A = novo(); const n = logs(A).length; salvaAj(A);
  const novos = logs(A).slice(n); eq(novos.length, 1);
  ok(/ajuste|dispensa/i.test(String(novos[0][5])), 'ação do log: ' + novos[0][5]); eq(String(novos[0][2]), 'sl@x.com');
});
teste('salvarAjusteMeta: Dispensa por pessoa é da pessoa, sem meta (ID_Meta sempre "*")', () => {
  const A = novo(); const id = criaMeta(A);
  const r = salvaAj(A, { idMeta: id, email: 'aud1@x.com' }); eq(r.ok, true, JSON.stringify(r));
  eq([String(linhasAj(A)[0][CA.meta]), String(linhasAj(A)[0][CA.email])], ['*', 'aud1@x.com']);
});
teste('salvarAjusteMeta: Dispensa exige De e Ate válidos, De <= Ate e Motivo até 200', () => {
  const A = novo();
  [[{ de: '' }, 'de'], [{ ate: '' }, 'ate'], [{ de: '2026-02-30' }, 'de'], [{ de: A.dia(2), ate: A.dia(1) }, 'ate'], [{ motivo: 'x'.repeat(201) }, 'motivo'], [{ tipo: 'Outro' }, 'tipo']].forEach(([o, campo]) => {
    const r = salvaAj(A, o); eq(r.ok, false, campo); ok(r.erros && r.erros[campo], 'esperava erros.' + campo + ': ' + JSON.stringify(r));
  });
  eq(linhasAj(A).length, 0);
});
teste('salvarAjusteMeta: "*" no e-mail ou na meta só vale na Dispensa', () => {
  const A = novo(); const id = criaMeta(A);
  const r1 = salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: '*' }); eq(r1.ok, false); ok(r1.erros && r1.erros.email, JSON.stringify(r1));
  const r2 = salvaAj(A, { tipo: 'Pessoa', idMeta: '*', email: 'aud1@x.com' }); eq(r2.ok, false); ok(r2.erros && r2.erros.idMeta, JSON.stringify(r2));
  eq(linhasAj(A).length, 0);
});
teste('salvarAjusteMeta: ajuste Pessoa válido herda campos vazios (gravados vazios) e tem De/Ate opcionais', () => {
  const A = novo(); const id = criaMeta(A, { modo: 'Livre' });
  const r = salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', de: '', ate: '', qtd: 3, motivo: '' }); eq(r.ok, true, JSON.stringify(r));
  const l = linhasAj(A)[0]; eq([String(l[CA.qtd]), String(l[CA.modo]), String(l[CA.procs]), String(l[CA.dias])], ['3', '', '', '']);
});
teste('salvarAjusteMeta: ajuste Pessoa grava Processos, Modo e Dias_Semana em texto', () => {
  const A = novo(); const id = criaMeta(A);
  const r = salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', processos: [REC, EXP], modo: 'Rodizio', dias: [1, 3] }); eq(r.ok, true, JSON.stringify(r));
  const l = linhasAj(A)[0]; eq([String(l[CA.procs]), String(l[CA.modo]), String(l[CA.dias])], [REC + ',' + EXP, 'Rodizio', '1,3']);
});
teste('salvarAjusteMeta: ajuste Pessoa exige meta de rotina existente (período antigo e inexistente recusados)', () => {
  const A = novo(); A.as('ana@x.com');
  A.call('salvarMeta', { tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 5, processos: [], ini: A.dia(-9), fim: A.dia(5) });
  const antiga = String(A.sheets.Metas.d.filter(naoVazia).pop()[0]);
  [antiga, 'MET-NAO-EXISTE'].forEach((idMeta) => { const r = salvaAj(A, { tipo: 'Pessoa', idMeta, email: 'aud1@x.com', qtd: 2 }); eq(r.ok, false, idMeta); ok(r.erros || r.msg, JSON.stringify(r)); });
  eq(linhasAj(A).length, 0);
});
teste('salvarAjusteMeta: Pessoa recusa quantidade, dias, processos e modo inválidos e Todos em meta Semanal', () => {
  const A = novo(); const id = criaMeta(A); const ids = criaMeta(A, { freq: 'Semanal', modo: 'Livre' });
  const p = (o) => salvaAj(A, Object.assign({ tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com' }, o));
  [[{ qtd: 0 }, 'qtd'], [{ qtd: 10000 }, 'qtd'], [{ dias: [0] }, 'dias'], [{ dias: [1, 1] }, 'dias'], [{ processos: ['Inexistente'] }, 'processos'], [{ modo: 'Aleatorio' }, 'modo'], [{ idMeta: ids, modo: 'Todos', processos: [REC] }, 'modo']].forEach(([o, campo]) => {
    const r = p(o); eq(r.ok, false, campo); ok(r.erros && r.erros[campo], 'esperava erros.' + campo + ': ' + JSON.stringify(r));
  });
  eq(linhasAj(A).length, 0);
});
teste('salvarAjusteMeta: Pessoa recusa e-mail inexistente, inativo ou que não é alvo da meta', () => {
  const A = novo(); const id = criaMeta(A);
  ['naoexiste@x.com', 'off@x.com', 'aud2@x.com'].forEach((email) => { const r = salvaAj(A, { tipo: 'Pessoa', idMeta: id, email, qtd: 2 }); eq(r.ok, false, email); ok(r.erros && r.erros.email, email + ' ' + JSON.stringify(r)); });
});
teste('salvarAjusteMeta: pessoa de outro Hub está fora do escopo (nega) mesmo na Dispensa', () => {
  const A = doisHubs(); const id = criaMeta(A);
  const r = salvaAj(A, { tipo: 'Dispensa', idMeta: id, email: 'aud3@x.com' }); eq(r.ok, false); ok(r.erros && r.erros.email, JSON.stringify(r));
  eq(linhasAj(A).length, 0);
});
teste('salvarAjusteMeta: edição por ID atualiza e preserva Hub, Criado_Por e Criado_Em', () => {
  const A = doisHubs(); salvaAj(A, { motivo: 'Antes' }); const antes = linhasAj(A)[0].slice();
  const r = salvaAj(A, { id: String(antes[CA.id]), motivo: 'Depois' }, 'sl@x.com'); eq(r.ok, true, JSON.stringify(r));
  const l = linhasAj(A); eq(l.length, 1);
  eq([String(l[0][CA.motivo]), String(l[0][CA.hub]), String(l[0][CA.por]), String(l[0][CA.em]), String(l[0][CA.id])], ['Depois', 'H1', String(antes[CA.por]), String(antes[CA.em]), String(antes[CA.id])]);
});
teste('salvarAjusteMeta: editar ID inexistente falha sem gravar', () => {
  const A = novo(); const r = salvaAj(A, { id: 'AJU-NAO-EXISTE' }); eq(r.ok, false); eq(linhasAj(A).length, 0);
});
teste('salvarAjusteMeta: Hub do outro Hub é carimbado (Site Leader do Hub Dois grava H2)', () => {
  const A = doisHubs(); const r = salvaAj(A, {}, 'sl2@x.com'); eq(r.ok, true, JSON.stringify(r));
  eq(String(linhasAj(A)[0][CA.hub]), 'H2');
});
teste('salvarAjusteMeta: isolamento entre Hubs na lista devolvida', () => {
  const A = doisHubs(); salvaAj(A, { motivo: 'do H1' }); const r = salvaAj(A, { motivo: 'do H2' }, 'sl2@x.com');
  eq(r.ajustes.length, 1); eq(String(r.ajustes[0].motivo || r.ajustes[0].Motivo), 'do H2');
  eq(linhasAj(A).length, 2);
});
teste('salvarAjusteMeta: meta de outro Hub não pode receber ajuste (ID de meta alheio)', () => {
  const A = doisHubs(); const id = criaMeta(A);
  const p = salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud3@x.com', qtd: 2 }, 'sl2@x.com'); eq(p.ok, false);
  eq(linhasAj(A).length, 0);
});
teste('salvarAjusteMeta: editar ajuste de outro Hub nega e não altera', () => {
  const A = doisHubs(); salvaAj(A, { motivo: 'H1' }); const id = String(linhasAj(A)[0][CA.id]);
  const r = salvaAj(A, { id, motivo: 'invasao' }, 'sl2@x.com'); eq(r.ok, false);
  eq(String(linhasAj(A)[0][CA.motivo]), 'H1');
});
teste('salvarAjusteMeta: ao gravar derruba o cache de leitura (bumpHv_) para a lista nova aparecer', () => {
  const A = novo(); const antes = A.cache.get('hv'); salvaAj(A); ok(A.cache.get('hv') !== antes, 'chave hv não mudou');
});

console.log('F12: excluirAjusteMeta');
teste('excluirAjusteMeta: sem a permissão metas é negado e a linha fica', () => {
  const A = novo(); salvaAj(A); const id = String(linhasAj(A)[0][CA.id]);
  A.as('aud1@x.com'); nega(() => A.call('excluirAjusteMeta', id)); eq(linhasAj(A).length, 1);
});
teste('excluirAjusteMeta: remove a linha, registra no log e devolve a lista', () => {
  const A = novo(); salvaAj(A); salvaAj(A, { motivo: 'outro' }); const id = String(linhasAj(A)[0][CA.id]); const n = logs(A).length;
  A.as('sl@x.com'); const r = A.call('excluirAjusteMeta', id);
  eq(r.ok, true, JSON.stringify(r)); eq(r.ajustes.length, 1); eq(IDS(linhasAj(A)).includes(id), false);
  const novos = logs(A).slice(n); eq(novos.length, 1); ok(/ajuste|dispensa/i.test(String(novos[0][5])), String(novos[0][5]));
});
teste('excluirAjusteMeta: ID inexistente devolve ok false', () => {
  const A = novo(); A.as('sl@x.com'); eq(A.call('excluirAjusteMeta', 'AJU-NAO-EXISTE').ok, false);
});
teste('excluirAjusteMeta: ajuste de outro Hub nega e a linha permanece', () => {
  const A = doisHubs(); salvaAj(A); const id = String(linhasAj(A)[0][CA.id]);
  A.as('sl2@x.com'); eq(A.call('excluirAjusteMeta', id).ok, false); eq(linhasAj(A).length, 1);
});
teste('excluirAjusteMeta: ajuste do Hub com e-mail fora do escopo visível nega; "*" é permitido', () => {
  const A = doisHubs(); salvaAj(A);
  A.sheets.Metas_Ajustes.d.push(['AJU-FORA', '*', 'Dispensa', 'aud3@x.com', A.dia(0), A.dia(0), '', '', '', '', '', 'ana', A.dia(0) + ' 10:00:00', 'H1']); A.run('limparCache_()');
  A.as('sl@x.com'); eq(A.call('excluirAjusteMeta', 'AJU-FORA').ok, false);
  eq(A.call('excluirAjusteMeta', String(linhasAj(A)[0][CA.id])).ok, true);
  eq(IDS(linhasAj(A)), ['AJU-FORA']);
});

console.log('F13: relatório de auditores devolve ajustes');
teste('relatório auditores: quem tem metas recebe a lista de ajustes do próprio Hub', () => {
  const A = doisHubs(); salvaAj(A, { motivo: 'H1' }); salvaAj(A, { motivo: 'H2' }, 'sl2@x.com');
  A.as('sl@x.com'); const r = rel(A); ok(Array.isArray(r.ajustes), 'ajustes ausente'); eq(r.ajustes.length, 1);
  A.as('sl2@x.com'); eq(rel(A).ajustes.length, 1);
});
teste('relatório auditores: sem a permissão metas não devolve os ajustes', () => {
  const A = novo(); salvaAj(A);
  A.as('owner@x.com');
  A.call('salvarPerfil', { nome: 'Leitor', desc: 't', perms: ['exportar'], telas: ['auditores'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['leitor@x.com', 'Leitor', 'Leitor', 'Sim']); A.run('limparCache_()');
  A.as('leitor@x.com'); const r = rel(A); ok(r.ajustes === undefined || r.ajustes.length === 0, 'não podia ver ajustes: ' + JSON.stringify(r.ajustes));
});

console.log('F14: avisoRotina');
const procMeta = (a) => (a && typeof a.meta === 'object' && a.meta ? a.meta.id : a.meta);
const aviso = (A, proc, quem) => { A.as(quem || 'aud1@x.com'); return A.call('avisoRotina', proc); };
teste('avisoRotina: sem a permissão auditar é negado', () => {
  const A = novo(); A.as('owner@x.com');
  A.call('salvarPerfil', { nome: 'Leitor', desc: 't', perms: ['exportar'], telas: ['auditores'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['leitor@x.com', 'Leitor', 'Leitor', 'Sim']); A.run('limparCache_()');
  A.as('leitor@x.com'); nega(() => A.call('avisoRotina', REC));
});
teste('avisoRotina: Rodizio com o processo já coberto no ciclo avisa repetida', () => {
  const A = novo(); const id = criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP] }); audS(A, 'aud1@x.com', REC);
  const r = aviso(A, REC); eq(r.avisos.length, 1, JSON.stringify(r));
  eq([procMeta(r.avisos[0]), r.avisos[0].tipo], [id, 'repetida']); ok((r.avisos[0].procs || []).includes(REC), 'procs: ' + JSON.stringify(r.avisos[0].procs));
});
teste('avisoRotina: Rodizio com processo ainda não coberto não avisa', () => {
  const A = novo(); criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP] }); audS(A, 'aud1@x.com', REC);
  eq(aviso(A, EXP).avisos, []);
});
teste('avisoRotina: Rodizio, processo fora da lista não avisa repetida', () => {
  const A = novo(); criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP] }); audS(A, 'aud1@x.com', IND);
  eq(aviso(A, IND).avisos, []);
});
teste('avisoRotina: Todos no dia com processos pendentes hoje avisa faltam', () => {
  const A = novo(); const id = criaMeta(A, { modo: 'Todos', processos: [REC, EXP, IND] }); audS(A, 'aud1@x.com', REC);
  const r = aviso(A, EXP); const f = r.avisos.find((x) => x.tipo === 'faltam'); ok(!!f, JSON.stringify(r));
  eq(procMeta(f), id); ok(f.procs.includes(IND) && !f.procs.includes(REC), 'procs: ' + JSON.stringify(f.procs));
});
teste('avisoRotina: Todos já completo hoje não avisa faltam', () => {
  const A = novo(); criaMeta(A, { modo: 'Todos', processos: [REC, EXP] }); audS(A, 'aud1@x.com', REC); audS(A, 'aud1@x.com', EXP);
  eq(aviso(A, REC).avisos.filter((x) => x.tipo === 'faltam'), []);
});
teste('avisoRotina: meta Livre nunca avisa', () => {
  const A = novo(); criaMeta(A, { modo: 'Livre' }); audS(A, 'aud1@x.com', REC); eq(aviso(A, REC).avisos, []);
});
teste('avisoRotina: processo inválido ou vazio devolve avisos vazios sem erro', () => {
  const A = novo(); criaMeta(A, { modo: 'Rodizio', processos: [REC] }); audS(A, 'aud1@x.com', REC);
  ['Inexistente', '', null, undefined, 42, [REC], { a: 1 }].forEach((p) => eq(aviso(A, p), { avisos: [] }, JSON.stringify(p)));
});
teste('avisoRotina: só considera os dados de quem chama (outra pessoa não vê o ciclo do auditor)', () => {
  const A = novo(); criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP] }); audS(A, 'aud1@x.com', REC);
  eq(aviso(A, REC, 'aud2@x.com').avisos, []);
});
teste('avisoRotina: meta inativa ou que ainda não começou não gera aviso', () => {
  const A = novo(); criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP], ini: A.dia(5), fim: A.dia(20) }); audS(A, 'aud1@x.com', REC);
  eq(aviso(A, REC).avisos, []);
});
teste('avisoRotina: auditoria de dia anterior ainda conta no ciclo do Rodizio (o ciclo atravessa os dias)', () => {
  const A = novo(); criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP] }); audS(A, 'aud1@x.com', REC, 2);
  eq(aviso(A, REC).avisos.map((x) => x.tipo), ['repetida']);
});

console.log('F15: minhasMetas com rotina');
teste('minhasMetas: meta de rotina traz rotina, hoje (status, feito, qtd, falta, repetidas) e ult7', () => {
  const A = novo(); const id = criaMeta(A, { qtd: 1 }); audS(A, 'aud1@x.com', REC); audS(A, 'aud1@x.com', EXP, 2);
  A.as('aud1@x.com'); const m = A.call('minhasMetas').find((x) => x.id === id); ok(!!m, 'meta de rotina ausente');
  eq(m.rotina, true); eq([m.hoje.status, m.hoje.feito, m.hoje.qtd, m.hoje.falta, m.hoje.repetidas], ['positivo', 1, 1, [], []]);
  eq(m.ult7.length, 7); eq(m.ult7.map((u) => u.dia).sort(), [-6, -5, -4, -3, -2, -1, 0].map((n) => A.dia(n)));
  const st = Object.fromEntries(m.ult7.map((u) => [u.dia, u.status]));
  eq([st[A.dia(0)], st[A.dia(-1)], st[A.dia(-2)]], ['positivo', 'negativo', 'positivo']);
});
teste('minhasMetas: hoje sem auditoria é pendente', () => {
  const A = novo(); const id = criaMeta(A); A.as('aud1@x.com');
  eq(A.call('minhasMetas').find((x) => x.id === id).hoje.status, 'pendente');
});
teste('minhasMetas: meta de rotina sem Fim aparece; inativa e de outra pessoa não', () => {
  const A = novo(); const id = criaMeta(A, { fim: '' }); criaMeta(A, { alvo: 'aud2@x.com' }); criaMeta(A, { ativa: false });
  A.as('aud1@x.com'); const ids = A.call('minhasMetas').map((x) => x.id); eq(ids.includes(id), true);
  eq(ids.length, 1, JSON.stringify(ids));
});
teste('minhasMetas: Rodizio mostra o que falta no ciclo e as repetidas de hoje', () => {
  const A = novo(); const id = criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP, IND] }); audS(A, 'aud1@x.com', REC); audS(A, 'aud1@x.com', REC);
  A.as('aud1@x.com'); const m = A.call('minhasMetas').find((x) => x.id === id);
  eq([m.hoje.falta, m.hoje.repetidas], [[EXP, IND], [REC]]);
});
teste('minhasMetas: Todos mostra o que falta hoje', () => {
  const A = novo(); const id = criaMeta(A, { modo: 'Todos', processos: [REC, EXP] }); audS(A, 'aud1@x.com', EXP);
  A.as('aud1@x.com'); const m = A.call('minhasMetas').find((x) => x.id === id); eq([m.hoje.status, m.hoje.falta], ['pendente', [REC]]);
});
teste('minhasMetas: meta por perfil de rotina também chega ao auditor', () => {
  const A = novo(); const id = criaMeta(A, { tipo: 'Perfil', alvo: 'Auditor' });
  A.as('aud2@x.com'); eq(A.call('minhasMetas').some((x) => x.id === id && x.rotina === true), true);
});
teste('minhasMetas: ajuste de dispensa para hoje aparece como "fora" para o próprio auditor', () => {
  const A = novo(); const id = criaMeta(A); salvaAj(A, { idMeta: id, email: 'aud1@x.com' });
  A.as('aud1@x.com'); eq(A.call('minhasMetas').find((x) => x.id === id).hoje.status, 'fora'); // só Site Leader e Admin veem a dispensa (lote 21)
});
teste('minhasMetas: Semanal usa semanas (ult7 com segundas-feiras, a última é a semana corrente)', () => {
  const A = novo(); const id = criaMeta(A, { freq: 'Semanal', qtd: 1, ini: A.dia(-70) }); audS(A, 'aud1@x.com', REC);
  A.as('aud1@x.com'); const m = A.call('minhasMetas').find((x) => x.id === id);
  eq(m.ult7.length, 7); const dias = m.ult7.map((u) => u.dia).sort();
  eq(dias[6], segundaDe(A.dia(0))); eq(dias.every((d) => segundaDe(d) === d), true); eq(m.hoje.status, 'positivo');
});
teste('minhasMetas: meta antiga continua sem rotina e com os mesmos campos', () => {
  const A = novo(); A.as('ana@x.com');
  A.call('salvarMeta', { tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 5, processos: [], ini: A.dia(-9), fim: A.dia(5) });
  audS(A, 'aud1@x.com', REC); A.as('aud1@x.com'); const m = A.call('minhasMetas')[0];
  eq([m.feito, m.status, !!m.rotina, m.hoje === undefined, m.ult7 === undefined], [1, 'em_risco', false, true, true]);
});

console.log('F16: metasProgresso_ (relatório de auditores) com rotina');
teste('metasProgresso_: alvo de rotina traz hoje, feito, qtdHoje, falta, positivos e exigidos; status = status de hoje', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-9) }); audS(A, 'aud1@x.com', REC); audS(A, 'aud1@x.com', REC, 1); audS(A, 'aud1@x.com', EXP, 2);
  A.as('ana@x.com'); const al = metaRel(A, id).alvos.find((x) => x.email === 'aud1@x.com');
  eq([al.hoje, al.status, al.feito, al.qtdHoje, al.falta, al.positivos, al.exigidos], ['positivo', 'positivo', 1, 1, [], 3, 10]);
});
teste('metasProgresso_: hoje pendente não entra em exigidos', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-9) }); audS(A, 'aud1@x.com', REC, 1); audS(A, 'aud1@x.com', REC, 2);
  A.as('ana@x.com'); const al = metaRel(A, id).alvos.find((x) => x.email === 'aud1@x.com');
  eq([al.hoje, al.status, al.positivos, al.exigidos], ['pendente', 'pendente', 2, 9]);
});
teste('metasProgresso_: janela de 30 dias (hoje - 29 até hoje) com meta antiga e sem auditorias: 0 de 29 exigidos', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-60) });
  A.as('ana@x.com'); const al = metaRel(A, id).alvos.find((x) => x.email === 'aud1@x.com');
  eq([al.positivos, al.exigidos], [0, 29]);
});
teste('metasProgresso_: dias inativos e dispensados não entram nos exigidos', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-9), dias: [1, 2, 3, 4, 5, 6, 7] }); salvaAj(A, { idMeta: id, email: 'aud1@x.com', de: A.dia(-3), ate: A.dia(-2) });
  A.as('ana@x.com'); const al = metaRel(A, id).alvos.find((x) => x.email === 'aud1@x.com'); eq(al.exigidos, 7);
});
teste('metasProgresso_: Rodizio traz falta do ciclo; Todos traz falta do dia', () => {
  const A = novo(); const r = criaMeta(A, { modo: 'Rodizio', processos: [REC, EXP] }); const t = criaMeta(A, { modo: 'Todos', processos: [REC, IND] }); audS(A, 'aud1@x.com', REC);
  A.as('ana@x.com'); eq(metaRel(A, r).alvos.find((x) => x.email === 'aud1@x.com').falta, [EXP]); eq(metaRel(A, t).alvos.find((x) => x.email === 'aud1@x.com').falta, [IND]);
});
teste('metasProgresso_: meta de rotina sem Fim aparece mesmo com Início antigo', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-400), fim: '' }); A.as('ana@x.com'); ok(!!metaRel(A, id));
});
teste('metasProgresso_: meta de rotina com Fim há mais de 90 dias sai (mesmo filtro das antigas)', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-200), fim: A.dia(-100) }); A.as('ana@x.com');
  eq(rel(A).metas.some((x) => x.id === id), false);
});
teste('metasProgresso_: meta antiga não ganha os campos novos nos alvos', () => {
  const A = novo(); A.as('ana@x.com');
  A.call('salvarMeta', { tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 5, processos: [], ini: A.dia(-9), fim: A.dia(5) });
  const al = rel(A).metas[0].alvos[0]; eq([al.hoje, al.positivos, al.exigidos, al.qtdHoje], [undefined, undefined, undefined, undefined]);
});
teste('metasProgresso_: meta por perfil lista os alvos do Hub e o ajuste Pessoa muda a quantidade de hoje', () => {
  const A = novo(); const id = criaMeta(A, { tipo: 'Perfil', alvo: 'Auditor', qtd: 1 }); salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', de: '', ate: '', qtd: 3, motivo: '' });
  const al = metaRel(A, id).alvos; eq(al.map((x) => x.email).sort(), ['aud1@x.com', 'aud2@x.com']);
  eq([al.find((x) => x.email === 'aud1@x.com').qtdHoje, al.find((x) => x.email === 'aud2@x.com').qtdHoje], [3, 1]);
});

console.log('F17: naoCumpriram_');
const nc = (A, quem, dia) => { A.as(quem); A.run('limparCache_()'); return A.J(A.ctx.naoCumpriram_(A.ctx.acesso_(), dia)); };
teste('naoCumpriram_: devolve quem ficou negativo ontem com email, nome, idMeta, status, feito, qtd e falta', () => {
  const A = novo(); const id = criaMeta(A, { tipo: 'Perfil', alvo: 'Auditor' }); audS(A, 'aud1@x.com', REC, 1);
  const r = nc(A, 'ana@x.com', A.dia(-1)); eq(r, [{ email: 'aud2@x.com', nome: 'Audi Dois', idMeta: id, status: 'negativo', feito: 0, qtd: 1, falta: [] }]);
});
teste('naoCumpriram_: hoje conta pendente e some quando a pessoa cumpre', () => {
  const A = novo(); criaMeta(A, { tipo: 'Perfil', alvo: 'Auditor' }); audS(A, 'aud1@x.com', REC);
  const r = nc(A, 'ana@x.com', A.dia(0)); eq(r.map((x) => [x.email, x.status]), [['aud2@x.com', 'pendente']]);
});
teste('naoCumpriram_: dia dispensado, inativo ou fora da vigência não entra', () => {
  const A = novo(); const id = criaMeta(A, { tipo: 'Perfil', alvo: 'Auditor', ini: A.dia(-5) }); salvaAj(A, { idMeta: id, email: '*', de: A.dia(-1), ate: A.dia(-1) });
  eq(nc(A, 'ana@x.com', A.dia(-1)), []); eq(nc(A, 'ana@x.com', A.dia(-8)), []);
});
teste('naoCumpriram_: Todos informa o que faltou no dia', () => {
  const A = novo(); criaMeta(A, { tipo: 'Pessoa', alvo: 'aud1@x.com', modo: 'Todos', processos: [REC, EXP] }); audS(A, 'aud1@x.com', REC, 1);
  const r = nc(A, 'ana@x.com', A.dia(-1)); eq([r.length, r[0].falta, r[0].feito], [1, [EXP], 1]);
});
teste('naoCumpriram_: semana contendo o dia, negativa, entra uma vez por pessoa e meta', () => {
  const A = novo(); criaMeta(A, { tipo: 'Pessoa', alvo: 'aud1@x.com', freq: 'Semanal', qtd: 2, ini: A.dia(-60) });
  const r = nc(A, 'ana@x.com', add(segundaDe(A.dia(0)), -4)); eq(r.map((x) => [x.email, x.status, x.qtd]), [['aud1@x.com', 'negativo', 2]]);
});
teste('naoCumpriram_: ignora usuário inativo e quem não é alvo da meta', () => {
  const A = novo(); criaMeta(A, { tipo: 'Pessoa', alvo: 'aud1@x.com' });
  eq(nc(A, 'ana@x.com', A.dia(-1)).map((x) => x.email), ['aud1@x.com']);
  A.sheets.Cad_Usuarios.d.find((l, i) => i > 0 && l[0] === 'aud1@x.com')[3] = 'Não'; A.run('limparCache_()');
  eq(nc(A, 'ana@x.com', A.dia(-1)), []);
});
teste('naoCumpriram_: respeita o Hub (Site Leader de um Hub não vê pessoas nem metas do outro)', () => {
  const A = doisHubs(); criaMeta(A, { tipo: 'Perfil', alvo: 'Auditor' });
  eq(nc(A, 'ana@x.com', A.dia(-1)).map((x) => x.email).sort(), ['aud1@x.com', 'aud2@x.com']);
  eq(nc(A, 'sl2@x.com', A.dia(-1)), []);
  const id2 = criaMeta(A, { tipo: 'Perfil', alvo: 'Auditor' }, 'sl2@x.com');
  eq(nc(A, 'sl2@x.com', A.dia(-1)).map((x) => [x.email, x.idMeta]), [['aud3@x.com', id2]]);
});
teste('naoCumpriram_: respeita o escopo de usuários visíveis do ator', () => {
  const A = doisHubs(); criaMeta(A, { tipo: 'Pessoa', alvo: 'aud3@x.com' }, 'sl2@x.com');
  eq(nc(A, 'ana@x.com', A.dia(-1)), []);
});
teste('naoCumpriram_: meta de período antiga não gera linha', () => {
  const A = novo(); A.as('ana@x.com'); A.call('salvarMeta', { tipo: 'Perfil', alvo: 'Auditor', qtd: 5, processos: [], ini: A.dia(-9), fim: A.dia(5) });
  eq(nc(A, 'ana@x.com', A.dia(-1)), []);
});

console.log('F18: chamadas diretas pelo navegador (A.call)');
teste('A.call salvarAjusteMeta: sem argumento ou com tipos errados devolve ok false e não grava', () => {
  const A = novo(); A.as('sl@x.com');
  [undefined, null, 'texto', 7, [], { tipo: ['Dispensa'] }, { tipo: 'Dispensa', email: { a: 1 }, de: 5, ate: [] }].forEach((x) => { const r = A.call('salvarAjusteMeta', x); eq(r.ok, false, JSON.stringify(x)); });
  eq(linhasAj(A).length, 0);
});
teste('A.call salvarAjusteMeta: resposta é serializável e sem campos internos', () => {
  const A = novo(); const r = salvaAj(A); eq(JSON.parse(JSON.stringify(r)), r); ok(!JSON.stringify(r).includes('_row'), 'vazou _row');
});
teste('A.call excluirAjusteMeta: id vazio, objeto ou lista devolvem ok false sem apagar nada', () => {
  const A = novo(); salvaAj(A); A.as('sl@x.com');
  [undefined, null, '', {}, [], ['x'], 5].forEach((x) => eq(A.call('excluirAjusteMeta', x).ok, false, JSON.stringify(x)));
  eq(linhasAj(A).length, 1);
});
teste('A.call avisoRotina: devolve { avisos: [] } com e sem metas de rotina', () => {
  const A = novo(); eq(aviso(A, REC), { avisos: [] });
});
teste('A.call das três públicas novas sem login (e-mail vazio) é negado', () => {
  const A = novo(); A.as('');
  ['salvarAjusteMeta', 'excluirAjusteMeta', 'avisoRotina'].forEach((fn) => nega(() => A.call(fn, fn === 'avisoRotina' ? REC : fn === 'excluirAjusteMeta' ? 'x' : AJ(A)), /negado|permiss/i));
});
teste('A.call das três públicas novas por usuário não cadastrado é negado', () => {
  const A = novo(); A.as('intruso@x.com');
  ['salvarAjusteMeta', 'excluirAjusteMeta', 'avisoRotina'].forEach((fn) => nega(() => A.call(fn, fn === 'avisoRotina' ? REC : fn === 'excluirAjusteMeta' ? 'x' : AJ(A)), /negado|permiss/i));
});
teste('A.call salvarAjusteMeta e excluirAjusteMeta: Auditor só tem auditar, então é negado; avisoRotina é permitido', () => {
  const A = novo(); A.as('aud1@x.com');
  nega(() => A.call('salvarAjusteMeta', AJ(A))); nega(() => A.call('excluirAjusteMeta', 'x')); eq(A.call('avisoRotina', REC), { avisos: [] });
});

console.log('F19: regras do usuário (Site Leader e Admin, dispensa sem meta, só quem audita)');
/** Cria um perfil e um usuário ativo com ele, como o dono. */
function perfilUsuario(A, nome, email, perms, procs) {
  A.as('owner@x.com');
  const r = A.call('salvarPerfil', { nome, desc: 't', perms, telas: ['auditores'], escopo: { modo: 'todos', processos: procs || [], turnos: [] } }, true); eq(r.ok, true, JSON.stringify(r));
  A.ctx.anexar_('Cad_Usuarios', [email, nome + ' Usuário', nome, 'Sim']); A.run('limparCache_()');
}
teste('ajustes: Analista com a permissão metas é negado ao salvar e ao excluir e não recebe a lista', () => {
  const A = novo(); salvaAj(A); const id = String(linhasAj(A)[0][CA.id]);
  A.as('ana@x.com');
  nega(() => A.call('salvarAjusteMeta', AJ(A)), /permiss/i); nega(() => A.call('excluirAjusteMeta', id), /permiss/i);
  eq(linhasAj(A).length, 1);
  const r = rel(A); eq([r.podeAjustes, r.ajustes], [false, undefined]);
});
teste('ajustes: o dono (Admin) grava e o Site Leader recebe podeAjustes e a lista', () => {
  const A = novo(); eq(salvaAj(A, {}, 'owner@x.com').ok, true);
  A.as('sl@x.com'); const r = rel(A); eq([r.podeAjustes, r.ajustes.length], [true, 1]);
});
teste('ajustes: dispensa e exceção só para quem audita (usuário sem a permissão auditar é recusado)', () => {
  const A = novo(); perfilUsuario(A, 'Leitor', 'leitor@x.com', ['exportar']);
  const r = salvaAj(A, { email: 'leitor@x.com' }); eq(r.ok, false); ok(r.erros && r.erros.email, JSON.stringify(r));
  eq(salvaAj(A, { email: 'aud1@x.com' }).ok, true);
  eq(linhasAj(A).length, 1);
});
teste('ajustes: dispensa grava ID_Meta "*" mesmo quando o navegador manda uma meta', () => {
  const A = novo(); const id = criaMeta(A);
  eq(salvaAj(A, { email: 'aud1@x.com', idMeta: id }).ok, true); eq(String(linhasAj(A)[0][CA.meta]), '*');
});
teste('excluirMeta: remove as exceções por pessoa da meta e mantém as dispensas e as exceções de outras metas', () => {
  const A = novo(); const id = criaMeta(A); const outra = criaMeta(A, { qtd: 2 });
  eq(salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', qtd: 3 }).ok, true);
  eq(salvaAj(A, { tipo: 'Pessoa', idMeta: outra, email: 'aud1@x.com', qtd: 4 }).ok, true);
  eq(salvaAj(A, { email: 'aud1@x.com' }).ok, true);
  const n = logs(A).length;
  // v11 (decisão do usuário): quem não gere ajustes não exclui meta com exceções; o Site Leader exclui e elas saem junto
  A.as('ana@x.com'); const neg = A.call('excluirMeta', id); eq(neg.ok, false); ok(/Site Leader ou Admin/.test(neg.msg), neg.msg); eq(linhasAj(A).length, 3);
  const n2 = logs(A).length; A.as('sl@x.com'); const r = A.call('excluirMeta', id); eq(r.ok, true); ok(Array.isArray(r.ajustes) && r.ajustes.length === 2 && Array.isArray(r.metas), 'devolve ajustes e metas');
  eq(linhasAj(A).map((l) => [String(l[CA.tipo]), String(l[CA.meta])]), [['Pessoa', outra], ['Dispensa', '*']]);
  const lg = logs(A).slice(n2); eq([lg.length, String(lg[0][5])], [1, 'Meta excluída']); ok(/^1 de 1 exceç/.test(String(lg[0][7])), 'detalhe do log: ' + lg[0][7]); ok(n2 >= n);
});
teste('salvarMeta: meta por pessoa com início dentro de uma dispensa dela é recusada', () => {
  const A = novo(); eq(salvaAj(A, { email: 'aud1@x.com', de: A.dia(-12), ate: A.dia(-8) }).ok, true);
  const r = salvaMeta(A, { ini: A.dia(-10) }); eq(r.ok, false); ok(r.erros && r.erros.ini, JSON.stringify(r));
  eq(A.sheets.Metas.d.filter((x, i) => i > 0 && naoVazia(x)).length, 0);
  eq(salvaMeta(A, { ini: A.dia(-7) }).ok, true, 'início fora da dispensa passa');
});
teste('salvarMeta: a recusa por dispensa não vale para meta por perfil nem para edição que mantém o início', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-10) });
  eq(salvaAj(A, { email: 'aud1@x.com', de: A.dia(-12), ate: A.dia(-8) }).ok, true);
  eq(salvaMeta(A, { id, ini: A.dia(-10), qtd: 2 }).ok, true, 'edição com o mesmo início');
  eq(salvaMeta(A, { id, ini: A.dia(-9), qtd: 2 }).ok, false, 'edição que leva o início para dentro da dispensa');
  eq(salvaMeta(A, { tipo: 'Perfil', alvo: 'Auditor', ini: A.dia(-10) }).ok, true, 'meta por perfil');
});
teste('metasProgresso_: o cumprimento conta auditorias finalizadas fora do escopo de processos de quem consulta', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-3) }); audS(A, 'aud1@x.com', EXP);
  perfilUsuario(A, 'GestorRec', 'gestor@x.com', ['metas'], [REC]);
  A.as('gestor@x.com'); const al = metaRel(A, id).alvos.find((x) => x.email === 'aud1@x.com');
  eq([al.feito, al.hoje], [1, 'positivo']);
});
teste('naoCumpriram_: dia inválido ou futuro lança erro', () => {
  const A = novo(); criaMeta(A);
  ['2026-02-30', 'x', '', A.dia(1)].forEach((d) => lanca(() => nc(A, 'sl@x.com', d), null, String(d)));
});

console.log('F20: decisões da revisão (editar meta com exceções, mensagem da dispensa, retorno com metas)');
teste('salvarMeta: trocar a pessoa de uma meta mantendo o início também respeita a dispensa da pessoa nova', () => {
  const A = novo(); const id = criaMeta(A, { ini: A.dia(-10) });
  eq(salvaAj(A, { email: 'aud2@x.com', de: A.dia(-12), ate: A.dia(-8) }).ok, true);
  const r = salvaMeta(A, { id, alvo: 'aud2@x.com', ini: A.dia(-10) }, 'sl@x.com'); eq(r.ok, false); ok(r.erros && /dispensado/.test(r.erros.ini), JSON.stringify(r));
});
teste('salvarMeta: quem não gere ajustes recebe mensagem que não revela a dispensa', () => {
  const A = novo(); eq(salvaAj(A, { email: 'aud1@x.com', de: A.dia(-12), ate: A.dia(-8) }).ok, true);
  const r = salvaMeta(A, { ini: A.dia(-10) }); eq(r.ok, false); eq(r.erros.ini, 'Informe a data inicial.'); // a mesma mensagem de uma data inicial inválida
});
teste('salvarMeta: passar a meta de rotina para Período apaga as exceções dela (Site Leader) e registra no log', () => {
  const A = novo(); const id = criaMeta(A); eq(salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', qtd: 3 }).ok, true); eq(salvaAj(A, { email: 'aud1@x.com' }).ok, true);
  const n = logs(A).length; const r = salvaMeta(A, { id, freq: '', modo: '', dias: [], fim: A.dia(5) }, 'sl@x.com'); eq(r.ok, true, JSON.stringify(r));
  eq(linhasAj(A).map((l) => String(l[CA.tipo])), ['Dispensa']); ok(/1 de 1 exceç/.test(String(logs(A).slice(n)[0][7])), String(logs(A).slice(n)[0][7]));
});
teste('salvarMeta: trocar o alvo de meta com exceções é negado a quem não gere ajustes e nada muda', () => {
  const A = novo(); const id = criaMeta(A); eq(salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', qtd: 3 }).ok, true);
  const antes = linhaMeta(A, id).map(String); const r = salvaMeta(A, { id, alvo: 'aud2@x.com' }); eq(r.ok, false); ok(/Site Leader ou Admin/.test(r.msg), JSON.stringify(r));
  eq(linhaMeta(A, id).map(String), antes); eq(linhasAj(A).length, 1);
});
teste('salvarMeta: editar só a quantidade mantém as exceções', () => {
  const A = novo(); const id = criaMeta(A); eq(salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', qtd: 3 }).ok, true);
  eq(salvaMeta(A, { id, qtd: 2 }).ok, true); eq(linhasAj(A).length, 1);
});
teste('salvarAjusteMeta e excluirAjusteMeta devolvem as metas recalculadas (dispensa de hoje aparece no progresso)', () => {
  const A = novo(); const id = criaMeta(A); const r = salvaAj(A, { email: 'aud1@x.com' });
  eq(r.ok, true); const al = r.metas.find((m) => m.id === id).alvos.find((x) => x.email === 'aud1@x.com'); eq(al.hoje, 'dispensado');
  A.as('sl@x.com'); const x = A.call('excluirAjusteMeta', String(linhasAj(A)[0][CA.id])); eq(x.ok, true); ok(Array.isArray(x.metas), 'metas na exclusão');
});
teste('salvarAjusteMeta: id que não é texto é recusado sem gravar; processos repetidos são gravados uma vez', () => {
  const A = novo(); const id = criaMeta(A);
  [{ a: 1 }, ['x'], 5, true].forEach((v) => { const r = salvaAj(A, { id: v }); eq(r.ok, false, JSON.stringify(v)); });
  eq(linhasAj(A).length, 0);
  eq(salvaAj(A, { tipo: 'Pessoa', idMeta: id, email: 'aud1@x.com', processos: [REC, REC] }).ok, true); eq(String(linhasAj(A)[0][CA.procs]), REC);
});
teste('avisoRotina: segunda chamada usa o cache e uma auditoria nova troca a versão dos dados', () => {
  const A = novo(); criaMeta(A, { modo: 'Rodizio', processos: [REC, IND] });
  eq(aviso(A, REC).avisos.length, 0); audS(A, 'aud1@x.com', REC);
  eq(aviso(A, REC).avisos.map((x) => x.tipo), ['repetida']);
});

resumo();
