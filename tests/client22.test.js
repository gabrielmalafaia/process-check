// Cliente v11.5 (Tarefa 7): aba Processos em Cadastros, listas por finalidade, rótulos de inativo e traduzido, confirmações.
const assert = require('assert');
const { novo } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + "\n      -> " + String(e.stack || e.message).split("\n").slice(0, 14).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m || 'valores diferentes');
const linhaDe = (A, aba, o) => A.run('ABAS.' + aba).map((c) => (c in o ? o[c] : ''));
const norm = (s) => s.replace(/\s+/g, ' ').trim();

/** Conferência (Doca, sem perguntas), Nome_EN em Compra e Separação inativa. */
const cen = () => {
  const A = novo(); A.as('owner@x.com');
  const r = A.call('salvarProcesso', { Processo: 'Conferência', Tipo_Alvo: 'Doca', Nome_EN: '', Nome_ES: '' }, null); assert.ok(r.ok, JSON.stringify(r));
  const o = A.call('listarProcessos').find((x) => x.Processo === 'Compra');
  assert.ok(A.call('salvarProcesso', Object.assign({}, o, { Nome_EN: 'Purchase' }), o).ok);
  assert.ok(A.call('definirProcessoAtivo', 'Separação', false).ok);
  A.audit('aud1@x.com', 'Recebimento', { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } }); // trava o tipo de Recebimento
  A.as('owner@x.com'); A.run('limparCache_()');
  return A;
};
const linha = (t, nome) => t.$$('#cList tbody tr').find((tr) => tr.querySelector('[data-pe="' + nome + '"]'));
const irProcessos = async (t) => { await t.nav('cad'); await t.click('#v-cad .tabs [data-t="Cad_Processos"]'); };

(async () => {
  console.log('Cliente v11.5 (cadastro de processos)');
  await TA('Cadastros mostra a aba Processos antes de Perguntas', async () => {
    const t = await abrir(cen(), 'ana@x.com'); await t.nav('cad');
    eq(t.$$('#v-cad .tabs button').map((b) => b.textContent), ['Docas e clusters', 'Pessoas', 'Processos', 'Perguntas']);
    eq(t.erros, []);
  });
  await TA('lista: situação em texto, tipo legível, contagem e aviso de sem perguntas', async () => {
    const t = await abrir(cen(), 'ana@x.com'); await irProcessos(t);
    const sep = linha(t, 'Separação'), ind = linha(t, 'Indução'), conf = linha(t, 'Conferência');
    ok(sep && ind && conf, 'linhas');
    ok(/Inativo/.test(sep.textContent), 'texto Inativo'); ok(sep.classList.contains('inativo'));
    ok(/Ativo/.test(ind.textContent) && !/Inativo/.test(ind.textContent));
    ok(/Colaborador e líder/.test(ind.textContent)); ok(/Doca/.test(conf.textContent));
    ok(/sem perguntas, ainda não aparece no formulário/.test(conf.textContent)); ok(!/sem perguntas/.test(ind.textContent));
    eq(ind.children[3].textContent.trim(), '10', 'contagem de perguntas');
    ok(!/sem perguntas/.test(sep.textContent), 'inativo não mostra o aviso');
    ok(t.$$('#cList tbody td [data-nt]').length >= 7, 'nomes em data-nt');
    ok(linha(t, 'Compra').querySelector('[data-nt]').textContent === 'Compra');
    eq(t.erros, []);
  });
  await TA('edição: nome somente leitura com motivo; tipo travado com motivo', async () => {
    const t = await abrir(cen(), 'ana@x.com'); await irProcessos(t);
    await t.click('[data-pe="Recebimento"]');
    const nome = t.$('#v-cad [data-c="Processo"]'), tipo = t.$('#v-cad [data-c="Tipo_Alvo"]');
    ok(nome.readOnly); ok(tipo.disabled);
    const motivo = (el, txt) => { const id = el.getAttribute('aria-describedby'); ok(id, 'aria-describedby'); const m = t.doc.getElementById(id); ok(m && m.textContent.trim() === txt, txt); };
    motivo(nome, 'O nome não pode ser alterado depois de criado.');
    motivo(tipo, 'O tipo não pode mudar: já há auditorias, rascunhos ou não finalizadas deste processo.');
    eq(t.$('#drT').textContent, 'Editar processo');
    await t.click('[data-dr-close]');
    await t.click('[data-pe="Conferência"]');
    ok(!t.$('#v-cad [data-c="Tipo_Alvo"]').disabled, 'Conferência sem uso: tipo editável'); ok(t.$('#v-cad [data-c="Processo"]').readOnly);
    eq(t.erros, []);
  });
  await TA('foco volta ao botão Editar ao fechar o drawer', async () => {
    const t = await abrir(cen(), 'ana@x.com'); await irProcessos(t);
    await t.click('[data-pe="Compra"]');
    ok(t.$('#v-cad .drawer.open'), 'drawer aberto');
    await t.click('[data-dr-close]');
    ok(t.doc.activeElement === t.$('#v-cad [data-pe="Compra"]'), 'foco no Editar');
    eq(t.erros, []);
  });
  await TA('criação: tipo começa em Escolha e o servidor recebe o objeto exato', async () => {
    const t = await abrir(cen(), 'ana@x.com'); await irProcessos(t);
    await t.click('#cNovo');
    eq(t.$('#drT').textContent, 'Novo processo'); eq(t.$('#v-cad [data-c="Tipo_Alvo"]').value, '__');
    ok(!t.$('#v-cad [data-c="Processo"]').readOnly);
    await t.click('#cSalvar'); ok(/Escolha o que o processo audita\./.test(t.$('#v-cad [data-err="Tipo_Alvo"]').textContent) || /obrigat/.test(t.$('#v-cad [data-err="Processo"]').textContent));
    eq(t.chamadas.filter((c) => c[0] === 'salvarProcesso').length, 0, 'não chamou o servidor com formulário inválido');
    t.set('#v-cad [data-c="Processo"]', 'Conf B', 'input'); t.set('#v-cad [data-c="Tipo_Alvo"]', 'Cluster');
    await t.click('#cSalvar');
    const c = t.chamadas.filter((x) => x[0] === 'salvarProcesso').pop();
    eq(c, ['salvarProcesso', [{ Processo: 'Conf B', Tipo_Alvo: 'Cluster', Nome_EN: '', Nome_ES: '' }, null]]);
    ok(linha(t, 'Conf B'), 'nova linha na lista'); eq(t.toast(), 'Processo salvo.');
    ok(t.win.__S.procs.indexOf('Conf B') > -1, 'bootstrap aplicado');
    eq(t.erros, []);
  });
  await TA('erro do servidor aparece no campo (nome repetido)', async () => {
    const t = await abrir(cen(), 'ana@x.com'); await irProcessos(t);
    await t.click('#cNovo'); t.set('#v-cad [data-c="Processo"]', 'Inducao', 'input'); t.set('#v-cad [data-c="Tipo_Alvo"]', 'Doca');
    await t.click('#cSalvar');
    eq(t.$('#v-cad [data-err="Processo"]').textContent, 'Já existe um processo com este nome.');
    ok(t.$('#v-cad .drawer.open'), 'drawer continua aberto');
    eq(t.erros, []);
  });
  await TA('confirmação de inativação mostra por Hub as que serão canceladas e as que só perdem o processo', async () => {
    const A = cen();
    A.sheets.Metas.d.push(linhaDe(A, 'Metas', { ID_Meta: 'mx1', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: 'Compra', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim' }),
      linhaDe(A, 'Metas', { ID_Meta: 'mx2', Tipo_Alvo: 'Pessoa', Alvo: 'aud2@x.com', Quantidade: 1, Processos: 'Compra,Sorting', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim' }));
    A.sheets.Auditorias_Rascunho.d.push(['R1', '2026-12-01 10:00:00', 'aud1@x.com', 'Compra', 'A-10', '{}', '']); A.run('limparCache_()');
    const t = await abrir(A, 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pi="Compra"]');
    const d = t.$('#dlgProc[role="dialog"]'); ok(d, 'diálogo'); eq(d.getAttribute('aria-modal'), 'true');
    ok(t.doc.getElementById(d.getAttribute('aria-labelledby')), 'aria-labelledby'); ok(t.doc.getElementById(d.getAttribute('aria-describedby')), 'aria-describedby');
    eq(t.$('#dlgProcT').textContent, 'Inativar o processo Compra?');
    ok(/aud1@x\.com/.test(t.$('#dlgProc [data-sec="canceladas"]').textContent));
    ok(/Serão canceladas/.test(t.$('#dlgProc [data-sec="canceladas"]').textContent));
    const alt = norm(t.$('#dlgProc [data-sec="alteradas"]').textContent);
    ok(alt.indexOf('Compra,Sorting passa a Sorting') > -1, alt); ok(/Só perdem o processo/.test(alt)); ok(/Meta/.test(alt));
    ok(/Rascunhos abertos deste processo: 1\. Depois de inativar, eles não poderão ser abertos nem finalizados\./.test(d.textContent));
    await t.click('#dlgProcOk');
    eq(t.chamadas.filter((c) => c[0] === 'definirProcessoAtivo').pop(), ['definirProcessoAtivo', ['Compra', false]]);
    eq(t.toast(), 'Processo inativado.'); ok(!t.$('#dlgProc'), 'diálogo fechado');
    ok(/Inativo/.test(linha(t, 'Compra').textContent)); eq(t.win.__S.procsForm.indexOf('Compra'), -1);
    ok(t.doc.activeElement === t.$('#v-cad [data-pr="Compra"]'), 'foco no Reativar da mesma linha');
    eq(t.erros, []);
  });
  await TA('inativação sem uso mostra a frase de nada afetado e Cancelar devolve o foco', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pi="Sorting"]');
    ok(/Nenhuma meta ou programação ativa usa este processo\./.test(t.$('#dlgProc').textContent));
    ok(!t.$('#dlgProc [data-sec]'));
    await t.click('#dlgProcCancel'); ok(!t.$('#dlgProc'));
    ok(t.doc.activeElement === t.$('#v-cad [data-pi="Sorting"]'), 'foco volta ao Inativar');
    eq(t.chamadas.filter((c) => c[0] === 'definirProcessoAtivo').length, 0);
    eq(t.erros, []);
  });
  await TA('recusa do servidor na inativação aparece no diálogo e na tela', async () => {
    const A = novo(); A.as('owner@x.com');
    ['Recebimento', 'Indução', 'Separação', 'Sorting', 'Compra'].forEach((p) => A.call('definirProcessoAtivo', p, false));
    const t = await abrir(A, 'owner@x.com'); await irProcessos(t);
    const b = t.$('[data-pi="Expedição"]');
    await t.click(b);
    eq(t.toast(), 'Não é possível inativar o último processo ativo.'); ok(!t.$('#dlgProc'));
    eq(t.erros, []);
  });
  await TA('confirmação de reativação avisa que não desfaz', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pr="Separação"]');
    const d = t.$('#dlgProc'); ok(d); eq(t.$('#dlgProcT').textContent, 'Reativar o processo Separação?');
    ok(/Reativar não desfaz: metas e programações canceladas continuam canceladas, e as que perderam o processo não o recebem de volta\./.test(d.textContent));
    await t.click('#dlgProcCancel'); ok(!t.$('#dlgProc'));
    ok(t.doc.activeElement === t.$('#v-cad [data-pr="Separação"]'), 'foco volta');
    await t.click('[data-pr="Separação"]'); await t.click('#dlgProcOk');
    eq(t.chamadas.filter((c) => c[0] === 'definirProcessoAtivo').pop(), ['definirProcessoAtivo', ['Separação', true]]);
    eq(t.toast(), 'Processo reativado.'); ok(t.win.__S.procsForm.indexOf('Separação') > -1);
    eq(t.erros, []);
  });
  await TA('subir e descer chamam moverProcesso e a lista segue a ordem nova', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    const nomes = () => t.$$('#cList tbody tr [data-pe]').map((b) => b.dataset.pe);
    eq(nomes().slice(0, 3), ['Recebimento', 'Indução', 'Separação']);
    const b = t.$('[data-pm="Indução"][data-dir="-1"]'); eq(b.getAttribute('aria-label'), 'Subir Indução');
    eq(t.$('[data-pm="Indução"][data-dir="1"]').getAttribute('aria-label'), 'Descer Indução');
    await t.click(b);
    eq(t.chamadas.filter((c) => c[0] === 'moverProcesso').pop(), ['moverProcesso', ['Indução', -1]]);
    eq(nomes().slice(0, 3), ['Indução', 'Recebimento', 'Separação']);
    eq(t.erros, []);
  });
  await TA('formulário, Nova meta e filtro de relatório: só ativos; filtro marca inativo', async () => {
    const t = await abrir(cen(), 'owner@x.com');
    await t.nav('form');
    const vals = t.$$('#v-form select[data-f="processo"] option').map((o) => o.value).filter(Boolean);
    ok(vals.indexOf('Separação') < 0, 'sem Separação'); ok(vals.indexOf('Conferência') < 0, 'sem Conferência (sem perguntas)'); ok(vals.indexOf('Compra') > -1);
    await t.nav('auditores'); // relatório com a barra de filtros
    const f = Array.from(t.$$('#f-processo option')).find((o) => o.value === 'Separação'); ok(f, 'opção do filtro'); eq(f.textContent, 'Separação (inativo)');
    ok(Array.from(t.$$('#f-processo option')).some((o) => o.value === 'Conferência'));
    ok(t.$('[data-meta-n]'), 'botão Nova meta'); await t.click('[data-meta-n]');
    const v = t.$$('#mt-procs input').map((i) => i.value); ok(v.indexOf('Separação') < 0, 'Nova meta sem inativo'); ok(v.indexOf('Conferência') > -1, 'Nova meta com ativo sem perguntas');
    eq(t.erros, []);
  });
  await TA('chips de Perguntas mostram todos, com inativo marcado', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await t.nav('cad'); await t.click('#v-cad .tabs [data-t="Cad_Processos_Perguntas"]');
    eq(t.$('[data-cp="Separação"]').textContent, 'Separação (inativo)'); eq(t.$('[data-cp="Compra"]').textContent, 'Compra');
    eq(t.erros, []);
  });
  await TA('nome traduzido em inglês com reserva em português', async () => {
    const t = await abrir(cen(), 'aud1@x.com', { lang: 'en' });
    await t.nav('matriz');
    eq(t.$('#v-matriz [data-p="Compra"]').textContent, 'Purchase'); eq(t.$('#v-matriz [data-p="Recebimento"]').textContent, 'Recebimento');
    eq(t.erros, []);
  });
  await TA('falha em listarProcessos: mensagem, depois Atualizar e troca de aba recarregam', async () => {
    const A = cen(); const orig = A.call.bind(A); let falhas = 1;
    A.call = (n, ...a) => { if (n === 'listarProcessos' && falhas-- > 0) throw new Error('rede'); return orig(n, ...a); };
    const t = await abrir(A, 'ana@x.com'); await irProcessos(t);
    ok(/Não foi possível carregar os processos/.test(t.$('#cList').textContent), 'mensagem');
    await t.click('#refresh'); ok(linha(t, 'Compra'), 'lista após Atualizar');
    falhas = 1; await t.click('#v-cad .tabs [data-t="Cad_Pessoas"]'); await t.click('#v-cad .tabs [data-t="Cad_Processos"]');
    ok(/Não foi possível carregar os processos/.test(t.$('#cList').textContent), 'falha de novo');
    await t.click('#v-cad .tabs [data-t="Cad_Pessoas"]'); await t.click('#v-cad .tabs [data-t="Cad_Processos"]');
    ok(linha(t, 'Compra'), 'lista após voltar à aba');
  });
  await TA('edição pela tela: objeto exato, orig e lista redesenhada', async () => {
    const t = await abrir(cen(), 'ana@x.com'); await irProcessos(t);
    await t.click('[data-pe="Compra"]'); t.set('#v-cad [data-c="Nome_ES"]', 'Compra ES', 'input');
    await t.click('#cSalvar');
    const c = t.chamadas.filter((x) => x[0] === 'salvarProcesso').pop(), orig = c[1][1];
    eq(c[1][0], { _row: orig._row, Processo: 'Compra', Tipo_Alvo: 'Cluster', Nome_EN: 'Purchase', Nome_ES: 'Compra ES' });
    eq([orig.Processo, orig.Nome_EN, orig.Nome_ES], ['Compra', 'Purchase', '']);
    ok(/Purchase \/ Compra ES/.test(linha(t, 'Compra').textContent), 'lista redesenhada'); eq(t.toast(), 'Processo salvo.'); ok(!t.$('#v-cad .drawer.open'));
    eq(t.erros, []);
  });
  await TA('exceção da cascata: o diálogo continua aberto e a mensagem aparece', async () => {
    const A = cen(); const orig = A.call.bind(A);
    A.call = (n, ...a) => { if (n === 'definirProcessoAtivo') throw new Error('Não foi possível concluir a gravação; nada foi alterado. Tente de novo.'); return orig(n, ...a); };
    const t = await abrir(A, 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pi="Sorting"]'); await t.click('#dlgProcOk');
    ok(t.$('#dlgProc'), 'diálogo aberto'); ok(/nada foi alterado/.test(t.toast()), t.toast());
    ok(!t.win.__S.busy, 'sem trava'); eq(t.erros, []);
  });
  await TA('I2: a confirmação mostra as exceções com o tipo "Exceção" (apagada e alterada), com texto escapado', async () => {
    const A = cen();
    A.sheets.Metas.d.push(linhaDe(A, 'Metas', { ID_Meta: 'mv', Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Quantidade: 1, Processos: '', Descricao: 'Meta <i>geral</i>', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim' }),
      linhaDe(A, 'Metas', { ID_Meta: 'ms', Tipo_Alvo: 'Pessoa', Alvo: 'aud2@x.com', Quantidade: 1, Processos: 'Sorting', Inicio: '2026-01-01', Fim: '2099-12-31', Ativa: 'Sim' }));
    A.sheets.Metas_Ajustes.d.push(linhaDe(A, 'Metas_Ajustes', { ID_Ajuste: 'x1', ID_Meta: 'mv', Tipo: 'Pessoa', Email: 'ana@x.com', Processos: 'Compra' }),
      linhaDe(A, 'Metas_Ajustes', { ID_Ajuste: 'x2', ID_Meta: 'ms', Tipo: 'Pessoa', Email: 'bia@x.com', Processos: 'Compra,Sorting' }));
    A.run('limparCache_()');
    const t = await abrir(A, 'owner@x.com'); await irProcessos(t);
    await t.click('[data-pi="Compra"]');
    const c = norm(t.$('#dlgProc [data-sec="canceladas"]').textContent), alt = norm(t.$('#dlgProc [data-sec="alteradas"]').textContent);
    ok(/Exceção: ana@x\.com - Meta <i>geral<\/i>/.test(c), c);
    ok(/Exceção: bia@x\.com - ms/.test(alt) && alt.indexOf('Compra,Sorting passa a Sorting') > -1, alt);
    eq(t.$$('#dlgProc i').length, 0, 'sem HTML injetado');
    eq(t.erros, []);
  });
  await TA('duplo clique em Inativar gera uma única previaInativacao', async () => {
    const t = await abrir(cen(), 'owner@x.com'); await irProcessos(t);
    const b = t.$('[data-pi="Sorting"]'); b.click(); b.click(); await t.idle();
    eq(t.chamadas.filter((c) => c[0] === 'previaInativacao').length, 1); ok(t.$('#dlgProc'));
    eq(t.erros, []);
  });
  await TA('F5: Matriz em processo que ficou inativo volta ao primeiro de procsForm depois do Atualizar, sem erro', async () => {
    const A = cen();
    const t = await abrir(A, 'aud1@x.com'); await t.nav('matriz'); await t.click('#v-matriz [data-p="Compra"]'); eq(t.win.__S.mp, 'Compra');
    A.as('owner@x.com'); ok(A.call('definirProcessoAtivo', 'Compra', false).ok);
    const n = t.chamadas.length; await t.click('#refresh');
    eq(t.win.__S.mp, t.win.__S.procsForm[0]); ok(!t.$('#v-matriz [data-p="Compra"]'));
    ok(!t.chamadas.slice(n).some((c) => c[0] === 'getMatriz' && c[1][0] === 'Compra'));
    eq(t.erros, []);
  });
  console.log('\nCliente v11.5 (cadastro de processos): ' + R.ok + ' passaram, ' + R.f.length + ' falharam');
  R.f.forEach((f) => console.log('  FALHA: ' + f));
  process.exit(R.f.length ? 1 : 0);
})();
