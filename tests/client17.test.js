// Cliente v11, bloco J (R7): menu lateral em três seções recolhíveis (Operação, Análise, Administração).
// Seletores: #nav .nsec > button.nsec-h[data-s=op|an|ad][aria-expanded][aria-controls=nsl-<id>] (selo .badge-n só quando recolhida),
//   lista da seção #nsl-<id> (atributo hidden quando recolhida). Estado no localStorage 'pcNavFechadas' ({ id: true } das recolhidas).
// Golden: tests/golden/menu.json foi gravado ANTES da mudança (rotas visíveis e seção de cada uma, por perfil-base).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { novo: cenario } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const copia = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const eq = (a, b, m) => assert.deepStrictEqual(copia(a), copia(b), m || 'valores diferentes');

const CHAVE = 'pcNavFechadas';
const NOMES = { op: 'Operação', an: 'Análise', ad: 'Administração' };
const GOLDEN = JSON.parse(fs.readFileSync(path.join(__dirname, 'golden', 'menu.json'), 'utf8'));
const cab = (t, id) => t.$('#nav button.nsec-h[data-s="' + id + '"]');
const lista = (t, id) => t.$('#nsl-' + id);
const aberta = (t, id) => cab(t, id).getAttribute('aria-expanded') === 'true' && !lista(t, id).hasAttribute('hidden');
const guardado = (t) => { const v = t.win.localStorage.getItem(CHAVE); return v ? JSON.parse(v) : {}; };
// seção (nome em português) de cada rota, lida do DOM: a lista que contém o botão e o cabeçalho que a controla
function secoesDoDom(t) {
  const o = {};
  t.$$('#nav button[data-v]').forEach((b) => { const l = b.closest('.nsl'); o[b.dataset.v] = t.$('#nav button[aria-controls="' + l.id + '"] .t').textContent.trim(); });
  return o;
}
// altera selos pelo estado do cliente e redesenha o menu
async function selos(t, o) { const S = t.win.__S; Object.assign(S, o.s); S.fb = Object.assign({}, S.fb, o.fb || {}); t.win.eval('renderNav()'); await new Promise((r) => setTimeout(r, 5)); }
const quebrado = (win) => { const f = () => { throw new Error('sem armazenamento'); }; win.Storage.prototype.getItem = f; win.Storage.prototype.setItem = f; };
const semear = (v) => (win) => win.localStorage.setItem(CHAVE, JSON.stringify(v));

(async () => {
  console.log('Cliente v11 bloco J (menu lateral em seções recolhíveis)');

  // ---------- golden: o conjunto de rotas e a seção de cada uma não mudam ----------
  for (const email of Object.keys(GOLDEN)) {
    await TA('golden ' + GOLDEN[email].perfil + ': mesmas rotas, cada uma na mesma seção', async () => {
      const t = await abrir(cenario(), email); eq(secoesDoDom(t), GOLDEN[email].rotas); eq(t.erros, []);
    });
    await TA('golden ' + GOLDEN[email].perfil + ': nav(id) em cada rota sem erro, com a seção dela aberta', async () => {
      const t = await abrir(cenario(), email);
      for (const id of Object.keys(GOLDEN[email].rotas)) {
        await t.nav(id); eq(t.win.__S.v, id, 'rota ' + id); eq(t.erros, [], 'erros em ' + id);
        ok(aberta(t, t.$('#nav button[data-v="' + id + '"]').closest('.nsl').id.slice(4)), 'seção da rota ' + id + ' aberta');
      }
    });
  }
  await TA('tabela de seções do código: Operação, Análise (Relatórios) e Administração com as rotas aprovadas', async () => {
    const fonte = fs.readFileSync(path.join(__dirname, '..', 'client', 'parts', 'p1.js'), 'utf8'); const nav = new Function('return ' + /const NAV = (\[[\s\S]*?\n\]);/.exec(fonte)[1])();
    const rotas = (s) => [].concat(...s.itens.map((i) => i.kids || [i.id]));
    eq(nav.map((s) => s.sec), ['Operação', 'Análise', 'Administração']);
    eq(rotas(nav[0]), ['matriz', 'form', 'minhas', 'feedbacks']);
    eq(rotas(nav[1]), ['geral', 'auditorias', 'auditores', 'proc', 'doca', 'colab', 'tend', 'export']); eq(nav[1].itens[0].t, 'Relatórios');
    eq(rotas(nav[2]), ['programacao', 'cad', 'cfg', 'acessos', 'autorizar', 'log']);
  });

  // ---------- estrutura e acessibilidade ----------
  await TA('cada seção tem <button> nativo com aria-expanded e aria-controls apontando para a lista existente', async () => {
    const t = await abrir(cenario(), 'owner@x.com');
    for (const id of ['op', 'an', 'ad']) {
      const b = cab(t, id); ok(b && b.tagName === 'BUTTON' && b.type === 'button', id); eq(b.getAttribute('aria-controls'), 'nsl-' + id); ok(lista(t, id), 'lista ' + id);
      eq(b.getAttribute('aria-expanded'), 'true'); ok(!lista(t, id).hasAttribute('hidden'));
    }
    eq(t.$$('#nav button.nsec-h .t').map((x) => x.textContent), ['Operação', 'Análise', 'Administração']);
  });
  await TA('perfil sem itens numa seção não mostra o cabeçalho dela (Auditor só vê Operação)', async () => {
    const t = await abrir(cenario(), 'aud1@x.com'); eq(t.$$('#nav button.nsec-h').map((x) => x.dataset.s), ['op']);
  });
  await TA('recolher esconde a lista (hidden) e aria-expanded vira false; expandir volta', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); eq(t.win.__S.v, 'matriz');
    await t.click(cab(t, 'ad')); eq(cab(t, 'ad').getAttribute('aria-expanded'), 'false'); ok(lista(t, 'ad').hasAttribute('hidden')); ok(aberta(t, 'op'));
    await t.click(cab(t, 'ad')); ok(aberta(t, 'ad')); eq(t.erros, []);
  });
  await TA('o clique no cabeçalho não navega (a rota atual continua)', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.click(cab(t, 'an')); eq(t.win.__S.v, 'matriz'); eq(t.$('#titulo').textContent, 'Matriz de Processos');
  });
  await TA('o submenu Relatórios continua funcionando dentro de Análise', async () => {
    const t = await abrir(cenario(), 'ana@x.com'); await t.click(t.$('#nav .grp')); eq(t.$('#nav .grp').getAttribute('aria-expanded'), 'true');
    ok(!t.$('#nav .kids').classList.contains('hidden')); await t.nav('geral'); ok(aberta(t, 'an'));
  });

  // ---------- persistência ----------
  await TA('persistência: recolher grava no localStorage e o estado volta ao reabrir o app', async () => {
    const A = cenario(); const t = await abrir(A, 'owner@x.com'); await t.click(cab(t, 'ad')); await t.click(cab(t, 'an'));
    eq(guardado(t), { ad: true, an: true });
    const t2 = await abrir(A, 'owner@x.com', { antes: semear({ ad: true, an: true }) }); ok(!aberta(t2, 'ad') && !aberta(t2, 'an') && aberta(t2, 'op'));
    eq(cab(t2, 'ad').getAttribute('aria-expanded'), 'false'); ok(lista(t2, 'an').hasAttribute('hidden'));
  });
  await TA('persistência: expandir remove a seção do que foi gravado', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { antes: semear({ ad: true }) }); await t.click(cab(t, 'ad')); eq(guardado(t), {}); ok(aberta(t, 'ad'));
  });
  await TA('localStorage com JSON inválido ou formato errado: menu abre todo expandido, sem erro', async () => {
    for (const v of ['{quebrado', '[1,2]', 'null', '"x"']) {
      const t = await abrir(cenario(), 'owner@x.com', { antes: (w) => w.localStorage.setItem(CHAVE, v) });
      ok(aberta(t, 'op') && aberta(t, 'an') && aberta(t, 'ad'), v); eq(t.erros, [], v);
    }
  });
  await TA('localStorage lançando erro: o menu funciona (recolhe, expande, navega) só na memória', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { antes: quebrado }); eq(t.erros, []);
    await t.click(cab(t, 'ad')); ok(!aberta(t, 'ad')); await t.click(cab(t, 'ad')); ok(aberta(t, 'ad')); await t.click(cab(t, 'an')); ok(!aberta(t, 'an'));
    await t.nav('cad'); eq(t.win.__S.v, 'cad'); ok(aberta(t, 'ad')); await t.nav('matriz'); ok(!aberta(t, 'an')); eq(t.erros, []);
  });

  // ---------- seção da rota atual sempre aberta ----------
  await TA('a seção da rota atual não recolhe ao clicar no cabeçalho', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.click(cab(t, 'op')); ok(aberta(t, 'op')); eq(guardado(t), {});
  });
  await TA('navegar (menu) para rota de seção recolhida abre a seção e grava', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { antes: semear({ ad: true, an: true }) });
    await t.nav('cfg'); ok(aberta(t, 'ad')); ok(!aberta(t, 'an')); eq(guardado(t), { an: true });
  });
  await TA('navegar por nav() de código (busca, atalho) para seção recolhida também abre', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { antes: semear({ an: true }) }); ok(!aberta(t, 'an'));
    t.win.eval("nav('tend')"); await t.idle(); ok(aberta(t, 'an')); eq(t.win.__S.v, 'tend');
  });
  await TA('depois de sair da seção aberta pela rota atual, ela pode ser recolhida de novo', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.nav('geral'); await t.click(cab(t, 'ad')); ok(!aberta(t, 'ad')); await t.nav('matriz'); ok(!aberta(t, 'ad'));
  });

  // ---------- selos na seção recolhida ----------
  await TA('seção aberta: sem selo no cabeçalho e sem aria-label; selos continuam nas rotas', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await selos(t, { s: { pend: 2 } });
    ok(!cab(t, 'ad').querySelector('.badge-n')); ok(!cab(t, 'ad').hasAttribute('aria-label')); eq(t.$('#nav button[data-v="acessos"] .badge-n').textContent, '2');
  });
  await TA('seção recolhida mostra a soma dos selos numéricos (programacao + acessos) e o nome acessível com o total', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.click(cab(t, 'ad'));
    await selos(t, { s: { pend: 2 }, fb: { fbAbertasHub: 1, fbAtrasadosHub: 0 } });
    eq(cab(t, 'ad').querySelector('.badge-n').textContent, '3'); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administração, 3 itens que precisam de atenção');
    ok(!cab(t, 'op').querySelector('.badge-n'), 'só a seção recolhida mostra a soma');
  });
  await TA('Label in Name: o texto visível vem primeiro no nome acessível; singular com 1', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.click(cab(t, 'ad')); await selos(t, { s: { pend: 1 } });
    const vis = cab(t, 'ad').querySelector('.t').textContent.trim(), lab = cab(t, 'ad').getAttribute('aria-label');
    ok(lab.indexOf(vis) === 0, lab); eq(lab, 'Administração, 1 item que precisa de atenção');
  });
  await TA('Operação recolhida mostra o selo de metas novas', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { antes: semear({ op: true }) }); await t.nav('geral'); await t.click(cab(t, 'op')); ok(!aberta(t, 'op'));
    await selos(t, { s: { metasNovas: 2 } }); eq(cab(t, 'op').querySelector('.badge-n').textContent, '2'); eq(cab(t, 'op').getAttribute('aria-label'), 'Operação, 2 itens que precisam de atenção');
  });
  await TA("só o selo '!' do gatilho: recolhida mostra '!' e o nome acessível fala do gatilho", async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.click(cab(t, 'ad')); await selos(t, { s: { gatilhosFalta: true } });
    eq(cab(t, 'ad').querySelector('.badge-n').textContent, '!'); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administração, gatilho agendado faltando');
    eq(t.$('#nav button[data-v="cfg"] .badge-n').textContent, '!');
  });
  await TA("soma e '!' juntos: mostra a soma e o nome acessível cita o gatilho", async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.click(cab(t, 'ad')); await selos(t, { s: { gatilhosFalta: true, pend: 2 } });
    eq(cab(t, 'ad').querySelector('.badge-n').textContent, '2'); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administração, 2 item(ns) que precisam de atenção e gatilho agendado faltando');
  });
  await TA('sem selos: seção recolhida não mostra selo nem aria-label; expandir tira o selo do cabeçalho', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); await t.click(cab(t, 'ad')); ok(!cab(t, 'ad').querySelector('.badge-n')); ok(!cab(t, 'ad').hasAttribute('aria-label'));
    await selos(t, { s: { pend: 4 } }); ok(cab(t, 'ad').querySelector('.badge-n')); await t.click(cab(t, 'ad')); ok(!cab(t, 'ad').querySelector('.badge-n'));
  });
  await TA('Análise recolhida não tem selo (nenhuma rota dela tem selo)', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { antes: semear({ an: true }) }); await selos(t, { s: { pend: 9, metasNovas: 9 } }); ok(!cab(t, 'an').querySelector('.badge-n'));
  });
  await TA('seção da rota atual (sempre aberta) não mostra selo no cabeçalho; menu não é recriado sem mudança', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { antes: semear({ ad: true }) }); await t.nav('acessos'); await selos(t, { s: { pend: 3 } }); ok(!cab(t, 'ad').querySelector('.badge-n'));
    const n = t.$('#nav button[data-v="acessos"]'); t.win.eval('renderNav()'); ok(n === t.$('#nav button[data-v="acessos"]'), 'menu recriado sem necessidade');
  });

  // ---------- idiomas ----------
  await TA('EN: cabeçalhos e nome acessível traduzidos', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { lang: 'en' }); eq(t.$$('#nav button.nsec-h .t').map((x) => x.textContent), ['Operation', 'Analysis', 'Administration']);
    await t.click(cab(t, 'ad')); await selos(t, { s: { pend: 3 } }); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administration, 3 items needing attention');
    ok(cab(t, 'ad').getAttribute('aria-label').indexOf(cab(t, 'ad').querySelector('.t').textContent) === 0);
    await selos(t, { s: { pend: 0, gatilhosFalta: true } }); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administration, scheduled trigger missing');
    await selos(t, { s: { pend: 1 } }); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administration, 1 item(s) needing attention and scheduled trigger missing');
  });
  await TA('ES: cabeçalhos e nome acessível traduzidos', async () => {
    const t = await abrir(cenario(), 'owner@x.com', { lang: 'es' }); eq(t.$$('#nav button.nsec-h .t').map((x) => x.textContent), ['Operación', 'Análisis', 'Administración']);
    await t.click(cab(t, 'ad')); await selos(t, { s: { pend: 3 } }); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administración, 3 elementos que requieren atención');
    ok(cab(t, 'ad').getAttribute('aria-label').indexOf(cab(t, 'ad').querySelector('.t').textContent) === 0);
    await selos(t, { s: { pend: 1 } }); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administración, 1 elemento que requiere atención');
    await selos(t, { s: { gatilhosFalta: true } }); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administración, 1 elemento(s) que requieren atención y falta el activador programado');
    await selos(t, { s: { pend: 0, gatilhosFalta: true } }); eq(cab(t, 'ad').getAttribute('aria-label'), 'Administración, falta el activador programado');
  });
  await TA('EN/ES: nome acessível sem restos em português', async () => {
    for (const lang of ['en', 'es']) {
      const t = await abrir(cenario(), 'owner@x.com', { lang }); await t.click(cab(t, 'ad')); await selos(t, { s: { pend: 3, gatilhosFalta: true } });
      ok(!/atenção|gatilho|Administração/.test(cab(t, 'ad').getAttribute('aria-label')), lang + ': ' + cab(t, 'ad').getAttribute('aria-label'));
    }
  });

  // ---------- revisão de acessibilidade ----------
  await TA('foco continua no cabeçalho depois de recolher e de expandir', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); const b = cab(t, 'ad'); b.focus(); await t.click(b);
    eq(t.doc.activeElement, cab(t, 'ad')); ok(!aberta(t, 'ad')); await t.click(cab(t, 'ad')); eq(t.doc.activeElement.dataset.s, 'ad'); ok(aberta(t, 'ad'));
  });
  await TA('foco continua no item depois de um renderNav provocado pelo pulso (selo mudou)', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); const b = t.$('#nav button[data-v="acessos"]'); b.focus(); eq(t.doc.activeElement, b);
    await selos(t, { s: { pend: 5 } }); eq(t.doc.activeElement.dataset.v, 'acessos'); ok(t.doc.activeElement.querySelector('.badge-n'), 'redesenhou com o selo');
    const g = t.$('#nav .grp'); g.focus(); await t.click(g); eq(t.doc.activeElement.dataset.g, 'rel');
  });
  await TA('foco fora do menu não é movido pelo redesenho', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); t.$('#refresh').focus(); await selos(t, { s: { pend: 7 } }); eq(t.doc.activeElement.id, 'refresh');
  });
  await TA('lista da seção é role=group rotulada pelo título; título tem id nsh-<id>; itens têm title', async () => {
    const t = await abrir(cenario(), 'owner@x.com');
    for (const id of ['op', 'an', 'ad']) { eq(lista(t, id).getAttribute('role'), 'group'); eq(lista(t, id).getAttribute('aria-labelledby'), 'nsh-' + id); eq(t.$('#nsh-' + id).textContent, NOMES[id]); }
    eq(t.$('#nav button[data-v="matriz"]').getAttribute('title'), 'Matriz de Processos');
  });
  await TA('cabeçalho da seção da rota atual tem aria-disabled (sem disabled); os outros não', async () => {
    const t = await abrir(cenario(), 'owner@x.com'); eq(cab(t, 'op').getAttribute('aria-disabled'), 'true'); ok(!cab(t, 'op').disabled);
    ok(!cab(t, 'an').hasAttribute('aria-disabled') && !cab(t, 'ad').hasAttribute('aria-disabled'));
    await t.nav('cad'); eq(cab(t, 'ad').getAttribute('aria-disabled'), 'true'); ok(!cab(t, 'op').hasAttribute('aria-disabled'));
  });
  await TA('EN/ES: texto visível do cabeçalho e nome acessível no mesmo idioma, logo depois do redesenho', async () => {
    for (const [lang, ad] of [['en', 'Administration'], ['es', 'Administración']]) {
      const t = await abrir(cenario(), 'owner@x.com', { lang }); await t.click(cab(t, 'ad')); await selos(t, { s: { pend: 2 } });
      eq(t.$('#nsh-ad').textContent, ad, lang); ok(cab(t, 'ad').getAttribute('aria-label').indexOf(ad) === 0, cab(t, 'ad').getAttribute('aria-label'));
    }
  });
  await TA('CSS: menu de ícones usa visually-hidden (não display:none) no texto dos itens; contraste e movimento reduzido', async () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'Styles.html'), 'utf8');
    ok(!/body\.col nav button span\.t[^{]*\{display:none/.test(css) && !/body\.col \.nsec[^{]*\{display:none/.test(css), 'display:none no menu de ícones');
    ok(/body\.col nav button span\.t,body\.col nav \.nsec\{position:absolute;width:1px;height:1px;[^}]*clip:rect\(0 0 0 0\)/.test(css));
    ok(/nav button\.alerta\{color:var\(--bad-t\)/.test(css) && /nav button\.alerta \.ic\{color:var\(--bad-t\)\}/.test(css));
    ok(/\[data-theme=orange\] nav \.nsec-h\{color:#fff\}/.test(css)); ok(/prefers-reduced-motion:reduce\)\{nav \.chev,#side\{transition:none\}/.test(css));
    ok(/nav \.nsec-h\{min-height:32px/.test(css) && /nav \.nsec-h \.t\{min-width:0;overflow-wrap:anywhere\}/.test(css));
    ok(/body\.col nav \.nsec\{visibility:hidden\}/.test(css), 'cabeçalho fora da ordem de Tab no menu de ícones');
    ok(!/body\.col nav button span\.t,body\.col nav \.nsec\{[^}]*display:none/.test(css));
    const mob = css.slice(css.indexOf('@media(max-width:860px)')); ok(/body\.col nav \.nsec\{position:static[^}]*visibility:visible/.test(mob) && /body\.col nav \.chev\{display:inline-block\}/.test(mob), 'drawer mobile restaura cabeçalhos e chevron');
  });

  console.log('  ' + R.ok + ' passaram, ' + R.f.length + ' falharam (total ' + (R.ok + R.f.length) + ')');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
