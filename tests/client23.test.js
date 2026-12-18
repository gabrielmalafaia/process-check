// Cliente v11.6: uso no celular. A classe dlg-aberto no <html> trava a rolagem do fundo enquanto houver diálogo (Ajuda, modal, drawer, #dlgProc).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { novo } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + "\n      -> " + String(e.stack || e.message).split("\n").slice(0, 14).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m || 'valores diferentes');
const ABA = 'Cad_Processos_Perguntas';
const CSS = fs.readFileSync(path.join(__dirname, '..', 'src', 'Styles.html'), 'utf8');

const cen = () => {
  const A = novo(); A.as('owner@x.com');
  const o = A.call('listarCadastro', ABA).find(x => x.Descricao_Item === 'Recebimento item 1');
  assert.ok(A.call('salvarCadastro', ABA, Object.assign({}, o, { Como_Auditar: 'Olhar a etiqueta', Padrao_Correto: 'Etiqueta legível', Num_Procedimento: 'POP-12' }), o).ok);
  A.run('limparCache_()');
  return A;
};
const formulario = async (A, email) => {
  const t = await abrir(A, email || 'aud1@x.com');
  await t.click(t.$$('#mg .mc')[0]);
  t.set('#v-form select[data-f="processo"]', 'Recebimento'); await t.idle();
  return t;
};
const aberto = (t) => t.doc.documentElement.classList.contains('dlg-aberto');
const irProcessos = async (t) => { await t.nav('cad'); await t.click('#v-cad .tabs [data-t="Cad_Processos"]'); };

(async () => {
  console.log('Cliente v11.6 (celular: trava de rolagem dos diálogos)');
  await TA('sem diálogo, o html não tem a classe dlg-aberto', async () => {
    const t = await formulario(cen()); ok(!aberto(t)); eq(t.erros, []);
  });
  await TA('abrir a Ajuda de uma pergunta põe html.dlg-aberto; fechar tira e devolve o foco ao botão', async () => {
    const t = await formulario(cen());
    const b = t.$('#v-form [data-ajuda]'); ok(b, 'botão Ajuda');
    await t.click(b);
    ok(!t.$('#modal').classList.contains('hidden'), 'modal aberto'); ok(aberto(t), 'classe ao abrir');
    await t.click('#modal [data-fechar]');
    ok(!aberto(t), 'classe sai ao fechar'); ok(!t.$('#app').hasAttribute('inert'));
    ok(t.doc.activeElement === b, 'foco volta ao botão Ajuda');
    eq(t.erros, []);
  });
  await TA('com dois diálogos empilhados a classe só sai ao fechar o último', async () => {
    const t = await formulario(cen());
    await t.click('#v-form [data-ajuda]'); ok(aberto(t));
    t.$('#cmdk').classList.remove('hidden'); t.win.eval('abrirDialogo("#cmdk")'); // segundo diálogo da pilha (busca)
    ok(aberto(t));
    t.win.eval('cmdFechar()'); ok(aberto(t), 'ainda há o modal');
    await t.click('#modal [data-fechar]'); ok(!aberto(t), 'último fechado');
    eq(t.erros, []);
  });
  await TA('o drawer de Cadastros põe a classe ao abrir e tira ao fechar', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pe="Compra"]'); ok(t.$('#v-cad .drawer.open')); ok(aberto(t), 'drawer aberto');
    await t.click('[data-dr-close]'); ok(!aberto(t), 'drawer fechado');
    eq(t.erros, []);
  });
  await TA('o #dlgProc (inativar processo) põe a classe e a tira ao cancelar', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    const b = t.$('[data-pi]'); ok(b, 'botão Inativar'); await t.click(b);
    ok(t.$('#dlgProc'), 'diálogo'); ok(aberto(t), 'classe com #dlgProc');
    await t.click('#dlgProcCancel'); ok(!t.$('#dlgProc')); ok(!aberto(t), 'classe sai');
    eq(t.erros, []);
  });
  await TA('drawer aberto e nav para outra tela: a classe sai; ao voltar a Cadastros com o drawer aberto, volta', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pe="Compra"]'); ok(aberto(t), 'drawer aberto');
    await t.nav('matriz'); ok(!aberto(t), 'classe sai ao sair de Cadastros');
    await t.nav('cad'); ok(t.$('#v-cad .drawer.open'), 'drawer continua aberto'); ok(aberto(t), 'classe volta com o drawer visível');
    await t.click('[data-dr-close]'); ok(!aberto(t));
    eq(t.erros, []);
  });
  await TA('menu lateral aberto fecha ao tocar fora, e não ao tocar dentro nem no hambúrguer', async () => {
    const t = await abrir(cen(), 'owner@x.com'); const side = t.$('#side');
    await t.click('#burger'); ok(side.classList.contains('open'), 'abriu');
    await t.click('#side .brand'); ok(side.classList.contains('open'), 'toque dentro não fecha');
    await t.click('#titulo'); ok(!side.classList.contains('open'), 'toque fora fecha');
    eq(t.erros, []);
  });
  await TA('sessão expirada com o drawer aberto: #app some e a classe sai (a tela de login rola)', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pe="Compra"]'); ok(aberto(t), 'drawer aberto');
    t.win.eval('aplicarBootstrap({ user: { ok: false } })'); await t.idle();
    ok(t.$('#app').classList.contains('hidden'), '#app escondido'); ok(!aberto(t), 'classe sai com a sessão expirada');
    eq(t.erros, []);
  });
  await TA('CSS: scrollbar-gutter estável no html', async () => { ok(/html\{scrollbar-gutter:stable\}/.test(CSS)); });
  await TA('CSS: trava do fundo, rolagem interna da caixa, cabeçalho fixo e X de 44 px', async () => {
    ok(/html\.dlg-aberto[^{]*\{[^}]*overflow:\s*hidden/.test(CSS), 'html.dlg-aberto overflow hidden');
    ok(/#modal \.box\{[^}]*max-height:calc\(100dvh/.test(CSS), 'max-height em dvh');
    ok(/#modal \.box\{[^}]*overflow-y:auto/.test(CSS), 'overflow-y');
    ok(/#modal \.mhd\{[^}]*position:sticky/.test(CSS), 'cabeçalho sticky');
    ok(/#modal \.mhd \.btn\.ico\{[^}]*min-height:44px/.test(CSS), 'X 44');
  });
  await TA('CSS: toast fica acima de #dlgProc (.aviso-tela), #modal, drawer e #cmdk, sem bloquear cliques', async () => {
    const z = (sel) => { const m = CSS.match(new RegExp(sel.replace(/[.#]/g, (c) => '\\' + c) + '\\{[^}]*z-index:\\s*(\\d+)')); return m ? Number(m[1]) : 0; };
    const t = z('#toast');
    ['.aviso-tela', '#modal', '.drawer', '.dr-ov', '#cmdk', '#carregando'].forEach((s) => ok(t > z(s), '#toast (' + t + ') deve ficar acima de ' + s + ' (' + z(s) + ')'));
    ok(/#toast\{[^}]*pointer-events:\s*none/.test(CSS), 'toast não captura cliques');
    ok(/#toast \.tact\{[^}]*pointer-events:\s*auto/.test(CSS), 'botão do toast continua clicável');
  });
  console.log('\nCliente v11.6 (celular): ' + R.ok + ' passaram, ' + R.f.length + ' falharam');
  R.f.forEach((f) => console.log('  FALHA: ' + f));
  process.exit(R.f.length ? 1 : 0);
})();
