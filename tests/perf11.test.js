// v11: desempenho do envio de relatórios e do feedback noturno com volume (células lidas, medidas pelo contador do simulador).
// 20 mil auditorias nos últimos 29 dias e 200 destinatários. A leitura do histórico é guardada durante o lote (HIST_LOTE_),
// então o custo não pode crescer com o número de destinatários.
const { T, eq, ok, fim } = require('./lib.js');
const { cenario } = require('./seed.js');

const N_AUDITORIAS = 20000, N_DESTINATARIOS = 200, N_POUCOS = 10;
// Limites de células lidas (valor medido em 2026-11: envio ~655 mil, feedback noturno ~320 mil; folga de 12 a 20%).
// Sem o cache do lote o envio leria o histórico uma vez por destinatário (dezenas de milhões de células).
const LIMITE_CELULAS_ENVIO = 800000;
const LIMITE_CELULAS_FEEDBACK = 360000;
const LIMITE_CRESCIMENTO_ENVIO = 1.5; // 200 destinatários leem no máximo 1,5x o que 10 leem

function montar(nDest) {
  const A = cenario(); A.as('owner@x.com'); A.call('migrarV10');
  const h = A.hist(), base = new Date(A.hojeStr + 'T12:00:00Z');
  for (let i = 0; i < N_AUDITORIAS; i++) {
    const t = new Date(base.getTime() - (i % 29) * 864e5 - (i % 1440) * 6e4), pct = 50 + (i % 51);
    h.d.push(['AUD-' + (100000 + i), t, 'Recebimento', '36', 'Ana Souza', 'Carlos Lider', 'T1', 'Audi Um', pct, 'Em Observação', '',
      JSON.stringify([{ k: 2, id: 'Sub1', desc: 'x', critico: true, ok: true }, { k: 3, id: 'Sub1', desc: 'y', critico: false, ok: i % 3 !== 0 }]), 'aud1@x.com', i % 3 === 0 ? 'Sub1' : '', 'N', '', pct]);
  }
  h.maxR = h.d.length + 10;
  for (let i = 0; i < nDest; i++) { A.ctx.anexar_('Cad_Usuarios', ['u' + i + '@x.com', 'U' + i, 'Analista', 'Sim']); A.ctx.anexar_('Cad_Relatorio_Email', ['u' + i + '@x.com', 'Diario', 'pt', 'Sim', '']); }
  A.run('limparCache_()');
  return A;
}
const medir = (f) => { global.__cells = 0; const t = Date.now(); const r = f(); return { r, cells: global.__cells, ms: Date.now() - t }; };

let envio200 = null, envio10 = null;
T('envio para 200 destinatários com 20 mil auditorias lê poucas células (histórico lido por lote, não por destinatário)', () => {
  const A = montar(N_DESTINATARIOS); A.as('owner@x.com');
  envio200 = medir(() => A.call('enviarRelatorioAgora', ''));
  eq(envio200.r.ok, true); eq(envio200.r.enviados, N_DESTINATARIOS); eq(A.emails.length, N_DESTINATARIOS);
  console.log('   envio (200 destinatários): ' + envio200.cells + ' células, ' + envio200.ms + ' ms (limite ' + LIMITE_CELULAS_ENVIO + ')');
  ok(envio200.cells <= LIMITE_CELULAS_ENVIO, 'células demais no envio: ' + envio200.cells);
});
T('o custo do envio não cresce com o número de destinatários (10 x 200)', () => {
  const A = montar(N_POUCOS); A.as('owner@x.com');
  envio10 = medir(() => A.call('enviarRelatorioAgora', ''));
  eq(envio10.r.enviados, N_POUCOS);
  console.log('   envio (10 destinatários): ' + envio10.cells + ' células');
  ok(envio200.cells <= envio10.cells * LIMITE_CRESCIMENTO_ENVIO, '200 destinatários leram ' + envio200.cells + ' contra ' + envio10.cells + ' de 10');
});
T('feedback noturno com 20 mil auditorias lê dentro do limite e roda em tempo razoável', () => {
  const A = montar(N_POUCOS); A.as('owner@x.com');
  const m = medir(() => A.run('gerarFeedbackTodosHubs_(Date.now() + 300000)'));
  console.log('   feedback noturno: ' + m.cells + ' células, ' + m.ms + ' ms (limite ' + LIMITE_CELULAS_FEEDBACK + ')');
  ok(m.cells <= LIMITE_CELULAS_FEEDBACK, 'células demais no feedback: ' + m.cells); ok(m.ms < 10000, 'lento: ' + m.ms);
});
fim('v11 desempenho');
