// Cliente v11, bloco K (R4 e R11): editor de regras de auditoria com "De outros times: todos os times" e resumo "Audita/Vê".
const assert = require('assert');
const { cenario } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m);
const cen = () => {
  const A = cenario(); A.as('owner@x.com');
  A.call('salvarPerfil', { nome: 'LiderAud', desc: 't', perms: ['auditar'], telas: ['matriz', 'form'], escopo: { modo: 'time', processos: [], turnos: [] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['carlosa@x.com', 'Carlos Lider', 'LiderAud', 'Sim']); A.run('limparCache_()');
  return A;
};
const aba = (t) => t.$$('#v-acessos .tabs button').find(b => /Regras de auditoria|Audit rules|Reglas de auditor/.test(b.textContent));
const abrirEditor = async (t) => { await t.nav('acessos'); await t.click(aba(t)); await t.idle(); await t.click('[data-rg-ed="carlosa@x.com"]'); };
const marcar = async (t, sel, valor) => { const el = t.$(sel); el.checked = valor !== false; t.ev(el, 'change'); await t.idle(); };
(async () => {
  await TA('o editor tem três rádios de "ver outros" e o terceiro é "todos os times"', async () => {
    const t = await abrir(cen(), 'sl@x.com'); await abrirEditor(t);
    eq(t.$$('#rgEd [data-rg-vo]').map(r => r.dataset.rgVo), ['proprias', 'time', 'todos']);
    ok(/De outros times: todos os times/.test(t.$('#rgEd [data-rg-vo="todos"]').parentElement.textContent), 'texto do terceiro rádio');
    ok(t.$('#rgEd [data-rg-vo="proprias"]').checked, 'padrão marca "só as que ele fez"'); eq(t.erros, []);
  });
  await TA('resumo: mostra Audita e Vê conforme as opções, inclusive "Vê o histórico de todos os times"', async () => {
    const t = await abrir(cen(), 'sl@x.com'); await abrirEditor(t);
    const prev = () => t.$('#rgPrev').textContent;
    ok(/Audita só o próprio time/.test(prev()) && /Vê só as auditorias que fez em outros times/.test(prev()), prev());
    await marcar(t, '#rgEd [data-rg-vo="time"]'); ok(/Vê o histórico dos times que pode auditar/.test(prev()), prev());
    await marcar(t, '#rgEd [data-rg-vo="todos"]'); ok(/Vê o histórico de todos os times/.test(prev()) && !/times que pode auditar/.test(prev()), prev());
    await marcar(t, '#rgEd [data-rg="outros"]');
    ok(/Audita o próprio time e outros times/.test(prev()) && /Vê o histórico de todos os times/.test(prev()), prev());
    await marcar(t, '#rgEd [data-rg="verProprio"]', false);
    ok(/Não vê os resultados do próprio time/.test(prev()), prev()); eq(t.erros, []);
  });
  await TA('salvar com "todos os times" grava verOutros=todos no servidor e reabre marcado', async () => {
    const A = cen(); const t = await abrir(A, 'sl@x.com'); await abrirEditor(t);
    await marcar(t, '#rgEd [data-rg-vo="todos"]'); await marcar(t, '#rgEd [data-rg="verProprio"]', false);
    await t.click('#rgSalvar'); await t.idle();
    const r = A.call('regraDe_', 'carlosa@x.com', true); eq([r.ok, r.verOutros, r.verProprio], [true, 'todos', false]);
    await t.click('[data-rg-ed="carlosa@x.com"]'); ok(t.$('#rgEd [data-rg-vo="todos"]').checked, 'reabre com "todos" marcado'); eq(t.erros, []);
  });
  await TA('textos novos em inglês e espanhol', async () => {
    for (const [lang, rot, res] of [['en', /All teams/i, /history of all teams/i], ['es', /todos los equipos/i, /historial de todos los equipos/i]]) {
      const t = await abrir(cen(), 'sl@x.com', { lang }); await abrirEditor(t);
      ok(rot.test(t.$('#rgEd [data-rg-vo="todos"]').parentElement.textContent), lang + ': ' + t.$('#rgEd [data-rg-vo="todos"]').parentElement.textContent);
      await marcar(t, '#rgEd [data-rg-vo="todos"]'); ok(res.test(t.$('#rgPrev').textContent), lang + ': ' + t.$('#rgPrev').textContent); eq(t.erros, []);
    }
  });
  console.log('Cliente v11 bloco K (regras: todos os times): ' + R.ok + ' passaram, ' + R.f.length + ' falharam');
  R.f.forEach(x => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
