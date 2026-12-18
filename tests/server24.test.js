// v11.5 (Tarefa 4): cadastro de processos no servidor (criar, editar, inativar, reativar, ordenar; só o Admin global).
const { T, eq, ok, nega, fim } = require('./lib.js');
const { cenario } = require('./seed.js');

const lista = (A) => { A.as('owner@x.com'); return A.call('listarProcessos'); };
const linha = (A, n) => lista(A).find((x) => x.Processo === n);
const cria = (A, o) => A.call('salvarProcesso', Object.assign({ Processo: 'Conferência', Tipo_Alvo: 'Doca', Nome_EN: '', Nome_ES: '' }, o), null);
const logs = (A, acao) => A.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === acao);
const novoOwner = () => { const A = cenario(); A.as('owner@x.com'); return A; };
function doisHubs() {
  const A = cenario(); A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']); A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  return A;
}

T('cria processo com Ativo=Sim, Ordem seguinte e carimbo de criação', () => {
  const A = novoOwner(); const r = cria(A); eq(r.ok, true);
  const l = linha(A, 'Conferência');
  eq([l.Tipo_Alvo, l.Ativo, l.Ordem, l.Criado_Por], ['Doca', 'Sim', '7', 'owner@x.com']);
  ok(r.boot.procsInfo.some((x) => x.nome === 'Conferência'));
});
T('nome: normaliza espaços e NFC antes de gravar', () => {
  const A = novoOwner();
  ok(cria(A, { Processo: '  Conf   Nova ' }).ok); ok(linha(A, 'Conf Nova'));
  ok(cria(A, { Processo: 'Confere\u0302ncia X' }).ok); ok(linha(A, 'Conferência X'));
});
T('nome: vazio, longo, prefixo, separadores, reservado e duplicado', () => {
  const A = novoOwner(); const e = (n) => cria(A, { Processo: n }).erros.Processo;
  eq(e(''), 'Campo obrigatório.'); eq(e('x'.repeat(41)), 'Máximo de 40 caracteres.');
  eq(e('=SOMA'), 'O nome não pode começar com =, +, - ou @.'); eq(e('@x'), 'O nome não pode começar com =, +, - ou @.');
  eq(e('A|B'), 'O nome não pode conter | nem @.'); eq(e('A@B'), 'O nome não pode conter | nem @.');
  eq(e('constructor'), 'Nome reservado pelo sistema.'); eq(e('__proto__'), 'Nome reservado pelo sistema.');
  eq(e('inducao'), 'Já existe um processo com este nome.'); eq(e('COMPRA'), 'Já existe um processo com este nome.');
  ok(cria(A, { Processo: 'x'.repeat(40) }).ok);
});
T('tipo obrigatório entre os três; vazio é Colaborador e líder', () => {
  const A = novoOwner(); const e = (t) => cria(A, { Tipo_Alvo: t }).erros.Tipo_Alvo;
  eq(e(undefined), 'Escolha o que o processo audita.'); eq(e(null), 'Escolha o que o processo audita.'); eq(e('__'), 'Escolha o que o processo audita.'); eq(e('Time'), 'Escolha o que o processo audita.');
  ok(cria(A, { Processo: 'Por Time', Tipo_Alvo: '' }).ok);
  eq(logs(A, 'Processo criado').pop().Detalhe, 'Por Time (Colaborador e líder)');
});
T('Nome_EN e Nome_ES: máximo de 40 e anti-fórmula', () => {
  const A = novoOwner();
  eq(cria(A, { Nome_EN: 'x'.repeat(41) }).erros.Nome_EN, 'Máximo de 40 caracteres.');
  eq(cria(A, { Nome_ES: 'x'.repeat(41) }).erros.Nome_ES, 'Máximo de 40 caracteres.');
  ok(cria(A, { Nome_EN: '=1+1' }).ok); eq(linha(A, 'Conferência').Nome_EN, " =1+1");
});
T('edição: renomear é recusado; EN e ES são gravados', () => {
  const A = novoOwner(); const o = linha(A, 'Compra');
  eq(A.call('salvarProcesso', Object.assign({}, o, { Processo: 'Compras' }), o).erros.Processo, 'O nome não pode ser alterado. Crie outro processo e inative este.');
  ok(A.call('salvarProcesso', Object.assign({}, o, { Nome_EN: 'Purchase', Nome_ES: 'Compra' }), o).ok);
  eq(linha(A, 'Compra').Nome_EN, 'Purchase'); eq(linha(A, 'Compra').Ordem, o.Ordem); eq(linha(A, 'Compra').Ativo, 'Sim');
  eq(logs(A, 'Processo alterado').pop().Detalhe, 'Compra (Cluster)');
});
T('trava de tipo: com histórico, rascunho ou não finalizada em qualquer Hub o tipo não muda', () => {
  const A = novoOwner();
  const rec = linha(A, 'Recebimento'); eq(rec.tipoTravado, true);
  eq(A.call('salvarProcesso', Object.assign({}, rec, { Tipo_Alvo: 'Cluster' }), rec).erros.Tipo_Alvo, 'O tipo não pode mudar: já há auditorias, rascunhos ou não finalizadas deste processo.');
  ok(cria(A, { Processo: 'Livre' }).ok);
  let l = linha(A, 'Livre'); eq(l.tipoTravado, false);
  ok(A.call('salvarProcesso', Object.assign({}, l, { Tipo_Alvo: 'Cluster' }), l).ok);
  eq(linha(A, 'Livre').Tipo_Alvo, 'Cluster');
  A.sheets.Auditorias_Rascunho.d.push(['R1', '2026-12-01 10:00:00', 'aud1@x.com', 'Livre', 'A-10', '{}', '']); A.run('limparCache_()');
  l = linha(A, 'Livre'); eq(l.tipoTravado, true); eq(l.rascunhos, 1);
  ok(cria(A, { Processo: 'Outro' }).ok);
  A.sheets.Auditorias_Nao_Finalizadas.d.push(['N1', '2026-12-01', 'Outro', 'A-10', 'aud1@x.com', '', '', '', 'H2']); A.run('limparCache_()');
  eq(linha(A, 'Outro').tipoTravado, true);
});
T('conferência de versão: orig desatualizado é recusado', () => {
  const A = novoOwner(); const o = linha(A, 'Compra');
  ok(A.call('salvarProcesso', Object.assign({}, o, { Nome_EN: 'Purchase' }), o).ok);
  eq(A.call('salvarProcesso', Object.assign({}, o, { Nome_EN: 'Buying' }), o), { ok: false, msg: 'Este registro foi alterado ou removido por outra pessoa. Clique em Atualizar e tente de novo.' });
});
T('inativar e reativar gravam só a coluna Ativo e registram no log', () => {
  const A = novoOwner(); const antes = linha(A, 'Compra');
  ok(A.call('definirProcessoAtivo', 'Compra', false).ok); eq(linha(A, 'Compra').Ativo, 'Não');
  ok(logs(A, 'Processo inativado').pop().Detalhe.indexOf('Compra (Cluster)') === 0);
  ok(A.call('definirProcessoAtivo', 'Compra', true).ok);
  const dep = linha(A, 'Compra'); eq(dep, antes);
  eq(logs(A, 'Processo reativado').pop().Detalhe.indexOf('Compra (Cluster)'), 0);
});
T('não inativa o último processo ativo', () => {
  const A = novoOwner();
  ['Recebimento', 'Indução', 'Separação', 'Sorting', 'Compra'].forEach((p) => ok(A.call('definirProcessoAtivo', p, false).ok));
  eq(A.call('definirProcessoAtivo', 'Expedição', false), { ok: false, msg: 'Não é possível inativar o último processo ativo.' });
});
T('estado repetido e nome inexistente', () => {
  const A = novoOwner();
  ok(A.call('definirProcessoAtivo', 'Compra', false).ok);
  eq(A.call('definirProcessoAtivo', 'Compra', false).msg, 'Este processo já está inativo. Atualize a tela.');
  eq(A.call('definirProcessoAtivo', 'Recebimento', true).msg, 'Este processo já está ativo. Atualize a tela.');
  eq(A.call('definirProcessoAtivo', 'Nada', false).msg, 'Processo não encontrado. Atualize a tela.');
  nega(() => A.call('definirProcessoAtivo', 'Compra', 'não'), 'Pedido inválido.');
});
T('limite de 30 ativos na criação e na reativação', () => {
  const A = novoOwner(); const MSG = 'Limite de 30 processos ativos atingido. Inative um processo antes.';
  ok(A.call('definirProcessoAtivo', 'Compra', false).ok);
  for (let i = 1; i <= 25; i++) ok(cria(A, { Processo: 'P' + i }).ok);
  eq(A.run('procsAtivos_().length'), 30);
  eq(cria(A, { Processo: 'P26' }), { ok: false, msg: MSG });
  eq(A.call('definirProcessoAtivo', 'Compra', true), { ok: false, msg: MSG });
});
T('mover: troca a ordem com o vizinho e registra', () => {
  const A = novoOwner();
  ok(A.call('moverProcesso', 'Indução', -1).ok);
  eq(A.run('procsTodos_()').slice(0, 2), ['Indução', 'Recebimento']);
  eq(logs(A, 'Processo movido').pop().Detalhe, 'Indução para cima');
  ok(A.call('moverProcesso', 'Indução', 1).ok);
  eq(A.run('procsTodos_()').slice(0, 2), ['Recebimento', 'Indução']);
  const n = logs(A, 'Processo movido').length, antes = JSON.stringify(A.sheets.Cad_Processos.d);
  ok(A.call('moverProcesso', 'Recebimento', -1).ok); ok(A.call('moverProcesso', 'Expedição', 1).ok);
  eq(JSON.stringify(A.sheets.Cad_Processos.d), antes); eq(logs(A, 'Processo movido').length, n);
  eq(A.call('moverProcesso', 'Nada', 1).msg, 'Processo não encontrado. Atualize a tela.');
});
T('listar traz perguntas e rascunhos', () => {
  const A = novoOwner();
  eq(linha(A, 'Compra').perguntas, 10);
  ok(cria(A).ok); eq(linha(A, 'Conferência').perguntas, 0); eq(linha(A, 'Conferência').rascunhos, 0);
});
T('lista velha lida antes do lock: nome criado por outro Admin nesse intervalo é recusado', () => {
  const A = novoOwner();
  A.run('ABA_MEMO_ = {}; ABA_LIDA_ = {}; acesso_();'); // a checagem de acesso já leu a lista de processos
  A.sheets.Cad_Processos.d.push(['Conferência', 'Doca', 'Sim', '', '', '7', '2026-12-17 10:00:00', 'outro@x.com']);
  const r = A.run("salvarProcesso({ Processo: 'Conferência', Tipo_Alvo: 'Doca', Nome_EN: '', Nome_ES: '' }, null)");
  eq(r.erros.Processo, 'Já existe um processo com este nome.');
  eq(A.sheets.Cad_Processos.d.filter((l) => l[0] === 'Conferência').length, 1);
});
T('lista velha lida antes do lock: limite de 30 vale com as linhas gravadas por outro Admin', () => {
  const A = novoOwner();
  A.run('ABA_MEMO_ = {}; ABA_LIDA_ = {}; acesso_();');
  for (let i = 1; i <= 24; i++) A.sheets.Cad_Processos.d.push(['Ext' + i, 'Doca', 'Sim', '', '', String(6 + i), '2026-12-17 10:00:00', 'outro@x.com']);
  const r = A.run("salvarProcesso({ Processo: 'Conferência', Tipo_Alvo: 'Doca', Nome_EN: '', Nome_ES: '' }, null)");
  eq(r, { ok: false, msg: 'Limite de 30 processos ativos atingido. Inative um processo antes.' });
});
T('listarProcessos sem a aba não a cria e devolve a semente', () => {
  const A = novoOwner(); delete A.sheets.Cad_Processos; A.run('ABA_MEMO_ = {}; limparCache_();');
  const l = A.call('listarProcessos');
  eq(l.map((x) => x.Processo), ['Recebimento', 'Indução', 'Separação', 'Sorting', 'Compra', 'Expedição']);
  eq(A.sheets.Cad_Processos, undefined);
  ok(cria(A).ok); ok(A.sheets.Cad_Processos); eq(A.sheets.Cad_Processos.d.filter((x) => x[0] === 'Conferência').length, 1);
});
T('mover: direção inválida e nome com acento decomposto', () => {
  const A = novoOwner();
  [0, 'abc', NaN, null, undefined].forEach((d) => nega(() => A.call('moverProcesso', 'Compra', d), 'Pedido inválido.'));
  ok(A.call('moverProcesso', 'Induc\u0327a\u0303o', -1).ok); eq(A.run('procsTodos_()')[0], 'Indução');
  ok(A.call('definirProcessoAtivo', 'Induc\u0327a\u0303o', false).ok); eq(linha(A, 'Indução').Ativo, 'Não');
});
T('Nome_EN: o limite de 40 vale depois da neutralização de fórmula', () => {
  const A = novoOwner();
  eq(cria(A, { Nome_EN: '=' + 'x'.repeat(39) }).erros.Nome_EN, 'Máximo de 40 caracteres.');
  ok(cria(A, { Nome_EN: '=' + 'x'.repeat(38) }).ok); ok(linha(A, 'Conferência').Nome_EN.length <= 40);
});
T('permissão: sem cad_perguntas é recusado', () => {
  const A = novoOwner(); A.as('aud1@x.com');
  nega(() => A.call('listarProcessos'), 'permissão');
  nega(() => A.call('salvarProcesso', { Processo: 'Zz', Tipo_Alvo: 'Doca' }, null), 'permissão');
  nega(() => A.call('definirProcessoAtivo', 'Compra', false), 'permissão');
  nega(() => A.call('moverProcesso', 'Compra', -1), 'permissão');
  A.as('owner@x.com'); eq(linha(A, 'Compra').Ativo, 'Sim');
});
T('Hubs ligados: Site Leader com cad_perguntas é recusado antes de qualquer gravação; Admin global grava', () => {
  const A = doisHubs();
  const antes = JSON.stringify(A.sheets.Cad_Processos.d), nLog = A.sheets.Log_Atividade.d.length;
  A.as('sl@x.com');
  nega(() => A.call('salvarProcesso', { Processo: 'Zz', Tipo_Alvo: 'Doca' }, null), 'só o Admin global');
  nega(() => A.call('definirProcessoAtivo', 'Compra', false), 'só o Admin global');
  nega(() => A.call('moverProcesso', 'Compra', -1), 'só o Admin global');
  nega(() => A.call('listarProcessos'), 'só o Admin global');
  eq(JSON.stringify(A.sheets.Cad_Processos.d), antes); eq(A.sheets.Log_Atividade.d.length, nLog);
  A.as('owner@x.com'); eq(cria(A).ok, true);
});
T('Hubs desligados: vale só cad_perguntas', () => {
  const A = novoOwner(); A.as('ana@x.com');
  eq(cria(A, { Processo: 'Pela Ana' }).ok, true);
});
// corrida: o processo é inativado por outro Admin depois da validação e antes de a trava ser obtida
const inativaNaTrava = (A, nome) => {
  A.ctx.LockService = { getScriptLock: () => ({ waitLock: () => { const d = A.sheets.Cad_Processos.d, i = d.findIndex((l) => l[0] === nome); d[i][2] = 'Não'; }, releaseLock: () => {} }) };
};
T('salvarRascunho: processo inativado por outro Admin antes do lock é recusado', () => {
  const A = cenario(); A.as('aud1@x.com');
  A.run('ABA_MEMO_ = {}; ABA_LIDA_ = {}; acesso_();');
  inativaNaTrava(A, 'Separação');
  nega(() => A.call('salvarRascunho', { processo: 'Separação', chave: 'A-10', estado: {} }), 'inativo');
  eq(A.sheets.Auditorias_Rascunho.d.filter((l) => l[3] === 'Separação').length, 0);
});
T('salvarAuditoria: processo inativado por outro Admin antes do lock é recusado e nada é gravado', () => {
  const A = cenario(); A.as('aud1@x.com');
  const antes = A.hist().getLastRow();
  A.run('ABA_MEMO_ = {}; ABA_LIDA_ = {}; acesso_();');
  inativaNaTrava(A, 'Separação');
  const r = A.audit('aud1@x.com', 'Separação', { conf: 10, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } });
  eq(r.ok, false); eq(r.erros.processo, 'Este processo está inativo ou ainda não tem perguntas. Atualize a tela.');
  eq(A.hist().getLastRow(), antes);
});
T('editar antes da migração (sem a aba, _row 0): cria e semeia a aba, edita a linha pelo nome e não vira criação', () => {
  const A = novoOwner(); delete A.sheets.Cad_Processos; A.run('ABA_MEMO_ = {}; limparCache_();');
  const o = A.call('listarProcessos').find((x) => x.Processo === 'Compra'); eq(o._row, 0);
  const r = A.call('salvarProcesso', Object.assign({}, o, { Nome_EN: 'Purchase' }), o);
  eq(r.ok, true);
  eq(A.sheets.Cad_Processos.d.filter((l) => l[0] === 'Compra').length, 1);
  eq(linha(A, 'Compra').Nome_EN, 'Purchase'); ok(linha(A, 'Compra')._row > 0);
  eq(lista(A).length, 6);
  eq(logs(A, 'Processo alterado').pop().Detalhe, 'Compra (Cluster)');
});
T('editar antes da migração: se a aba já foi semeada e editada por outro Admin, o orig velho é recusado', () => {
  const A = novoOwner(); delete A.sheets.Cad_Processos; A.run('ABA_MEMO_ = {}; limparCache_();');
  const o = A.call('listarProcessos').find((x) => x.Processo === 'Compra');
  const o2 = Object.assign({}, o); A.call('salvarProcesso', Object.assign({}, o, { Nome_EN: 'Purchase' }), o);
  eq(A.call('salvarProcesso', Object.assign({}, o2, { Nome_EN: 'Buying' }), o2), { ok: false, msg: 'Este registro foi alterado ou removido por outra pessoa. Clique em Atualizar e tente de novo.' });
  eq(linha(A, 'Compra').Nome_EN, 'Purchase');
  const ghost = Object.assign({}, o, { Processo: 'Fantasma' });
  eq(A.call('salvarProcesso', ghost, ghost).ok, false);
});
fim('server24 (cadastro de processos)');
