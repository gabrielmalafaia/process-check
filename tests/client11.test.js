// Cliente v11, bloco D (R3): cronologia das respostas.
// Formulário: o clique em cada resposta guarda o horário (F.t), o rascunho leva e traz esses horários e a finalização os envia com o relógio do navegador.
// Detalhe da auditoria: com a permissão (d.cronologia) mostra a coluna "Horário" e a linha "Duração"; sem ela, a tabela continua com 3 colunas.
// Fase RED: estes testes descrevem o comportamento novo e devem falhar até a implementação.
const assert = require('assert');
const { cenario } = require('./seed.js');
const { abrir, sleep } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => (m === undefined ? assert.deepStrictEqual(a, b) : assert.deepStrictEqual(a, b, m));

// ---------- ajudas do formulário ----------
const radios = (t, v) => t.$$('#v-form input[data-q][value="' + v + '"]');
const marca = (t, i, v) => { const r = radios(t, v || '1')[i || 0]; r.checked = true; t.ev(r, 'change'); return r.dataset.q; };
const responderTudo = async (t, v) => { for (const r of radios(t, v || '1')) { r.checked = true; t.ev(r, 'change'); } await t.idle(); };
// cópia simples: o objeto vem do jsdom (outro realm) e o deepStrictEqual compara o protótipo
const tDe = (t) => { const v = t.win.__S.F.t; ok(v !== undefined, 'F.t não existe no formulário (funcionalidade ausente)'); return JSON.parse(JSON.stringify(v)); };
async function escolher(t, nome) {
  const inp = t.$('#cbIn'); inp.focus(); t.ev(inp, 'focusin'); inp.value = nome; t.ev(inp, 'input');
  const li = Array.from(t.$$('#cbList li')).find((l) => l.dataset.n === nome); if (!li) throw new Error('sem opção ' + nome);
  li.dispatchEvent(new t.win.MouseEvent('mousedown', { bubbles: true })); await t.idle();
}
/** Abre o formulário de Recebimento na doca indicada (padrão 36) como auditor. */
async function abrirForm(A, doca, user) {
  const t = await abrir(A, user || 'aud1@x.com'); await t.nav('form');
  t.set('#v-form [data-f="processo"]', 'Recebimento'); await t.idle(); t.set('#v-form [data-f="doca"]', doca || '36'); await t.idle();
  return t;
}
const chamadasDe = (t, nome) => t.chamadas.filter((c) => c[0] === nome);

// ---------- ajudas do detalhe ----------
const BASE_T = '10:00:00';
/** Põe horários no JSON gravado da auditoria (sem depender de salvarAuditoria): posição -> 'yyyy-MM-dd HH:mm:ss'. */
function gravarHorarios(A, id, porPos) {
  const l = A.hist().d.slice(1).find((x) => String(x[0]) === id), det = JSON.parse(l[11]);
  Object.keys(porPos).forEach((p) => { det[p].t = porPos[p]; }); l[11] = JSON.stringify(det); A.run('limparCache_()');
}
const hoje = (A) => A.hojeStr;
async function abrirDetalhe(t, id) { await t.nav('auditorias'); await t.click('[data-aud="' + id + '"]'); return t.$('#modal'); }
const ths = (m) => Array.from(m.querySelectorAll('thead th')).map((x) => x.textContent.trim());

(async () => {
  // ================= formulário =================
  await TA('formulário novo começa com F.t vazio (objeto)', async () => {
    const A = cenario(); const t = await abrirForm(A); eq(tDe(t), {}); eq(t.erros, []);
  });
  await TA('marcar uma resposta grava o horário do clique em F.t, na linha do item', async () => {
    const A = cenario(); const t = await abrirForm(A); const a = Date.now(); const q = marca(t, 0); const b = Date.now();
    const v = tDe(t)[q]; ok(typeof v === 'number' && v >= a && v <= b, 'horário fora do intervalo do clique: ' + v); eq(Object.keys(tDe(t)), [q]); eq(t.erros, []);
  });
  await TA('cada resposta tem o seu horário; Conforme, Não conforme e N/A contam igual', async () => {
    const A = cenario(); const t = await abrirForm(A); const q0 = marca(t, 0, '1'), q1 = marca(t, 1, '0'), q2 = marca(t, 2, 'na');
    eq(Object.keys(tDe(t)).sort(), [q0, q1, q2].sort()); [q0, q1, q2].forEach((q) => ok(Number.isFinite(tDe(t)[q]), 'sem horário em ' + q));
  });
  await TA('mudar uma resposta já marcada atualiza o horário dela (mantém o último clique)', async () => {
    const A = cenario(); const t = await abrirForm(A); const q = marca(t, 0, '1'); const primeiro = tDe(t)[q];
    await sleep(25); marca(t, 0, '0'); ok(tDe(t)[q] > primeiro, 'o horário não foi atualizado'); eq(Object.keys(tDe(t)).length, 1);
  });
  await TA('trocar a doca mantém as respostas e os horários; trocar o processo zera F.t', async () => {
    const A = cenario(); const t = await abrirForm(A); const q = marca(t, 0); const antes = tDe(t)[q];
    t.set('#v-form [data-f="doca"]', '01'); await t.idle(); eq(tDe(t)[q], antes, 'a troca de doca perdeu o horário');
    t.set('#v-form [data-f="processo"]', 'Expedição'); await t.idle(); eq(tDe(t), {}, 'trocar o processo deveria zerar os horários'); eq(t.erros, []);
  });
  await TA('o rascunho automático leva os horários (estado.t) para o servidor', async () => {
    const A = cenario(); const t = await abrirForm(A); const q = marca(t, 0); const q2 = marca(t, 1, '0'); await sleep(1500); await t.idle();
    const ch = chamadasDe(t, 'salvarRascunho'); ok(ch.length > 0, 'não salvou rascunho'); const est = ch[ch.length - 1][1][0].estado;
    ok(est.t && typeof est.t === 'object', 'estado sem t: ' + JSON.stringify(est)); eq(Object.keys(est.t).sort(), [q, q2].sort()); eq(typeof est.t[q], 'number');
  });
  await TA('rascunho gravado com horários: ao reabrir, F.t volta (só números finitos) e as respostas também', async () => {
    const A = cenario(); const q = String(A.perg('Recebimento')[0]._row), q2 = String(A.perg('Recebimento')[1]._row);
    A.as('aud1@x.com'); A.call('salvarRascunho', { processo: 'Recebimento', chave: '07', estado: { colaboradores: [], lider: '', turno: '', obs: '', resp: { [q]: true, [q2]: false }, t: { [q]: 1700000000000, [q2]: 1700000060000 } } });
    const t = await abrirForm(A, '07'); eq(tDe(t), { [q]: 1700000000000, [q2]: 1700000060000 }); eq(Object.keys(t.win.__S.F.resp).length, 2); eq(t.erros, []);
  });
  await TA('rascunho com t forjado: ignora texto, null, objeto, lista e booleano; guarda só os números', async () => {
    const A = cenario(); const ps = A.perg('Recebimento').map((x) => String(x._row));
    A.as('aud1@x.com'); A.call('salvarRascunho', { processo: 'Recebimento', chave: '07', estado: { colaboradores: [], lider: '', turno: '', obs: '', resp: {}, t: { [ps[0]]: 1700000000000, [ps[1]]: 'abc', [ps[2]]: null, [ps[3]]: { a: 1 }, [ps[4]]: [1], [ps[5]]: true, [ps[6]]: '1700000000000' } } });
    const t = await abrirForm(A, '07'); eq(tDe(t), { [ps[0]]: 1700000000000 }); eq(t.erros, []);
  });
  await TA('rascunho com t que não é objeto (texto, número, null, lista) ou ausente: F.t vira objeto vazio, sem erro', async () => {
    const A = cenario(); A.as('aud1@x.com');
    const casos = [['07', 'abc'], ['01', 42], ['36', null]];
    for (const [chave, valor] of casos) {
      A.call('salvarRascunho', { processo: 'Recebimento', chave: chave, estado: { colaboradores: [], lider: '', turno: '', obs: 'o', resp: {}, t: valor } });
      const t = await abrirForm(A, chave); eq(t.win.__S.F.obs, 'o', 'o rascunho deveria carregar'); eq(tDe(t), {}, 'caso ' + JSON.stringify(valor)); eq(t.erros, []);
    }
    A.call('salvarRascunho', { processo: 'Recebimento', chave: '07', estado: { colaboradores: [], resp: {} } }); // rascunho antigo, sem t
    const t2 = await abrirForm(A, '07'); eq(typeof tDe(t2), 'object'); ok(tDe(t2) !== null);
  });
  await TA('finalizar envia t em cada resposta marcada e o relogio do navegador no topo', async () => {
    const A = cenario(); const t = await abrir(A, 'aud1@x.com'); await t.click(t.$$('#mg .mc')[0]); // Recebimento 36
    await escolher(t, 'Ana Souza'); const a = Date.now(); await responderTudo(t, '1'); const b = Date.now(); await t.click('#bFin');
    ok(/Auditoria salva/.test(t.toast()), t.toast()); const ch = chamadasDe(t, 'salvarAuditoria'); eq(ch.length, 1); const p = ch[0][1][0];
    ok(typeof p.relogio === 'number' && p.relogio >= b && p.relogio <= Date.now(), 'relogio: ' + p.relogio); eq(p.respostas.length, 10);
    p.respostas.forEach((r) => ok(typeof r.t === 'number' && r.t >= a && r.t <= p.relogio, 'sem t válido: ' + JSON.stringify(r)));
    eq(t.erros, []);
  });
  await TA('finalizar: resposta sem horário (veio de rascunho antigo) segue sem a chave t; as outras levam t', async () => {
    const A = cenario(); const t = await abrir(A, 'aud1@x.com'); await t.click(t.$$('#mg .mc')[0]); await escolher(t, 'Ana Souza'); await responderTudo(t, '1');
    const semT = Object.keys(tDe(t))[0]; delete t.win.__S.F.t[semT]; await t.click('#bFin');
    const p = chamadasDe(t, 'salvarAuditoria')[0][1][0]; eq(p.respostas.filter((r) => !('t' in r)).map((r) => String(r.k)), [semT]); eq(p.respostas.filter((r) => 't' in r).length, 9);
  });
  await TA('finalizar: horários de um rascunho antigo voltam no envio (a cronologia sobrevive ao fechar e reabrir)', async () => {
    const A = cenario(); const ps = A.perg('Recebimento').map((x) => String(x._row)); const resp = {}, tt = {};
    ps.forEach((q, i) => { resp[q] = true; tt[q] = 1700000000000 + i * 1000; });
    A.as('aud1@x.com'); A.call('salvarRascunho', { processo: 'Recebimento', chave: '36', estado: { colaboradores: ['Ana Souza'], lider: 'Carlos Lider', turno: 'T1', obs: '', resp: resp, t: tt } });
    const t = await abrirForm(A, '36'); await t.click('#bFin'); const ch = chamadasDe(t, 'salvarAuditoria'); ok(ch.length === 1, 'não enviou: ' + t.toast());
    eq(ch[0][1][0].respostas.map((r) => r.t), ps.map((q) => tt[q]));
  });
  await TA('a falha de validação do formulário não envia nada (nem relogio)', async () => {
    const A = cenario(); const t = await abrirForm(A); marca(t, 0); await t.click('#bFin'); eq(chamadasDe(t, 'salvarAuditoria').length, 0);
  });
  await TA('cada formulário novo recebe um F.t próprio (um não contamina o outro)', async () => {
    const A = cenario(); const t = await abrirForm(A); marca(t, 0); tDe(t); const a = t.win.__S.F.t;
    t.win.__S.F = null; await t.nav('matriz'); await t.click(t.$$('#mg .mc')[0]); eq(tDe(t), {}); ok(a !== t.win.__S.F.t);
  });

  // ================= detalhe da auditoria =================
  const comHorarios = () => {
    const A = cenario(); const d = hoje(A);
    gravarHorarios(A, A.ids.a1, { 0: d + ' 10:00:00', 1: d + ' 10:03:20', 2: d + ' 10:12:05' }); return A;
  };
  await TA('com permissão: coluna Horário (HH:MM:SS ou "sem registro") e linha Duração ("12 min 5 s")', async () => {
    const A = comHorarios(); const t = await abrir(A, 'owner@x.com'); const m = await abrirDetalhe(t, A.ids.a1);
    eq(ths(m), ['Sub-processo', 'Item', 'Resultado', 'Horário']); const linhas = Array.from(m.querySelectorAll('tbody tr'));
    eq(linhas.length, 10); eq(linhas.slice(0, 3).map((l) => l.lastElementChild.textContent.trim()), ['10:00:00', '10:03:20', '10:12:05']);
    eq(linhas.slice(3).map((l) => l.lastElementChild.textContent.trim()), new Array(7).fill('sem registro'));
    ok(/Duração/.test(m.textContent) && /12 min 5 s/.test(m.textContent), m.textContent.slice(0, 400)); eq(t.erros, []);
  });
  await TA('com permissão e sem duração (1 horário só): mostra Duração com "sem registro"', async () => {
    const A = cenario(); gravarHorarios(A, A.ids.a1, { 4: hoje(A) + ' 09:15:30' });
    const t = await abrir(A, 'sl@x.com'); const m = await abrirDetalhe(t, A.ids.a1);
    ok(/Duração/.test(m.textContent), 'sem a linha Duração'); ok(/Duração\s*:?\s*sem registro/.test(m.textContent.replace(/\s+/g, ' ')), m.textContent.replace(/\s+/g, ' ').slice(0, 400)); ok(m.textContent.includes('09:15:30'));
  });
  await TA('com permissão e auditoria antiga (nenhum horário): todos os itens "sem registro" e Duração "sem registro"', async () => {
    const A = cenario(); const t = await abrir(A, 'owner@x.com'); const m = await abrirDetalhe(t, A.ids.a1);
    eq(ths(m).length, 4); eq(Array.from(m.querySelectorAll('tbody tr')).filter((l) => l.lastElementChild.textContent.trim() === 'sem registro').length, 10);
    ok(/Duração\s*:?\s*sem registro/.test(m.textContent.replace(/\s+/g, ' ')), 'Duração deveria dizer sem registro');
  });
  await TA('sem permissão: a tabela continua com 3 colunas, sem Duração e sem nenhum horário, e o dado nem chegou ao navegador', async () => {
    const A = comHorarios(); const t = await abrir(A, 'ana@x.com'); const m = await abrirDetalhe(t, A.ids.a1);
    eq(ths(m), ['Sub-processo', 'Item', 'Resultado']); ok(!/Duração|Horário|sem registro|10:00:00|10:12:05/.test(m.textContent), m.textContent.slice(0, 300));
    eq(Array.from(m.querySelectorAll('tbody tr')).map((l) => l.children.length), new Array(10).fill(3)); eq(t.erros, []);
  });
  await TA('texto do horário e da duração vem escapado: o cliente não interpreta HTML vindo do servidor', async () => {
    const A = cenario(); gravarHorarios(A, A.ids.a1, { 0: '<img src=x onerror=alert(1)>' });
    const t = await abrir(A, 'owner@x.com'); const m = await abrirDetalhe(t, A.ids.a1); eq(m.querySelectorAll('img').length, 0); eq(t.erros, []);
  });
  await TA('abrir outra auditoria troca a tabela: não sobra Horário da anterior', async () => {
    const A = comHorarios(); const t = await abrir(A, 'owner@x.com'); await abrirDetalhe(t, A.ids.a1); t.$('#modal [data-fechar]').click();
    await t.click('[data-aud="' + A.ids.a2 + '"]'); const m = t.$('#modal'); ok(!/10:12:05|12 min 5 s/.test(m.textContent), 'sobrou o horário da outra auditoria');
  });

  // ================= idiomas =================
  await TA('português: rótulos Horário, Duração e sem registro', async () => {
    const A = comHorarios(); const t = await abrir(A, 'owner@x.com'); const m = await abrirDetalhe(t, A.ids.a1);
    ok(ths(m).indexOf('Horário') > -1 && /Duração/.test(m.textContent) && /sem registro/.test(m.textContent));
  });
  await TA('inglês: os três rótulos saem traduzidos, sem português sobrando', async () => {
    const A = comHorarios(); const t = await abrir(A, 'owner@x.com', { lang: 'en' }); const m = await abrirDetalhe(t, A.ids.a1);
    ok(/Duration/.test(m.textContent), m.textContent.slice(0, 300)); ok(/no record/i.test(m.textContent), 'sem "no record"'); ok(ths(m).length === 4 && !/Horário/.test(ths(m)[3]) && /Time|Hour/i.test(ths(m)[3]), ths(m).join('|'));
    ok(!/Duração|sem registro/.test(m.textContent), 'sobrou português'); ok(m.textContent.includes('10:12:05')); eq(t.erros, []);
  });
  await TA('espanhol: os três rótulos saem traduzidos, sem português sobrando', async () => {
    const A = comHorarios(); const t = await abrir(A, 'owner@x.com', { lang: 'es' }); const m = await abrirDetalhe(t, A.ids.a1);
    ok(/Duración/.test(m.textContent), m.textContent.slice(0, 300)); ok(/sin registro/i.test(m.textContent), 'sem "sin registro"'); ok(ths(m).length === 4 && /Horario|Hora/i.test(ths(m)[3]), ths(m).join('|'));
    ok(!/Duração|sem registro|Horário/.test(m.textContent), 'sobrou português'); eq(t.erros, []);
  });
  await TA('inglês e espanhol sem permissão: continuam com 3 colunas e nenhum rótulo de cronologia', async () => {
    const A = comHorarios();
    for (const lang of ['en', 'es']) {
      const t = await abrir(A, 'ana@x.com', { lang: lang }); const m = await abrirDetalhe(t, A.ids.a1);
      eq(ths(m).length, 3, lang); ok(!/Duration|Duración|no record|sin registro|10:12:05/i.test(m.textContent), lang);
    }
  });

  console.log('Cliente v11 bloco D (cronologia): ' + R.ok + ' passaram, ' + R.f.length + ' falharam');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
