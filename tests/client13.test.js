// Cliente v11, bloco F (R2): meta de rotina.
// Seletores combinados (contrato do cliente em blocoF-spec.md):
//   modal da meta: #mt-freq, #mt-rot[hidden], #mt-modo, #mt-dias input[type=checkbox][value=1..7], erros em [data-me]
//   caixa de metas (#metasBox): pill(hoje), '{0} de {1} dias positivos (30 dias)', seção 'Ajustes e dispensas',
//     [data-aj="id"], [data-aj-n], [data-aj-x="id"]
//   modal do ajuste: #aj-tipo #aj-meta #aj-email #aj-de #aj-ate #aj-motivo #aj-qtd #aj-modo #aj-procs #aj-dias #aj-ok, erros em [data-ae]
//   Minhas metas: 'Hoje: X de Y', 'Faltam: ...', 'Repetidas (não contam): ...', [data-ult7] com 7 marcas
//   formulário: <div id="avRot" role="status" aria-live="polite">
const assert = require('assert');
const { novo: cenario } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
const copia = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const eq = (a, b, m) => assert.deepStrictEqual(copia(a), copia(b), m);

// ---------- montagem ----------
const REC = 'Recebimento', IND = 'Indução', EXP = 'Expedição';
const FORM = { [REC]: { doca: '36', colaboradores: ['Ana Souza'] }, [EXP]: { doca: '01', colaboradores: ['Ana Souza'] }, [IND]: { colaboradores: ['Bruno Lima'] } };
const naoVazia = (r) => r.some((x) => x !== '' && x !== undefined);
const META = (A, o) => Object.assign({ tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 1, processos: [], ini: A.dia(0), fim: '', freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5, 6, 7], desc: '' }, o || {});
function criaMeta(A, o) {
  const ant = A.email; A.as('ana@x.com');
  try { const r = A.call('salvarMeta', META(A, o)); eq(r.ok, true, 'salvarMeta recusou: ' + JSON.stringify(r)); } finally { A.as(ant); }
  const l = A.sheets.Metas.d.filter(naoVazia); return String(l[l.length - 1][0]);
}
function aud(A, proc, f) { const r = A.audit('aud1@x.com', proc, { conf: 10, f: f || FORM[proc] }); ok(r && r.id, 'auditoria não gravada: ' + JSON.stringify(r)); return r.id; }
// v11 (decisão do usuário): só Site Leader e Admin gerem e veem ajustes e dispensas
const GESTOR = 'sl@x.com';
function criaAjuste(A, o) {
  const ant = A.email; A.as(GESTOR);
  try { const r = A.call('salvarAjusteMeta', Object.assign({ tipo: 'Dispensa', idMeta: '*', email: '*', de: A.dia(0), ate: A.dia(0), motivo: 'Feriado nacional' }, o || {})); eq(r.ok, true, 'salvarAjusteMeta recusou: ' + JSON.stringify(r)); } finally { A.as(ant); }
  const l = A.sheets.Metas_Ajustes.d.slice(1).filter(naoVazia); return String(l[l.length - 1][0]);
}
const ajustesNaPlanilha = (A) => A.sheets.Metas_Ajustes.d.slice(1).filter(naoVazia);
const metasNaPlanilha = (A) => A.sheets.Metas.d.slice(1).filter(naoVazia);
// o #modal sempre existe no DOM; o app o esconde com a classe hidden
const modalAberto = (t) => !t.$('#modal').classList.contains('hidden');
const chamadasDe = (t, nome) => t.chamadas.filter((c) => c[0] === nome);

async function abrirAud(A, email, opts) { const t = await abrir(A, email || 'ana@x.com', opts); await t.nav('auditores'); await t.idle(); return t; }
async function novaMeta(t) { await t.click('[data-meta-n]'); }
function preencheMeta(t, o) {
  t.set('#mt-tipo', 'Pessoa'); t.set('#mt-alvo', o.alvo || 'aud1@x.com'); t.set('#mt-qtd', String(o.qtd || 1)); t.set('#mt-ini', o.ini);
  if (o.fim !== undefined) t.set('#mt-fim', o.fim);
  if (o.freq !== undefined) t.set('#mt-freq', o.freq);
  if (o.modo !== undefined) t.set('#mt-modo', o.modo);
  if (o.dias) t.$$('#mt-dias input[type=checkbox]').forEach((c) => { c.checked = o.dias.indexOf(Number(c.value)) >= 0; t.ev(c, 'change'); });
  if (o.procs) t.$$('#mt-procs input').forEach((c) => { c.checked = o.procs.indexOf(c.value) >= 0; t.ev(c, 'change'); });
}
const pillTxt = (el) => Array.from(el.querySelectorAll('.pill')).map((p) => p.textContent.trim());
const linhaDoAlvo = (t, nome) => t.$$('#metasBox .meta-t').find((l) => l.textContent.indexOf(nome) >= 0);
// perfil que enxerga Auditores e metas mas não tem a permissão 'metas'
function comLeitor(A) {
  A.as('owner@x.com');
  const r = A.call('salvarPerfil', { nome: 'LeitorAud', desc: 'x', perms: [], telas: ['auditores'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true); ok(r.ok, JSON.stringify(r));
  A.ctx.anexar_('Cad_Usuarios', ['leit@x.com', 'Leitor', 'LeitorAud', 'Sim']); A.run('limparCache_()');
  return A;
}
async function abrirForm(A, user, opts) { const t = await abrir(A, user || 'aud1@x.com', opts); await t.nav('form'); await t.idle(); return t; }
async function trocaProcesso(t, proc) { t.set('#v-form [data-f="processo"]', proc); await t.idle(); }
const PT_REPETIDA = 'Este processo já foi auditado no ciclo do rodízio: a auditoria será gravada, mas não conta para a meta.';

(async () => {
  // ================= modal da meta =================
  await TA('modal: #mt-freq com valores "", Diario, Semanal e rótulos Período (início e fim), Diária, Semanal', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); const s = t.$('#mt-freq'); ok(s, 'sem #mt-freq');
    eq(Array.from(s.options).map((o) => o.value), ['', 'Diario', 'Semanal']); eq(Array.from(s.options).map((o) => o.textContent.trim()), ['Período (início e fim)', 'Diária', 'Semanal']); eq(s.value, '');
  });
  await TA('modal: #mt-rot fica escondido (hidden) no Período e visível na rotina; volta a esconder', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); const r = t.$('#mt-rot'); ok(r, 'sem #mt-rot'); ok(r.hidden, 'deveria nascer escondido');
    t.set('#mt-freq', 'Diario'); ok(!t.$('#mt-rot').hidden, 'Diária deveria mostrar'); t.set('#mt-freq', 'Semanal'); ok(!t.$('#mt-rot').hidden, 'Semanal deveria mostrar');
    t.set('#mt-freq', ''); ok(t.$('#mt-rot').hidden, 'Período deveria esconder');
  });
  await TA('modal: #mt-modo com Livre, Rodizio, Todos (rótulos Livre, Rodízio, Todos no dia), dentro de #mt-rot', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); t.set('#mt-freq', 'Diario'); const s = t.$('#mt-rot #mt-modo'); ok(s, 'sem #mt-modo dentro de #mt-rot');
    eq(Array.from(s.options).map((o) => o.value), ['Livre', 'Rodizio', 'Todos']); eq(Array.from(s.options).map((o) => o.textContent.trim()), ['Livre', 'Rodízio', 'Todos no dia']);
    ok(!Array.from(s.options).some((o) => o.disabled), 'na Diária nenhuma opção desabilitada');
  });
  await TA('modal: na Semanal a opção Todos fica desabilitada e, se estava escolhida, é desmarcada', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); t.set('#mt-freq', 'Diario'); t.set('#mt-modo', 'Todos'); eq(t.$('#mt-modo').value, 'Todos');
    t.set('#mt-freq', 'Semanal'); const o = Array.from(t.$('#mt-modo').options).find((x) => x.value === 'Todos'); ok(o.disabled, 'Todos deveria estar desabilitado'); ok(t.$('#mt-modo').value !== 'Todos', 'Todos continuou escolhido');
    t.set('#mt-freq', 'Diario'); ok(!Array.from(t.$('#mt-modo').options).find((x) => x.value === 'Todos').disabled, 'Todos deveria voltar a ficar habilitado na Diária');
  });
  await TA('modal: #mt-dias com 7 caixas (value 1 a 7, rótulos Seg a Dom), 1 a 5 marcados por padrão numa meta nova', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); const c = t.$$('#mt-dias input[type=checkbox]'); eq(c.map((x) => x.value), ['1', '2', '3', '4', '5', '6', '7']);
    eq(c.filter((x) => x.checked).map((x) => x.value), ['1', '2', '3', '4', '5']); const txt = t.$('#mt-dias').textContent; ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].forEach((d) => ok(txt.indexOf(d) >= 0, 'faltou ' + d));
    ok(!!t.$('#mt-rot #mt-dias'), '#mt-dias deveria ficar dentro de #mt-rot');
  });
  await TA('modal: Diária + Rodízio + dias 1 e 3 sem Fim: envia freq, modo e dias (números) e a meta é criada no servidor', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); preencheMeta(t, { ini: A.dia(0), fim: '', freq: 'Diario', modo: 'Rodizio', dias: [1, 3], procs: [REC, IND], qtd: 2 });
    await t.click('#mt-ok'); const ch = chamadasDe(t, 'salvarMeta'); eq(ch.length, 1); const o = ch[0][1][0];
    eq(o.freq, 'Diario'); eq(o.modo, 'Rodizio'); eq(o.dias, [1, 3]); eq(o.processos.sort(), [IND, REC].sort()); eq(String(o.fim || ''), '');
    const l = metasNaPlanilha(A); eq(l.length, 1); eq([String(l[0][12]), String(l[0][13]), String(l[0][14])], ['Diario', 'Rodizio', '1,3']); eq(t.erros, []);
  });
  await TA('modal: com rotina o Fim não é obrigatório no cliente (nenhum erro em data-me="fim") e a caixa passa a listar a meta', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); preencheMeta(t, { ini: A.dia(0), fim: '', freq: 'Semanal', modo: 'Livre' }); await t.click('#mt-ok');
    eq(chamadasDe(t, 'salvarMeta').length, 1, 'não deveria ser barrada no cliente'); ok(!modalAberto(t), 'o modal deveria fechar'); ok(/Audi Um/.test(t.$('#metasBox').textContent));
  });
  await TA('modal: meta de Período continua exigindo Fim (erro em data-me="fim", sem chamada) e envia freq vazio quando completa', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); preencheMeta(t, { ini: A.dia(0), fim: '', freq: '' }); await t.click('#mt-ok');
    eq(chamadasDe(t, 'salvarMeta').length, 0); ok(t.$('#modal [data-me="fim"]').textContent.length > 0, 'faltou o erro do fim');
    t.set('#mt-fim', A.dia(5)); await t.click('#mt-ok'); const ch = chamadasDe(t, 'salvarMeta'); eq(ch.length, 1); eq(String(ch[0][1][0].freq || ''), '');
    eq(String(metasNaPlanilha(A)[0][12] || ''), '');
  });
  await TA('modal: erro de campo em data-me="dias" quando nenhum dia fica marcado (chama o servidor e mostra o erro dele)', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); preencheMeta(t, { ini: A.dia(0), freq: 'Diario', modo: 'Livre', dias: [] }); await t.click('#mt-ok');
    ok(modalAberto(t), 'o modal deveria continuar aberto'); ok(t.$('#modal [data-me="dias"]').textContent.length > 0, 'faltou o erro de dias'); eq(metasNaPlanilha(A).length, 0);
  });
  await TA('modal: erro de campo do servidor em data-me="processos" (Rodízio sem processos) e o modal continua aberto', async () => {
    const A = cenario(); const t = await abrirAud(A); await novaMeta(t); preencheMeta(t, { ini: A.dia(0), freq: 'Diario', modo: 'Rodizio', procs: [] }); await t.click('#mt-ok');
    eq(chamadasDe(t, 'salvarMeta').length, 1, 'o cliente deveria deixar o servidor decidir'); ok(modalAberto(t), 'modal fechou'); ok(t.$('#modal [data-me="processos"]').textContent.length > 0, 'faltou o erro de processos'); eq(metasNaPlanilha(A).length, 0);
  });
  await TA('modal: editar meta de rotina abre com a frequência, o modo e os dias da meta e #mt-rot visível', async () => {
    const A = cenario(); criaMeta(A, { freq: 'Semanal', modo: 'Rodizio', dias: [2, 4], processos: [REC, IND] }); const t = await abrirAud(A); await t.click('[data-meta-e]');
    eq(t.$('#mt-freq').value, 'Semanal'); eq(t.$('#mt-modo').value, 'Rodizio'); ok(!t.$('#mt-rot').hidden); eq(t.$$('#mt-dias input:checked').map((x) => x.value), ['2', '4']);
  });

  // ================= caixa de metas =================
  await TA('caixa de metas: meta Diária cumprida hoje mostra pill "Cumprida" e "1 de 1 dias positivos (30 dias)"', async () => {
    const A = cenario(); criaMeta(A, { freq: 'Diario', modo: 'Livre' }); aud(A, REC); const t = await abrirAud(A); const l = linhaDoAlvo(t, 'Audi Um'); ok(l, 'sem a linha do alvo');
    ok(pillTxt(l).indexOf('Cumprida') >= 0, pillTxt(l).join('|')); ok(t.$('#metasBox').textContent.indexOf('1 de 1 dias positivos (30 dias)') >= 0, t.$('#metasBox').textContent.slice(0, 400));
    ok(l.querySelector('.pill.positivo') || l.querySelector('.pill.atingida') || pillTxt(l).length, 'pill');
  });
  await TA('caixa de metas: sem auditoria hoje o alvo mostra "Pendente"', async () => {
    const A = cenario(); criaMeta(A, { freq: 'Diario', modo: 'Livre' }); const t = await abrirAud(A); const l = linhaDoAlvo(t, 'Audi Um'); ok(l); ok(pillTxt(l).indexOf('Pendente') >= 0, pillTxt(l).join('|'));
  });
  await TA('caixa de metas: o cabeçalho mostra "Diária" e o modo (Rodízio); na Semanal mostra "Semanal"', async () => {
    const A = cenario(); criaMeta(A, { freq: 'Diario', modo: 'Rodizio', processos: [REC, IND] }); criaMeta(A, { alvo: 'aud2@x.com', freq: 'Semanal', modo: 'Livre' }); const t = await abrirAud(A);
    const cards = t.$$('#metasBox .card'); const d = cards.find((c) => c.textContent.indexOf('Audi Um') >= 0), s = cards.find((c) => c.textContent.indexOf('Audi Dois') >= 0);
    ok(d && /Diária/.test(d.querySelector('.hd').textContent) && /Rodízio/.test(d.querySelector('.hd').textContent), d && d.querySelector('.hd').textContent); ok(s && /Semanal/.test(s.querySelector('.hd').textContent), s && s.querySelector('.hd').textContent);
  });
  await TA('caixa de metas: meta de Período antiga não muda (sem "dias positivos", com "feito / qtd")', async () => {
    const A = cenario(); criaMeta(A, { freq: '', modo: '', dias: [], ini: A.dia(-3), fim: A.dia(10), qtd: 5 }); const t = await abrirAud(A); const l = linhaDoAlvo(t, 'Audi Um'); ok(l);
    ok(t.$('#metasBox').textContent.indexOf('dias positivos') < 0); ok(/0 \/ 5/.test(l.textContent), l.textContent);
  });

  // ================= Ajustes e dispensas =================
  await TA('ajustes: a seção "Ajustes e dispensas" aparece abaixo das metas e a lista vazia diz "Nenhum ajuste ou dispensa."', async () => {
    const A = cenario(); criaMeta(A, {}); const t = await abrirAud(A, GESTOR); const b = t.$('#metasBox').textContent; ok(b.indexOf('Ajustes e dispensas') >= 0, 'sem título'); ok(b.indexOf('Nenhum ajuste ou dispensa.') >= 0);
    ok(b.indexOf('Ajustes e dispensas') > b.indexOf('Audi Um'), 'a seção deveria vir depois das metas');
  });
  await TA('ajustes: lista um item [data-aj="id"] por ajuste, com o tipo, "Todos" na pessoa e o motivo', async () => {
    const A = cenario(); criaMeta(A, {}); const id = criaAjuste(A, { motivo: 'Feriado nacional' }); const t = await abrirAud(A, GESTOR); const it = t.$$('[data-aj]'); eq(it.length, 1); eq(it[0].getAttribute('data-aj'), id);
    const x = it[0].textContent; ok(/Dispensa/.test(x), x); ok(/Todos/.test(x), x); ok(/Feriado nacional/.test(x), x); ok(t.$('#metasBox').textContent.indexOf('Nenhum ajuste ou dispensa.') < 0);
  });
  await TA('ajustes: ajuste por pessoa mostra o nome da pessoa', async () => {
    const A = cenario(); const idm = criaMeta(A, {}); criaAjuste(A, { tipo: 'Pessoa', idMeta: idm, email: 'aud1@x.com', de: '', ate: '', qtd: 3, motivo: '' }); const t = await abrirAud(A, GESTOR); const it = t.$('[data-aj]'); ok(it, 'sem item'); ok(/Audi Um/.test(it.textContent), it.textContent);
  });
  await TA('ajustes: quem tem a permissão metas vê o botão Novo ajuste (data-aj-n) e um Excluir (data-aj-x) por item', async () => {
    const A = cenario(); criaMeta(A, {}); const id = criaAjuste(A, {}); const t = await abrirAud(A, GESTOR); const n = t.$('[data-aj-n="1"]'); ok(n, 'sem Novo ajuste'); ok(/Novo ajuste/.test(n.textContent));
    const x = t.$$('[data-aj-x]'); eq(x.length, 1); eq(x[0].getAttribute('data-aj-x'), id); ok(/Excluir/.test(x[0].textContent));
  });
  await TA('ajustes: Analista (tem metas) e leitor sem a permissão metas não veem a seção de ajustes nem os botões', async () => {
    const A = comLeitor(cenario()); criaMeta(A, {}); criaAjuste(A, {});
    const l = await abrirAud(A, 'leit@x.com'); ok((l.$('#metasBox') || { textContent: '' }).textContent.indexOf('Ajustes e dispensas') < 0, 'leitor não deveria ver a seção');
    eq(l.$$('[data-aj]').length + l.$$('[data-aj-n]').length + l.$$('[data-aj-x]').length, 0); eq(l.$$('[data-meta-n]').length, 0);
    const a = await abrirAud(A, 'ana@x.com'); ok(a.$('#metasBox').textContent.indexOf('Ajustes e dispensas') < 0, 'Analista não deveria ver a seção');
    eq(a.$$('[data-aj]').length + a.$$('[data-aj-n]').length, 0); ok(a.$('[data-meta-n]'), 'a Analista continua criando metas');
  });
  await TA('ajuste: Novo ajuste abre o modal com #aj-tipo (Dispensa, Pessoa); na Dispensa não há meta e #aj-email tem "*"', async () => {
    const A = cenario(); const idm = criaMeta(A, {}); const t = await abrirAud(A, GESTOR); await t.click('[data-aj-n]'); const ty = t.$('#aj-tipo'); ok(ty, 'sem #aj-tipo');
    eq(Array.from(ty.options).map((o) => o.value), ['Dispensa', 'Pessoa']); eq(Array.from(ty.options).map((o) => o.textContent.trim()), ['Dispensa (folga, férias, feriado)', 'Exceção por pessoa']);
    t.set('#aj-tipo', 'Dispensa'); ok(t.$('#aj-metaL').hidden, 'a Dispensa é da pessoa: o campo da meta deveria ficar escondido');
    const e = Array.from(t.$('#aj-email').options).map((o) => o.value); ok(e.indexOf('*') >= 0 && e.indexOf('aud1@x.com') >= 0, e.join(','));
    t.set('#aj-tipo', 'Pessoa'); ok(!t.$('#aj-metaL').hidden, 'na Exceção a meta aparece'); ok(Array.from(t.$('#aj-meta').options).some((o) => o.value === idm), 'meta de rotina na lista');
    ok(t.$('#aj-de') && t.$('#aj-ate') && t.$('#aj-motivo') && t.$('#aj-ok'));
  });
  await TA('ajuste: na Exceção por pessoa somem os "*" e aparecem #aj-qtd, #aj-modo (vazio = Igual à meta), #aj-procs e #aj-dias (7 caixas)', async () => {
    const A = cenario(); criaMeta(A, {}); const t = await abrirAud(A, GESTOR); await t.click('[data-aj-n]'); t.set('#aj-tipo', 'Pessoa');
    ok(Array.from(t.$('#aj-meta').options).every((o) => o.value !== '*'), 'meta com *'); ok(Array.from(t.$('#aj-email').options).every((o) => o.value !== '*'), 'email com *');
    ok(t.$('#aj-qtd'), 'sem #aj-qtd'); const md = t.$('#aj-modo'); ok(md, 'sem #aj-modo'); eq(md.options[0].value, ''); ok(/Igual à meta/.test(md.options[0].textContent)); ok(t.$$('#aj-procs input[type=checkbox]').length >= 6);
    eq(t.$$('#aj-dias input[type=checkbox]').map((c) => c.value), ['1', '2', '3', '4', '5', '6', '7']);
  });
  await TA('ajuste: Novo ajuste (Dispensa de todos, hoje) chama salvarAjusteMeta, grava no servidor e aparece na lista', async () => {
    const A = cenario(); criaMeta(A, {}); const t = await abrirAud(A, GESTOR); await t.click('[data-aj-n]'); t.set('#aj-tipo', 'Dispensa'); t.set('#aj-email', '*'); t.set('#aj-de', A.dia(0)); t.set('#aj-ate', A.dia(0)); t.set('#aj-motivo', 'Folga coletiva');
    await t.click('#aj-ok'); const ch = chamadasDe(t, 'salvarAjusteMeta'); eq(ch.length, 1); const o = ch[0][1][0];
    eq([o.tipo, o.idMeta, o.email, o.de, o.ate, o.motivo], ['Dispensa', '*', '*', A.dia(0), A.dia(0), 'Folga coletiva']); ok('id' in o, 'o objeto deveria ter id');
    const l = ajustesNaPlanilha(A); eq(l.length, 1); ok(!modalAberto(t), 'o modal deveria fechar'); eq(t.$$('[data-aj]').length, 1); ok(/Folga coletiva/.test(t.$('[data-aj]').textContent)); eq(t.erros, []);
  });
  await TA('ajuste: Exceção por pessoa envia qtd, modo, processos e dias e grava Tipo Pessoa', async () => {
    const A = cenario(); const idm = criaMeta(A, {}); const t = await abrirAud(A, GESTOR); await t.click('[data-aj-n]'); t.set('#aj-tipo', 'Pessoa'); t.set('#aj-meta', idm); t.set('#aj-email', 'aud1@x.com'); t.set('#aj-qtd', '3'); t.set('#aj-modo', 'Livre');
    t.$$('#aj-procs input').forEach((c) => { c.checked = c.value === REC; t.ev(c, 'change'); }); t.$$('#aj-dias input').forEach((c) => { c.checked = ['1', '2'].indexOf(c.value) >= 0; t.ev(c, 'change'); });
    await t.click('#aj-ok'); const o = chamadasDe(t, 'salvarAjusteMeta')[0][1][0]; eq([o.tipo, o.idMeta, o.email, Number(o.qtd), o.modo, o.processos, o.dias], ['Pessoa', idm, 'aud1@x.com', 3, 'Livre', [REC], [1, 2]]);
    const l = ajustesNaPlanilha(A); eq(l.length, 1); eq(String(l[0][2]), 'Pessoa'); ok(t.$$('[data-aj]').length === 1);
  });
  await TA('ajuste: erro por campo em data-ae (Dispensa sem datas) e o modal continua aberto', async () => {
    const A = cenario(); criaMeta(A, {}); const t = await abrirAud(A, GESTOR); await t.click('[data-aj-n]'); t.set('#aj-tipo', 'Dispensa'); await t.click('#aj-ok');
    ok(modalAberto(t), 'o modal deveria continuar aberto'); const e = t.$('#modal [data-ae="de"]'); ok(e, 'sem [data-ae="de"]'); ok(e.textContent.length > 0, 'faltou o erro de De'); eq(ajustesNaPlanilha(A).length, 0);
  });
  await TA('ajuste: Excluir abre confirmação, chama excluirAjusteMeta com o id e remove da planilha e da lista', async () => {
    const A = cenario(); criaMeta(A, {}); const id = criaAjuste(A, {}); const t = await abrirAud(A, GESTOR); await t.click('[data-aj-x="' + id + '"]'); ok(modalAberto(t), 'sem confirmação'); eq(chamadasDe(t, 'excluirAjusteMeta').length, 0, 'não deveria excluir antes de confirmar');
    await t.click('#modal button.pri'); const ch = chamadasDe(t, 'excluirAjusteMeta'); eq(ch.length, 1); eq(ch[0][1][0], id); eq(ajustesNaPlanilha(A).length, 0); eq(t.$$('[data-aj]').length, 0); ok(t.$('#metasBox').textContent.indexOf('Nenhum ajuste ou dispensa.') >= 0);
  });

  // ================= Minhas metas =================
  const minhas = async (A, email, opts) => { const t = await abrir(A, email || 'aud1@x.com', opts); await t.nav('minhas'); await t.idle(); return t; };
  await TA('minhas: meta Diária mostra título com a quantidade e "Diária", pill "Pendente" e "Hoje: 1 de 2"', async () => {
    const A = cenario(); criaMeta(A, { qtd: 2, freq: 'Diario', modo: 'Livre' }); aud(A, REC); const t = await minhas(A); const c = t.$('#v-minhas .card'); ok(c, 'sem cartão'); const x = c.textContent;
    ok(/2/.test(c.querySelector('b').textContent) && /Diária/.test(x), x); ok(pillTxt(c).indexOf('Pendente') >= 0, pillTxt(c).join('|')); ok(x.indexOf('Hoje: 1 de 2') >= 0, x);
  });
  await TA('minhas: meta cumprida hoje mostra a pill "Cumprida"', async () => {
    const A = cenario(); criaMeta(A, { qtd: 1 }); aud(A, REC); const t = await minhas(A); ok(pillTxt(t.$('#v-minhas')).indexOf('Cumprida') >= 0, pillTxt(t.$('#v-minhas')).join('|')); ok(t.$('#v-minhas .pill.positivo') || t.$('#v-minhas .pill.atingida'), 'classe da pill');
  });
  await TA('minhas: meta Semanal mostra "Esta semana: 1 de 2"', async () => {
    const A = cenario(); criaMeta(A, { qtd: 2, freq: 'Semanal', modo: 'Livre' }); aud(A, REC); const t = await minhas(A); ok(/Semanal/.test(t.$('#v-minhas').textContent)); ok(t.$('#v-minhas').textContent.indexOf('Esta semana: 1 de 2') >= 0, t.$('#v-minhas').textContent);
  });
  await TA('minhas: meta Todos no dia mostra "Faltam: Expedição" depois de auditar só Recebimento', async () => {
    const A = cenario(); criaMeta(A, { modo: 'Todos', processos: [REC, EXP] }); aud(A, REC); const t = await minhas(A); ok(t.$('#v-minhas').textContent.indexOf('Faltam: Expedição') >= 0, t.$('#v-minhas').textContent);
  });
  await TA('minhas: sem nada faltando não aparece a linha "Faltam:" nem "Repetidas"', async () => {
    const A = cenario(); criaMeta(A, { modo: 'Livre' }); aud(A, REC); const t = await minhas(A); const x = t.$('#v-minhas').textContent; ok(x.indexOf('Faltam:') < 0 && x.indexOf('Repetidas') < 0, x);
  });
  await TA('minhas: Rodízio com processo repetido mostra "Repetidas (não contam): Recebimento"', async () => {
    const A = cenario(); criaMeta(A, { modo: 'Rodizio', processos: [REC, IND] }); aud(A, REC); aud(A, REC, { doca: '01', colaboradores: ['Bruno Lima'] }); const t = await minhas(A);
    ok(t.$('#v-minhas').textContent.indexOf('Repetidas (não contam): Recebimento') >= 0, t.$('#v-minhas').textContent);
  });
  await TA('minhas: [data-ult7] tem 7 marcas, a última de hoje, cada uma com title (status traduzido) e classe do status', async () => {
    const A = cenario(); criaMeta(A, { ini: A.dia(-10), freq: 'Diario', modo: 'Livre' }); aud(A, REC); const t = await minhas(A); const f = t.$('[data-ult7]'); ok(f, 'sem [data-ult7]'); const m = Array.from(f.children); eq(m.length, 7);
    m.forEach((x) => ok(x.getAttribute('title') && x.getAttribute('title').length > 3, 'sem title')); ok(/Não cumprida/.test(m[0].getAttribute('title')), m[0].getAttribute('title')); ok(m[0].classList.contains('negativo'), m[0].className);
    ok(/Cumprida/.test(m[6].getAttribute('title')) && !/Não cumprida/.test(m[6].getAttribute('title')), m[6].getAttribute('title')); ok(m[6].classList.contains('positivo'), m[6].className);
  });
  await TA('minhas: meta de Período antiga segue no formato antigo (pill do status, sem Hoje: nem data-ult7)', async () => {
    const A = cenario(); criaMeta(A, { freq: '', modo: '', dias: [], ini: A.dia(-3), fim: A.dia(10), qtd: 5 }); const t = await minhas(A); const x = t.$('#v-minhas').textContent;
    ok(x.indexOf('5 auditoria') >= 0, x); ok(x.indexOf('Hoje:') < 0 && !t.$('[data-ult7]'), x); ok(t.$('#v-minhas .pill'));
  });

  // ================= formulário =================
  await TA('formulário: #avRot existe com role=status e aria-live=polite, vazio quando não há meta de rotina', async () => {
    const A = cenario(); const t = await abrirForm(A); const e = t.$('#v-form #avRot'); ok(e, 'sem #avRot'); eq(e.getAttribute('role'), 'status'); eq(e.getAttribute('aria-live'), 'polite'); eq(e.textContent.trim(), ''); eq(t.erros, []);
  });
  await TA('formulário: Rodízio com o processo já coberto mostra o aviso de repetida', async () => {
    const A = cenario(); criaMeta(A, { modo: 'Rodizio', processos: [REC, IND] }); aud(A, REC); const t = await abrirForm(A); await trocaProcesso(t, REC);
    eq(t.$('#avRot').textContent.trim(), PT_REPETIDA);
  });
  await TA('formulário: o aviso de repetida some ao trocar para um processo ainda não coberto', async () => {
    const A = cenario(); criaMeta(A, { modo: 'Rodizio', processos: [REC, IND] }); aud(A, REC); const t = await abrirForm(A); await trocaProcesso(t, REC); ok(t.$('#avRot').textContent.trim().length > 0); await trocaProcesso(t, IND); eq(t.$('#avRot').textContent.trim(), '');
  });
  await TA('formulário: meta Todos no dia com processos pendentes mostra "Para a meta de hoje ainda faltam: Expedição"', async () => {
    const A = cenario(); criaMeta(A, { modo: 'Todos', processos: [REC, EXP] }); aud(A, REC); const t = await abrirForm(A); await trocaProcesso(t, REC);
    ok(t.$('#avRot').textContent.indexOf('Para a meta de hoje ainda faltam: Expedição') >= 0, t.$('#avRot').textContent);
  });
  await TA('formulário: chama avisoRotina com o processo, uma vez por processo aberto (editar outros campos não repete)', async () => {
    const A = cenario(); const t = await abrirForm(A); await trocaProcesso(t, REC); t.set('#v-form [data-f="doca"]', '36'); await t.idle();
    const rec = chamadasDe(t, 'avisoRotina').filter((c) => c[1][0] === REC); eq(rec.length, 1, JSON.stringify(t.chamadas.map((c) => c[0] + ':' + c[1][0])));
    await trocaProcesso(t, IND); eq(chamadasDe(t, 'avisoRotina').filter((c) => c[1][0] === IND).length, 1); eq(chamadasDe(t, 'avisoRotina').filter((c) => c[1][0] === REC).length, 1);
  });
  await TA('formulário: falha do avisoRotina deixa #avRot vazio e não mostra toast', async () => {
    const A = cenario(); criaMeta(A, { modo: 'Rodizio', processos: [REC, IND] }); aud(A, REC); const orig = A.call;
    A.call = function (n) { if (n === 'avisoRotina') throw new Error('falha simulada'); return orig.apply(this, arguments); };
    try { const t = await abrirForm(A); await trocaProcesso(t, REC); eq(t.$('#avRot').textContent.trim(), ''); eq(t.toast(), ''); ok(chamadasDe(t, 'avisoRotina').length >= 1); } finally { A.call = orig; }
  });

  // ================= i18n =================
  await TA('i18n EN: modal da meta (frequência Daily/Weekly) sem os rótulos em português', async () => {
    const A = cenario(); const t = await abrirAud(A, 'ana@x.com', { lang: 'en' }); await novaMeta(t); const o = Array.from(t.$('#mt-freq').options).map((x) => x.textContent.trim());
    ok(o.indexOf('Daily') >= 0 && o.indexOf('Weekly') >= 0, o.join('|')); ok(o.indexOf('Diária') < 0 && o.indexOf('Período (início e fim)') < 0, o.join('|'));
    ok(!/Todos no dia/.test(t.$('#mt-modo').textContent) && !/Dias da semana/.test(t.$('#modal').textContent), 'sobrou português no modal');
  });
  await TA('i18n ES: modal da meta (frecuencia Diaria/Semanal) sem os rótulos em português', async () => {
    const A = cenario(); const t = await abrirAud(A, 'ana@x.com', { lang: 'es' }); await novaMeta(t); const o = Array.from(t.$('#mt-freq').options).map((x) => x.textContent.trim());
    ok(o.indexOf('Diaria') >= 0 && o.indexOf('Semanal') >= 0, o.join('|')); ok(o.indexOf('Diária') < 0 && o.indexOf('Período (início e fim)') < 0, o.join('|'));
    ok(!/Todos no dia/.test(t.$('#mt-modo').textContent), 'sobrou português no modo');
  });
  await TA('i18n EN/ES: caixa de metas e ajustes sem os textos em português (título, vazio, Novo ajuste)', async () => {
    for (const lang of ['en', 'es']) {
      const A = cenario(); criaMeta(A, {}); const t = await abrirAud(A, GESTOR, { lang }); const b = t.$('#metasBox').textContent;
      ok(b.indexOf('Ajustes e dispensas') < 0 && b.indexOf('Nenhum ajuste ou dispensa.') < 0, lang + ': ' + b.slice(0, 300)); ok(!/Novo ajuste/.test(t.$('[data-aj-n]').textContent), lang + ' botão'); ok(b.indexOf('Pendente') < 0, lang + ' pill');
    }
  });
  await TA('i18n EN: pill "Pending" na caixa de metas e na tela Minhas metas ("Today: 1 of 2")', async () => {
    const A = cenario(); criaMeta(A, { qtd: 2 }); aud(A, REC); const t = await abrirAud(A, 'ana@x.com', { lang: 'en' }); ok(pillTxt(linhaDoAlvo(t, 'Audi Um')).indexOf('Pending') >= 0, pillTxt(linhaDoAlvo(t, 'Audi Um')).join('|'));
    const m = await minhas(A, 'aud1@x.com', { lang: 'en' }); const x = m.$('#v-minhas').textContent; ok(x.indexOf('Today: 1 of 2') >= 0, x); ok(x.indexOf('Hoje:') < 0 && x.indexOf('Pendente') < 0, x);
  });
  await TA('i18n ES: tela Minhas metas ("Hoy: 1 de 2", pill "Pendiente")', async () => {
    const A = cenario(); criaMeta(A, { qtd: 2 }); aud(A, REC); const m = await minhas(A, 'aud1@x.com', { lang: 'es' }); const x = m.$('#v-minhas').textContent; ok(x.indexOf('Hoy: 1 de 2') >= 0, x); ok(pillTxt(m.$('#v-minhas')).indexOf('Pendiente') >= 0, pillTxt(m.$('#v-minhas')).join('|')); ok(x.indexOf('Hoje:') < 0, x);
  });
  await TA('i18n EN/ES: aviso do formulário traduzido (nenhum resto do texto em português)', async () => {
    for (const lang of ['en', 'es']) {
      const A = cenario(); criaMeta(A, { modo: 'Rodizio', processos: [REC, IND] }); aud(A, REC); const t = await abrirForm(A, 'aud1@x.com', { lang }); await trocaProcesso(t, REC); const x = t.$('#avRot').textContent.trim();
      // em espanhol "meta" e "auditoría" são as palavras certas; o teste procura restos do português
      ok(x.length > 20 && x !== PT_REPETIDA && !(lang === 'en' ? /rodízio|auditoria|meta/i : /rodízio|auditoria|não|será gravada/i).test(x), lang + ': ' + x);
    }
  });

  console.log('Cliente v11 bloco F (meta de rotina): ' + R.ok + ' passaram, ' + R.f.length + ' falharam (total ' + (R.ok + R.f.length) + ')');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
