// Cliente v11.3: ranking de líderes na Visão Geral e coluna Posição na tabela Equipes.
const assert = require('assert');
const { novo } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m || 'valores diferentes');

const ANA = 'ana@x.com';
const cen = () => {
  const A = novo(); A.as('owner@x.com');
  A.ctx.anexar_('Cad_Pessoas', ['Eli Lider', 'Líder', 'T1', 'Sim', '']);
  A.ctx.anexar_('Cad_Pessoas', ['Hugo <b>Lider', 'Líder', 'T2', 'Sim', '']);
  A.ctx.anexar_('Cad_Pessoas', ['Gil Ramos', 'Colaborador', 'T1', 'Sim', 'Eli Lider']);
  A.ctx.anexar_('Cad_Pessoas', ['Ivo Prado', 'Colaborador', 'T2', 'Sim', 'Hugo <b>Lider']);
  A.run('limparCache_()');
  const aud = (colab, conf) => { const r = A.audit('aud1@x.com', 'Recebimento', { conf, f: { doca: '36', colaboradores: [colab] } }); ok(r && r.id, JSON.stringify(r)); };
  [10, 10, 10, 8, 8].forEach(c => aud('Ana Souza', c));      // Carlos: 5, média 92
  [9, 9, 9, 9, 9].forEach(c => aud('Carla Dias', c));        // Dora: 5, média 90
  [10, 10, 10, 8, 8, 8].forEach(c => aud('Gil Ramos', c));   // Eli: 6, média 90 (empata com Dora, vence por n)
  [10, 10].forEach(c => aud('Ivo Prado', c));                // Hugo: 2 auditorias, "poucas"
  return A;
};
const linhas = (t) => t.$$('#rank-lid tbody tr');
const cel = (tr) => Array.from(tr.children).map(c => c.textContent.trim());
// palavras só do português ("Colaboradores" e "líderes" existem também em espanhol, então ficam de fora)
const POR = { en: /Posição|Nota média|auditorias|Colaboradores|Ordenado|Equipes|poucas|Nenhum|líderes/i, es: /Posição|Nota média|auditorias|Ordenado pela|Equipes|poucas|Nenhum/i };

(async () => {
  console.log('Cliente v11.3 (ranking de líderes)');
  await TA('Visão Geral: card com as linhas na ordem do ranking e as colunas pedidas', async () => {
    const t = await abrir(cen(), ANA); await t.nav('geral'); await t.idle();
    ok(t.$('#rank-lid'), 'card ausente'); ok(/Ranking de líderes/.test(t.$('#rank-lid').textContent));
    ok(/menos de 5 auditorias/.test(t.$('#rank-lid .hd').textContent), 'subtítulo');
    eq(t.$$('#rank-lid thead th').map(x => x.textContent), ['Posição', 'Líder', 'Nota média', 'Auditorias conformes (%)', 'Auditorias', 'Colaboradores auditados']);
    const l = linhas(t).map(cel);
    eq(l.map(x => x[1]), ['Carlos Lider', 'Eli Lider', 'Dora Lider', 'Hugo <b>Lider']);
    eq(l[0], ['1', 'Carlos Lider', '92%', '60%', '5', '1']); eq(l[1].slice(0, 2), ['2', 'Eli Lider']); eq(l[2][0], '3');
    eq(t.erros, []);
  });
  await TA('linha "poucas auditorias": sem posição, texto discreto, no fim; nome de líder escapado (sem HTML injetado)', async () => {
    const t = await abrir(cen(), ANA); await t.nav('geral'); await t.idle();
    const u = linhas(t).pop(); eq(cel(u)[0], 'poucas auditorias'); ok(u.children[0].querySelector('.muted'));
    ok(!t.$('#rank-lid b b') && !t.$$('#rank-lid td b').length, 'o <b> do nome não pode virar elemento'); eq(cel(u)[1], 'Hugo <b>Lider'); eq(t.erros, []);
  });
  await TA('o clique na linha abre o detalhe do líder', async () => {
    const t = await abrir(cen(), ANA); await t.nav('geral'); await t.idle();
    await t.click(linhas(t)[0]); await t.idle();
    const ch = t.chamadas.filter(c => c[0] === 'relatorio' && c[1][0] === 'detalhe').pop();
    ok(ch, 'sem chamada de detalhe'); eq([ch[1][2].kind, ch[1][2].chave], ['lider', 'Carlos Lider']);
    ok(/Carlos Lider/.test(t.$('#v-geral').textContent) && !t.$('#rank-lid'), 'detalhe aberto no lugar do relatório'); eq(t.erros, []);
  });
  await TA('lista vazia: mensagem padrão em vez da tabela', async () => {
    const t = await abrir(novo(), ANA); await t.nav('geral'); await t.idle();
    ok(t.$('#rank-lid .empty'), 'sem .empty'); ok(/Nenhum líder com auditorias/.test(t.$('#rank-lid .empty').textContent)); ok(!t.$('#rank-lid table')); eq(t.erros, []);
  });
  await TA('Equipes: coluna Posição, mesma ordem e "poucas auditorias"; a ordenação clicável continua', async () => {
    const t = await abrir(cen(), ANA); await t.nav('colab'); await t.idle();
    const tb = t.$$('#v-colab table')[0];
    eq(Array.from(tb.querySelectorAll('thead th')).map(x => x.textContent)[0], 'Posição');
    const l = Array.from(tb.querySelectorAll('tbody tr')).map(cel);
    eq(l.map(x => x[1]), ['Time Carlos Lider', 'Time Eli Lider', 'Time Dora Lider', 'Time Hugo <b>Lider']);
    eq(l.map(x => x[0]), ['1', '2', '3', 'poucas auditorias']);
    await t.click(tb.querySelectorAll('thead th')[3]); // Auditorias: ordena pelo cliente
    const o = Array.from(tb.querySelectorAll('tbody tr')).map(cel).map(x => x[1]); ok(o[0] !== 'Time Carlos Lider' || o[o.length - 1] !== 'Time Carlos Lider', 'reordenou'); eq(o.length, 4);
    eq(t.erros, []);
  });
  for (const lang of ['en', 'es']) {
    await TA(lang + ': card e Equipes sem português e sem erros', async () => {
      const t = await abrir(cen(), ANA, { lang }); await t.nav('geral'); await t.idle();
      const g = t.$('#rank-lid').textContent.replace(/Hugo <b>Lider|Carlos Lider|Eli Lider|Dora Lider/g, '');
      ok(!POR[lang].test(g), g); if (lang === 'en') { ok(/Leader ranking/.test(g) && /few audits/.test(g)); ok(!/\ba\b/.test(t.$('#rank-lid .hd').textContent), 'palavra "a" sozinha'); } else ok(/Ranking de líderes/.test(g) && /pocas auditorías/.test(g));
      await t.nav('colab'); await t.idle();
      const c = t.$$('#v-colab table')[0].textContent.replace(/Hugo <b>Lider|Carlos Lider|Eli Lider|Dora Lider/g, '');
      ok(!/Posição|poucas|Nota média|Equipes/i.test(c), c); eq(t.erros, []);
    });
  }
  await TA('perfil com a tela geral e sem a tela colab: vê o ranking, mas as linhas não são clicáveis', async () => {
    const A = cen(); A.as('owner@x.com');
    A.call('salvarPerfil', { nome: 'SoGeral', desc: 't', perms: [], telas: ['geral'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true);
    A.ctx.anexar_('Cad_Usuarios', ['geral@x.com', 'Gil Geral', 'SoGeral', 'Sim']); A.run('limparCache_()');
    const t = await abrir(A, 'geral@x.com'); await t.nav('geral'); await t.idle();
    ok(t.$('#rank-lid'), 'ranking ausente'); const l = linhas(t);
    eq(l.length, 4, 'linhas do ranking'); ok(l.every(tr => !tr.hasAttribute('data-det') && !tr.hasAttribute('data-chave') && !tr.classList.contains('clk')), 'linha marcada sem a tela colab');
    await t.click(l[0]); await t.idle();
    ok(!t.chamadas.some(c => c[0] === 'relatorio' && c[1][0] === 'detalhe'), 'não deve pedir o detalhe'); eq(t.erros, []);
  });
  console.log('  ' + R.ok + ' passaram, ' + R.f.length + ' falharam (total ' + (R.ok + R.f.length) + ')');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
