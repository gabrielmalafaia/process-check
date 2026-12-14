// Cliente v11.2: selo vermelho de Minhas metas = metas em aberto. Abrir a tela não apaga o selo; cumprir a meta apaga.
const assert = require('assert');
const { novo } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m || 'valores diferentes');

const AUD = 'aud1@x.com';
const cen = () => { const A = novo(); A.as('owner@x.com'); A.call('migrarV10'); A.run('limparCache_()'); return A; };
const prog = (A, qtd) => { A.as('sl@x.com'); const r = A.call('salvarMetaLider', { email: AUD, qtd: qtd || 2, ini: A.dia(-5), fim: A.dia(10), desc: '', times: [], turnos: [], cores: [], processos: [] }); eq(r.ok, true, JSON.stringify(r)); };
const rotina = (A) => { A.as('ana@x.com'); const r = A.call('salvarMeta', { tipo: 'Pessoa', alvo: AUD, qtd: 1, processos: [], ini: A.dia(-10), fim: '', freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5, 6, 7], desc: '' }); eq(r.ok, true, JSON.stringify(r)); };
const audita = (A) => { const r = A.audit(AUD, 'Recebimento', { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } }); ok(r && r.id); };
const botao = (t) => t.$('#nav button[data-v="minhas"]');
const badge = (t) => { const b = botao(t).querySelector('.badge-n'); return b ? b.textContent : ''; };

(async () => {
  console.log('Cliente v11.2 (selo de metas em aberto)');
  await TA('sem meta em aberto não há selo', async () => {
    const t = await abrir(cen(), AUD); eq(badge(t), ''); eq(t.erros, []);
  });
  await TA('meta em aberto: selo vermelho com o número e nome acessível "em aberto"', async () => {
    const A = cen(); prog(A); rotina(A); const t = await abrir(A, AUD);
    eq(badge(t), '2'); ok(/2 em aberto/.test(botao(t).getAttribute('aria-label')), botao(t).getAttribute('aria-label'));
    ok(botao(t).classList.contains('alerta'), 'botão marcado como alerta'); eq(t.erros, []);
  });
  await TA('abrir Minhas metas mantém o selo enquanto a meta não for cumprida (a etiqueta Nova continua)', async () => {
    const A = cen(); prog(A); const t = await abrir(A, AUD); await t.nav('minhas'); await t.idle();
    ok(/Nova/.test(t.$('#v-minhas').textContent)); eq(badge(t), '1'); eq(t.erros, []);
  });
  await TA('meta cumprida: ao abrir Minhas metas o selo some', async () => {
    const A = cen(); prog(A, 1); const t = await abrir(A, AUD); eq(badge(t), '1');
    audita(A); await t.nav('minhas'); await t.idle(); eq(badge(t), ''); eq(t.erros, []);
  });
  for (const [lang, re] of [['en', /1 open/], ['es', /1 pendiente\(s\)/]]) {
    await TA(lang + ': nome acessível do selo traduzido', async () => {
      const A = cen(); prog(A); const t = await abrir(A, AUD, { lang }); ok(re.test(botao(t).getAttribute('aria-label')), botao(t).getAttribute('aria-label')); eq(t.erros, []);
    });
  }
  console.log('  ' + R.ok + ' passaram, ' + R.f.length + ' falharam (total ' + (R.ok + R.f.length) + ')');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
