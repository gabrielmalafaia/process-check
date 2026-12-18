// v11.5: aba Cad_Processos (global), migração migrarV12 idempotente e leitura com fallback (procsTodos_, procsAtivos_, tipoProc_...).
const { T, eq, ok, nega, fim } = require('./lib.js');
const { novo } = require('./seed.js');
const SEM = [['Recebimento', 'Doca'], ['Indução', ''], ['Separação', 'Cluster'], ['Sorting', 'Cluster'], ['Compra', 'Cluster'], ['Expedição', 'Doca']];
const linhas = (A) => A.sheets.Cad_Processos.d.slice(1).map((l) => [l[0], l[1], l[2], l[3], l[4], l[5], l[7]]);
const esperado = SEM.map((s, i) => [s[0], s[1], 'Sim', '', '', String(i + 1), 'migração']);
const semAba = () => { const B = novo(); delete B.sheets.Cad_Processos; B.run('ABA_MEMO_ = {}; limparCache_()'); B.as('owner@x.com'); return B; };
const A = novo();
A.as('owner@x.com');
const linhaDe = (X, nome) => X.sheets.Cad_Processos.d.findIndex((l, i) => i > 0 && l[0] === nome);

T('esquema: Cad_Processos tem as 8 colunas, todas texto, global e em cache', () => {
  eq(A.run('ABAS.Cad_Processos'), ['Processo', 'Tipo_Alvo', 'Ativo', 'Nome_EN', 'Nome_ES', 'Ordem', 'Criado_Em', 'Criado_Por']);
  eq(A.run('TEXTO_COLS.Cad_Processos'), [1, 2, 3, 4, 5, 6, 7, 8]);
  ok(A.run("CACHE_ABAS.indexOf('Cad_Processos') > -1"));
  ok(!A.run("'Cad_Processos' in HUB_ABAS"));
  ok(!A.run("'Cad_Processos' in COLS_NOVAS"));
});
T('constantes: limites e enums', () => {
  eq(A.run('[PROC_MAX_ATIVOS, PROC_NOME_MAX]'), [30, 40]);
  eq(A.run('ENUMS.Tipo_Alvo'), ['Doca', 'Cluster', '']);
  eq(A.run('ENUMS.Ativo'), ['Sim', 'Não']);
  eq(A.run('OBRIG.Cad_Processos'), ['Processo', 'Ativo']);
});
T('migrarV12 em planilha sem a aba cria 6 linhas com os tipos atuais', () => {
  const B = semAba(); const r = B.call('migrarV12');
  eq([r.ok, r.criada, r.inseridos], [true, true, 6]);
  eq(linhas(B), esperado);
});
T('migrarV12 rodada duas vezes não muda nada', () => {
  const B = semAba(); B.call('migrarV12');
  const antes = JSON.stringify(B.sheets.Cad_Processos.d);
  eq(B.call('migrarV12').inseridos, 0);
  eq(JSON.stringify(B.sheets.Cad_Processos.d), antes);
});
T('aba com processo extra e um dos 6 inativado não é sobrescrita', () => {
  const B = novo(); B.as('owner@x.com');
  B.sheets.Cad_Processos.d[linhaDe(B, 'Compra')][2] = 'Não';
  B.sheets.Cad_Processos.d.push(['Conferência', 'Doca', 'Sim', '', '', '7', '2026-12-01 10:00:00', 'owner@x.com']);
  B.run('limparCache_()');
  const antes = JSON.stringify(B.sheets.Cad_Processos.d);
  eq(B.call('migrarV12').inseridos, 0);
  eq(JSON.stringify(B.sheets.Cad_Processos.d), antes);
});
T('semente ausente volta com a Ordem da semente', () => {
  const B = novo(); B.as('owner@x.com');
  B.sheets.Cad_Processos.d.splice(linhaDe(B, 'Sorting'), 1); B.run('limparCache_()');
  eq(B.call('migrarV12').inseridos, 1);
  const d = B.sheets.Cad_Processos.d, u = d[d.length - 1];
  eq([u[0], u[1], u[2], u[3], u[4], u[5], u[7]], ['Sorting', 'Cluster', 'Sim', '', '', '4', 'migração']);
  ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(u[6])), 'data ' + u[6]);
});
T('migrarV12 registra a execução no log', () => {
  const B = semAba(); B.call('migrarV12');
  ok(B.call('lerBruto_', 'Log_Atividade').some((l) => l.Acao === 'Migração v12' && l.Alvo === 'Cad_Processos' && /inseridos: 6/.test(l.Detalhe)));
});
T('fallback: sem a aba, processos_() devolve a semente ativa e o bootstrap funciona sem criar a aba', () => {
  const B = semAba();
  eq(B.run('procsTodos_()'), SEM.map((s) => s[0]));
  eq(B.run('procsAtivos_().length'), 6);
  B.as('ana@x.com');
  eq(B.call('bootstrap', false).processos.length, 6);
  ok(!B.sheets.Cad_Processos, 'a leitura não pode criar a aba');
});
T('aba existente e vazia significa zero processos', () => {
  const B = novo(); B.as('owner@x.com');
  B.sheets.Cad_Processos.d = [B.sheets.Cad_Processos.d[0]]; B.run('limparCache_()');
  eq(B.run('procsTodos_()'), []);
  eq(B.run('procsAtivos_()'), []);
});
T('auxiliares: tipo, existência e situação', () => {
  const B = novo(); B.as('owner@x.com');
  eq(B.run("tipoProc_('Indução')"), '');
  eq(B.run("tipoProc_('Compra')"), 'Cluster');
  eq(B.run("tipoProc_('Inexistente')"), '');
  eq(B.run("procExiste_('compra')"), false);
  eq(B.run("procExiste_('Compra')"), true);
  eq(B.run('tiposProc_()'), { 'Recebimento': 'Doca', 'Indução': '', 'Separação': 'Cluster', 'Sorting': 'Cluster', 'Compra': 'Cluster', 'Expedição': 'Doca' });
  B.sheets.Cad_Processos.d[linhaDe(B, 'Compra')][2] = 'Não'; B.run('limparCache_()');
  eq(B.run("procAtivo_('Compra')"), false);
  eq(B.run('procsAtivos_()').indexOf('Compra'), -1);
  ok(B.run('procsTodos_()').indexOf('Compra') > -1);
});
T('processos_ devolve cópias novas a cada chamada', () => {
  const B = novo(); B.as('owner@x.com');
  B.run("processos_()[0].nome = 'X'");
  eq(B.run('processos_()[0].nome'), 'Recebimento');
});
T('ordem segue a coluna Ordem numérica, não a ordem da planilha', () => {
  const B = novo(); B.as('owner@x.com');
  B.sheets.Cad_Processos.d[linhaDe(B, 'Recebimento')][5] = '10'; B.run('limparCache_()');
  eq(B.run('procsTodos_()').slice(-1), ['Recebimento']);
});
T('tipo fora de Doca/Cluster e nome vazio são tratados na leitura', () => {
  const B = novo(); B.as('owner@x.com');
  B.sheets.Cad_Processos.d[linhaDe(B, 'Sorting')][1] = 'Time';
  B.sheets.Cad_Processos.d.push(['', 'Doca', 'Sim', '', '', '8', '', '']);
  B.run('limparCache_()');
  eq(B.run("tipoProc_('Sorting')"), '');
  eq(B.run('procsTodos_().length'), 6);
});
T('item 2: alterar o retorno de processos_ e procsMapa_ não corrompe a chamada seguinte', () => {
  const B = novo(); B.as('owner@x.com');
  B.run("processos_()[0].nome = 'X'; processos_().pop(); const m = procsMapa_(); m['Compra'].tipo = 'Doca'; delete m['Sorting']; m['Novo'] = {}");
  eq(B.run("[processos_().length, processos_()[0].nome, tipoProc_('Compra'), procExiste_('Sorting'), procExiste_('Novo'), Object.keys(procsMapa_()).length]"), [6, 'Recebimento', 'Cluster', true, false, 6]);
});
T('item 3: semear depois de ler faz a próxima leitura ver a semente (lista, mapa e cache da aba)', () => {
  const B = novo(); B.as('owner@x.com');
  B.sheets.Cad_Processos.d.splice(linhaDe(B, 'Sorting'), 1); B.run('limparCache_()');
  eq(B.run("[procsTodos_().length, procExiste_('Sorting')]"), [5, false]); // lê e memoriza (lista, mapa e cache de script)
  eq(B.run('semearProcessos_()'), 1);
  eq(B.run("[procsTodos_().length, procExiste_('Sorting'), tipoProc_('Sorting')]"), [6, true, 'Cluster']);
});
['setupPlanilha', 'migrarV6', 'migrarV8'].forEach((fn) => {
  T('F1: ' + fn + ' em planilha sem a aba cria a aba já semeada', () => {
    const B = semAba();
    if (fn === 'migrarV8') B.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
    B.call(fn);
    eq(linhas(B), esperado);
  });
});
fim('Cad_Processos (v11.5, tarefa 1)');
