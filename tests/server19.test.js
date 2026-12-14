// v11.3: ranking de líderes (Visão Geral: campo `lideres` de relGeral_; Equipes: relColab_.times). Mesma regra e mesma ordem nos dois.
const { T, eq, ok, fim } = require('./lib.js');
const { novo } = require('./seed.js');

const A = novo();
A.as('owner@x.com');
A.ctx.anexar_('Cad_Pessoas', ['Eli Lider', 'Líder', 'T1', 'Sim', '']);
A.ctx.anexar_('Cad_Pessoas', ['Hugo Lider', 'Líder', 'T2', 'Sim', '']);
A.ctx.anexar_('Cad_Pessoas', ['Gil Ramos', 'Colaborador', 'T1', 'Sim', 'Eli Lider']);
A.ctx.anexar_('Cad_Pessoas', ['Ivo Prado', 'Colaborador', 'T2', 'Sim', 'Hugo Lider']);
A.run('limparCache_()');
const aud = (colab, conf) => {
  const r = A.audit('aud1@x.com', 'Recebimento', { conf, f: { doca: '36', colaboradores: [colab] } });
  ok(r && r.id, 'auditoria não gravada: ' + JSON.stringify(r));
  return r;
};
// Carlos: 5 auditorias, média 92 (3 verdes); Dora: 5, média 90 (5 verdes); Eli: 6, média 90 (3 verdes); Hugo: 2, média 100 (poucas)
[10, 10, 10, 8, 8].forEach(c => aud('Ana Souza', c));
[9, 9, 9, 9, 9].forEach(c => aud('Carla Dias', c));
[10, 10, 10, 8, 8, 8].forEach(c => aud('Gil Ramos', c));
[10, 10].forEach(c => aud('Ivo Prado', c));

const geral = (a, f) => { A.as(a || 'ana@x.com'); return A.call('relatorio', 'geral', A.F(f), {}); };
const times = (a, f) => { A.as(a || 'ana@x.com'); return A.call('relatorio', 'colab', A.F(f), {}).times; };
const por = (l) => Object.fromEntries(l.map(x => [x.lider, x]));

T('ordem: nota média desc; empate de média desempata por mais auditorias; "poucas" no fim', () => {
  eq(geral().lideres.map(x => x.lider), ['Carlos Lider', 'Eli Lider', 'Dora Lider', 'Hugo Lider']);
});
T('pos: 1, 2, 3 só para quem não é "poucas"; os demais ficam com null', () => {
  const l = por(geral().lideres);
  eq([l['Carlos Lider'].pos, l['Eli Lider'].pos, l['Dora Lider'].pos, l['Hugo Lider'].pos], [1, 2, 3, null]);
  eq([l['Carlos Lider'].pouca, l['Dora Lider'].pouca, l['Hugo Lider'].pouca], [false, false, true]);
});
T('o mínimo é 5: exatamente 5 auditorias não é "poucas"; 2 é', () => {
  const l = por(geral().lideres); eq([l['Dora Lider'].n, l['Hugo Lider'].n], [5, 2]);
});
T('pouca com nota alta não lidera o ranking', () => {
  const l = geral().lideres; eq(l[l.length - 1].lider, 'Hugo Lider'); eq(l[l.length - 1].media, 100);
});
T('formato do item e pctConf inteiro (faixa verde: nota >= 90)', () => {
  const l = por(geral().lideres);
  eq(Object.keys(l['Carlos Lider']).sort(), ['colabs', 'lider', 'media', 'n', 'pctConf', 'pos', 'pouca']);
  eq([l['Carlos Lider'].media, l['Carlos Lider'].n, l['Carlos Lider'].colabs], [92, 5, 1]);
  eq([l['Carlos Lider'].pctConf, l['Dora Lider'].pctConf, l['Eli Lider'].pctConf, l['Hugo Lider'].pctConf], [60, 100, 50, 100]);
  ok(Object.values(l).every(x => Number.isInteger(x.pctConf)), 'inteiro');
});
T('relColab_.times usa a mesma ordem, pos e pouca, e mantém os campos antigos', () => {
  const t = times(), g = geral().lideres;
  eq(t.map(x => x.lider), g.map(x => x.lider)); eq(t.map(x => x.pos), g.map(x => x.pos)); eq(t.map(x => x.pouca), g.map(x => x.pouca));
  const c = por(t)['Carlos Lider'];
  eq([c.n, c.media, c.v, c.o, c.r, c.colabs, c.pctConf], [5, 92, 3, 2, 0, 1, 60]);
  ok('o' in c && 'r' in c, 'campos antigos');
});
T('filtro de líder: o ranking só traz o líder filtrado (posição relativa ao resultado)', () => {
  const g = geral('ana@x.com', { lider: 'Dora Lider' }).lideres; eq(g.map(x => x.lider), ['Dora Lider']); eq(g[0].pos, 1);
});
T('escopo: perfil restrito ao turno T2 só vê líderes com auditorias em T2 (Hugo e Dora)', () => {
  A.as('owner@x.com');
  A.call('salvarPerfil', { nome: 'SoT2', desc: 't', perms: [], telas: ['geral', 'colab'], escopo: { modo: 'todos', processos: [], turnos: ['T2'] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['sot2@x.com', 'So T2', 'SoT2', 'Sim']); A.run('limparCache_()');
  const g = geral('sot2@x.com').lideres, t = times('sot2@x.com');
  eq(g.map(x => x.lider), ['Dora Lider', 'Hugo Lider']); eq(g.map(x => x.pos), [1, null]); eq(t.map(x => x.lider), ['Dora Lider', 'Hugo Lider']);
});
T('máscara: sem ver_nomes os líderes e as contagens continuam, nenhum colaborador aparece', () => {
  const g = geral('sot2@x.com'), j = JSON.stringify(g.lideres);
  eq(g.semNomes, true); eq(g.lideres.length, 2); ok(!/Carla Dias|Ivo Prado/.test(j), j);
  ok(g.lideres.every(x => typeof x.colabs === 'number'));
});
T('lista vazia: período sem auditorias devolve lideres []', () => {
  A.as('ana@x.com'); eq(A.call('relatorio', 'geral', { de: A.dia(-90), ate: A.dia(-60) }, {}).lideres, []);
});

T('empate: mesma média e mesmo n dividem a posição (1, 1, 3); a ordem alfabética continua', () => {
  const B = novo();
  B.as('owner@x.com');
  B.ctx.anexar_('Cad_Pessoas', ['Lia Lider', 'Líder', 'T1', 'Sim', '']);
  B.ctx.anexar_('Cad_Pessoas', ['Max Lider', 'Líder', 'T1', 'Sim', '']);
  B.ctx.anexar_('Cad_Pessoas', ['Zed Lider', 'Líder', 'T1', 'Sim', '']);
  B.ctx.anexar_('Cad_Pessoas', ['Col Um', 'Colaborador', 'T1', 'Sim', 'Lia Lider']);
  B.ctx.anexar_('Cad_Pessoas', ['Col Dois', 'Colaborador', 'T1', 'Sim', 'Max Lider']);
  B.ctx.anexar_('Cad_Pessoas', ['Col Tres', 'Colaborador', 'T1', 'Sim', 'Zed Lider']);
  B.run('limparCache_()');
  const audB = (colab, conf) => { const r = B.audit('aud1@x.com', 'Recebimento', { conf, f: { doca: '36', colaboradores: [colab] } }); ok(r && r.id, 'auditoria não gravada'); };
  [9, 9, 9, 9, 9].forEach(c => audB('Col Um', c));   // Lia: 5, média 90
  [9, 9, 9, 9, 9].forEach(c => audB('Col Dois', c)); // Max: 5, média 90 (empata com Lia)
  [8, 8, 8, 8, 8].forEach(c => audB('Col Tres', c)); // Zed: 5, média 80
  B.as('ana@x.com');
  const g = B.call('relatorio', 'geral', B.F(), {}).lideres;
  eq(g.map(x => x.lider), ['Lia Lider', 'Max Lider', 'Zed Lider']);
  eq(g.map(x => x.media), [90, 90, 80]);
  eq(g.map(x => x.pos), [1, 1, 3]);
});

fim('Ranking de líderes (v11.3)');
