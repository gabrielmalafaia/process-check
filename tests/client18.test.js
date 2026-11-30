// Cliente v11: texto que explica a diferença entre a meta de desempenho (Relatórios > Auditores e metas, #metasExplica)
// e a tarefa programada pela liderança (Programação, #pgExplica). Só texto: nenhum dado, aba ou regra muda.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { novo: cenario } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m || 'valores diferentes');

const DICT = []; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'client', 'parts', 'i18n_20.js'), 'utf8'), { DICT });
const [METAS, PG] = DICT;
const texto = (t, sel) => { const el = t.$(sel); return el ? el.textContent.trim() : null; };

(async () => {
  console.log('Cliente v11 (explicação de Metas e Programação)');

  await TA('i18n_20: duas triplas, cada uma com PT, EN e ES preenchidos', async () => {
    eq(DICT.length, 2); DICT.forEach((x) => { eq(x.length, 3); x.forEach((s) => ok(typeof s === 'string' && s.trim().length > 20, s)); });
  });
  for (const [lang, i] of [['pt', 0], ['en', 1], ['es', 2]]) {
    await TA(lang + ': Auditores e metas mostra a explicação da meta de desempenho', async () => {
      const t = await abrir(cenario(), 'owner@x.com', lang === 'pt' ? undefined : { lang }); await t.nav('auditores');
      eq(texto(t, '#metasExplica'), METAS[i]); eq(t.erros, []);
    });
    await TA(lang + ': Programação mostra a explicação da tarefa pontual', async () => {
      const t = await abrir(cenario(), 'owner@x.com', lang === 'pt' ? undefined : { lang }); await t.nav('programacao');
      eq(texto(t, '#pgExplica'), PG[i]); eq(t.erros, []);
    });
  }

  console.log('  ' + R.ok + ' passaram, ' + R.f.length + ' falharam (total ' + (R.ok + R.f.length) + ')');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
