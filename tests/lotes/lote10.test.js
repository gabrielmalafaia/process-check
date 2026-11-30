/* Lote 10 (v11, bloco 0): carimbo de Hub em linhas com colunas depois do Hub, esquema novo e permissões novas. */
const { criarAmbiente, teste, eq, lanca, resumo } = require('./harness');

console.log('Bloco 0: carimbo de Hub em linha larga');
teste('linha do tamanho antigo continua recebendo o Hub no fim', () => {
  const env = criarAmbiente();
  env.set('HUB_CTX', { on: true, hub: 'H1', global: false });
  const n = env.run('HUB_ABAS.Metas') - 1;
  const linha = Array.from({ length: n }, (_, i) => 'c' + i);
  const out = env.run('hubCarimba_')('Metas', [linha]);
  eq(out[0].length, n + 1);
  eq(out[0][n], 'H1');
});
teste('linha mais larga com o Hub vazio recebe o Hub na coluna certa e mantém as colunas seguintes', () => {
  const env = criarAmbiente();
  env.set('HUB_CTX', { on: true, hub: 'H1', global: false });
  const hc = env.run('HUB_ABAS.Metas');
  const linha = Array.from({ length: hc - 1 }, (_, i) => 'c' + i).concat([null, 'Diario', 'Livre', '1,2,3']);
  const out = env.run('hubCarimba_')('Metas', [linha]);
  eq(out[0].length, hc + 3);
  eq(out[0][hc - 1], 'H1');
  eq(out[0].slice(hc), ['Diario', 'Livre', '1,2,3']);
});
teste('linha larga: Hub vazio (null, undefined ou vazio) recebe o Hub do acesso, linha a linha; Hub explícito do servidor é mantido', () => {
  const env = criarAmbiente();
  env.set('HUB_CTX', { on: true, hub: 'H1', global: false });
  const hc = env.run('HUB_ABAS.Metas');
  const base = Array.from({ length: hc - 1 }, () => 'x');
  const out = env.run('hubCarimba_')('Metas', [base.concat(['H9', 'a']), base.concat(['', 'b']), base.concat([undefined, 'c']), base.slice()]);
  eq(out.map((l) => l[hc - 1]), ['H9', 'H1', 'H1', 'H1']);
  eq(out.slice(0, 3).map((l) => l[hc]), ['a', 'b', 'c']);
});
teste('linha larga com isolamento ligado e sem Hub ativo não é gravada (falha fechada)', () => {
  const env = criarAmbiente();
  env.set('HUB_CTX', { on: true, hub: '', global: false });
  const hc = env.run('HUB_ABAS.Metas');
  const linha = Array.from({ length: hc - 1 }, () => 'x').concat([null, 'Diario']);
  lanca(() => env.run('hubCarimba_')('Metas', [linha]), /Hub/);
});
teste('anexar uma linha larga grava o Hub na coluna do Hub da planilha', () => {
  const env = criarAmbiente();
  env.set('HUB_CTX', { on: true, hub: 'H2', global: false });
  const hc = env.run('HUB_ABAS.Auditorias_Historico');
  const linha = Array.from({ length: hc - 1 }, (_, i) => 'v' + i).concat([null, 87.5]);
  env.run('anexar_')('Auditorias_Historico', linha);
  const ls = env.abas.Auditorias_Historico.linhas, ult = ls[ls.length - 1];
  eq(ult[hc - 1], 'H2');
  eq(ult[hc], 87.5);
});

console.log('Bloco 0: esquema da v11');
teste('Auditorias_Historico ganha Nota_Importantes_Pct ao final, numérica, e o Hub continua na coluna 16', () => {
  const env = criarAmbiente();
  const cab = env.run('ABAS.Auditorias_Historico');
  eq(cab[16], 'Nota_Importantes_Pct');
  eq(cab.length, 17);
  eq(env.run('HUB_ABAS.Auditorias_Historico'), 16);
  eq(env.run('COLUNAS_NUMERICAS.Nota_Importantes_Pct'), 1);
});
teste('Metas ganha Frequencia, Modo e Dias_Semana ao final, como texto, e o Hub continua na coluna 12', () => {
  const env = criarAmbiente();
  const cab = env.run('ABAS.Metas');
  eq(cab.slice(12), ['Frequencia', 'Modo', 'Dias_Semana']);
  eq(env.run('HUB_ABAS.Metas'), 12);
  const txt = env.run('TEXTO_COLS.Metas');
  eq([13, 14, 15].every((c) => txt.indexOf(c) > -1), true);
});
teste('aba nova Metas_Ajustes com Hub na coluna 14, isolada por Hub', () => {
  const env = criarAmbiente();
  const cab = env.run('ABAS.Metas_Ajustes');
  eq(cab, ['ID_Ajuste', 'ID_Meta', 'Tipo', 'Email', 'De', 'Ate', 'Processos', 'Modo', 'Quantidade', 'Dias_Semana', 'Motivo', 'Criado_Por', 'Criado_Em', 'Hub']);
  eq(env.run('HUB_ABAS.Metas_Ajustes'), 14);
  eq(env.run('TEXTO_COLS.Metas_Ajustes'), [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14]);
});
teste('Metas_Ajustes: um Hub não vê os ajustes do outro', () => {
  const env = criarAmbiente();
  const l = (id, hub) => [id, 'M1', 'Dispensa', '*', '2026-12-25', '2026-12-25', '', '', '', '', 'Feriado', 'a@x.com', '2026-11-27 10:00:00', hub];
  env.linhas('Metas_Ajustes', [l('A1', 'H1'), l('A2', 'H2')]);
  env.set('HUB_CTX', { on: true, hub: 'H1', global: false });
  const ids = env.run("lerDireto_('Metas_Ajustes')").map((r) => r.ID_Ajuste);
  eq(ids, ['A1']);
});

console.log('Bloco 0: permissões novas');
teste('ver_cronologia e auditar_fora_janela existem no catálogo', () => {
  const env = criarAmbiente();
  const ids = env.run('PERM_IDS');
  eq(ids.indexOf('ver_cronologia') > -1 && ids.indexOf('auditar_fora_janela') > -1, true);
});
teste('padrões: Admin tem as duas; Site Leader só ver_cronologia; Analista e Auditor nenhuma', () => {
  const env = criarAmbiente();
  const b = env.run('perfisBase_()');
  const tem = (p, x) => b[p].perms.indexOf(x) > -1;
  eq([tem('Admin', 'ver_cronologia'), tem('Admin', 'auditar_fora_janela')], [true, true]);
  eq([tem('Site Leader', 'ver_cronologia'), tem('Site Leader', 'auditar_fora_janela')], [true, false]);
  eq([tem('Analista', 'ver_cronologia'), tem('Analista', 'auditar_fora_janela')], [false, false]);
  eq([tem('Auditor', 'ver_cronologia'), tem('Auditor', 'auditar_fora_janela')], [false, false]);
});
teste('as permissões novas não exigem nem criam tela', () => {
  const env = criarAmbiente();
  eq([env.run('PERM_TELA.ver_cronologia'), env.run('PERM_TELA.auditar_fora_janela')], [undefined, undefined]);
});

console.log('Bloco A (R1): pergunta longa não desloca os botões');
{
  const fs = require('fs'), path = require('path');
  const RAIZ = path.join(__dirname, '..', '..', 'src');
  const JS = fs.readFileSync(path.join(RAIZ, 'JS_Client.html'), 'utf8');
  const CSS = fs.readFileSync(path.join(RAIZ, 'Styles.html'), 'utf8');
  teste('o texto da pergunta tem a classe it-t e o bloco de botões vem depois dele', () => {
    eq(/data-item="' \+ i\._row \+ '"><span class="it-t">' \+ esc\(descItem\(i\)\)[^\n]*<\/span><div class="rb">/.test(JS), true);
  });
  teste('o texto encolhe e quebra palavra longa; o item não joga os botões para baixo no desktop', () => {
    eq(/\.item>\.it-t\{[^}]*flex:1 1 auto[^}]*min-width:0[^}]*overflow-wrap:anywhere/.test(CSS), true);
    eq(/\.item\{[^}]*flex-wrap:nowrap/.test(CSS), true);
    eq(/\.rb\{[^}]*flex:0 0 350px/.test(CSS), true);
  });
  teste('até 860px os botões ficam abaixo do texto, em largura cheia, sem quebrar o N/A sozinho', () => {
    const m = CSS.slice(CSS.indexOf('@media (max-width:860px)'));
    const bloco = m.slice(0, m.indexOf('\n}'));
    eq(/\.item\{flex-direction:column;align-items:stretch\}/.test(bloco), true);
    eq(/\.rb\{width:100%;flex:0 0 auto;flex-wrap:nowrap\}/.test(bloco), true);
    eq(/\.rb label\{min-height:44px;flex:1 1 0/.test(bloco), true);
    eq(bloco.indexOf('.rb{flex-wrap:wrap}'), -1);
  });
}

resumo();
