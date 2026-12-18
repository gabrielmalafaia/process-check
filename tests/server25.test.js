// v11.5 (Tarefa 5): plano da cascata de inativação (função pura) e prévia da confirmação (só leitura).
const { T, eq, ok, nega, fim } = require('./lib.js');
const { cenario } = require('./seed.js');

const M = (id, procs, o) => Object.assign({ _row: 0, ID_Meta: id, Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Processos: procs, Inicio: '2026-12-01', Fim: '2026-12-31', Descricao: '', Ativa: 'Sim', Hub: 'H1', Frequencia: '' }, o);
const L = (id, procs, o) => Object.assign({ _row: 0, ID_Meta: id, Lider_Nome: 'Carlos Lider', Processos: procs, Fim: '2026-12-31', Descricao: '', Status: 'Ativa', Hub: 'H1' }, o);
const J = (id, idMeta, procs, o) => Object.assign({ _row: 0, ID_Ajuste: id, ID_Meta: idMeta, Tipo: 'Pessoa', Processos: procs, Hub: 'H1' }, o);
const HOJE = '2026-12-14';
const plano = (A, metas, lider, ajustes) => A.ctx.planoInativacao_('Compra', { metas: metas || [], lider: lider || [], ajustes: ajustes || [] }, HOJE);
const ids = (l) => l.map((x) => x.id);
const doisHubs = () => {
  const A = cenario(); A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']); A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  return A;
};
const linhaDe = (A, aba, o) => A.run('ABAS.' + aba).map((c) => (c in o ? o[c] : ''));

T('meta ativa só com o processo vai para canceladas', () => {
  const p = plano(cenario(), [M('m1', 'Compra')]);
  eq(ids(p.metas.canceladas), ['m1']); eq(p.metas.alteradas, []);
});
T('meta com o processo e outros só perde o processo, ordem mantida', () => {
  const A = cenario();
  eq(plano(A, [M('m2', 'Sorting,Compra,Expedição')]).metas.alteradas[0], { row: 0, id: 'm2', hub: 'H1', rotulo: 'aud1@x.com', antes: 'Sorting,Compra,Expedição', depois: 'Sorting,Expedição' });
  eq(plano(A, [M('m3', 'Sorting, Compra')]).metas.alteradas[0].depois, 'Sorting');
});
T('lista vazia, meta vencida e meta inativa ficam intocadas', () => {
  const p = plano(cenario(), [M('m4', ''), M('m5', 'Compra', { Fim: '2026-12-13' }), M('m6', 'Compra', { Ativa: 'Não' })]);
  eq([p.metas.canceladas, p.metas.alteradas], [[], []]);
});
T('meta que termina hoje ainda é ativa', () => {
  eq(ids(plano(cenario(), [M('m7', 'Compra', { Fim: '2026-12-14' })]).metas.canceladas), ['m7']);
});
T('F2: meta de rotina sem Fim conta como ativa', () => {
  const p = plano(cenario(), [M('r1', 'Compra', { Fim: '', Frequencia: 'Diario' }), M('r2', 'Compra,Sorting', { Fim: '', Frequencia: 'Diario' })]);
  eq(ids(p.metas.canceladas), ['r1']); eq(p.metas.alteradas[0].depois, 'Sorting');
});
T('rótulo da meta e da programação inclui a descrição', () => {
  const p = plano(cenario(), [M('m8', 'Compra', { Descricao: 'Meta X' })], [L('p8', 'Compra', { Descricao: 'Prog Y' })]);
  eq(p.metas.canceladas[0].rotulo, 'aud1@x.com - Meta X'); eq(p.lider.canceladas[0].rotulo, 'Carlos Lider - Prog Y');
});
T('comparação do nome é exata (sem caixa nem acento)', () => {
  const p = plano(cenario(), [M('m9', 'compra'), M('m10', 'Compra ')]);
  eq(ids(p.metas.canceladas), ['m10']);
});
T('programação: só o processo cancela; com outros perde o processo e mantém o separador |', () => {
  const p = plano(cenario(), [], [L('p1', 'Compra'), L('p2', 'Compra|Sorting|Indução')]);
  eq(ids(p.lider.canceladas), ['p1']); eq(p.lider.alteradas[0].depois, 'Sorting|Indução'); eq(p.lider.alteradas[0].antes, 'Compra|Sorting|Indução');
});
T('programação vencida ou cancelada fica intocada', () => {
  const p = plano(cenario(), [], [L('p3', 'Compra', { Fim: '2026-12-13' }), L('p4', 'Compra', { Status: 'Cancelada' })]);
  eq([p.lider.canceladas, p.lider.alteradas], [[], []]);
});
const todas = () => ({ m: [M('m1', 'Compra'), M('m2', 'Sorting,Compra')], j: [J('j1', 'm2', 'Compra,Sorting'), J('j2', 'm2', 'Compra'), J('j3', 'm2', ''), J('j4', 'm1', 'Compra'), J('j5', '*', 'Compra', { Tipo: 'Dispensa' })] });
T('exceção de meta que só perdeu o processo segue a regra; demais intocadas', () => {
  const t = todas(), p = plano(cenario(), t.m, [], t.j);
  eq(ids(p.ajustes.alteradas), ['j1']); eq(p.ajustes.alteradas[0].depois, 'Sorting'); eq(p.ajustes.alteradas[0].idMeta, 'm2');
  eq(ids(p.ajustes.apagadas), ['j2']); eq(p.ajustes.apagadas[0].depois, '');
});
T('nenhuma alterada fica com lista vazia', () => {
  const t = todas(), p = plano(cenario(), t.m.concat([M('m4', 'Compra,Sorting')]), [L('p2', 'Compra|Sorting')], t.j);
  ok([].concat(p.metas.alteradas, p.lider.alteradas, p.ajustes.alteradas).every((x) => x.depois !== ''));
});
T('cada item carrega o Hub da linha', () => {
  eq(plano(cenario(), [M('h2', 'Compra', { Hub: 'H2' })]).metas.canceladas[0].hub, 'H2');
});
T('função pura: não lê nem grava planilha', () => {
  const A = cenario(); let n = 0;
  Object.keys(A.sheets).forEach((k) => { ['getRange', 'getDataRange'].forEach((f) => { const o = A.sheets[k][f]; if (typeof o === 'function') A.sheets[k][f] = function () { n++; return o.apply(this, arguments); }; }); });
  const t = todas(); plano(A, t.m, [L('p1', 'Compra')], t.j);
  eq(n, 0);
});

T('previaInativacao agrupa por Hub e não grava nada', () => {
  const A = doisHubs();
  const m1 = linhaDe(A, 'Metas', { ID_Meta: 'mx1', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: 'Compra', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim', Hub: 'H1' });
  const m2 = linhaDe(A, 'Metas', { ID_Meta: 'mx2', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: 'Compra,Sorting', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim', Hub: 'H2' });
  const l1 = linhaDe(A, 'Metas_Lider', { ID_Meta: 'lx1', Lider_Nome: 'Carlos Lider', Processos: 'Compra|Sorting', Inicio: '2026-01-01', Fim: '2099-12-31', Status: 'Ativa', Hub: 'H1' });
  A.sheets.Metas.d.push(m1, m2); A.sheets.Metas_Lider.d.push(l1);
  A.sheets.Auditorias_Rascunho.d.push(['R1', '2026-12-01 10:00:00', 'aud1@x.com', 'Compra', 'A-10', '{}', '']); A.run('limparCache_()');
  A.as('owner@x.com');
  const dados = () => JSON.stringify(Object.keys(A.sheets).sort().map((k) => [k, A.sheets[k].d]));
  const antes = dados();
  const r = A.call('previaInativacao', 'Compra');
  eq(r.ok, true); eq(r.tipo, 'Cluster');
  eq(r.totais, { canceladas: 1, alteradas: 2 }); eq(r.rascunhos, 1);
  eq(r.porHub.map((h) => h.hub), ['H1', 'H2']); eq(r.porHub.map((h) => h.hubNome), ['Hub Um', 'Hub Dois']);
  eq(r.porHub[0].canceladas[0], { tipo: 'meta', id: 'mx1', rotulo: 'aud1@x.com', antes: 'Compra' });
  eq(r.porHub[0].alteradas[0], { tipo: 'programacao', id: 'lx1', rotulo: 'Carlos Lider', antes: 'Compra|Sorting', depois: 'Sorting' });
  eq(r.porHub[1].alteradas[0], { tipo: 'meta', id: 'mx2', rotulo: 'aud1@x.com', antes: 'Compra,Sorting', depois: 'Sorting' });
  eq(dados(), antes);
  A.as('sl@x.com');
  nega(() => A.call('previaInativacao', 'Compra'), 'só o Admin global');
});
T('previaInativacao recusa como definirProcessoAtivo e sem Hubs usa hubNome vazio', () => {
  const A = cenario(); A.as('owner@x.com');
  eq(A.call('previaInativacao', 'Nada').msg, 'Processo não encontrado. Atualize a tela.');
  eq(A.call('previaInativacao', '  Compra  ').ok, true);
  A.sheets.Metas.d.push(linhaDe(A, 'Metas', { ID_Meta: 'mz', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: 'Compra', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim' })); A.run('limparCache_()');
  eq(A.call('previaInativacao', 'Compra').porHub.map((h) => h.hubNome), ['']);
  ok(A.call('definirProcessoAtivo', 'Compra', false).ok);
  eq(A.call('previaInativacao', 'Compra').msg, 'Este processo já está inativo. Atualize a tela.');
});
T('previaInativacao: último ativo é recusado', () => {
  const A = cenario(); A.as('owner@x.com');
  ['Recebimento', 'Indução', 'Separação', 'Sorting', 'Compra'].forEach((n) => ok(A.call('definirProcessoAtivo', n, false).ok));
  eq(A.call('previaInativacao', 'Expedição').msg, 'Não é possível inativar o último processo ativo.');
});
T('previaInativacao não cria abas ausentes', () => {
  const A = cenario(); A.as('owner@x.com');
  ['Metas', 'Metas_Lider', 'Metas_Ajustes'].forEach((n) => { delete A.sheets[n]; }); A.run('ABA_MEMO_ = {}; limparCache_()');
  const r = A.call('previaInativacao', 'Compra');
  eq(r.ok, true); eq(r.totais, { canceladas: 0, alteradas: 0 }); eq(r.porHub, []);
  eq(['Metas', 'Metas_Lider', 'Metas_Ajustes'].filter((n) => A.sheets[n]), []);
});
T('lista com o processo repetido cancela em vez de ficar vazia (meta, programação e exceção)', () => {
  const p = plano(cenario(), [M('d1', 'Compra,Compra'), M('d2', 'Compra,Compra,Sorting')], [L('d3', 'Compra|Compra')], [J('dj1', 'd2', 'Compra,Compra'), J('dj2', 'd2', 'Compra,Compra,Sorting')]);
  eq(ids(p.metas.canceladas), ['d1']); eq(p.metas.alteradas.map((x) => [x.id, x.depois]), [['d2', 'Sorting']]);
  eq(ids(p.lider.canceladas), ['d3']); eq(p.lider.alteradas, []);
  eq(ids(p.ajustes.apagadas), ['dj1']); eq(p.ajustes.alteradas.map((x) => [x.id, x.depois]), [['dj2', 'Sorting']]);
  ok([].concat(p.metas.alteradas, p.lider.alteradas, p.ajustes.alteradas).every((x) => x.depois !== ''));
});
T('previaInativacao: célula Compra com espaço na aba ainda acha os itens', () => {
  const A = cenario(); A.as('owner@x.com');
  A.sheets.Cad_Processos.d.forEach((r) => { if (r[0] === 'Compra') r[0] = 'Compra '; });
  A.sheets.Metas.d.push(linhaDe(A, 'Metas', { ID_Meta: 'ms', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: 'Compra', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim' })); A.run('limparCache_()');
  const r = A.call('previaInativacao', 'Compra');
  eq(r.ok, true); eq(r.totais, { canceladas: 1, alteradas: 0 });
});
// I2 (decisão do usuário, 2026-12-18, "Mesma regra"): toda exceção por pessoa de meta ativa não cancelada perde o processo
T('I2: exceção de meta intocada perde o processo ou é apagada; lista vazia, vencida, Dispensa e meta fora do plano ficam intocadas', () => {
  const m = [M('mv', ''), M('ms', 'Sorting'), M('mc', 'Compra'), M('mi', 'Sorting', { Ativa: 'Não' }), M('mf', 'Sorting', { Fim: '2026-12-13' })];
  const j = [J('a1', 'mv', 'Compra'), J('a2', 'ms', 'Compra,Sorting'), J('a3', 'mv', ''), J('a4', 'mv', 'Compra', { Ate: '2026-12-13' }), J('a5', 'mv', 'Compra', { Tipo: 'Dispensa' }),
    J('a6', 'mc', 'Compra'), J('a7', 'mi', 'Compra'), J('a8', 'mf', 'Compra'), J('a9', 'inexistente', 'Compra'), J('a10', 'mv', 'Compra', { Ate: '2026-12-14' }), J('a11', 'mv', 'Compra,Compra')];
  const p = plano(cenario(), m, [], j);
  eq(ids(p.ajustes.apagadas), ['a1', 'a10', 'a11']);
  eq(p.ajustes.alteradas.map((x) => [x.id, x.depois]), [['a2', 'Sorting']]);
  ok(p.ajustes.apagadas.every((x) => x.depois === '') && p.ajustes.alteradas.every((x) => x.depois !== ''));
  eq(ids(p.metas.canceladas), ['mc']);
});
T('I2: previaInativacao inclui as exceções em porHub e nos totais', () => {
  const A = doisHubs();
  A.sheets.Metas.d.push(linhaDe(A, 'Metas', { ID_Meta: 'mv', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: '', Descricao: 'Meta geral', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim', Hub: 'H1' }));
  A.sheets.Metas.d.push(linhaDe(A, 'Metas', { ID_Meta: 'ms', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: 'Sorting', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim', Hub: 'H2' }));
  A.sheets.Metas_Ajustes.d.push(linhaDe(A, 'Metas_Ajustes', { ID_Ajuste: 'x1', ID_Meta: 'mv', Tipo: 'Pessoa', Email: 'ana@x.com', Processos: 'Compra', Hub: 'H1' }));
  A.sheets.Metas_Ajustes.d.push(linhaDe(A, 'Metas_Ajustes', { ID_Ajuste: 'x2', ID_Meta: 'ms', Tipo: 'Pessoa', Email: 'bia@x.com', Processos: 'Compra,Sorting', Hub: 'H2' }));
  A.run('limparCache_()'); A.as('owner@x.com');
  const r = A.call('previaInativacao', 'Compra');
  eq(r.totais, { canceladas: 1, alteradas: 1 });
  eq(r.porHub[0].canceladas, [{ tipo: 'excecao', id: 'x1', rotulo: 'ana@x.com - Meta geral', antes: 'Compra' }]);
  eq(r.porHub[1].alteradas, [{ tipo: 'excecao', id: 'x2', rotulo: 'bia@x.com - ms', antes: 'Compra,Sorting', depois: 'Sorting' }]);
});
fim('server25 (plano da cascata e prévia)');
