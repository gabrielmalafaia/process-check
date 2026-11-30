// Cliente v11, bloco I (R6 e R4): abas de Acessos agrupadas, com ajuda, e editor de regras reorganizado.
// Golden: GERAR_GOLDEN=1 node tests/client16.test.js grava tests/golden/acessos.json (usado uma única vez, ANTES da mudança do código).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { cenario } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m);
const GOLDEN = path.join(__dirname, 'golden', 'acessos.json');
const PERFIS = [['Admin', 'owner@x.com'], ['Analista', 'ana@x.com'], ['Site Leader', 'sl@x.com'], ['Auditor', 'aud1@x.com']];
const ORDEM_NOVA = ['autorizar', 'usuarios', 'perfis', 'seg', 'regras', 'hubs', 'log'];
const cen = () => {
  const A = cenario(); A.as('owner@x.com');
  A.call('salvarPerfil', { nome: 'LiderAud', desc: 't', perms: ['auditar'], telas: ['matriz', 'form'], escopo: { modo: 'time', processos: [], turnos: [] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['carlosa@x.com', 'Carlos Lider', 'LiderAud', 'Sim']); A.run('limparCache_()');
  return A;
};
const abasVisiveis = (t) => t.$$('#v-acessos .tabs button[data-at]').map(b => b.dataset.at);
/** Para um usuário: abas visíveis em Acessos e, por aba, os nomes das funções do servidor chamadas ao abri-la. */
async function medir(email) {
  const t = await abrir(cenario(), email);
  if (!t.menu().includes('acessos')) return { abas: [], abrir: [], chamadas: {} };
  const n0 = t.chamadas.length; await t.nav('acessos');
  const res = { abas: abasVisiveis(t), abrir: t.chamadas.slice(n0).map(c => c[0]), chamadas: {} };
  for (const k of res.abas) {
    const n = t.chamadas.length; await t.click('#v-acessos .tabs [data-at="' + k + '"]');
    res.chamadas[k] = t.chamadas.slice(n).map(c => c[0]);
  }
  eq(t.erros, []); return res;
}
const aba = (t) => t.$$('#v-acessos .tabs button').find(b => b.dataset.at === 'regras');
const abrirEditor = async (t) => { await t.nav('acessos'); await t.click(aba(t)); await t.idle(); await t.click('[data-rg-ed="carlosa@x.com"]'); };
const marcar = async (t, sel, valor) => { const el = t.$(sel); el.checked = valor !== false; t.ev(el, 'change'); await t.idle(); };
const textoNovo = () => { const DICT = []; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'client', 'parts', 'i18n_18.js'), 'utf8'), { DICT }); return DICT; };
(async () => {
  if (process.env.GERAR_GOLDEN) {
    const g = {}; for (const [nome, email] of PERFIS) g[nome] = Object.assign({ email }, await medir(email));
    fs.writeFileSync(GOLDEN, JSON.stringify(g, null, 1) + '\n'); console.log('golden gravado: ' + GOLDEN); process.exit(0);
  }
  const gold = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  for (const [nome, email] of PERFIS) {
    await TA('igualdade (' + nome + '): mesmas abas e mesmas chamadas ao servidor que antes da mudança', async () => {
      const g = gold[nome], m = await medir(email);
      eq(m.abas.slice().sort(), g.abas.slice().sort(), 'conjunto de abas');
      eq(m.abrir, g.abrir, 'chamadas ao abrir Acessos');
      eq(m.chamadas, g.chamadas, 'chamadas por aba');
      eq(m.abas, ORDEM_NOVA.filter(k => g.abas.includes(k)), 'ordem nova');
    });
  }
  await TA('o golden cobre o Admin com as abas básicas', async () => {
    for (const k of ['autorizar', 'usuarios', 'perfis', 'seg', 'regras', 'log']) ok(gold.Admin.abas.includes(k), k);
  });
  await TA('grupos: cada grupo nomeado é um div role=group rotulado pelo span do nome; os demais ficam soltos; sem abas aninhadas', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await t.nav('acessos');
    const tok = e => e.tagName === 'BUTTON' ? e.dataset.at : e.classList.contains('tab-g') ? '{' + Array.from(e.children).map(tok).join(',') + '}' : '[' + e.textContent.trim() + ']';
    eq(Array.from(t.$('#v-acessos .tabs').children).map(tok).filter(x => x !== 'hubs'), ['{[Pessoas],autorizar,usuarios}', '{[Perfis e permissões],perfis,seg}', 'regras', 'log']);
    const gs = t.$$('#v-acessos .tabs .tab-g'); eq(gs.length, 2);
    gs.forEach(g => { eq(g.getAttribute('role'), 'group'); const l = g.querySelector('.tab-grupo'); ok(l.tagName === 'SPAN' && l.id && g.getAttribute('aria-labelledby') === l.id, 'rótulo ligado'); });
    eq(new Set(gs.map(g => g.getAttribute('aria-labelledby'))).size, 2, 'ids distintos');
    ok(!t.$('#v-acessos .tabs [role="tablist"]') && !t.$('#v-acessos .tabs .tabs'), 'sem aninhamento'); eq(t.erros, []);
  });
  await TA('grupo sem nenhuma aba visível não aparece (todos os perfis)', async () => {
    for (const [, email] of PERFIS) {
      const t = await abrir(cen(), email); if (!t.menu().includes('acessos')) continue; await t.nav('acessos');
      const ab = abasVisiveis(t), rot = t.$$('#v-acessos .tabs .tab-grupo').map(s => s.textContent.trim());
      eq(rot.includes('Pessoas'), ab.some(k => k === 'usuarios' || k === 'autorizar'), email + ' Pessoas');
      eq(rot.includes('Perfis e permissões'), ab.some(k => k === 'perfis' || k === 'seg'), email + ' Perfis'); eq(t.erros, []);
    }
  });
  await TA('aba ativa: aria-current e aria-describedby só nela (sem aria-pressed); rótulos novos', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await t.nav('acessos');
    const bs = () => t.$$('#v-acessos .tabs button[data-at]');
    ok(bs().every(b => !b.hasAttribute('aria-pressed')), 'sem aria-pressed');
    ok(bs().every(b => b.classList.contains('on') ? b.getAttribute('aria-current') === 'true' && b.getAttribute('aria-describedby') === 'acAjuda' : !b.hasAttribute('aria-current') && !b.hasAttribute('aria-describedby')), 'atributos só na ativa');
    eq(bs().filter(b => b.classList.contains('on')).length, 1);
    eq(t.$('#v-acessos .tabs [data-at="perfis"]').textContent, 'Perfis de acesso');
    eq(t.$('#v-acessos .tabs [data-at="log"]').textContent, 'Histórico de alterações');
    await t.click('#v-acessos .tabs [data-at="seg"]');
    eq(t.$('#v-acessos .tabs [data-at="seg"]').getAttribute('aria-current'), 'true');
    ok(!t.$('#v-acessos .tabs [data-at="usuarios"]').hasAttribute('aria-current')); eq(t.erros, []);
  });
  await TA('trocar de aba devolve o foco ao botão novo da aba ativa', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await t.nav('acessos');
    for (const k of ['perfis', 'seg', 'regras', 'log']) {
      t.$('#v-acessos .tabs [data-at="' + k + '"]').focus(); await t.click('#v-acessos .tabs [data-at="' + k + '"]');
      ok(t.doc.activeElement && t.doc.activeElement.dataset.at === k && t.doc.activeElement === t.$('#v-acessos .tabs [data-at="' + k + '"]'), 'foco em ' + k);
    }
    eq(t.erros, []);
  });
  await TA('cada aba mostra uma ajuda curta (uma frase) logo abaixo das abas e ela muda com a aba', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await t.nav('acessos');
    const vistos = new Set(), ks = abasVisiveis(t);
    for (const k of ks) {
      await t.click('#v-acessos .tabs [data-at="' + k + '"]');
      const aj = t.$('#v-acessos #acAjuda'); ok(aj, 'ajuda em ' + k);
      ok(aj.previousElementSibling.classList.contains('tabs'), 'logo abaixo das abas em ' + k);
      const x = aj.textContent.trim(); ok(x.length > 10 && (x.match(/[.!?](\s|$)/g) || []).length === 1, 'uma frase em ' + k + ': ' + x);
      vistos.add(x);
    }
    eq(vistos.size, ks.length, 'ajuda distinta por aba'); eq(t.erros, []);
  });
  await TA('i18n_18: toda tripla tem PT, EN e ES preenchidos, com os mesmos marcadores {n}', async () => {
    const D = textoNovo(); ok(D.length >= 12, 'entradas: ' + D.length);
    const mk = s => (s.match(/\{\d\}/g) || []).sort().join();
    D.forEach(d => {
      eq(d.length, 3); d.forEach(s => ok(typeof s === 'string' && s.trim(), 'vazio em ' + d[0]));
      eq(mk(d[1]), mk(d[0]), d[0]); eq(mk(d[2]), mk(d[0]), d[0]);
      ok(d[1] !== d[0] && (d[2] !== d[0] || d[0] === 'Audita:'), 'sem tradução: ' + d[0]);
    });
    eq(new Set(D.map(d => d[0])).size, D.length, 'chaves duplicadas');
  });
  await TA('em inglês e espanhol: grupos, abas e ajudas saem traduzidos (mesmas chaves nos três idiomas)', async () => {
    const pt = await abrir(cen(), 'owner@x.com'); await pt.nav('acessos');
    const chave = t => [abasVisiveis(t), t.$$('#v-acessos .tabs .tab-grupo').length];
    for (const [lang, g1, g2] of [['en', 'People', 'Profiles and permissions'], ['es', 'Personas', 'Perfiles y permisos']]) {
      const t = await abrir(cen(), 'owner@x.com', { lang }); await t.nav('acessos');
      eq(chave(t), chave(pt), lang);
      eq(t.$$('#v-acessos .tabs .tab-grupo').map(s => s.textContent.trim()), [g1, g2], lang);
      ok(t.$('#acAjuda').textContent.trim() && t.$('#acAjuda').textContent !== pt.$('#acAjuda').textContent, lang + ': ' + t.$('#acAjuda').textContent);
      ok(!/Perfis de acesso|Histórico de alterações/.test(t.$('#v-acessos .tabs').textContent), lang + ' ainda em português'); eq(t.erros, []);
    }
  });
  await TA('editor: o bloco "O que este líder vê" fica logo depois de "Quem pode auditar" e antes de Turnos', async () => {
    const t = await abrir(cen(), 'sl@x.com'); await abrirEditor(t);
    const pos = (a, b) => !!(t.$(a).compareDocumentPosition(t.$(b)) & 4); // 4 = b vem depois de a
    ok(pos('#rgEd [data-rg="outros"]', '#rgEd [data-rg-vo="proprias"]'), 'vê depois de "Outros times"');
    ok(pos('#rgEd [data-rg="verProprio"]', '#rgEd [data-rg-vo="proprias"]'), 'verProprio antes dos rádios');
    ok(pos('#rgEd [data-rg-vo="todos"]', '#rgEd [data-rg-tu]'), 'vê antes de Turnos');
    await marcar(t, '#rgEd [data-rg="outros"]'); // com a lista de times visível, o bloco continua depois dela
    ok(pos('#rgEd [data-rg-t]', '#rgEd [data-rg-vo="proprias"]'), 'vê depois da lista de times');
    ok(pos('#rgEd [data-rg-vo="todos"]', '#rgEd [data-rg-tu]'), 'vê antes de Turnos (com times)');
    const sect = t.$$('#rgEd .sect').map(s => s.textContent), iVe = sect.findIndex(s => /vê/.test(s));
    ok(iVe > sect.findIndex(s => /Quem este líder pode auditar/.test(s)) && iVe < sect.findIndex(s => /Turnos/.test(s)), sect.join('|'));
    eq(t.$$('#rgEd [data-rg-vo]').map(r => r.dataset.rgVo), ['proprias', 'time', 'todos']); eq(t.erros, []);
  });
  await TA('editor: resumo em duas partes rotuladas "Audita:" e "Vê:" que acompanham as opções', async () => {
    const t = await abrir(cen(), 'sl@x.com'); await abrirEditor(t);
    const partes = () => t.$$('#rgPrev [data-prev]').map(p => [p.dataset.prev, p.textContent.replace(/\s+/g, ' ').trim()]);
    const p = partes(); eq(p.map(x => x[0]), ['audita', 've']);
    ok(/^Audita:/.test(p[0][1]) && /Audita só o próprio time/.test(p[0][1]) && /Todos os turnos/.test(p[0][1]) && !/Vê/.test(p[0][1]), p[0][1]);
    ok(/^Vê:/.test(p[1][1]) && /Vê só as auditorias que fez em outros times/.test(p[1][1]) && !/Audita/.test(p[1][1]), p[1][1]);
    await marcar(t, '#rgEd [data-rg-vo="todos"]'); ok(/Vê o histórico de todos os times/.test(partes()[1][1]), partes()[1][1]);
    await marcar(t, '#rgEd [data-rg="outros"]'); ok(/Audita o próprio time e outros times/.test(partes()[0][1]), partes()[0][1]);
    eq(t.erros, []);
  });
  await TA('editor: aviso (role=status) aparece só com "time" marcado e "Outros times" desmarcado, e some ao corrigir', async () => {
    const t = await abrir(cen(), 'sl@x.com'); await abrirEditor(t); await marcar(t, '#rgEd [data-rg="outros"]', false);
    const av = () => t.$('#rgEd [role="status"]'), txt = () => (av() ? av().textContent.trim() : '');
    ok(av(), 'região role=status existe'); eq(txt(), '', 'sem aviso no início (padrão: proprias)');
    await marcar(t, '#rgEd [data-rg-vo="time"]');
    ok(/não tem efeito/.test(txt()) && /não audita outros times/.test(txt()), 'aviso: ' + txt());
    ok(av().compareDocumentPosition(t.$('#rgEd [data-rg-vo="time"]')) & 2, 'aviso depois dos rádios');
    await marcar(t, '#rgEd [data-rg="outros"]'); eq(txt(), '', 'some ao marcar Outros times');
    await marcar(t, '#rgEd [data-rg="outros"]', false); ok(/não tem efeito/.test(txt()), 'volta ao desmarcar');
    await marcar(t, '#rgEd [data-rg-vo="todos"]'); eq(txt(), '', 'some ao trocar a opção');
    await marcar(t, '#rgEd [data-rg-vo="proprias"]'); eq(txt(), ''); eq(t.erros, []);
  });
  await TA('editor: aviso e rótulos em inglês e espanhol', async () => {
    for (const [lang, rx, ax, vx] of [['en', /has no effect/i, /^Audits:/, /^Sees:/], ['es', /no tiene efecto/i, /^Audita:/, /^Ve:/]]) {
      const t = await abrir(cen(), 'sl@x.com', { lang }); await abrirEditor(t);
      await marcar(t, '#rgEd [data-rg="outros"]', false); await marcar(t, '#rgEd [data-rg-vo="time"]');
      ok(rx.test(t.$('#rgEd [role="status"]').textContent), lang + ': ' + t.$('#rgEd [role="status"]').textContent);
      const ps = t.$$('#rgPrev [data-prev]').map(p => p.textContent.trim());
      ok(ax.test(ps[0]) && vx.test(ps[1]), lang + ': ' + ps.join('|')); eq(t.erros, []);
    }
  });
  await TA('editor: rádios de "vê" dentro de radiogroup rotulado pelo título da seção', async () => {
    const t = await abrir(cen(), 'sl@x.com'); await abrirEditor(t);
    const g = t.$('#rgEd [data-rg-vo]').closest('[role="radiogroup"]'); ok(g, 'radiogroup');
    eq(g.querySelectorAll('[data-rg-vo]').length, 3);
    const tit = t.$('#' + g.getAttribute('aria-labelledby')); ok(tit && /O que este líder vê/.test(tit.textContent), 'título'); eq(t.erros, []);
  });
  await TA('editor: regiões ao vivo só são reescritas quando o conteúdo muda; resumo nunca fica vazio', async () => {
    const t = await abrirEditorPronto();
    const no = t.$('#rgPrev [data-prev="audita"]'), av = t.$('#rgVoAv'); ok(no && av.hasAttribute('data-ult'));
    t.ev(t.$('#rgEd [data-rg-vo="proprias"]'), 'change'); await t.idle();
    ok(t.$('#rgPrev [data-prev="audita"]') === no, 'resumo igual não é reescrito');
    await marcar(t, '#rgEd [data-rg="proprio"]', false); await marcar(t, '#rgEd [data-rg="outros"]', false);
    const tx = t.$$('#rgPrev [data-prev]').map(p => p.textContent.trim());
    ok(tx.every(x => !/:\s*\.$/.test(x)), tx.join('|')); ok(/Não audita ninguém/.test(tx[0]), tx[0]);
    const alerta = t.$('#rgAv [role="alert"]'); ok(alerta, 'alerta de ninguém');
    t.ev(t.$('#rgEd [data-rg-vo="proprias"]'), 'change'); await t.idle();
    ok(t.$('#rgAv [role="alert"]') === alerta, 'alerta igual não é reescrito'); eq(t.erros, []);
    async function abrirEditorPronto() { const x = await abrir(cen(), 'sl@x.com'); await abrirEditor(x); return x; }
  });
  console.log('Cliente v11 bloco I (Acessos e editor de regras): ' + R.ok + ' passaram, ' + R.f.length + ' falharam');
  R.f.forEach(x => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
