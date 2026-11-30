// Cliente v11, bloco G (R10): gatilhos visíveis na tela do relatório por e-mail (rota cfg) e selo no menu.
// Seletores combinados: #erGatilhos (seção), #erGatilhos [data-gat="rel|noturno|log"] (uma linha por rotina; a linha mostra a situação
// Ligado / Desligado / Desconhecido, "{0} gatilhos: duplicado", a última execução e o resultado Sucesso / Falha), #erGatAviso (aviso de gatilho faltando),
// #erReinstalar (botão "Reinstalar gatilhos"), selo no botão do menu #nav button[data-v="cfg"] (classe alerta e .badge-n).
const assert = require('assert');
const { novo: cenario } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const copia = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const eq = (a, b, m) => assert.deepStrictEqual(copia(a), copia(b), m);

const FN = { rel: 'enviarRelatoriosAgendados', noturno: 'passoNoturno', log: 'arquivarLog' };
const HORA = { rel: 22, noturno: 22, log: 3 };
const props = (A) => A.ctx.PropertiesService.getScriptProperties();
const instala = (A, id, vezes) => { for (let i = 0; i < (vezes || 1); i++) A.ctx.ScriptApp.newTrigger(FN[id]).timeBased().everyDays(1).atHour(HORA[id]).create(); };
const cena = () => { const A = cenario(); A.as('owner@x.com'); A.efetivo = 'owner@x.com'; A.triggers = []; return A; };
async function abrirCfg(A, opts) { const t = await abrir(A, 'owner@x.com', opts); await t.nav('cfg'); await t.idle(); return t; }
const linha = (t, id) => t.$('#erGatilhos [data-gat="' + id + '"]');
const txt = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const seloCfg = (t) => { const b = t.$('#nav button[data-v="cfg"]'); return !!b && b.classList.contains('alerta') && !!b.querySelector('.badge-n'); };
function doisHubs() {
  const A = cena();
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']); A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs'); A.ctx.anexar_('Cad_Usuarios', ['sl2@x.com', 'Sandra Dois', 'Site Leader', 'Sim', 'H2']); A.run('limparCache_()');
  return A;
}

(async () => {
  await TA('lista as três rotinas com rótulo, horário e situação Desligado quando não há gatilho', async () => {
    const A = cena(); const t = await abrirCfg(A); ok(t.$('#erGatilhos'), 'sem #erGatilhos');
    eq(t.$$('#erGatilhos [data-gat]').map((l) => l.dataset.gat), ['rel', 'noturno', 'log']);
    ok(/Relatório por e-mail \(22h\)/.test(txt(linha(t, 'rel'))), txt(linha(t, 'rel'))); ok(/Passo noturno \(22h\)/.test(txt(linha(t, 'noturno')))); ok(/Arquivamento do log \(3h\)/.test(txt(linha(t, 'log'))));
    ['rel', 'noturno', 'log'].forEach((id) => { ok(/Desligado/.test(txt(linha(t, id))), id + ': ' + txt(linha(t, id))); ok(/Sem execução registrada/.test(txt(linha(t, id))), id); });
    eq(t.erros, []);
  });
  await TA('mostra Ligado, duplicados e última execução com resultado Sucesso ou Falha e o detalhe', async () => {
    const A = cena(); instala(A, 'rel', 2); instala(A, 'noturno');
    props(A).setProperty('ULT_EXEC_REL', JSON.stringify({ em: '2026-11-26 22:00:05', ok: true, detalhe: 'Enviados: 3; falhas: 0' }));
    props(A).setProperty('ULT_EXEC_NOTURNO', JSON.stringify({ em: '2026-11-26 22:01:10', ok: false, detalhe: 'Falhas: gatilho de feedback' }));
    const t = await abrirCfg(A);
    const r = txt(linha(t, 'rel')), n = txt(linha(t, 'noturno')), l = txt(linha(t, 'log'));
    ok(/Ligado/.test(r) && /2 gatilhos: duplicado/.test(r) && /26\/11 22:00/.test(r) && /Sucesso/.test(r) && /Enviados: 3; falhas: 0/.test(r), r);
    ok(/Ligado/.test(n) && !/duplicado/.test(n) && /Falha/.test(n) && /gatilho de feedback/.test(n), n); ok(/Desligado/.test(l), l);
  });
  await TA('consulta ao Google falhando: situação Desconhecido nas três, sem aviso de gatilho faltando', async () => {
    const A = cena(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); A.ctx.ScriptApp.getProjectTriggers = () => { throw new Error('Serviço indisponível'); };
    const t = await abrirCfg(A);
    ['rel', 'noturno', 'log'].forEach((id) => ok(/Desconhecido/.test(txt(linha(t, id))), id + ': ' + txt(linha(t, id)))); ok(!t.$('#erGatAviso'), 'não deve avisar quando não sabe');
    ok(!seloCfg(t), 'sem selo quando não sabe');
  });
  await TA('intenção Sim com gatilho do relatório sumido: aviso, botão Reinstalar gatilhos e selo no menu', async () => {
    const A = cena(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'noturno');
    const t = await abrirCfg(A); ok(t.$('#erGatAviso'), 'sem aviso'); ok(/Gatilho faltando/.test(txt(t.$('#erGatAviso'))), txt(t.$('#erGatAviso')));
    ok(t.$('#erReinstalar') && /Reinstalar gatilhos/.test(txt(t.$('#erReinstalar'))), 'sem botão'); ok(seloCfg(t), 'sem selo no menu');
  });
  await TA('o selo do menu chega pelo pulso já ao entrar, em qualquer tela, e some quando não há intenção', async () => {
    const A = cena(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim');
    const t = await abrir(A, 'owner@x.com'); await t.idle(); ok(seloCfg(t), 'selo deveria aparecer no menu sem abrir a tela');
    const B = cena(); props(B).setProperty('REL_AGENDA_LIGADA', 'Não'); const u = await abrir(B, 'owner@x.com'); await u.idle(); ok(!seloCfg(u), 'selo sem intenção');
  });
  await TA('sem intenção Sim: lista aparece, mas sem aviso e sem selo (desligado de propósito)', async () => {
    const A = cena(); const t = await abrirCfg(A); ok(t.$('#erGatilhos')); ok(!t.$('#erGatAviso')); ok(!seloCfg(t));
  });
  await TA('clicar em Reinstalar gatilhos chama o servidor, redesenha como Ligado, tira o aviso e o selo e mostra o aviso de sucesso', async () => {
    const A = cena(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); const t = await abrirCfg(A); ok(seloCfg(t));
    await t.click('#erReinstalar');
    ok(t.chamadas.some((c) => c[0] === 'reinstalarGatilhos'), 'não chamou o servidor');
    ['rel', 'noturno', 'log'].forEach((id) => ok(/Ligado/.test(txt(linha(t, id))), id + ': ' + txt(linha(t, id))));
    ok(!t.$('#erGatAviso'), 'aviso deveria sumir'); ok(!seloCfg(t), 'selo deveria sumir'); ok(/Gatilhos reinstalados/.test(t.toast()), t.toast());
    eq(A.triggers.length, 3); eq(t.erros, []);
  });
  await TA('Reinstalar gatilhos quando a criação falha por autorização: mostra a mensagem do servidor e nada fica ligado', async () => {
    const A = cena(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); const t = await abrirCfg(A);
    A.ctx.ScriptApp.newTrigger = () => { throw new Error('Authorization is required to perform that action.'); };
    await t.click('#erReinstalar'); ok(/agendarPassoNoturno/.test(t.toast()), t.toast()); ok(t.$('#erGatAviso'), 'o aviso continua'); eq(t.erros, []);
  });
  await TA('Admin de Hub (não global) não vê a seção de gatilhos, o botão nem o selo', async () => {
    const A = doisHubs(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); const t = await abrir(A, 'sl2@x.com'); await t.nav('cfg'); await t.idle();
    ok(t.$('#emailRel') && t.$('#emailRel').textContent.indexOf('Relatório por e-mail') >= 0, 'a tela de e-mail do relatório deveria abrir');
    ok(!t.$('#erGatilhos') && !t.$('#erReinstalar') && !t.$('#erGatAviso'), 'seção de gatilhos não deveria aparecer'); ok(!seloCfg(t), 'selo não deveria aparecer');
  });
  await TA('i18n EN e ES: seção de gatilhos sem restos em português', async () => {
    const PT = /Gatilhos agendados|Reinstalar gatilhos|Gatilho faltando|Desligado|Ligado|Sem execução registrada|Última execução|Passo noturno|Arquivamento do log|Sucesso|Rotina/;
    for (const lang of ['en', 'es']) {
      const A = cena(); props(A).setProperty('REL_AGENDA_LIGADA', 'Sim'); instala(A, 'noturno', 2);
      props(A).setProperty('ULT_EXEC_NOTURNO', JSON.stringify({ em: '2026-11-26 22:01:10', ok: false, detalhe: 'x' }));
      const t = await abrirCfg(A, { lang }); const g = txt(t.$('#erGatilhos')); const b = txt(t.$('#erReinstalar'));
      ok(!PT.test(g) && !PT.test(b), lang + ': ' + g + ' | ' + b); ok(g.length > 40, lang + ' vazio');
      ok(lang === 'en' ? /Reinstall triggers/.test(b) && /Scheduled triggers/.test(g) : /Reinstalar los activadores/.test(b), lang + ': ' + b);
      const rot = t.$('#nav button[data-v="cfg"]').getAttribute('aria-label'); ok(rot && !/gatilho/i.test(rot), lang + ' aria-label do selo: ' + rot);
      await t.click('#erReinstalar'); ok(!PT.test(t.toast()), lang + ' toast: ' + t.toast());
    }
  });

  // ---- correções da revisão do bloco G (itens 7, 8, 9, 12 e 16) ----
  await TA('registro ilegível (item 8): a linha mostra "Registro ilegível" (e em EN/ES o equivalente), sem Sem execução registrada', async () => {
    const A = cena(); props(A).setProperty('ULT_EXEC_LOG', '{quebrado'); const t = await abrirCfg(A); const l = txt(linha(t, 'log'));
    ok(/Registro ilegível/.test(l) && !/Sem execução registrada/.test(l) && !/Sucesso|Falha/.test(l), l); eq(t.erros, []);
    const en = await abrirCfg(A, { lang: 'en' }); ok(/Unreadable record/.test(txt(linha(en, 'log'))), txt(linha(en, 'log')));
    const es = await abrirCfg(A, { lang: 'es' }); ok(/Registro ilegible/.test(txt(linha(es, 'log'))), txt(linha(es, 'log')));
  });
  await TA('a data da última execução é escapada (item 12): HTML na propriedade não vira elemento', async () => {
    const A = cena(); props(A).setProperty('ULT_EXEC_REL', JSON.stringify({ em: '2026-11-26 <u>zz</u>', ok: true, detalhe: 'x' }));
    const t = await abrirCfg(A); ok(!linha(t, 'rel').querySelector('u'), 'o HTML da data virou elemento'); ok(/<u>zz/.test(linha(t, 'rel').textContent), linha(t, 'rel').textContent);
  });
  await TA('falha ao consultar os gatilhos (item 9): a tela carrega e mostra o aviso, sem tabela, em PT/EN/ES', async () => {
    const M = { pt: /Não foi possível consultar os gatilhos agora\./, en: /Could not query the triggers right now\./, es: /No se pudieron consultar los activadores ahora\./ };
    for (const lang of ['pt', 'en', 'es']) {
      const A = cena(); A.run("estadoGatilhos_ = function () { throw new Error('estado quebrou'); }");
      const t = await abrirCfg(A, lang === 'pt' ? {} : { lang }); ok(t.$('#emailRel .card'), lang + ': a tela de e-mail deveria carregar');
      ok(M[lang].test(txt(t.$('#erGatilhos'))), lang + ': ' + txt(t.$('#erGatilhos'))); ok(!t.$('#erGatilhos [data-gat]'), lang + ': sem linhas de rotina'); eq(t.erros, []);
    }
  });
  await TA('intenção não gravada (item 7): o aviso msg do servidor aparece e a tela mostra o agendamento mudado', async () => {
    const A = cena(); const t = await abrirCfg(A); const o = A.ctx.PropertiesService.getScriptProperties;
    A.ctx.PropertiesService.getScriptProperties = () => { const p = o(); return { getProperty: p.getProperty, deleteProperty: p.deleteProperty, setProperty: (k, v) => { if (k === 'REL_AGENDA_LIGADA') throw new Error('cota'); p.setProperty(k, v); } }; };
    try { await t.click('#erAgenda'); } finally { A.ctx.PropertiesService.getScriptProperties = o; }
    ok(/intenção não foi gravada/.test(t.toast()), t.toast()); ok(/Desligar envio agendado/.test(txt(t.$('#erAgenda'))), txt(t.$('#erAgenda')));
  });
  await TA('perfil sem permissão de agendar (item 16): sem os botões Ligar/Desligar e Reinstalar gatilhos, mas com Enviar agora', async () => {
    const A = cena(); A.call('salvarPerfil', { nome: 'GestorRel', desc: 't', perms: ['email_rel'], telas: ['geral', 'cfg'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true);
    A.ctx.anexar_('Cad_Usuarios', ['gest@x.com', 'Gabi Gestora', 'GestorRel', 'Sim']); A.run('limparCache_()');
    const t = await abrir(A, 'gest@x.com'); await t.nav('cfg'); await t.idle();
    ok(t.$('#emailRel') && t.$('#erTodos'), 'a tela de destinatários deveria abrir'); ok(!t.$('#erAgenda'), 'botão de agendar não deveria aparecer'); ok(!t.$('#erReinstalar'), 'botão de reinstalar não deveria aparecer');
    const o = await abrirCfg(cena()); ok(o.$('#erAgenda') && o.$('#erReinstalar'), 'o Admin continua vendo os dois botões');
  });

  console.log('Cliente v11 bloco G (gatilhos visíveis): ' + R.ok + ' passaram, ' + R.f.length + ' falharam (total ' + (R.ok + R.f.length) + ')');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
