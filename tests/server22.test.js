// v11.5 (Tarefa 2): leituras do servidor passam a vir de Cad_Processos; PROCESSOS/TIPO_PROC deixam de existir fora das sementes.
const fs = require('fs');
const path = require('path');
const { T, eq, ok, fim } = require('./lib.js');
const { novo } = require('./seed.js');
const procDireto = (A, nome, tipo, ordem) => {
  A.sheets.Cad_Processos.d.push([nome, tipo, 'Sim', '', '', String(ordem), '2026-12-01 10:00:00', 'owner@x.com']);
  for (let i = 1; i <= 3; i++) A.ctx.anexar_('Cad_Processos_Perguntas', [nome, 'Sub1', nome + ' item ' + i, i === 1 ? 'Sim' : 'Não']);
  A.run('limparCache_()');
};
const lerDir = (dir, ext) => fs.readdirSync(path.join(__dirname, '..', dir)).filter((f) => f.endsWith(ext)).map((f) => fs.readFileSync(path.join(__dirname, '..', dir, f), 'utf8'));

T('nenhum uso de PROCESSOS ou TIPO_PROC fora das sementes', () => {
  const codigo = lerDir('src', '.gs').concat(lerDir('client/parts', '.js')).join('\n');
  eq((codigo.match(/\bPROCESSOS\b|\bTIPO_PROC\b/g) || []).length, 0);
});

const A = novo();
A.as('owner@x.com');
procDireto(A, 'Conferência', 'Cluster', 7);

T('processo novo do tipo Cluster entra em todas as listas e validações', () => {
  ok(A.run('procsTodos_()').indexOf('Conferência') > -1);
  eq(A.run("tipoProc_('Conferência')"), 'Cluster');
  eq(A.run('config_().MULTI')['Conferência'], false);
  eq(A.run("escopo_({ modo: 'todos', processos: ['Conferência'], turnos: [] }).processos"), ['Conferência']);
});
T('pergunta para processo novo é aceita; processo inexistente é recusado', () => {
  A.as('owner@x.com');
  eq(A.call('salvarCadastro', 'Cad_Processos_Perguntas', { Processo: 'Conferência', ID_Subprocesso: 'S', Descricao_Item: 'nova', Requisito_Critico: 'Não' }, null).ok, true);
  const r = A.call('salvarCadastro', 'Cad_Processos_Perguntas', { Processo: 'Inexistente', ID_Subprocesso: 'S', Descricao_Item: 'x', Requisito_Critico: 'Não' }, null);
  eq(r.erros.Processo, 'Valor inválido.');
});
T('auditoria de processo novo grava e ultimas_ conta', () => {
  const r = A.audit('aud1@x.com', 'Conferência', { conf: 3, nc: 0, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } });
  eq(r.ok, true);
  ok(Object.keys(A.run('ultimas_()')).some((k) => k.indexOf('|Conferência|A-10') > -1));
  A.as('owner@x.com');
  eq(A.call('relatorio', 'geral', A.F(), {}).A.pp['Conferência'].n, 1);
  const rp = A.call('relatorio', 'proc', A.F({ processo: 'Conferência' }), {});
  ok(JSON.stringify(rp).indexOf('Conferência') > -1);
});
T('procExiste_ e tipoProc_ recusam valor que não é texto', () => {
  eq(A.run("procExiste_(['Recebimento'])"), false);
  eq(A.run("procExiste_('toString')"), false);
  eq(A.run("tipoProc_(['Recebimento'])"), '');
  eq(A.run("tipoProc_('toString')"), '');
  eq(A.run("procExiste_('Recebimento')"), true);
  eq(A.run("tipoProc_('Recebimento')"), 'Doca');
});
T('salvarRascunho com processo em array lança Rascunho inválido', () => {
  A.as('aud1@x.com');
  let msg = '';
  try { A.call('salvarRascunho', { processo: ['Recebimento'], chave: '36', estado: {} }); } catch (e) { msg = e.message; }
  eq(msg, 'Rascunho inválido.');
});
T('chave do rascunho usa o tipo do cadastro', () => {
  eq(A.run("chaveRascunho_('Conferência', 'A-10', 'Ana Souza')"), 'A-10');
  eq(A.run("chaveRascunho_('Indução', 'A-10', 'Ana Souza')"), 'Ana Souza');
});
fim('Cad_Processos (v11.5, tarefa 2)');
