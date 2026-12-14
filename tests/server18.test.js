// v11.2: selo de Minhas metas conta as metas em aberto (não cumpridas) e só some quando elas são cumpridas.
// Em aberto: meta de Programação ou de desempenho vigente e não atingida (no ritmo ou em risco); meta de rotina com hoje (ou a semana) pendente.
const { T, eq, ok, fim } = require('./lib.js');
const { novo: vazio } = require('./seed.js');

const AUD = 'aud1@x.com';
const novo = () => { const A = vazio(); // sem as auditorias do cenário: aqui só contam as feitas no teste
  A.as('owner@x.com'); A.call('migrarV10'); A.run('limparCache_()'); return A; };
const conta = (A) => { A.as(AUD); return A.call('bootstrap').metasNovas; };
const prog = (A, o) => { A.as('sl@x.com'); const r = A.call('salvarMetaLider', Object.assign({ email: AUD, qtd: 2, ini: A.dia(-5), fim: A.dia(10), desc: '', times: [], turnos: [], cores: [], processos: [] }, o || {})); eq(r.ok, true, JSON.stringify(r)); return r; };
const desemp = (A, o) => { A.as('ana@x.com'); const r = A.call('salvarMeta', Object.assign({ tipo: 'Pessoa', alvo: AUD, qtd: 5, processos: [], ini: A.dia(-9), fim: A.dia(5), desc: '' }, o || {})); eq(r.ok, true, JSON.stringify(r)); return r; };
const rotina = (A, o) => desemp(A, Object.assign({ qtd: 1, ini: A.dia(-10), fim: '', freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5, 6, 7] }, o || {}));
const audita = (A) => { const r = A.audit(AUD, 'Recebimento', { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } }); ok(r && r.id, 'auditoria não gravada: ' + JSON.stringify(r)); };

T('sem metas o selo é 0', () => { eq(conta(novo()), 0); });
T('meta de Programação em aberto conta 1 e continua contando depois de aberta (marcar como vista não zera)', () => {
  const A = novo(); prog(A); eq(conta(A), 1);
  A.as(AUD); eq(A.call('marcarMetasVistas').vistas, 1); eq(A.call('minhasMetasLider')[0].nova, false, 'a etiqueta Nova continua funcionando');
  eq(conta(A), 1); eq(A.call('contarMetasNovas'), 1);
});
T('meta de Programação cumprida sai do selo', () => {
  const A = novo(); prog(A, { qtd: 1 }); eq(conta(A), 1);
  audita(A); A.as(AUD); eq(A.call('minhasMetasLider')[0].status, 'atingida'); eq(conta(A), 0);
});
T('meta de desempenho vigente e não atingida conta; cumprida sai', () => {
  const A = novo(); desemp(A, { qtd: 1 }); eq(conta(A), 1);
  audita(A); eq(conta(A), 0);
});
T('meta de rotina conta enquanto hoje está pendente e sai quando hoje é cumprido', () => {
  const A = novo(); rotina(A); A.as(AUD); eq(A.call('minhasMetas')[0].hoje.status, 'pendente'); eq(conta(A), 1);
  audita(A); A.as(AUD); eq(A.call('minhasMetas')[0].hoje.status, 'positivo'); eq(conta(A), 0);
});
T('meta que ainda não começou ou que já venceu não conta', () => {
  const A = novo(); prog(A, { ini: A.dia(2), fim: A.dia(9) }); desemp(A, { ini: A.dia(-20), fim: A.dia(-2) });
  A.as(AUD); eq(A.call('minhasMetasLider')[0].status, 'futura'); eq(A.call('minhasMetas')[0].status, 'nao_atingida'); eq(conta(A), 0);
});
T('soma as duas origens (Programação e desempenho) e o pulso traz o mesmo número', () => {
  const A = novo(); prog(A); desemp(A); rotina(A); eq(conta(A), 3);
  A.as(AUD); eq(A.call('pulso').metasNovas, 3);
});
T('a meta de outra pessoa não conta', () => {
  const A = novo(); prog(A, { email: 'aud2@x.com' }); desemp(A, { alvo: 'aud2@x.com' }); eq(conta(A), 0);
});

fim('Selo de metas em aberto (v11.2)');
