// Cliente v11.4: botão "Ajuda" por pergunta no formulário e campos novos no cadastro de perguntas.
const assert = require('assert');
const { novo } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + "\n      -> " + String(e.stack || e.message).split("\n").slice(0, 14).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m || 'valores diferentes');
const ABA = 'Cad_Processos_Perguntas';

const cen = () => {
  const A = novo(); A.as('owner@x.com');
  const grava = (desc, mud) => { const o = A.call('listarCadastro', ABA).find(x => x.Descricao_Item === desc); const r = A.call('salvarCadastro', ABA, Object.assign({}, o, mud), o); assert.ok(r.ok, JSON.stringify(r)); };
  grava('Recebimento item 1', { Como_Auditar: 'Olhar a etiqueta <b>1</b>\nSegunda linha', Padrao_Correto: 'Etiqueta legível', Num_Procedimento: 'POP-12', Como_Auditar_EN: 'Look at the label', Padrao_Correto_EN: 'Readable label' });
  grava('Recebimento item 3', { Num_Procedimento: 'POP-30' });          // só o número
  grava('Recebimento item 4', { Padrao_Correto: 'Apenas padrão', Padrao_Correto_EN: 'Only standard' });
  A.run('limparCache_()');
  return A;
};
async function formulario(A, lang) {
  const t = await abrir(A, 'aud1@x.com', lang ? { lang } : {});
  await t.click(t.$$('#mg .mc')[0]);
  t.set('#v-form select[data-f="processo"]', 'Recebimento'); await t.idle();
  return t;
}
const item = (t, n) => t.$$('#v-form .item')[n - 1];
const botao = (t, n) => item(t, n).querySelector('[data-ajuda]');

(async () => {
  console.log('Cliente v11.4 (ajuda por pergunta)');
  await TA('o botão aparece só nas perguntas com algum dos três textos; nome acessível traz o número e começa pelo texto visível (Label in Name)', async () => {
    const t = await formulario(cen());
    const com = t.$$('#v-form [data-ajuda]'); eq(com.length, 3);
    ok(botao(t, 1) && botao(t, 3) && botao(t, 4)); ok(!botao(t, 2) && !botao(t, 5));
    const b = botao(t, 1); eq(b.tagName, 'BUTTON'); eq(b.getAttribute('type'), 'button');
    eq(b.textContent.trim(), 'Ajuda'); eq(b.getAttribute('aria-label'), 'Ajuda da pergunta 1'); ok(b.getAttribute('aria-label').indexOf(b.textContent.trim()) === 0);
    eq(botao(t, 4).getAttribute('aria-label'), 'Ajuda da pergunta 4'); eq(botao(t, 4).getAttribute('aria-haspopup'), 'dialog');
    eq(t.erros, []);
  });
  await TA('sem nenhum texto cadastrado, nenhum botão', async () => {
    const t = await formulario(novo()); eq(t.$$('#v-form [data-ajuda]').length, 0); eq(t.erros, []);
  });
  await TA('o clique abre o diálogo com os três blocos rotulados, só os preenchidos, e o texto escapado', async () => {
    const t = await formulario(cen());
    await t.click(botao(t, 1));
    const m = t.$('#modal'); ok(!m.classList.contains('hidden'), 'diálogo fechado');
    eq(m.getAttribute('role'), 'dialog'); ok(/Ajuda da pergunta 1/.test(m.querySelector('#modalT').textContent));
    eq(m.querySelectorAll('h3').length, 3); eq(Array.from(m.querySelectorAll('h3')).map(h => h.textContent.trim()), ['Como auditar', 'Qual é o correto', 'Nº do procedimento']);
    const corpo = Array.from(m.querySelectorAll('.aj-bl')).map(b => b.querySelector('p').textContent);
    eq(corpo, ['Olhar a etiqueta <b>1</b>\nSegunda linha', 'Etiqueta legível', 'POP-12']);
    ok(!m.querySelector('.aj-bl b'), 'o HTML do texto não pode virar elemento');
    ok(/Recebimento item 1/.test(m.textContent), 'mostra a pergunta');
    eq(t.erros, []);
  });
  await TA('mostra só os blocos preenchidos', async () => {
    const t = await formulario(cen());
    await t.click(botao(t, 3)); eq(Array.from(t.$$('#modal h3')).map(h => h.textContent.trim()), ['Nº do procedimento']); eq(t.$('#modal .aj-bl p').textContent, 'POP-30');
    await t.click('#modal [data-fechar]'); await t.click(botao(t, 4)); eq(Array.from(t.$$('#modal h3')).map(h => h.textContent.trim()), ['Qual é o correto']);
    eq(t.erros, []);
  });
  await TA('foco: abre dentro do diálogo; Esc e Fechar devolvem o foco ao botão Ajuda', async () => {
    const t = await formulario(cen()); const b = botao(t, 1); b.focus(); await t.click(b);
    ok(t.$('#modal').contains(t.doc.activeElement), 'foco fora do diálogo');
    t.doc.dispatchEvent(new t.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await t.idle();
    ok(t.$('#modal').classList.contains('hidden'), 'Esc não fechou'); eq(t.doc.activeElement, botao(t, 1));
    botao(t, 3).focus(); await t.click(botao(t, 3)); await t.click('#modal [data-fechar]');
    ok(t.$('#modal').classList.contains('hidden')); eq(t.doc.activeElement, botao(t, 3)); eq(t.erros, []);
  });
  await TA('não mexe nas respostas nem no rascunho: abrir e fechar a ajuda mantém a resposta marcada', async () => {
    const t = await formulario(cen());
    const r = item(t, 1).querySelector('input[type=radio][value="1"]'); r.checked = true; t.ev(r, 'change'); await t.idle();
    const antes = t.win.eval("JSON.stringify([__S.F.resp, __S.F.rev])");
    await t.click(botao(t, 1)); await t.click('#modal [data-fechar]');
    eq(t.win.eval("JSON.stringify([__S.F.resp, __S.F.rev])"), antes); ok(item(t, 1).querySelector('input[type=radio][value="1"]').checked); eq(t.erros, []);
  });
  await TA('inglês mostra o texto EN e, sem EN, cai para o português; o número do procedimento é o mesmo', async () => {
    const t = await formulario(cen(), 'en');
    const b = botao(t, 1); eq(b.textContent.trim(), 'Help'); eq(b.getAttribute('aria-label'), 'Help for question 1'); ok(b.getAttribute('aria-label').indexOf('Help') === 0);
    await t.click(b);
    eq(Array.from(t.$$('#modal h3')).map(h => h.textContent.trim()), ['How to audit', 'What is correct', 'Procedure no.']);
    eq(Array.from(t.$$('#modal .aj-bl p')).map(p => p.textContent), ['Look at the label', 'Readable label', 'POP-12']);
    await t.click('#modal [data-fechar]'); await t.click(botao(t, 4)); eq(t.$('#modal .aj-bl p').textContent, 'Only standard');
    eq(t.erros, []);
  });
  await TA('espanhol sem ES cai para o português; rótulos em espanhol', async () => {
    const t = await formulario(cen(), 'es'); const b = botao(t, 1); eq(b.textContent.trim(), 'Ayuda'); await t.click(b);
    eq(Array.from(t.$$('#modal h3')).map(h => h.textContent.trim()), ['Cómo auditar', 'Cuál es lo correcto', 'N.º de procedimiento']);
    eq(Array.from(t.$$('#modal .aj-bl p')).map(p => p.textContent), ['Olhar a etiqueta <b>1</b>\nSegunda linha', 'Etiqueta legível', 'POP-12']); eq(t.erros, []);
  });
  await TA('só em inglês: quem usa português não vê o botão; em inglês vê', async () => {
    const A = novo(); A.as('owner@x.com'); const o = A.call('listarCadastro', ABA).find(x => x.Descricao_Item === 'Recebimento item 2');
    ok(A.call('salvarCadastro', ABA, Object.assign({}, o, { Como_Auditar_EN: 'Only english' }), o).ok); A.run('limparCache_()');
    eq((await formulario(A)).$$('#v-form [data-ajuda]').length, 0); eq((await formulario(A, 'en')).$$('#v-form [data-ajuda]').length, 1);
  });
  await TA('cadastro de perguntas: textarea para Como auditar e Qual é o correto, campo curto para o número, EN/ES opcionais; grava', async () => {
    const A = cen(); const t = await abrir(A, 'owner@x.com'); await t.nav('cad'); await t.click('[data-t="' + ABA + '"]'); await t.click('#cNovo');
    const c = n => t.$('#v-cad [data-c="' + n + '"]');
    eq(c('Como_Auditar').tagName, 'TEXTAREA'); eq(c('Padrao_Correto').tagName, 'TEXTAREA'); eq(c('Num_Procedimento').tagName, 'INPUT'); eq(c('Num_Procedimento').getAttribute('maxlength'), '60'); eq(c('Como_Auditar').getAttribute('maxlength'), '1000');
    ['Como_Auditar_EN', 'Como_Auditar_ES', 'Padrao_Correto_EN', 'Padrao_Correto_ES'].forEach(n => ok(c(n), 'falta ' + n));
    ok(/Nº do procedimento/.test(t.$('#v-cad .drawer').textContent) && /Como auditar/.test(t.$('#v-cad .drawer').textContent));
    t.set(c('Processo'), 'Compra'); t.set(c('ID_Subprocesso'), 'SubH', 'input'); t.set(c('Descricao_Item'), 'Item com ajuda', 'input'); t.set(c('Requisito_Critico'), 'Não');
    t.set(c('Como_Auditar'), 'Conferir o lacre', 'input'); t.set(c('Num_Procedimento'), 'POP-99', 'input'); t.set(c('Padrao_Correto_ES'), 'Lacre intacto', 'input');
    await t.click('#cSalvar');
    A.as('owner@x.com'); const g = A.call('listarCadastro', ABA).find(x => x.Descricao_Item === 'Item com ajuda');
    ok(g, 'não gravou'); eq([g.Como_Auditar, g.Num_Procedimento, g.Padrao_Correto_ES, g.Padrao_Correto], ['Conferir o lacre', 'POP-99', 'Lacre intacto', '']); eq(t.erros, []);
  });
  await TA('cadastro: editar pergunta mostra os valores atuais nos campos novos', async () => {
    const A = cen(); const t = await abrir(A, 'owner@x.com'); await t.nav('cad'); await t.click('[data-t="' + ABA + '"]'); await t.click('[data-cp="Recebimento"]');
    const i = t.$$('#cList .lin').findIndex(l => /Recebimento item 1$/.test(l.querySelector('.ld').textContent.replace(/CRÍTICO/, '').trim()));
    ok(i > -1, 'linha'); await t.click(t.$$('#cList .lin')[i].querySelector('[data-e]'));
    eq(t.$('#v-cad [data-c="Como_Auditar"]').value, 'Olhar a etiqueta <b>1</b>\nSegunda linha'); eq(t.$('#v-cad [data-c="Num_Procedimento"]').value, 'POP-12'); eq(t.$('#v-cad [data-c="Como_Auditar_EN"]').value, 'Look at the label'); eq(t.erros, []);
  });
  console.log('\nCliente v11.4 (ajuda por pergunta): ' + R.ok + ' passaram, ' + R.f.length + ' falharam');
  R.f.forEach(f => console.log('  FALHA: ' + f));
  process.exit(R.f.length ? 1 : 0);
})();
