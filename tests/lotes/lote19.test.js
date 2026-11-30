/* Lote 19 (v11, bloco H / R9): e-mail detalhado do relatório.
   Fase RED: descreve o comportamento novo; deve falhar até a implementação em src/EmailDetalhe.gs (MAIL_DET, secoesDetalhe_, bytesUtf8_),
   a leitura única de cronologia (cronologiaItens_) em src/Relatorios.gs, o cache por lote (HIST_LOTE_) e as chamadas em src/EmailRelatorio.gs.
   Contrato de marcação assumido (a especificação não fixa o HTML):
   - cada auditor vira um bloco: <div>NOME</div><div>QUANTIDADE: n · MEDIA: x%</div><table>cabeçalho + uma linha por auditoria</table>;
   - a seção de meta começa no título MAIL_DET[idioma].secMeta e termina no fim do seu bloco (próximo título de seção ou rodapé);
   - os textos vêm de MAIL_DET (pt, en, es), com as mesmas chaves nos três idiomas. */
const { teste, eq, resumo } = require('./harness');
const { novo, cenario } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const naoVazia = (r) => r.some((x) => x !== '' && x !== undefined);
const escH = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const KB95 = 95 * 1024;

// ---------- montagem ----------
const PERFIS = [
  ['Gestor TT', ['ver_nomes', 'ver_cronologia'], ['geral', 'auditores'], {}],
  ['Gestor TF', ['ver_nomes'], ['geral', 'auditores'], {}],
  ['Gestor FT', ['ver_cronologia'], ['geral', 'auditores'], {}],
  ['Gestor FF', [], ['geral', 'auditores'], {}],
  ['Gestor G', ['ver_nomes'], ['geral'], {}],
  ['Lider de Time', ['ver_nomes'], ['matriz', 'geral', 'colab', 'auditorias'], { modo: 'time' }]
];
const USUARIOS = [['tt@x.com', 'Tee Tee', 'Gestor TT'], ['tf@x.com', 'Tee Efe', 'Gestor TF'], ['ft@x.com', 'Efe Tee', 'Gestor FT'], ['ff@x.com', 'Efe Efe', 'Gestor FF'],
  ['g@x.com', 'Gee Gee', 'Gestor G'], ['lid@x.com', 'Carlos Lider', 'Lider de Time'], ['lid2@x.com', 'Dora Lider', 'Lider de Time']];
/** Perfis e usuários de teste sobre o cenário padrão (6 auditorias: 3 de Audi Um e 3 de Audi Dois, de hoje a 3 dias atrás). */
function base() {
  const A = cenario();
  A.as('owner@x.com');
  PERFIS.forEach(([nome, perms, telas, esc]) => {
    const r = A.call('salvarPerfil', { nome, desc: 't', perms, telas, escopo: Object.assign({ modo: 'todos', processos: [], turnos: [] }, esc) }, true);
    eq(r.ok, true, 'perfil ' + nome + ': ' + JSON.stringify(r));
  });
  USUARIOS.forEach(([e, n, p]) => A.ctx.anexar_('Cad_Usuarios', [e, n, p, 'Sim']));
  A.run('limparCache_()');
  return A;
}
const destino = (A, email, freq, idioma) => { A.as('owner@x.com'); const r = A.call('salvarEmailRel', { email, freq: freq || 'Semanal', idioma: idioma || 'pt', ativo: true }); eq(r.ok !== false, true, JSON.stringify(r)); };
/** "Enviar agora" para um e-mail (ou todos); devolve os e-mails enviados por destinatário. */
function enviar(A, email) {
  A.as('owner@x.com'); A.run('limparCache_()'); A.emails.length = 0;
  const r = A.call('enviarRelatorioAgora', email || '');
  eq(r.ok, true, JSON.stringify(r)); A.ultimo = r;
  const por = {}; A.emails.forEach((m) => { por[m.to] = m; });
  return por;
}
const um = (A, email, freq, idioma) => { destino(A, email, freq, idioma); const m = enviar(A, email)[email]; ok(!!m, 'e-mail não enviado para ' + email); return m; };
const MD = (A) => A.J(A.run('typeof MAIL_DET === "undefined" ? null : MAIL_DET'));

// ---------- leitura do HTML ----------
/** Blocos por auditor: { nome, n, media, linhas, tabela }. */
function blocos(html) {
  const re = /<div[^>]*>([^<]*)<\/div><div[^>]*>[^<]*?: (\d+) · [^<]*?: ([\d.]+)%<\/div>(?:<div[^>]*>)?(<table[\s\S]*?<\/table>)/g, out = [];
  let x;
  while ((x = re.exec(html))) out.push({ nome: x[1], n: Number(x[2]), media: Number(x[3]), linhas: (x[4].match(/<tr/g) || []).length - 1, tabela: x[4] });
  return out;
}
const bloco = (html, nome) => blocos(html).find((b) => b.nome === escH(nome));
const totalLinhas = (html) => blocos(html).reduce((s, b) => s + b.linhas, 0);
/** Trecho da seção de meta: do título até o próximo título de seção, o botão ou o rodapé. */
function secaoMeta(html, titulo) {
  const i = html.indexOf(titulo); if (i < 0) return '';
  const resto = html.slice(i + titulo.length), fim = resto.search(/<\/(table|p)><\/td><\/tr>/);
  return resto.slice(0, fim < 0 ? resto.length : fim);
}
/** O que o próprio destinatário vê no aplicativo (mesmo portão de dados). */
function noApp(A, email) {
  A.as(email); A.run('limparCache_()');
  const r = A.call('relatorio', 'auditorias', { de: A.dia(-6), ate: A.dia(0) }, { pagina: 1 });
  return r;
}

// ---------- apoio a dados ----------
const hojeDig = (A) => A.hojeStr.replace(/-/g, '');
const linhaDe = (A, id) => A.hist().d.find((l, i) => i > 0 && String(l[0]) === id);
function comHorarios(A, id, ini, fim) {
  const l = linhaDe(A, id), det = JSON.parse(l[11]);
  det[0].t = ini; det[det.length - 1].t = fim; l[11] = JSON.stringify(det); A.run('limparCache_()');
}
let seq = 0;
/** Copia a linha de uma auditoria para o histórico com campos trocados (ID novo, de hoje). */
function copia(A, idModelo, o) {
  const m = linhaDe(A, idModelo).slice(), id = 'AUD-' + hojeDig(A) + '120000-' + String(++seq).padStart(5, '0');
  m[0] = id; m[1] = new Date(A.hojeStr + 'T12:00:00Z');
  Object.entries(o || {}).forEach(([k, v]) => { m[Number(k)] = v; });
  A.hist().d.push(m); A.run('limparCache_()');
  return id;
}
const META = (A, o) => Object.assign({ tipo: 'Perfil', alvo: 'Auditor', qtd: 1, processos: [], ini: A.dia(-10), fim: '', freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5, 6, 7], desc: '' }, o || {});
function criaMeta(A, o, quem) {
  const ant = A.email; A.as(quem || 'ana@x.com');
  try { const r = A.call('salvarMeta', META(A, o)); eq(r.ok, true, 'salvarMeta recusou: ' + JSON.stringify(r)); } finally { A.as(ant); }
  const l = A.sheets.Metas.d.filter(naoVazia); return String(l[l.length - 1][0]);
}
function doisHubs() {
  const A = base();
  A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
  A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  [['sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2'], ['aud3@x.com', 'Audi Tres', 'Auditor', 'H2'], ['an2@x.com', 'Ana Dois', 'Analista', 'H2']].forEach((u) => A.ctx.anexar_('Cad_Usuarios', [u[0], u[1], u[2], 'Sim', u[3]]));
  A.run('limparCache_()');
  return A;
}

console.log('H1: seção por auditor, sem limite de linhas');
teste('MAIL_DET existe em pt, en e es com exatamente as mesmas chaves e todos os textos preenchidos', () => {
  const A = novo(); const m = MD(A);
  ok(m && m.pt && m.en && m.es, 'MAIL_DET ausente');
  const k = Object.keys(m.pt).sort();
  eq(Object.keys(m.en).sort(), k); eq(Object.keys(m.es).sort(), k);
  ok(k.length >= 20, 'poucas chaves: ' + k.length);
  ['pt', 'en', 'es'].forEach((i) => k.forEach((c) => ok(typeof m[i][c] === 'string' && m[i][c].trim() !== '', i + '.' + c + ' vazio')));
  ['secAud', 'secMeta', 'metaTodos', 'avisoGrande'].forEach((c) => ok(m.pt[c] !== m.en[c] && m.en[c] !== m.es[c] && m.pt[c] !== m.es[c], c + ' igual em dois idiomas'));
  ['pt', 'en', 'es'].forEach((i) => ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(JSON.stringify(m[i])), 'emoji em ' + i));
});
teste('Site Leader semanal: um bloco por auditor com quantidade e média iguais ao que ele vê no aplicativo', () => {
  const A = base(); const m = MD(A).pt; const msg = um(A, 'sl@x.com', 'Semanal', 'pt');
  ok(msg.htmlBody.indexOf(m.secAud) > -1, 'título da seção ausente');
  const app = noApp(A, 'sl@x.com'), bs = blocos(msg.htmlBody);
  eq(bs.map((b) => b.nome).sort(), ['Audi Dois', 'Audi Um']);
  ['Audi Um', 'Audi Dois'].forEach((n) => {
    const doApp = app.linhas.filter((l) => l.resp === n), b = bs.find((x) => x.nome === n);
    eq([b.n, b.linhas], [doApp.length, doApp.length]);
    eq(b.media, Math.round(doApp.reduce((s, l) => s + l.pct, 0) / doApp.length * 10) / 10);
  });
  eq(totalLinhas(msg.htmlBody), app.total);
});
teste('cada linha traz data, processo, doca ou cluster, nota, status, itens não conformes e crítico', () => {
  const A = base(); const m = MD(A).pt; const msg = um(A, 'sl@x.com', 'Semanal', 'pt'); const b = bloco(msg.htmlBody, 'Audi Um');
  [m.cData, m.cProc, m.cUn, m.cNota, m.cStatus, m.cNC, m.cCrit].forEach((c) => ok(b.tabela.indexOf(escH(c)) > -1, 'coluna ausente: ' + c));
  ok(b.tabela.indexOf(A.hojeStr) > -1, 'data de hoje'); ok(b.tabela.indexOf('Recebimento') > -1 && b.tabela.indexOf('36') > -1, 'processo e doca da auditoria de hoje');
  ok(b.tabela.indexOf('100.0%') > -1, 'nota formatada'); ok(b.tabela.indexOf(m.stConf) > -1, 'status traduzido');
});
teste('itens não conformes e crítico aparecem na linha da auditoria reprovada', () => {
  const A = base(); const m = MD(A).pt;
  const r = A.audit('aud2@x.com', 'Separação', { conf: 0, nc: 10, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } }); ok(r.ok, JSON.stringify(r));
  const msg = um(A, 'sl@x.com', 'Semanal', 'pt'); const b = bloco(msg.htmlBody, 'Audi Dois');
  ok(b.tabela.indexOf('Sub1') > -1 && b.tabela.indexOf('Sub2') > -1, 'subprocessos reprovados'); ok(b.tabela.indexOf(escH(m.sim)) > -1, 'crítico = sim');
});
teste('sem limite de linhas: 300 auditorias a mais entram todas, e a contagem bate com o aplicativo', () => {
  const A = base(); const id = A.ids.a1; for (let i = 0; i < 300; i++) copia(A, id, {});
  const msg = um(A, 'sl@x.com', 'Semanal', 'pt'); const app = noApp(A, 'sl@x.com');
  eq(bloco(msg.htmlBody, 'Audi Um').linhas, 303); eq(totalLinhas(msg.htmlBody), 306);
  ok(app.total >= 306, 'o aplicativo também vê todas');
});

console.log('H2: ver_nomes e ver_cronologia');
const H0 = (A) => A.hojeStr;
teste('ver_nomes ligado: coluna Colaborador e nomes (Ana Souza); desligado: nenhum nome de colaborador em lugar nenhum', () => {
  const A = base(); const m = MD(A).pt;
  const com = um(A, 'tf@x.com', 'Semanal', 'pt'), sem = um(A, 'ff@x.com', 'Semanal', 'pt');
  ok(bloco(com.htmlBody, 'Audi Um').tabela.indexOf(escH(m.cColab)) > -1, 'coluna Colaborador'); ok(bloco(com.htmlBody, 'Audi Um').tabela.indexOf('Ana Souza') > -1, 'nome do colaborador');
  const b = bloco(sem.htmlBody, 'Audi Um'); ok(b.tabela.indexOf(escH(m.cColab)) < 0, 'coluna Colaborador não pode existir');
  ['Ana Souza', 'Bruno Lima', 'Carla Dias', 'Davi Reis'].forEach((n) => ok((sem.htmlBody + sem.body).indexOf(n) < 0, 'vazou ' + n));
});
teste('ver_cronologia ligado: início, fim e duração lidos dos horários do item; desligado: nada disso nem os horários', () => {
  const A = base(); const m = MD(A).pt; const ini = H0(A) + ' 09:00:00', fim = H0(A) + ' 09:10:30'; comHorarios(A, A.ids.a1, ini, fim);
  const com = um(A, 'ft@x.com', 'Semanal', 'pt'), sem = um(A, 'ff@x.com', 'Semanal', 'pt');
  const t = bloco(com.htmlBody, 'Audi Um').tabela;
  [m.cIni, m.cFim, m.cDur].forEach((c) => ok(t.indexOf(escH(c)) > -1, 'coluna ' + c)); ok(t.indexOf('09:00:00') > -1 && t.indexOf('09:10:30') > -1 && t.indexOf('10min 30s') > -1, 'horários e duração: ' + t.slice(0, 600));
  const s = bloco(sem.htmlBody, 'Audi Um').tabela;
  [m.cIni, m.cFim, m.cDur].forEach((c) => ok(s.indexOf(escH(c)) < 0, 'coluna ' + c + ' não pode existir')); ok(s.indexOf('09:00:00') < 0 && s.indexOf('10min 30s') < 0 && (sem.htmlBody + sem.body).indexOf('09:10:30') < 0, 'horário vazou');
});
teste('auditoria sem horários registrados mostra traço nas colunas de cronologia (e a duração com um só horário também)', () => {
  const A = base(); const l = linhaDe(A, A.ids.a1), det = JSON.parse(l[11]); det[0].t = H0(A) + ' 09:00:00'; l[11] = JSON.stringify(det); A.run('limparCache_()');
  const t = bloco(um(A, 'tt@x.com', 'Semanal', 'pt').htmlBody, 'Audi Um').tabela;
  ok(t.indexOf('09:00:00') > -1 && /<td[^>]*>-<\/td>/.test(t), 'traço esperado');
});
teste('a duração usa a mesma função de leitura da tela de cronologia (cronologiaItens_)', () => {
  const A = novo(); const r = A.J(A.ctx.cronologiaItens_([{ t: '2026-01-01 10:00:00' }, { t: '2026-01-01 10:07:30' }, { t: '' }, {}]));
  eq(r, { ini: '2026-01-01 10:00:00', fim: '2026-01-01 10:07:30', duracaoSeg: 450 });
  eq(A.J(A.ctx.cronologiaItens_([{ t: '2026-01-01 10:00:00' }])).duracaoSeg, null); eq(A.J(A.ctx.cronologiaItens_([])), { ini: '', fim: '', duracaoSeg: null });
  eq(A.J(A.ctx.cronologiaItens_([{ t: 'lixo' }, { t: '2026-01-01 10:00:00' }, { t: '2026-01-01 11:05:00' }])).duracaoSeg, 3900);
});

console.log('H3: isolamento por Hub e por escopo');
teste('líder de escopo time: o e-mail tem exatamente as auditorias que ele vê no aplicativo e nada do time da Dora', () => {
  const A = base(); const msg = um(A, 'lid@x.com', 'Semanal', 'pt'); const app = noApp(A, 'lid@x.com');
  eq(totalLinhas(msg.htmlBody), app.total); ok(app.total > 0 && app.total < 6, 'o líder deve ver parte: ' + app.total);
  const un = (s) => s.sort().join('|');
  eq(un(blocos(msg.htmlBody).map((b) => b.nome)), un([...new Set(app.linhas.map((l) => l.resp))]));
  ['Carla Dias', 'Davi Reis'].forEach((n) => ok((msg.htmlBody + msg.body).indexOf(n) < 0, 'vazou ' + n));
});
teste('líder sem a tela de metas não recebe a seção "quem não cumpriu"; quem tem a tela recebe', () => {
  const A = base(); criaMeta(A, {}); const m = MD(A).pt;
  ok(um(A, 'lid@x.com', 'Semanal', 'pt').htmlBody.indexOf(m.secMeta) < 0, 'líder sem tela auditores');
  ok(um(A, 'tf@x.com', 'Semanal', 'pt').htmlBody.indexOf(m.secMeta) > -1, 'gestor com tela auditores');
});
teste('dois Hubs: cada Site Leader recebe só o próprio Hub (auditorias e metas)', () => {
  const A = doisHubs(); const m = MD(A).pt;
  copia(A, A.ids.a1, { 3: '07', 4: 'Colab H2', 7: 'Audi Tres', 12: 'aud3@x.com', 15: 'H2' }); criaMeta(A, {}, 'sl2@x.com');
  A.as('owner@x.com'); destino(A, 'sl@x.com'); destino(A, 'sl2@x.com');
  const por = enviar(A, '');
  const h1 = por['sl@x.com'].htmlBody, h2 = por['sl2@x.com'].htmlBody;
  eq(blocos(h1).map((b) => b.nome).sort(), ['Audi Dois', 'Audi Um']); eq(blocos(h2).map((b) => b.nome), ['Audi Tres']);
  ok(h1.indexOf('Audi Tres') < 0 && h1.indexOf('Sandra Dois') < 0, 'Hub 1 vê o Hub 2');
  ok(h2.indexOf('Audi Um') < 0 && h2.indexOf('Audi Dois') < 0 && h2.indexOf('Ana Souza') < 0, 'Hub 2 vê o Hub 1');
  const meta2 = secaoMeta(h2, m.secMeta); ok(meta2.indexOf('Audi Tres') > -1 || meta2.indexOf(m.metaTodos) > -1, 'seção de meta do Hub 2'); ok(meta2.indexOf('Audi Um') < 0, 'meta do Hub 1 no Hub 2');
  ok(h1.indexOf(m.secMeta) < 0 || secaoMeta(h1, m.secMeta).indexOf('Audi Tres') < 0, 'meta do Hub 2 no Hub 1');
});
teste('o mesmo lote com destinatários de escopos diferentes não contamina: o e-mail de cada um não depende da ordem', () => {
  const A = base();
  ['sl@x.com', 'lid@x.com', 'lid2@x.com', 'ff@x.com'].forEach((e) => destino(A, e));
  const dir = enviar(A, '');
  A.as('owner@x.com'); ['sl@x.com', 'lid@x.com', 'lid2@x.com', 'ff@x.com'].forEach((e) => A.call('excluirEmailRel', e));
  ['ff@x.com', 'lid2@x.com', 'lid@x.com', 'sl@x.com'].forEach((e) => destino(A, e));
  const inv = enviar(A, '');
  Object.keys(dir).forEach((e) => { eq(inv[e].htmlBody, dir[e].htmlBody, 'html de ' + e); eq(inv[e].body, dir[e].body, 'texto de ' + e); });
  eq(totalLinhas(dir['lid@x.com'].htmlBody) + totalLinhas(dir['lid2@x.com'].htmlBody) <= totalLinhas(dir['sl@x.com'].htmlBody), true);
  ok(dir['lid@x.com'].htmlBody.indexOf('Ana Souza') > -1 && dir['lid2@x.com'].htmlBody.indexOf('Ana Souza') < 0, 'cada líder só o próprio time');
  ok(totalLinhas(dir['lid@x.com'].htmlBody) < totalLinhas(dir['sl@x.com'].htmlBody), 'o líder vê menos que o Site Leader');
});
teste('auditorias_ trabalha sobre cópias: com o cache do lote ligado, o recorte de um destinatário não altera o que o próximo recebe', () => {
  const A = base(); A.run('HIST_LOTE_ = {}');
  const lista = (e) => A.J(A.run("auditorias_(acessoDe_('" + e + "'), filtros_({ de: '" + A.dia(-6) + "', ate: '" + A.dia(0) + "' }), true).map(function (r) { return [r.id, r.colab, r.lider, r.colabs.length]; })"));
  const sl1 = lista('sl@x.com'), lid = lista('lid@x.com'), sl2 = lista('sl@x.com'), lid2 = lista('lid@x.com');
  eq(sl2, sl1); eq(lid2, lid); ok(sl1.length > lid.length, 'recorte do líder menor');
  A.run('HIST_LOTE_ = null');
});

console.log('H4: três idiomas');
teste('o mesmo Site Leader em pt, en e es: títulos, cabeçalhos e rótulos no idioma do destinatário', () => {
  const A = base(); const m = MD(A);
  ['pt', 'en', 'es'].forEach((i) => {
    const msg = um(A, 'tt@x.com', 'Semanal', i), h = msg.htmlBody;
    [m[i].secAud, m[i].cData, m[i].cProc, m[i].cNC, m[i].cCrit, m[i].cColab, m[i].cIni, m[i].cDur].forEach((c) => ok(h.indexOf(escH(c)) > -1, i + ': ' + c));
    ['pt', 'en', 'es'].filter((o) => o !== i).forEach((o) => ok(h.indexOf(escH(m[o].secAud)) < 0 && h.indexOf(escH(m[o].cNC)) < 0, i + ' contém texto de ' + o));
    eq(blocos(h).length, 2);
  });
});
teste('doca em processo por time usa o texto de "Time" do idioma', () => {
  const A = base(); const m = MD(A);
  const en = bloco(um(A, 'tt@x.com', 'Semanal', 'en').htmlBody, 'Audi Um').tabela, es = bloco(um(A, 'tt@x.com', 'Semanal', 'es').htmlBody, 'Audi Um').tabela;
  ok(en.indexOf('Team ') > -1 && es.indexOf('Equipo ') > -1, 'Time traduzido'); ok(en.indexOf('Time ') < 0 || /Time/.test(m.en.unTime) === false, 'sem "Time" em inglês');
});

console.log('H5: escape de HTML');
teste('valores com <script> e & " \' são escapados (auditor, doca, colaborador, itens não conformes, líder) e nada vira tag', () => {
  const A = base(); const ruim = '<script>alert(1)</script>&"\'';
  copia(A, A.ids.a1, { 3: ruim, 4: ruim, 5: ruim, 7: ruim, 12: '', 13: ruim + '|' + '<b>x</b>' });
  const msg = um(A, 'tt@x.com', 'Semanal', 'pt'); const h = msg.htmlBody;
  ok(h.indexOf('<script') < 0 && h.indexOf('<b>x</b>') < 0 && h.indexOf('alert(1)</script>') < 0, 'tag crua no HTML');
  ok(h.indexOf('&lt;script&gt;alert(1)&lt;/script&gt;&amp;&quot;&#39;') > -1, 'texto escapado ausente');
  ok(bloco(h, ruim), 'bloco do auditor com nome escapado');
});

console.log('H6: aviso acima de 95 KB');
teste('HTML pequeno: sem aviso', () => {
  const A = base(); const m = MD(A).pt; const msg = um(A, 'tt@x.com', 'Semanal', 'pt');
  ok(Buffer.byteLength(msg.htmlBody, 'utf8') < KB95); ok(msg.htmlBody.indexOf(m.avisoGrande) < 0);
});
teste('HTML acima de 95 KB: aviso no topo com link do aplicativo e nenhuma linha cortada (pt, en e es)', () => {
  const A = base(); for (let i = 0; i < 260; i++) copia(A, A.ids.a1, {});
  const total = 266;
  ['pt', 'en', 'es'].forEach((i) => {
    const m = MD(A)[i]; const msg = um(A, 'tt@x.com', 'Semanal', i), h = msg.htmlBody;
    ok(Buffer.byteLength(h, 'utf8') > KB95, 'precisa passar de 95 KB: ' + Buffer.byteLength(h, 'utf8'));
    const pos = h.indexOf(escH(m.avisoGrande)); ok(pos > -1, i + ': aviso ausente');
    ok(pos < h.indexOf(escH(m.secAud)), 'o aviso vem antes das seções'); ok(h.slice(pos - 400, pos + 600).indexOf('href="https://script.google.com/') > -1, 'link do aplicativo junto do aviso');
    eq(totalLinhas(h), total); ok(msg.body.indexOf(m.avisoGrande) > -1, 'aviso também no texto');
  });
});

console.log('H7: meta diária, quem não cumpriu');
teste('com faltantes: lista só quem não cumpriu, com feito e meta, e indica o dia', () => {
  const A = base(); criaMeta(A, {}); const m = MD(A).pt;
  const s = secaoMeta(um(A, 'tf@x.com', 'Semanal', 'pt').htmlBody, m.secMeta);
  ok(s.indexOf('Audi Dois') > -1 && s.indexOf('Audi Um') < 0, 'só Audi Dois não cumpriu hoje: ' + s.slice(0, 400)); ok(s.indexOf(A.hojeStr) > -1, 'dia do envio'); ok(s.indexOf(m.metaTodos) < 0, 'não pode dizer que todos cumpriram');
  ok(s.indexOf('0 / 1') > -1, 'feito / meta');
});
teste('sem faltantes: diz que todos cumpriram', () => {
  const A = base(); criaMeta(A, {}); const m = MD(A).pt; const r = A.audit('aud2@x.com', 'Recebimento', { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } }); ok(r.ok, JSON.stringify(r));
  const s = secaoMeta(um(A, 'tf@x.com', 'Semanal', 'pt').htmlBody, m.secMeta);
  ok(s.indexOf(escH(m.metaTodos)) > -1, 'frase ausente: ' + s.slice(0, 300)); ok(s.indexOf('Audi Dois') < 0 && s.indexOf('Audi Um') < 0);
});
teste('sem nenhuma meta diária ativa a seção não aparece (não afirma que todos cumpriram)', () => {
  const A = base(); const m = MD(A).pt;
  ok(um(A, 'tf@x.com', 'Semanal', 'pt').htmlBody.indexOf(m.secMeta) < 0);
  criaMeta(A, { freq: 'Semanal', qtd: 5 }); ok(um(A, 'tf@x.com', 'Semanal', 'pt').htmlBody.indexOf(m.secMeta) < 0, 'meta semanal não é meta diária');
});
teste('diário sem nenhuma auditoria: o e-mail sai mesmo assim, com a frase de vazio e a seção de meta', () => {
  const A = novo(); A.as('owner@x.com');
  A.ctx.anexar_('Cad_Usuarios', ['gt@x.com', 'Gestor Um', 'Site Leader', 'Sim']); A.run('limparCache_()');
  criaMeta(A, {}); const m = MD(A);
  destino(A, 'gt@x.com', 'Diario', 'pt'); const por = enviar(A, 'gt@x.com'); const msg = por['gt@x.com']; ok(!!msg, 'não enviou');
  ok(msg.htmlBody.indexOf('Nenhuma auditoria no seu escopo') > -1); eq(blocos(msg.htmlBody).length, 0); ok(msg.htmlBody.indexOf(escH(m.pt.secAud)) < 0 || msg.htmlBody.indexOf(m.pt.secMeta) > -1);
  const s = secaoMeta(msg.htmlBody, m.pt.secMeta); ok(s.indexOf('Audi Um') > -1 && s.indexOf('Audi Dois') > -1, 'os dois auditores pendentes: ' + s.slice(0, 300));
});
teste('o agendado diário envia todo dia e o semanal só na segunda: a frequência de cada um se mantém', () => {
  const A = base(); destino(A, 'sl@x.com', 'Diario', 'pt'); destino(A, 'tt@x.com', 'Semanal', 'en'); destino(A, 'tf@x.com', 'Mensal', 'es');
  A.sheets.Cad_Relatorio_Email.d.forEach((l, i) => { if (i) l[4] = ''; }); A.run('limparCache_()'); A.emails.length = 0;
  A.as('owner@x.com'); const r = A.call('enviarRelatoriosAgendados');
  const dow = A.run("new Date(hoje_() + 'T00:00:00Z').getUTCDay()"), dia = A.run("new Date(hoje_() + 'T00:00:00Z').getUTCDate()");
  eq(r.enviados, 1 + (dow === 1 ? 1 : 0) + (dia === 1 ? 1 : 0)); ok(A.emails.some((x) => x.to === 'sl@x.com' && blocos(x.htmlBody).length === 1), 'diário: só a auditoria de hoje (Audi Um)');
});

console.log('H8: desempenho e ordem do lote');
teste('o histórico é lido uma vez por Hub e período no lote: três destinatários leem o mesmo que um só', () => {
  const A = base(); const cont = (emails) => {
    A.as('owner@x.com'); A.call('excluirEmailRel', 'sl@x.com'); ['sl@x.com', 'tt@x.com', 'ft@x.com'].forEach((e) => { try { A.call('excluirEmailRel', e); } catch (x) { /* já fora */ } });
    emails.forEach((e) => destino(A, e));
    const h = A.hist(), orig = h.getRange; let n = 0; h.getRange = (...x) => { n++; return orig(...x); };
    try { enviar(A, ''); } finally { h.getRange = orig; }
    return n;
  };
  const n1 = cont(['sl@x.com']), n3 = cont(['sl@x.com', 'tt@x.com', 'ft@x.com']);
  ok(n1 > 0, 'o teste precisa ler o histórico'); eq(n3, n1, 'três destinatários = mesma leitura de um');
});
teste('o cache do lote é zerado a cada lote: uma auditoria nova aparece no lote seguinte', () => {
  const A = base(); destino(A, 'sl@x.com');
  const a = enviar(A, '')['sl@x.com']; const antes = totalLinhas(a.htmlBody);
  const r = A.audit('aud1@x.com', 'Expedição', { conf: 9, nc: 1, f: { doca: '01', colaboradores: ['Ana Souza'] } }); ok(r.ok);
  eq(totalLinhas(enviar(A, '')['sl@x.com'].htmlBody), antes + 1);
  ok(A.run('HIST_LOTE_') === null, 'o cache não pode sobrar depois do lote');
});
teste('lote agendado: destinatários ordenados por Hub (sem alternar entre Hubs)', () => {
  const A = doisHubs();
  copia(A, A.ids.a1, { 3: '07', 4: 'Colab H2', 7: 'Audi Tres', 12: 'aud3@x.com', 15: 'H2' });
  ['sl@x.com', 'sl2@x.com', 'ana@x.com', 'an2@x.com'].forEach((e) => destino(A, e, 'Diario', 'pt'));
  A.sheets.Cad_Relatorio_Email.d.forEach((l, i) => { if (i) l[4] = ''; }); A.run('limparCache_()'); A.emails.length = 0;
  A.as('owner@x.com'); const r = A.call('enviarRelatoriosAgendados'); eq(r.enviados, 4, JSON.stringify(r));
  eq(A.emails.map((x) => x.to), ['sl@x.com', 'ana@x.com', 'sl2@x.com', 'an2@x.com']);
});

// =====================================================================================
// Revisões do bloco H (decisões A e B e itens 1 a 12)
// =====================================================================================
const falhasLog = (A) => Number((A.props || {}).LOG_FALHAS || 0);
const logPerm = (A, acao) => A.call('lerDireto_', 'Log_Permissoes').filter((l) => l.Acao === acao);
const logAtiv = (A, acao) => A.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === acao);
const leituras = (A, aba, fn, col) => {
  const s = A.sheets[aba], orig = s.getRange; let n = 0;
  s.getRange = (...x) => { if (!col || x[1] === col) n++; return orig(...x); };
  try { fn(); } finally { s.getRange = orig; }
  return n;
};
const gatDe = (A, fn) => (A.triggers || []).filter((t) => t.getHandlerFunction() === fn);
/** ScriptApp simulado com .after(ms) (o simulador comum não tem): registra o gatilho de uso único. */
function gatilhosComAfter(A) {
  A.triggers = A.triggers || [];
  A.ctx.ScriptApp.newTrigger = (fn) => { const b = { timeBased() { return b; }, after(ms) { b.ms = ms; return b; }, everyDays() { return b; }, atHour(h) { b.h = h; return b; }, create() { const t = { getHandlerFunction: () => fn, depoisMs: b.ms, hora: b.h }; A.triggers.push(t); return t; } }; return b; };
}
const comoGatilho = (A) => { A.as(''); A.efetivo = 'owner@x.com'; };
const EMS5 = ['sl@x.com', 'tt@x.com', 'tf@x.com', 'ft@x.com', 'ff@x.com'];
function regsDiario(A, emails) {
  emails.forEach((e) => destino(A, e, 'Diario', 'pt'));
  A.sheets.Cad_Relatorio_Email.d.forEach((l, i) => { if (i) l[4] = ''; }); A.run('limparCache_()');
}
/** Cada envio "gasta" `passo` ms no relógio do script (Date.now), para esgotar o prazo do lote sem esperar. */
function relogioQueAnda(A, passo) {
  const orig = A.ctx.enviarUmRel_, d0 = Date.now; let off = 0;
  Date.now = () => d0() + off;
  A.ctx.enviarUmRel_ = function () { const r = orig.apply(null, arguments); off += passo; return r; };
  return () => { Date.now = d0; A.ctx.enviarUmRel_ = orig; };
}
const marcaEnviado = (A, email) => { const l = A.sheets.Cad_Relatorio_Email.d.find((x, i) => i && x[0] === email); l[4] = A.run('agora_()'); A.run('limparCache_()'); };
const pendentes = (A) => (A.props || {}).REL_PENDENTES ? JSON.parse(A.props.REL_PENDENTES) : null;
const semRelatorioDesligado = (A) => { A.as('owner@x.com'); };

console.log('H9: itens 1 a 3 (tela, meta com falha, cronologia ilegível)');
teste('item 1: perfil só com a tela geral não recebe a seção por auditor; com auditorias ou auditores recebe', () => {
  const A = base(); const m = MD(A).pt; criaMeta(A, {});
  const g = um(A, 'g@x.com', 'Semanal', 'pt').htmlBody;
  ok(g.indexOf(escH(m.secAud)) < 0 && blocos(g).length === 0, 'seção por auditor para quem só tem geral'); ok(g.indexOf(m.secMeta) < 0, 'meta também exige a tela auditores');
  ok(um(A, 'tf@x.com', 'Semanal', 'pt').htmlBody.indexOf(escH(m.secAud)) > -1); ok(um(A, 'lid@x.com', 'Semanal', 'pt').htmlBody.indexOf(escH(m.secAud)) > -1, 'tela auditorias basta');
});
teste('item 2: falha ao carregar a meta vira bloco visível, com falhaLog_ e envio contado como parcial (resumo e log)', () => {
  const A = base(); const m = MD(A).pt; criaMeta(A, {}); destino(A, 'tf@x.com');
  A.ctx.naoCumpriram_ = () => { throw new Error('planilha de metas indisponível'); };
  const f0 = falhasLog(A); const msg = enviar(A, 'tf@x.com')['tf@x.com'];
  ok(msg.htmlBody.indexOf(escH(m.metaErro)) > -1, 'bloco de erro ausente'); ok(msg.htmlBody.indexOf(escH(m.metaTodos)) < 0, 'não pode sugerir cumprimento'); ok(msg.body.indexOf(m.metaErro) > -1, 'texto simples também');
  ok(falhasLog(A) > f0, 'falhaLog_ não chamado'); eq(A.ultimo.enviados, 1); eq(A.ultimo.parciais, 1);
  ok(logPerm(A, 'Relatório por e-mail enviado').some((l) => l.Alvo === 'tf@x.com' && /parcial/i.test(l.Detalhe)), 'log sem a marca de parcial');
});
teste('item 3: célula de JSON vazia é legítima (traço, sem falha); JSON quebrado ou não-lista vira "?" e conta UMA vez por lote', () => {
  const A = base(); const ini = H0(A) + ' 09:00:00', fim = H0(A) + ' 09:05:00'; comHorarios(A, A.ids.a1, ini, fim);
  linhaDe(A, A.ids.a2)[11] = ''; A.run('limparCache_()');
  destino(A, 'tt@x.com'); destino(A, 'ft@x.com');
  let f0 = falhasLog(A); let por = enviar(A, '');
  let t = bloco(por['tt@x.com'].htmlBody, 'Audi Um').tabela; ok(t.indexOf('09:00:00') > -1, 'horário legível');
  eq(falhasLog(A), f0, 'célula vazia não é falha'); ok(t.indexOf('?') < 0, 'vazio mostra traço, não "?"');
  linhaDe(A, A.ids.a1)[11] = '{quebrado'; linhaDe(A, A.ids.a5)[11] = '{"nao":"lista"}'; A.run('limparCache_()');
  f0 = falhasLog(A); por = enviar(A, '');
  t = bloco(por['tt@x.com'].htmlBody, 'Audi Um').tabela; eq((t.match(/<td[^>]*>\?<\/td>/g) || []).length, 6, 'duas auditorias ilegíveis x início, fim e duração');
  eq(falhasLog(A) - f0, 1, 'uma falha agregada por lote, não uma por linha ou por destinatário');
});
teste('item 6: cronologia confere o ID da coluna 1 com a linha lida; divergência é ilegível com falhaLog_', () => {
  const A = base(); const f0 = falhasLog(A);
  A.run("lerHistLote_ = function () { return [{ id: 'AUD-INEXISTENTE', _r: 3 }]; }");
  const mp = A.J(A.run("lerCronologias_('" + A.dia(-6) + "', '" + A.dia(0) + "')"));
  eq(mp, { 'AUD-INEXISTENTE': { ilegivel: true } }); ok(falhasLog(A) > f0);
});
teste('item 6: a coluna 12 do histórico é lida UMA vez por lote (Hub e período), não por destinatário', () => {
  const A = base(); ['sl@x.com', 'tt@x.com', 'ft@x.com'].forEach((e) => destino(A, e));
  const n = leituras(A, 'Auditorias_Historico', () => enviar(A, ''), 12); eq(n, 1);
});

console.log('H10: itens 4 e 5 (falhas registradas e lote resistente)');
teste('item 4: falha do próprio log não é engolida (falhaLog_) e o motivo devolvido ao cliente é só "erro"', () => {
  const A = base(); destino(A, 'sl@x.com'); destino(A, 'tt@x.com'); const reg = A.ctx.registrar_;
  A.ctx.registrar_ = () => { throw new Error('log fora do ar'); };
  let f0 = falhasLog(A); try { enviar(A, 'sl@x.com'); } finally { A.ctx.registrar_ = reg; }
  ok(A.emails.some((x) => x.to === 'sl@x.com'), 'o e-mail saiu'); ok(falhasLog(A) > f0, 'falha do log do envio não contada');
  const env = A.ctx.MailApp.sendEmail; A.ctx.MailApp.sendEmail = () => { throw new Error('x'.repeat(300)); };
  A.ctx.registrar_ = () => { throw new Error('log fora do ar'); }; f0 = falhasLog(A);
  try { enviar(A, 'tt@x.com'); } finally { A.ctx.MailApp.sendEmail = env; A.ctx.registrar_ = reg; }
  eq(A.ultimo.falhas, [{ email: 'tt@x.com', motivo: 'erro' }]); ok(falhasLog(A) > f0, 'falha do log da falha não contada'); // o detalhe fica no log (aqui o próprio log foi derrubado)
});
teste('item 5: um destinatário que lança dentro do lote não derruba os seguintes (vira falha com motivo)', () => {
  const A = base(); const orig = A.ctx.enviarUmRel_;
  A.ctx.enviarUmRel_ = (a, reg, ag) => { if (reg.Email === 'tt@x.com') throw new Error('estourou'); return orig(a, reg, ag); };
  ['sl@x.com', 'tt@x.com', 'ft@x.com'].forEach((e) => destino(A, e));
  try { enviar(A, ''); } finally { A.ctx.enviarUmRel_ = orig; }
  eq(A.ultimo.enviados, 2); eq(A.ultimo.falhas, [{ email: 'tt@x.com', motivo: 'erro' }]); eq(A.emails.map((x) => x.to).sort(), ['ft@x.com', 'sl@x.com']);
});
teste('item 5: ordenarPorHub_ que falha cai na ordem original e conta a falha', () => {
  const A = base(); ['tt@x.com', 'sl@x.com'].forEach((e) => destino(A, e));
  const regs = A.run("linhasEmailRel_()"); const lerAba = A.ctx.lerAba_; const f0 = falhasLog(A);
  A.ctx.lerAba_ = () => { throw new Error('leitura falhou'); };
  let r; try { r = A.run('ordenarPorHub_(linhasEmailRel_())'); } catch (e) { r = 'LANCOU'; } finally { A.ctx.lerAba_ = lerAba; }
  ok(r !== 'LANCOU', 'não pode lançar'); eq(r.map((x) => x.Email), regs.map((x) => x.Email)); ok(falhasLog(A) > f0);
});
teste('item 12: HIST_LOTE_ volta a null mesmo quando o lote quebra', () => {
  const A = base();
  A.run("try { enviarLote_({}, null, false); } catch (e) { /* esperado */ }");
  ok(A.run('HIST_LOTE_') === null, 'cache preso depois do erro');
});

console.log('H11: itens 7 a 10 e 12 (metas em cache, cópias, escape, junção por usuário)');
teste('item 7: Metas e Metas_Ajustes são lidas uma vez por lote e Hub (três destinatários = uma leitura)', () => {
  const A = base(); criaMeta(A, {});
  const cont = (lista) => {
    A.as('owner@x.com'); ['tf@x.com', 'tt@x.com', 'ft@x.com'].forEach((e) => { try { A.call('excluirEmailRel', e); } catch (x) { /* já fora */ } });
    lista.forEach((e) => destino(A, e));
    return leituras(A, 'Metas', () => leituras(A, 'Metas_Ajustes', () => enviar(A, '')));
  };
  const n1 = cont(['tf@x.com']), n3 = cont(['tf@x.com', 'tt@x.com', 'ft@x.com']);
  ok(n1 > 0, 'precisa ler as metas'); eq(n3, n1);
});
teste('item 7: Admin global com Hubs ligados só lista quem não cumpriu do Hub em contexto', () => {
  const A = doisHubs(); criaMeta(A, {}, 'ana@x.com'); criaMeta(A, {}, 'sl2@x.com');
  const lista = (hub) => { A.as('owner@x.com'); A.call('definirHubAtivo', hub); A.run('limparCache_()'); return A.J(A.run("naoCumpriram_(acessoDe_('owner@x.com'), hoje_())")).map((x) => x.email).sort(); };
  eq(lista('H1'), ['aud2@x.com']); eq(lista('H2'), ['aud3@x.com']);
});
teste('item 8: auditorias_ devolve cópias também de ncs e colabs (alterar a lista devolvida não contamina a leitura guardada)', () => {
  const A = base(); A.run('HIST_LOTE_ = {}');
  const f = "filtros_({ de: '" + A.dia(-6) + "', ate: '" + A.dia(0) + "' })";
  A.run("auditorias_(acessoDe_('sl@x.com'), " + f + ", true).forEach(function (r) { r.ncs.push('LIXO'); r.colabs.push({ n: 'LIXO', l: '', t: '' }); })");
  const x = A.J(A.run("auditorias_(acessoDe_('sl@x.com'), " + f + ", true).map(function (r) { return [r.ncs, r.colabs.map(function (c) { return c.n; })]; })"));
  A.run('HIST_LOTE_ = null'); ok(!JSON.stringify(x).includes('LIXO'), 'a mutação voltou na leitura seguinte');
});
teste('item 8: o escopo barato (processo, turno, próprias) vale antes de copiar e o resultado é o mesmo', () => {
  const A = base(); A.as('owner@x.com');
  A.call('salvarPerfil', { nome: 'So Recebimento', desc: 't', perms: ['ver_nomes'], telas: ['geral', 'auditorias'], escopo: { modo: 'todos', processos: ['Recebimento'], turnos: [] } }, true);
  A.ctx.anexar_('Cad_Usuarios', ['rec@x.com', 'Rita Rec', 'So Recebimento', 'Sim']); A.run('limparCache_()');
  const msg = um(A, 'rec@x.com', 'Semanal', 'pt'), app = noApp(A, 'rec@x.com');
  eq(totalLinhas(msg.htmlBody), app.total); ok(app.total > 0 && app.linhas.every((l) => l.proc === 'Recebimento'));
});
teste('item 9: fmtD_ não interpreta $& nem $\' do valor, e a data da tabela não quebra de linha', () => {
  const A = novo(); eq(A.run("fmtD_('Time {0}', '$&')"), 'Time $&amp;'); eq(A.run("fmtD_('Time {0}', \"$'\")"), 'Time $&#39;'); eq(A.run("fmtD_('Time {0}', '$1')"), 'Time $1');
  const B = base(); const t = bloco(um(B, 'tt@x.com', 'Semanal', 'pt').htmlBody, 'Audi Um').tabela;
  ok(/<td style="[^"]*white-space:nowrap[^"]*">\d{4}-\d{2}-\d{2} \d{2}:\d{2}<\/td>/.test(t), 'célula de data sem nowrap');
});
teste('item 10: auditoria antiga sem e-mail do auditor entra no mesmo bloco do usuário (quantidade e média não se dividem)', () => {
  const A = base(); copia(A, A.ids.a1, { 7: 'Audi Um', 12: '' });
  const b = blocos(um(A, 'tt@x.com', 'Semanal', 'pt').htmlBody);
  eq(b.filter((x) => x.nome === 'Audi Um').length, 1); eq(b.find((x) => x.nome === 'Audi Um').n, 4); eq(b.length, 2);
});
teste('item 12: nome de auditor com <script> é escapado também na seção de meta', () => {
  const A = base(); const ruim = '<script>alert(1)</script>&"\''; const m = MD(A).pt;
  A.ctx.anexar_('Cad_Usuarios', ['xss@x.com', ruim, 'Auditor', 'Sim']); A.run('limparCache_()'); criaMeta(A, {});
  const h = um(A, 'tf@x.com', 'Semanal', 'pt').htmlBody; const s = secaoMeta(h, m.secMeta);
  ok(h.indexOf('<script') < 0, 'tag crua'); ok(s.indexOf('&lt;script&gt;alert(1)&lt;/script&gt;&amp;&quot;&#39;') > -1, 'nome escapado na meta: ' + s.slice(0, 300));
});
teste('item 12: leitura por Hub com dois Hubs: dois destinatários por Hub leem o mesmo que um por Hub', () => {
  const A = doisHubs(); copia(A, A.ids.a1, { 3: '07', 4: 'Colab H2', 7: 'Audi Tres', 12: 'aud3@x.com', 15: 'H2' });
  const cont = (lista) => {
    A.as('owner@x.com'); ['sl@x.com', 'sl2@x.com', 'ana@x.com', 'an2@x.com'].forEach((e) => { try { A.call('excluirEmailRel', e); } catch (x) { /* já fora */ } });
    lista.forEach((e) => destino(A, e));
    return leituras(A, 'Auditorias_Historico', () => enviar(A, ''));
  };
  const n2 = cont(['sl@x.com', 'sl2@x.com']), n4 = cont(['sl@x.com', 'ana@x.com', 'sl2@x.com', 'an2@x.com']);
  ok(n2 > 0); eq(n4, n2);
  const por = A.emails.reduce((o, x) => { o[x.to] = x; return o; }, {});
  ok(blocos(por['an2@x.com'].htmlBody).every((b) => b.nome === 'Audi Tres'), 'Hub 2 só vê o próprio'); ok(blocos(por['ana@x.com'].htmlBody).every((b) => b.nome !== 'Audi Tres'), 'Hub 1 não vê o Hub 2');
});

console.log('H12: decisão A (reenvio resumido quando o MailApp recusa por tamanho)');
const LIMITE_MAIL = 100 * 1024;
/** MailApp que recusa HTML acima do limite com a mensagem dada. */
function mailRecusa(A, msg, limite) {
  const orig = A.ctx.MailApp.sendEmail;
  A.ctx.MailApp.sendEmail = (m) => { if (Buffer.byteLength(m.htmlBody, 'utf8') + Buffer.byteLength(m.body, 'utf8') > (limite || LIMITE_MAIL)) throw new Error(msg); return orig(m); };
  return () => { A.ctx.MailApp.sendEmail = orig; };
}
const resumoBlocos = (html) => { const re = /<div[^>]*>([^<]*)<\/div><div[^>]*>[^<]*?: (\d+) · [^<]*?: ([\d.]+)%<\/div>/g, o = []; let x; while ((x = re.exec(html))) o.push({ nome: x[1], n: Number(x[2]), media: Number(x[3]) }); return o; };
const grande = (A, n) => { for (let i = 0; i < n; i++) copia(A, A.ids.a1, {}); };
teste('MailApp recusa por tamanho: o destinatário recebe a versão resumida (só quantidade e média por auditor) com aviso e link, e o log registra o tamanho original', () => {
  const A = base(); const m = MD(A); grande(A, 300); destino(A, 'tt@x.com', 'Semanal', 'es');
  const rest = mailRecusa(A, 'Argument too large: htmlBody'); let por; try { por = enviar(A, 'tt@x.com'); } finally { rest(); }
  const msg = por['tt@x.com']; ok(!!msg, 'não recebeu nada'); const h = msg.htmlBody;
  eq(A.emails.length, 1); ok(Buffer.byteLength(h, 'utf8') < LIMITE_MAIL, 'versão resumida pequena');
  ok(h.indexOf(escH(m.es.avisoResumo)) > -1 && h.indexOf(escH(m.es.avisoResumo)) < h.indexOf(escH(m.es.secAud)), 'aviso no topo');
  ok(/href="https:\/\/script\.google\.com\//.test(h.slice(h.indexOf(escH(m.es.avisoResumo)), h.indexOf(escH(m.es.avisoResumo)) + 700)), 'link do sistema junto do aviso');
  eq(blocos(h).length, 0, 'sem tabelas de linhas'); eq(resumoBlocos(h).map((b) => [b.nome, b.n]), [['Audi Um', 303], ['Audi Dois', 3]]);
  eq(A.ultimo.enviados, 1); eq(A.ultimo.resumidos, 1);
  const l = logPerm(A, 'Relatório por e-mail enviado resumido'); eq(l.length, 1); ok(/\d{5,}/.test(l[0].Detalhe) && /tamanho/i.test(l[0].Detalhe), 'tamanho original no log: ' + l[0].Detalhe);
  eq(logPerm(A, 'Relatório por e-mail enviado').length, 0, 'não conta também como envio completo');
});
teste('tamanho normal: recebe a versão completa, sem resumo e sem registro de resumido', () => {
  const A = base(); const m = MD(A).pt; const rest = mailRecusa(A, 'Argument too large'); let msg; try { msg = um(A, 'tt@x.com', 'Semanal', 'pt'); } finally { rest(); }
  eq(blocos(msg.htmlBody).length, 2); ok(msg.htmlBody.indexOf(escH(m.avisoResumo)) < 0); eq(logPerm(A, 'Relatório por e-mail enviado resumido').length, 0); eq(A.ultimo.resumidos, undefined);
});
teste('e-mail grande que o MailApp aceita segue completo (com o aviso de 95 KB, sem resumo)', () => {
  const A = base(); const m = MD(A).pt; grande(A, 260); const msg = um(A, 'tt@x.com', 'Semanal', 'pt');
  eq(totalLinhas(msg.htmlBody), 266); ok(msg.htmlBody.indexOf(escH(m.avisoResumo)) < 0); eq(A.ultimo.resumidos, undefined);
});
teste('erro genérico: resume só se o tamanho passa de 200 KB; erro de cota nunca vira resumo', () => {
  const A = base(); const m = MD(A).pt; grande(A, 480); destino(A, 'tt@x.com'); destino(A, 'tf@x.com');
  let rest = mailRecusa(A, 'Servico indisponivel', 150 * 1024); let por;
  try { por = enviar(A, ''); } finally { rest(); }
  ok(Buffer.byteLength(A.emails[0].htmlBody, 'utf8') < 150 * 1024, 'resumida'); eq(A.ultimo.resumidos, 2);
  A.emails.length = 0; const peq = base(); destino(peq, 'tt@x.com');
  rest = mailRecusa(peq, 'Servico indisponivel', 10); try { enviar(peq, ''); } finally { rest(); }
  eq(peq.ultimo.falhas.length, 1); eq(peq.ultimo.falhas[0].motivo, 'erro', 'tamanho pequeno + erro genérico não resume'); ok(logPerm(peq, 'Relatório por e-mail não enviado').some((l) => /Servico indisponivel/.test(l.Detalhe)), 'detalhe no log'); eq(peq.emails.length, 0);
  const cota = base(); grande(cota, 480); destino(cota, 'tt@x.com'); rest = mailRecusa(cota, 'Service invoked too many times: limit exceeded', 150 * 1024);
  try { enviar(cota, ''); } finally { rest(); }
  eq(cota.ultimo.falhas.length, 1); eq(cota.emails.length, 0); eq(logPerm(cota, 'Relatório por e-mail enviado resumido').length, 0);
});
teste('o resumo também recusado vira falha (não loop): erro e motivo', () => {
  const A = base(); destino(A, 'tt@x.com'); const rest = mailRecusa(A, 'message size limit', 10);
  try { enviar(A, ''); } finally { rest(); }
  eq(A.ultimo.enviados, 0); eq(A.ultimo.falhas.length, 1); eq(A.ultimo.falhas[0].motivo, 'erro'); ok(logPerm(A, 'Relatório por e-mail não enviado').some((l) => /message size limit/.test(l.Detalhe)), 'detalhe no log');
});

console.log('H13: decisão B (retomada automática do lote das 22h)');
teste('LOTE_PRAZO_MS é 240000 e enviarLote_ usa o prazo absoluto recebido (vencido = tudo pendente, nada enviado)', () => {
  const A = base(); eq(A.run('LOTE_PRAZO_MS'), 240000); eq(A.run('RETOMADA_MAX_DIA'), 5);
  ['sl@x.com', 'tt@x.com'].forEach((e) => destino(A, e)); A.emails.length = 0;
  const r = A.J(A.run("enviarLote_({ nome: 'x', email: 'x' }, linhasEmailRel_(), true, Date.now() - 1)"));
  eq(r.map((x) => [x.ok, x.pendente === true]), [[false, true], [false, true]]); eq(A.emails.length, 0);
  eq(A.J(A.run("enviarLote_({ nome: 'x', email: 'x' }, linhasEmailRel_().slice(0, 1), false, Date.now() + 100000)")).map((x) => x.ok), [true]);
});
teste('lote que não cabe no prazo: o resto fica em REL_PENDENTES (dia e e-mails) e uma retomada única é agendada, sem contar como falha', () => {
  const A = base(); gatilhosComAfter(A); regsDiario(A, EMS5); A.as('owner@x.com'); A.emails.length = 0;
  const rest = relogioQueAnda(A, 100000); let r; try { r = A.call('enviarRelatoriosAgendados'); } finally { rest(); }
  eq([r.enviados, r.falhas], [3, []]); eq(A.emails.map((x) => x.to), EMS5.slice(0, 3));
  eq(pendentes(A), { dia: A.hojeStr, emails: EMS5.slice(3), retomadas: 1 });
  const g = gatDe(A, 'retomarRelatoriosAgendados'); eq(g.length, 1); eq(g[0].depoisMs, A.run('RETOMADA_ESPERA_MS')); ok(g[0].depoisMs >= 60000 && g[0].depoisMs <= 900000, 'poucos minutos');
  const u = JSON.parse(A.props.ULT_EXEC_REL); eq(u.ok, true); ok(/pendentes: 2/.test(u.detalhe), u.detalhe);
  ok(logAtiv(A, 'Retomada do relatório agendada').length === 1, 'log da retomada agendada');
});
teste('retomada: envia só os pendentes que ainda não receberam hoje, apaga o próprio gatilho e limpa os pendentes', () => {
  const A = base(); gatilhosComAfter(A); regsDiario(A, EMS5); A.as('owner@x.com');
  const rest = relogioQueAnda(A, 100000); try { A.call('enviarRelatoriosAgendados'); } finally { rest(); }
  marcaEnviado(A, EMS5[3]); A.emails.length = 0; comoGatilho(A);
  const r = A.call('retomarRelatoriosAgendados');
  eq(A.emails.map((x) => x.to), [EMS5[4]]); eq(r.enviados, 1); eq(gatDe(A, 'retomarRelatoriosAgendados').length, 0); ok(!pendentes(A), 'pendentes limpos');
  const u = JSON.parse(A.props.ULT_EXEC_REL); eq(u.ok, true);
  A.emails.length = 0; eq(A.call('retomarRelatoriosAgendados').enviados === undefined || A.emails.length === 0, true, 'sem pendentes não envia');
});
teste('retomada sem pendentes não faz nada, mas apaga o próprio gatilho', () => {
  const A = base(); gatilhosComAfter(A); regsDiario(A, EMS5); A.ctx.ScriptApp.newTrigger('retomarRelatoriosAgendados').timeBased().after(1).create(); comoGatilho(A); A.emails.length = 0;
  A.call('retomarRelatoriosAgendados'); eq(A.emails.length, 0); eq(gatDe(A, 'retomarRelatoriosAgendados').length, 0);
});
teste('retomada: pendentes de outro dia são descartados com registro no log, sem enviar', () => {
  const A = base(); gatilhosComAfter(A); regsDiario(A, EMS5); A.props = A.props || {}; A.props.REL_PENDENTES = JSON.stringify({ dia: A.dia(-1), emails: EMS5.slice(3), retomadas: 2 });
  A.ctx.ScriptApp.newTrigger('retomarRelatoriosAgendados').timeBased().after(1).create(); comoGatilho(A); A.emails.length = 0;
  A.call('retomarRelatoriosAgendados');
  eq(A.emails.length, 0); ok(!pendentes(A)); eq(gatDe(A, 'retomarRelatoriosAgendados').length, 0); eq(logAtiv(A, 'Retomada do relatório descartada').length, 1);
});
teste('retomada: se ainda sobrar, agenda outra e conta; no limite de 5 por dia para, registra e descarta', () => {
  const A = base(); gatilhosComAfter(A); regsDiario(A, EMS5);
  A.ctx.enviarLote_ = (a, regs) => regs.map((r) => ({ ok: false, email: A.run('emailDe_')(r.Email), motivo: 'Tempo de execução esgotado; envie de novo.', pendente: true }));
  A.props = A.props || {}; A.props.REL_PENDENTES = JSON.stringify({ dia: A.hojeStr, emails: EMS5.slice(3), retomadas: 1 });
  A.ctx.ScriptApp.newTrigger('retomarRelatoriosAgendados').timeBased().after(1).create(); comoGatilho(A);
  A.call('retomarRelatoriosAgendados');
  eq(pendentes(A), { dia: A.hojeStr, emails: EMS5.slice(3), retomadas: 2 }); eq(gatDe(A, 'retomarRelatoriosAgendados').length, 1);
  A.props.REL_PENDENTES = JSON.stringify({ dia: A.hojeStr, emails: EMS5.slice(3), retomadas: 5 });
  A.call('retomarRelatoriosAgendados');
  ok(!pendentes(A), 'descartado no limite'); eq(gatDe(A, 'retomarRelatoriosAgendados').length, 0); eq(logAtiv(A, 'Retomada do relatório esgotada').length, 1);
});
teste('retomada: erro no envio ainda apaga o gatilho e registra; o erro volta para o Google', () => {
  const A = base(); gatilhosComAfter(A); regsDiario(A, EMS5); A.ctx.enviarLote_ = () => { throw new Error('quebrou a retomada'); };
  A.props = A.props || {}; A.props.REL_PENDENTES = JSON.stringify({ dia: A.hojeStr, emails: EMS5.slice(3), retomadas: 1 });
  A.ctx.ScriptApp.newTrigger('retomarRelatoriosAgendados').timeBased().after(1).create(); comoGatilho(A);
  let msg = ''; try { A.call('retomarRelatoriosAgendados'); } catch (e) { msg = e.message; }
  ok(/quebrou a retomada/.test(msg), msg); eq(gatDe(A, 'retomarRelatoriosAgendados').length, 0); eq(JSON.parse(A.props.ULT_EXEC_REL).ok, false);
});
teste('retomada: só o dono ou o gatilho; usuário comum é negado e não mexe nos pendentes nem no gatilho', () => {
  const A = base(); gatilhosComAfter(A); regsDiario(A, EMS5);
  A.props = A.props || {}; A.props.REL_PENDENTES = JSON.stringify({ dia: A.hojeStr, emails: EMS5.slice(3), retomadas: 1 });
  A.ctx.ScriptApp.newTrigger('retomarRelatoriosAgendados').timeBased().after(1).create();
  ['sl@x.com', 'aud1@x.com', 'estranho@x.com'].forEach((e) => { A.as(e); let neg = false; try { A.call('retomarRelatoriosAgendados'); } catch (x) { neg = /Acesso negado/.test(x.message); } ok(neg, e + ' não foi negado'); });
  ok(!!pendentes(A)); eq(gatDe(A, 'retomarRelatoriosAgendados').length, 1);
  A.as('owner@x.com'); A.emails.length = 0; A.call('retomarRelatoriosAgendados'); eq(A.emails.length, 2, 'o dono no editor pode');
});
teste('a retomada não aparece na tela de gatilhos nem muda o aviso de gatilho faltando', () => {
  const A = base(); gatilhosComAfter(A); A.ctx.ScriptApp.newTrigger('retomarRelatoriosAgendados').timeBased().after(1).create();
  eq(A.J(A.run('estadoGatilhos_()')).map((x) => x.id), ['rel', 'noturno', 'log']);
  A.as('owner@x.com'); eq(A.call('listarEmailRel').gatilhos.map((x) => x.id), ['rel', 'noturno', 'log']);
});

resumo();
