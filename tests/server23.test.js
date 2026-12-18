// v11.5 (Tarefa 3): regras de processo inativo no servidor (formulário, metas, programação e relatórios).
const { T, eq, ok, nega, fim } = require('./lib.js');
const { novo, cenario } = require('./seed.js');
const MSG = 'Este processo está inativo ou ainda não tem perguntas. Atualize a tela.';
const procDireto = (A, nome, tipo, ordem) => {
  A.sheets.Cad_Processos.d.push([nome, tipo, 'Sim', '', '', String(ordem), '2026-12-01 10:00:00', 'owner@x.com']);
  for (let i = 1; i <= 3; i++) A.ctx.anexar_('Cad_Processos_Perguntas', [nome, 'Sub1', nome + ' item ' + i, i === 1 ? 'Sim' : 'Não']);
  A.run('limparCache_()');
};
const inativar = (A, nome) => { const d = A.sheets.Cad_Processos.d, i = d.findIndex((l) => l[0] === nome); d[i][2] = 'Não'; A.run('limparCache_()'); };
const vazioProc = (A) => { A.sheets.Cad_Processos.d.push(['Vazio', 'Doca', 'Sim', '', '', '8', '', 'x']); A.run('limparCache_()'); };

T('bootstrap: procsInfo traz tipo, situação, rótulos e perguntas; procsForm só ativos com perguntas', () => {
  const A = novo(); A.as('owner@x.com');
  procDireto(A, 'Conferência', 'Doca', 7); vazioProc(A); inativar(A, 'Compra');
  A.as('ana@x.com');
  const b = A.call('bootstrap', false);
  eq(b.procsInfo.find((x) => x.nome === 'Compra'), { nome: 'Compra', tipo: 'Cluster', ativo: false, en: '', es: '', perguntas: 10 });
  ok(b.processos.indexOf('Compra') > -1);
  eq(b.procsForm.indexOf('Compra'), -1);
  eq(b.procsForm.indexOf('Vazio'), -1);
  ok(b.procsForm.indexOf('Conferência') > -1);
  eq(b.tipos['Conferência'], 'Doca');
});
T('formulário: finalizar auditoria de inativo é recusado no servidor mesmo com chamada direta', () => {
  const A = novo(); A.as('owner@x.com'); inativar(A, 'Compra');
  const r = A.audit('aud1@x.com', 'Compra', { conf: 10, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } });
  eq(r, { ok: false, erros: { processo: MSG } });
});
T('ativo sem perguntas também é recusado', () => {
  const A = novo(); A.as('owner@x.com'); vazioProc(A);
  A.as('aud1@x.com');
  eq(A.call('salvarAuditoria', { processo: 'Vazio', respostas: [], doca: '36' }), { ok: false, erros: { processo: MSG } });
});
T('rascunho, abertura do rascunho e Matriz de inativo são recusados', () => {
  const A = novo(); A.as('owner@x.com'); inativar(A, 'Compra');
  A.as('aud1@x.com');
  nega(() => A.call('salvarRascunho', { processo: 'Compra', chave: 'A-10', estado: {} }), 'inativo');
  nega(() => A.call('getRascunho', 'Compra', 'A-10'), 'inativo');
  nega(() => A.call('getMatriz', 'Compra'), 'inativo');
});
T('metas: recusam processo inativo ao criar, editar e reativar', () => {
  const A = novo(); A.as('owner@x.com'); inativar(A, 'Compra');
  A.as('ana@x.com');
  const base = { tipo: 'Perfil', alvo: 'Auditor', qtd: 3, ini: A.dia(0), fim: A.dia(5), desc: '', processos: ['Compra'] };
  eq(A.call('salvarMeta', base).erros.processos, 'Processo inativo: Compra.');
  eq(A.call('salvarMeta', Object.assign({}, base, { processos: ['Inexistente'] })).erros.processos, 'Processo inválido.');
  A.ctx.anexar_('Metas', ['MET-X1', 'Perfil', 'Auditor', 3, 'Compra', A.dia(0), A.dia(5), '', 'ana@x.com', '2026-12-01 10:00:00', 'Não', '', '', '', '']);
  A.run('limparCache_()');
  eq(A.call('salvarMeta', Object.assign({}, base, { id: 'MET-X1', ativa: true })).erros.processos, 'Processo inativo: Compra.');
  // ajuste por pessoa
  eq(A.call('salvarMeta', { tipo: 'Perfil', alvo: 'Auditor', qtd: 3, ini: A.dia(0), fim: '', freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5, 6, 7], processos: [], desc: '' }).ok, true);
  const idm = String(A.sheets.Metas.d.filter((r) => r[0] && r[0] !== 'ID_Meta' && r[12] === 'Diario').pop()[0]);
  A.as('sl@x.com');
  eq(A.call('salvarAjusteMeta', { tipo: 'Pessoa', idMeta: idm, email: 'aud1@x.com', qtd: 2, processos: ['Compra'] }).erros.processos, 'Processo inativo: Compra.');
});
T('avisoRotina de processo inativo devolve lista vazia', () => {
  const A = novo(); A.as('owner@x.com'); inativar(A, 'Compra');
  A.as('aud1@x.com');
  eq(A.call('avisoRotina', 'Compra'), { avisos: [] });
});
T('programação: lista só ativos e recusa inativo', () => {
  const A = cenario(); A.as('owner@x.com'); A.call('migrarV10');
  A.call('salvarPerfil', { nome: 'LiderAud', desc: 't', perms: ['auditar', 'ver_nomes'], telas: ['matriz', 'form'], escopo: { modo: 'time', processos: [], turnos: [] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['carlosa@x.com', 'Carlos Lider', 'LiderAud', 'Sim']);
  inativar(A, 'Compra');
  A.as('sl@x.com');
  eq(A.call('listarMetasLider').processos.indexOf('Compra'), -1);
  ok(A.call('listarMetasLider').processos.indexOf('Recebimento') > -1);
  const o = { email: 'carlosa@x.com', qtd: 3, ini: A.dia(-5), fim: A.dia(10), desc: '', times: [], turnos: [], cores: [], processos: ['Compra'] };
  eq(A.call('salvarMetaLider', o).erros.processos, 'Processo inválido.');
  eq(A.call('salvarMetaLider', Object.assign({}, o, { processos: ['Recebimento'] })).ok, true);
});
T('relatórios: inativo com auditorias no período aparece; sem auditorias não aparece', () => {
  const A = cenario(); A.as('owner@x.com');
  inativar(A, 'Separação'); inativar(A, 'Compra');
  const l = A.call('relatorio', 'proc', A.F(), {}).linhas.map((x) => x.proc);
  ok(l.indexOf('Separação') > -1); eq(l.indexOf('Compra'), -1);
  const au = A.call('relatorio', 'auditorias', A.F(), {});
  const hp = au.heat.rows.map((r) => r.proc);
  ok(hp.indexOf('Separação') > -1); eq(hp.indexOf('Compra'), -1);
  const t = A.call('relatorio', 'tend', A.F(), {}).porProc;
  ok(Object.keys(t).indexOf('Separação') > -1); eq(Object.keys(t).indexOf('Compra'), -1);
});
T('relDetalhe_ aceita processo inativo que tem auditoria', () => {
  const A = cenario(); A.as('owner@x.com'); inativar(A, 'Separação');
  const d = A.call('relatorio', 'detalhe', A.F(), { kind: 'doca', chave: 'Separação|A-10' });
  ok(d && JSON.stringify(d).indexOf('Separação') > -1);
});
T('getRascunhoLider de Indução inativa é recusado', () => {
  const A = novo(); A.as('owner@x.com'); inativar(A, 'Indução');
  A.as('aud1@x.com');
  nega(() => A.call('getRascunhoLider', 'Carlos Lider'), 'inativo');
});
T('pendentes: processo ativo sem perguntas não infla a Visão Geral', () => {
  const A = cenario(); A.as('owner@x.com');
  const p0 = A.call('relatorio', 'geral', A.F(), {}).A.pend;
  A.sheets.Cad_Processos.d.push(['Novo Cluster', 'Cluster', 'Sim', '', '', '9', '', 'x']); A.run('limparCache_()');
  eq(A.call('relatorio', 'geral', A.F(), {}).A.pend, p0);
});
T('contagem de perguntas acompanha limparCache_ (cache do mapa)', () => {
  const A = novo(); A.as('owner@x.com'); vazioProc(A);
  eq(A.run('contarPerguntas_()')['Vazio'], undefined);
  A.ctx.anexar_('Cad_Processos_Perguntas', ['Vazio', 'Sub1', 'item', 'Não']); A.run('limparCache_()');
  eq(A.run('contarPerguntas_()')['Vazio'], 1);
});
T('relatórios por tipo: Doca sob docas, Cluster sob clusters, Colaborador/Líder fora de relDoca_', () => {
  const A = novo(); A.as('owner@x.com');
  procDireto(A, 'Conf Doca', 'Doca', 7); procDireto(A, 'Conf Cluster', 'Cluster', 8); procDireto(A, 'Conf Time', '', 9);
  eq(A.audit('aud1@x.com', 'Conf Doca', { conf: 3, nc: 0, f: { doca: '36', colaboradores: ['Ana Souza'] } }).ok, true);
  eq(A.audit('aud1@x.com', 'Conf Cluster', { conf: 3, nc: 0, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } }).ok, true);
  eq(A.audit('aud1@x.com', 'Conf Time', { conf: 3, nc: 0, f: { colaboradores: ['Ana Souza'] } }).ok, true);
  A.as('owner@x.com');
  const ks = A.call('relatorio', 'doca', A.F(), {}).linhas.map((x) => x.proc + '|' + x.id);
  ok(ks.indexOf('Conf Doca|36') > -1); ok(ks.indexOf('Conf Cluster|A-10') > -1);
  eq(ks.filter((k) => k.indexOf('Conf Time') === 0), []);
  const p = A.call('relatorio', 'proc', A.F(), {}).linhas.map((x) => x.proc);
  ['Conf Doca', 'Conf Cluster', 'Conf Time'].forEach((n) => ok(p.indexOf(n) > -1, n));
});
T('isolamento de Hub: auditoria de processo novo no H1 não aparece para o Site Leader do H2; catálogo é o mesmo', () => {
  const A = novo(); A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
  A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  [['sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2'], ['aud3@x.com', 'Audi Tres', 'Auditor', 'H2']].forEach((u) => A.ctx.anexar_('Cad_Usuarios', [u[0], u[1], u[2], 'Sim', u[3]]));
  procDireto(A, 'Conferência', 'Doca', 7);
  eq(A.audit('aud1@x.com', 'Conferência', { conf: 3, nc: 0, f: { doca: '36', colaboradores: ['Ana Souza'] } }).ok, true);
  A.as('sl@x.com');
  const n1 = A.call('relatorio', 'proc', A.F(), {}).linhas.find((x) => x.proc === 'Conferência');
  ok(n1 && n1.n > 0);
  A.as('sl2@x.com');
  const n2 = A.call('relatorio', 'proc', A.F(), {}).linhas.find((x) => x.proc === 'Conferência');
  ok(!n2 || n2.n === 0);
  const i2 = A.call('bootstrap', false).procsInfo;
  A.as('sl@x.com');
  eq(A.call('bootstrap', false).procsInfo, i2);
});
T('e-mail: período com auditoria de processo inativo mantém o processo no corpo', () => {
  const A = cenario(); A.as('owner@x.com'); inativar(A, 'Separação');
  const m = A.run("montarEmailRel_(acessoDe_('sl@x.com'),'pt',{de:'" + A.dia(-30) + "',ate:'" + A.hojeStr + "'})");
  ok(m.html.indexOf('Separação') > -1);
});
T('F3: inativar Compra tira seus clusters dos pendentes da Visão Geral', () => {
  const A = cenario(); A.as('owner@x.com');
  const g0 = A.call('relatorio', 'geral', A.F(), {}).A, p0 = g0.pend;
  inativar(A, 'Compra');
  const g1 = A.call('relatorio', 'geral', A.F(), {}).A;
  eq(g1.pend, p0 - 2); eq(g1.total, g0.total);
});
T('F4: perfil com escopo só Compra continua vendo o histórico de Compra, sem processos no formulário', () => {
  const A = novo(); A.as('owner@x.com');
  eq(A.call('salvarPerfil', { nome: 'So Compra', desc: 'x', perms: ['auditar'], telas: ['matriz', 'form', 'auditorias'], escopo: { modo: 'todos', processos: ['Compra'], turnos: [] } }, true).ok, true);
  A.ctx.anexar_('Cad_Usuarios', ['soc@x.com', 'So Compra', 'So Compra', 'Sim']);
  eq(A.audit('aud1@x.com', 'Compra', { conf: 10, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } }).ok, true);
  A.as('owner@x.com'); inativar(A, 'Compra');
  A.as('soc@x.com');
  const b = A.call('bootstrap', false);
  eq(b.user.escopo.processos, ['Compra']);
  eq(b.procsForm, []);
  ok(A.call('relatorio', 'auditorias', A.F(), {}).total >= 1);
});
T('getRascunhoLider: processo novo de tipo vazio não carrega o rascunho da Indução (e funciona com a Indução inativa)', () => {
  const A = novo(); A.as('owner@x.com'); procDireto(A, 'Novo', '', 7);
  A.as('aud1@x.com');
  A.call('salvarRascunho', { processo: 'Indução', chave: 'Bruno Lima', estado: { colaborador: 'Bruno Lima', lider: 'Carlos Lider', resp: {} } });
  eq(A.call('getRascunhoLider', 'Carlos Lider').chave, 'Bruno Lima'); // sem processo: reserva Indução (cliente antigo)
  eq(A.call('getRascunhoLider', 'Carlos Lider', 'Indução').chave, 'Bruno Lima');
  eq(A.call('getRascunhoLider', 'Carlos Lider', 'Novo'), null);
  A.call('salvarRascunho', { processo: 'Novo', chave: 'Ana Souza', estado: { colaborador: 'Ana Souza', lider: 'Carlos Lider', resp: {} } });
  eq(A.call('getRascunhoLider', 'Carlos Lider', 'Novo').chave, 'Ana Souza');
  A.as('owner@x.com'); inativar(A, 'Indução'); A.as('aud1@x.com');
  eq(A.call('getRascunhoLider', 'Carlos Lider', 'Novo').chave, 'Ana Souza');
  nega(() => A.call('getRascunhoLider', 'Carlos Lider', 'Indução'), 'inativo');
});
T('getRascunhoLider: processo inexistente ou de tipo Doca/Cluster é recusado', () => {
  const A = novo(); A.as('aud1@x.com');
  nega(() => A.call('getRascunhoLider', 'Carlos Lider', 'Fantasma'), 'Rascunho inválido');
  nega(() => A.call('getRascunhoLider', 'Carlos Lider', 'Compra'), 'Rascunho inválido');
  nega(() => A.call('getRascunhoLider', 'Carlos Lider', {}), 'Rascunho inválido');
});
fim('server23 (processo inativo no servidor)');
