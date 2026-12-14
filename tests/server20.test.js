// v11.4: ajuda por pergunta. Colunas novas em Cad_Processos_Perguntas: Como_Auditar, Padrao_Correto, Num_Procedimento
// (e Como_Auditar_EN/_ES, Padrao_Correto_EN/_ES). Todas opcionais, texto, sem fórmula, com limite de tamanho.
const { T, eq, ok, nega, fim } = require('./lib.js');
const { cenario } = require('./seed.js');
const NOVAS = ['Como_Auditar', 'Padrao_Correto', 'Num_Procedimento', 'Como_Auditar_EN', 'Como_Auditar_ES', 'Padrao_Correto_EN', 'Padrao_Correto_ES'];
const ABA = 'Cad_Processos_Perguntas';
const A = cenario();
const perg = (desc) => { A.as('owner@x.com'); return A.call('listarCadastro', ABA).find((x) => x.Descricao_Item === desc); };
const salva = (desc, mud, quem) => { const o = perg(desc); A.as(quem || 'owner@x.com'); return A.call('salvarCadastro', ABA, Object.assign({}, o, mud), o); };
const celula = (desc, col) => { const o = perg(desc), c = A.sheets[ABA].d[0].indexOf(col); return A.sheets[ABA].d[o._row - 1][c]; };

T('o esquema ganha as 7 colunas no fim, depois de Feedback_Imediato', () => {
  eq(A.sheets[ABA].d[0].slice(8), ['Feedback_Imediato'].concat(NOVAS));
});
T('grava e lê os campos novos (pt, en, es)', () => {
  const r = salva('Recebimento item 2', { Como_Auditar: 'Olhar a etiqueta', Padrao_Correto: 'Etiqueta legível', Num_Procedimento: 'POP-12', Como_Auditar_EN: 'Look at the label', Como_Auditar_ES: 'Mirar la etiqueta', Padrao_Correto_EN: 'Readable label', Padrao_Correto_ES: 'Etiqueta legible' });
  eq(r.ok, true, JSON.stringify(r));
  const o = perg('Recebimento item 2');
  NOVAS.forEach((c) => ok(c in o, 'falta ' + c));
  eq([o.Como_Auditar, o.Padrao_Correto, o.Num_Procedimento, o.Como_Auditar_EN, o.Padrao_Correto_ES], ['Olhar a etiqueta', 'Etiqueta legível', 'POP-12', 'Look at the label', 'Etiqueta legible']);
});
T('todas são opcionais: pergunta sem os campos continua salvando, e vem com texto vazio', () => {
  const r = salva('Recebimento item 3', { Descricao_EN: 'Item three' }); eq(r.ok, true, JSON.stringify(r));
  const o = perg('Recebimento item 3'); NOVAS.forEach((c) => eq(o[c], '', c));
});
T('o auditor recebe os textos de ajuda no bootstrap (formulário)', () => {
  A.as('aud1@x.com'); const q = A.call('bootstrap', false).db[ABA].find((x) => x.Descricao_Item === 'Recebimento item 2');
  eq([q.Como_Auditar, q.Padrao_Correto, q.Num_Procedimento], ['Olhar a etiqueta', 'Etiqueta legível', 'POP-12']);
});
T('sanitiza fórmula: texto iniciado por = + - @ recebe um espaço na frente (em todos os campos novos)', () => {
  const r = salva('Recebimento item 4', { Como_Auditar: '=HYPERLINK("http://x")', Padrao_Correto: '+1+1', Num_Procedimento: '-2', Como_Auditar_EN: '@SUM(A1)', Como_Auditar_ES: '=1', Padrao_Correto_EN: '-1', Padrao_Correto_ES: '+2' });
  eq(r.ok, true, JSON.stringify(r));
  NOVAS.forEach((c) => ok(/^ [=+\-@]/.test(String(celula('Recebimento item 4', c))), c + ': ' + celula('Recebimento item 4', c)));
});
T('as colunas novas são formatadas como texto (número de procedimento não vira número)', () => {
  const sal = salva('Recebimento item 5', { Num_Procedimento: '007' }); eq(sal.ok, true);
  eq(celula('Recebimento item 5', 'Num_Procedimento'), '007');
  const tc = A.run('TEXTO_COLS.' + ABA), cab = A.run('ABAS.' + ABA); NOVAS.forEach((c) => ok(tc.indexOf(cab.indexOf(c) + 1) > -1, c + ' fora de TEXTO_COLS'));
});
T('limita o tamanho: 1000 em Como_Auditar e Padrao_Correto (e traduções), 60 em Num_Procedimento', () => {
  ['Como_Auditar', 'Padrao_Correto', 'Como_Auditar_EN', 'Como_Auditar_ES', 'Padrao_Correto_EN', 'Padrao_Correto_ES'].forEach((c) => {
    eq(salva('Recebimento item 6', { [c]: 'x'.repeat(1001) }).erros[c], 'Máximo de 1000 caracteres.', c);
    eq(salva('Recebimento item 6', { [c]: 'x'.repeat(1000) }).ok, true, c + ' com 1000');
  });
  eq(salva('Recebimento item 6', { Num_Procedimento: 'p'.repeat(61) }).erros.Num_Procedimento, 'Máximo de 60 caracteres.');
  eq(salva('Recebimento item 6', { Num_Procedimento: 'p'.repeat(60) }).ok, true);
});
T('quebra de linha no texto longo é preservada', () => {
  eq(salva('Recebimento item 7', { Como_Auditar: 'Passo 1\nPasso 2' }).ok, true);
  eq(perg('Recebimento item 7').Como_Auditar, 'Passo 1\nPasso 2');
});
T('migração idempotente: planilha de 9 colunas ganha as 7 sem tocar nos dados; rodar duas vezes não muda nada', () => {
  const B = cenario(); B.as('owner@x.com');
  B.sheets[ABA].d = B.sheets[ABA].d.map((l) => l.slice(0, 9));
  const dados = JSON.stringify(B.sheets[ABA].d);
  B.call('migrarV6');
  eq(B.sheets[ABA].d[0].length, 16); eq(B.sheets[ABA].d[0].slice(9), NOVAS);
  eq(JSON.stringify(B.sheets[ABA].d.map((l) => l.slice(0, 9))), dados, 'dados antigos preservados');
  const depois = JSON.stringify(B.sheets[ABA].d); B.call('migrarV6');
  eq(JSON.stringify(B.sheets[ABA].d), depois, 'segunda execução não muda nada');
  B.as('owner@x.com'); const q = B.call('listarCadastro', ABA)[0]; eq(q.Como_Auditar, '');
});
T('salvar numa planilha ainda sem as colunas completa o cabeçalho na hora', () => {
  const C = cenario(); C.as('owner@x.com'); C.sheets[ABA].d = C.sheets[ABA].d.map((l) => l.slice(0, 9));
  const r = C.call('salvarCadastro', ABA, { Processo: 'Compra', ID_Subprocesso: 'Sub9', Descricao_Item: 'Item novo', Requisito_Critico: 'Não', Como_Auditar: 'Ver o pedido' }, null);
  eq(r.ok, true, JSON.stringify(r)); eq(C.sheets[ABA].d[0].length, 16);
});
T('quem não tem cad_perguntas não grava os campos novos', () => {
  const o = perg('Recebimento item 8'), antes = celula('Recebimento item 8', 'Como_Auditar');
  ['aud1@x.com', 'aud2@x.com'].forEach((e) => { A.as(e); nega(() => A.call('salvarCadastro', ABA, Object.assign({}, o, { Como_Auditar: 'invasor' }), o), '', e); });
  eq(celula('Recebimento item 8', 'Como_Auditar'), antes);
});
fim('Servidor v11.4 (ajuda por pergunta)');
