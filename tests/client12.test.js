// Cliente v11, bloco E (R5): janela de horário por processo.
// Configurações: quadro "Janela de horário por processo" (padrão global e exceção do Hub, conforme o perfil).
// Matriz e formulário: aviso quando o processo está fora da janela agora (só aviso; quem decide é o servidor).
// Seletores combinados com a implementação (ver o relatório da fase RED):
//   #cfgJanela                         quadro dentro de #v-cfg
//   [data-jsec="g|h"]                  seção do padrão global (g) e da exceção do Hub (h)
//   [data-jproc="<processo>"]          linha de cada processo, com [data-jini] e [data-jfim] (input type=time), [data-jdia="1".."7"] (checkbox), [data-jlivre] (checkbox, só na seção h) e [data-jerr] (texto do erro)
//   [data-jsalvar="g|h"]               botão salvar da seção
//   [data-janela-aviso]                aviso dentro de #v-matriz e dentro de #v-form
// Fase RED: estes testes descrevem o comportamento novo e devem falhar até a implementação.
const assert = require('assert');
const { cenario } = require('./seed.js');
const { abrir } = require('./cli.js');
const R = { ok: 0, f: [] };
async function TA(nome, fn) { try { await fn(); R.ok++; } catch (e) { R.f.push(nome + '\n      -> ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n         ')); } }
const ok = (c, m) => assert.ok(c, m || 'esperava verdadeiro');
// cópia simples: objetos vindos do jsdom são de outro realm e o deepStrictEqual compara o protótipo
const copia = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const eq = (a, b, m) => assert.deepStrictEqual(copia(a), copia(b), m);

// ---------- montagem ----------
const PROCS = ['Recebimento', 'Indução', 'Separação', 'Sorting', 'Compra', 'Expedição'];
const novoUsuario = (A, email, nome, perfil, hub) => { A.as('owner@x.com'); A.ctx.anexar_('Cad_Usuarios', [email, nome, perfil, 'Sim', hub || '']); A.run('limparCache_()'); };
function doisHubs() {
  const A = cenario(); A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']); A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs'); novoUsuario(A, 'sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2'); novoUsuario(A, 'aud3@x.com', 'Audi Tres', 'Auditor', 'H2');
  return A;
}
function cfg(A, chave, valor) {
  const s = A.sheets.Configuracoes, i = s.d.findIndex((l, n) => n > 0 && String(l[0]) === chave);
  if (i > 0) s.d[i][1] = valor; else s.appendRow([chave, valor]);
  A.run('limparCache_()');
}
const cfgDe = (A, chave) => A.sheets.Configuracoes.d.slice(1).filter((l) => String(l[0]) === chave).map((l) => String(l[1]));
const pad2 = (n) => String(n).padStart(2, '0');
const hm = (m) => { const x = ((m % 1440) + 1440) % 1440; return pad2(Math.floor(x / 60)) + ':' + pad2(x % 60); };
const agoraMin = () => { const d = new Date(); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
/** Janela de todos os dias que começa daqui a `de` minutos e dura `dur` minutos (relativa ao agora em UTC). */
const jan = (de, dur) => { const n = agoraMin(); return hm(n + de) + '-' + hm(n + de + dur); };
const FECHADA = () => jan(120, 60), ABERTA = () => jan(-60, 120);
const chamadasDe = (t, nome) => t.chamadas.filter((c) => c[0] === nome);
const AVISO = '[data-janela-aviso]';
const PT_AVISO_MATRIZ = /^Fora da janela de horário agora:/;

// ---------- ajudas do quadro de configurações ----------
async function abrirCfg(A, email, opts) { const t = await abrir(A, email, opts); await t.nav('cfg'); await t.idle(); return t; }
const linha = (t, proc, sec) => t.$('#cfgJanela ' + (sec ? '[data-jsec="' + sec + '"] ' : '') + '[data-jproc="' + proc + '"]');
const diasMarcados = (l) => Array.from(l.querySelectorAll('[data-jdia]')).filter((c) => c.checked).map((c) => c.getAttribute('data-jdia')).sort();
function preencher(t, proc, sec, ini, fim, dias) {
  const l = linha(t, proc, sec); ok(l, 'sem linha de ' + proc + ' na seção ' + sec);
  const i = l.querySelector('[data-jini]'), f = l.querySelector('[data-jfim]');
  if (ini !== undefined) t.set(i, ini, 'input'); if (fim !== undefined) t.set(f, fim, 'input');
  if (dias) l.querySelectorAll('[data-jdia]').forEach((c) => { c.checked = dias.indexOf(c.getAttribute('data-jdia')) >= 0; t.ev(c, 'change'); });
}

// ---------- ajudas do formulário ----------
async function abrirForm(A, user, proc, opts) {
  const t = await abrir(A, user || 'aud1@x.com', opts); await t.nav('form');
  t.set('#v-form [data-f="processo"]', proc || 'Recebimento'); await t.idle(); t.set('#v-form [data-f="doca"]', proc === 'Expedição' ? '01' : '36'); await t.idle();
  return t;
}
const radios = (t) => t.$$('#v-form input[data-q][value="1"]');
const responderTudo = async (t) => { for (const r of radios(t)) { r.checked = true; t.ev(r, 'change'); } await t.idle(); };
async function escolher(t, nome) {
  const inp = t.$('#cbIn'); inp.focus(); t.ev(inp, 'focusin'); inp.value = nome; t.ev(inp, 'input');
  const li = Array.from(t.$$('#cbList li')).find((l) => l.dataset.n === nome); if (!li) throw new Error('sem opção ' + nome);
  li.dispatchEvent(new t.win.MouseEvent('mousedown', { bubbles: true })); await t.idle();
}
const FORA_PERMITIDO = 'Fora da janela de horário: seu perfil pode auditar mesmo assim (fica registrado).';

(async () => {
  // ================= quadro de configurações =================
  await TA('Admin com Hubs desligados: quadro com título, seção do padrão global e uma linha por processo (Início e Fim type=time, sete dias, sem "Sem janela")', async () => {
    const A = cenario(); const t = await abrirCfg(A, 'owner@x.com'); const q = t.$('#cfgJanela'); ok(q, 'sem #cfgJanela'); ok(/Janela de horário por processo/.test(q.textContent));
    ok(t.$('#cfgJanela [data-jsec="g"]'), 'sem seção global'); ok(!t.$('#cfgJanela [data-jsec="h"]'), 'sem Hubs não existe exceção');
    eq(t.$$('#cfgJanela [data-jproc]').map((l) => l.getAttribute('data-jproc')), PROCS);
    PROCS.forEach((p) => { const l = linha(t, p, 'g'); eq(l.querySelector('[data-jini]').type, 'time'); eq(l.querySelector('[data-jfim]').type, 'time'); eq(l.querySelectorAll('[data-jdia]').length, 7); ok(!l.querySelector('[data-jlivre]'), 'global não tem Sem janela'); });
    eq(t.erros, []);
  });
  await TA('os dias aparecem como Seg a Dom e cada caixa tem rótulo acessível', async () => {
    const A = cenario(); const t = await abrirCfg(A, 'owner@x.com'); const l = linha(t, 'Recebimento', 'g'); const txt = l.textContent;
    ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].forEach((d) => ok(txt.indexOf(d) >= 0, 'faltou ' + d));
    l.querySelectorAll('[data-jdia],[data-jini],[data-jfim]').forEach((c) => ok(c.labels && c.labels.length > 0 || c.getAttribute('aria-label'), 'sem rótulo: ' + c.outerHTML.slice(0, 80)));
  });
  await TA('Site Leader (Hubs ligados): só a seção "Exceção deste Hub", com a opção "Sem janela" em cada linha', async () => {
    const A = doisHubs(); const t = await abrirCfg(A, 'sl@x.com'); ok(t.$('#cfgJanela [data-jsec="h"]'), 'sem seção do Hub'); ok(!t.$('#cfgJanela [data-jsec="g"]'), 'Site Leader não edita o padrão');
    ok(/Exceção deste Hub/.test(t.$('#cfgJanela [data-jsec="h"]').textContent)); PROCS.forEach((p) => { const l = linha(t, p, 'h'); ok(l.querySelector('[data-jlivre]'), 'sem Sem janela em ' + p); ok(/Sem janela/.test(l.textContent)); }); eq(t.erros, []);
  });
  await TA('Admin global com Hubs ligados: vê as duas seções (padrão global e exceção) sem erro', async () => {
    const A = doisHubs(); const t = await abrirCfg(A, 'owner@x.com'); ok(t.$('#cfgJanela [data-jsec="g"]')); ok(/Padrão para todos os Hubs/.test(t.$('#cfgJanela [data-jsec="g"]').textContent)); eq(t.erros, []);
  });
  await TA('Analista com Hubs ligados (sem podeGlobal nem podeHub): nenhum campo editável e nenhum botão de salvar janelas', async () => {
    const A = doisHubs(); const t = await abrirCfg(A, 'ana@x.com'); ok(t.$('#cfgJanela'), 'o quadro existe para quem tem config'); eq(t.$$('#cfgJanela input').length, 0); eq(t.$$('#cfgJanela [data-jsalvar]').length, 0); eq(chamadasDe(t, 'getJanelas').length, 1);
  });
  await TA('os valores atuais aparecem preenchidos: início, fim e dias da linha da planilha', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', '08:00-18:00|1,2,3,4,5'); cfg(A, 'JANELA_Expedição', '22:00-06:00|7'); const t = await abrirCfg(A, 'owner@x.com');
    const r = linha(t, 'Recebimento', 'g'), e = linha(t, 'Expedição', 'g');
    eq([r.querySelector('[data-jini]').value, r.querySelector('[data-jfim]').value, diasMarcados(r)], ['08:00', '18:00', ['1', '2', '3', '4', '5']]);
    eq([e.querySelector('[data-jini]').value, e.querySelector('[data-jfim]').value, diasMarcados(e)], ['22:00', '06:00', ['7']]);
    const s = linha(t, 'Sorting', 'g'); eq([s.querySelector('[data-jini]').value, s.querySelector('[data-jfim]').value], ['', '']);
  });
  await TA('janela sem |dias na planilha aparece com os sete dias marcados', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); const t = await abrirCfg(A, 'owner@x.com'); eq(diasMarcados(linha(t, 'Recebimento', 'g')), ['1', '2', '3', '4', '5', '6', '7']);
  });
  await TA('Hub: a exceção LIVRE vem com "Sem janela" marcado; a exceção do outro Hub não aparece', async () => {
    const A = doisHubs(); cfg(A, 'JANELA_Recebimento@H1', 'LIVRE'); cfg(A, 'JANELA_Expedição@H2', '07:00-08:00'); const t = await abrirCfg(A, 'sl@x.com');
    ok(linha(t, 'Recebimento', 'h').querySelector('[data-jlivre]').checked, 'Sem janela deveria estar marcado'); eq(linha(t, 'Expedição', 'h').querySelector('[data-jini]').value, ''); ok(t.texto().indexOf('07:00') < 0, 'vazou a janela do H2');
  });

  // ================= salvar =================
  await TA('Admin salva o padrão: chama salvarJanelas({escopo:"global", valores}) com o texto HH:MM-HH:MM|dias e grava na planilha', async () => {
    const A = cenario(); const t = await abrirCfg(A, 'owner@x.com'); preencher(t, 'Recebimento', 'g', '08:00', '18:00', ['1', '2', '3', '4', '5']);
    await t.click('#cfgJanela [data-jsalvar="g"]'); const ch = chamadasDe(t, 'salvarJanelas'); eq(ch.length, 1); const p = ch[0][1][0];
    eq(Object.keys(p).sort(), ['escopo', 'valores']); eq(p.escopo, 'global'); eq(p.valores.Recebimento, '08:00-18:00|1,2,3,4,5'); PROCS.filter((x) => x !== 'Recebimento').forEach((x) => eq(p.valores[x] || '', ''));
    eq(cfgDe(A, 'JANELA_Recebimento'), ['08:00-18:00|1,2,3,4,5']); ok(/Janelas de horário salvas/.test(t.toast()), t.toast()); eq(t.erros, []);
  });
  await TA('com os sete dias marcados envia o valor de todos os dias (com ou sem o sufixo |1,2,3,4,5,6,7)', async () => {
    const A = cenario(); const t = await abrirCfg(A, 'owner@x.com'); preencher(t, 'Compra', 'g', '06:30', '22:15', ['1', '2', '3', '4', '5', '6', '7']);
    await t.click('#cfgJanela [data-jsalvar="g"]'); const v = chamadasDe(t, 'salvarJanelas')[0][1][0].valores.Compra; ok(/^06:30-22:15(\|1,2,3,4,5,6,7)?$/.test(v), v);
  });
  await TA('limpar início e fim de um processo envia vazio e remove a linha do padrão', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); const t = await abrirCfg(A, 'owner@x.com'); preencher(t, 'Recebimento', 'g', '', '');
    await t.click('#cfgJanela [data-jsalvar="g"]'); eq(chamadasDe(t, 'salvarJanelas')[0][1][0].valores.Recebimento, ''); eq(cfgDe(A, 'JANELA_Recebimento'), []);
  });
  await TA('Site Leader salva a exceção do Hub: escopo "hub", sem Hub no payload, grava JANELA_<proc>@H1', async () => {
    const A = doisHubs(); const t = await abrirCfg(A, 'sl@x.com'); preencher(t, 'Recebimento', 'h', '09:00', '17:00', ['1', '2', '3']);
    await t.click('#cfgJanela [data-jsalvar="h"]'); const p = chamadasDe(t, 'salvarJanelas')[0][1][0]; eq(Object.keys(p).sort(), ['escopo', 'valores']); eq(p.escopo, 'hub');
    eq(cfgDe(A, 'JANELA_Recebimento@H1'), ['09:00-17:00|1,2,3']); eq(cfgDe(A, 'JANELA_Recebimento@H2'), []); eq(cfgDe(A, 'JANELA_Recebimento'), []);
  });
  await TA('"Sem janela" no Hub envia LIVRE e grava a exceção LIVRE', async () => {
    const A = doisHubs(); cfg(A, 'JANELA_Recebimento', '08:00-18:00'); const t = await abrirCfg(A, 'sl@x.com'); const c = linha(t, 'Recebimento', 'h').querySelector('[data-jlivre]'); c.checked = true; t.ev(c, 'change');
    await t.click('#cfgJanela [data-jsalvar="h"]'); eq(chamadasDe(t, 'salvarJanelas')[0][1][0].valores.Recebimento, 'LIVRE'); eq(cfgDe(A, 'JANELA_Recebimento@H1'), ['LIVRE']); eq(cfgDe(A, 'JANELA_Recebimento'), ['08:00-18:00']);
  });
  await TA('marcar "Sem janela" desabilita os campos de hora e dia daquela linha; desmarcar reabilita', async () => {
    const A = doisHubs(); const t = await abrirCfg(A, 'sl@x.com'); const l = linha(t, 'Recebimento', 'h'), c = l.querySelector('[data-jlivre]'); c.checked = true; t.ev(c, 'change');
    ok(l.querySelector('[data-jini]').disabled && l.querySelector('[data-jfim]').disabled, 'hora deveria ficar desabilitada'); c.checked = false; t.ev(c, 'change'); ok(!l.querySelector('[data-jini]').disabled);
  });
  await TA('erro do servidor no campo: só início preenchido -> aria-invalid no campo, texto do erro, foco no primeiro erro, nada gravado', async () => {
    const A = cenario(); const t = await abrirCfg(A, 'owner@x.com'); preencher(t, 'Recebimento', 'g', '08:00', ''); preencher(t, 'Expedição', 'g', '', '10:00');
    await t.click('#cfgJanela [data-jsalvar="g"]'); const l = linha(t, 'Recebimento', 'g'), i = l.querySelector('[data-jini]');
    eq(i.getAttribute('aria-invalid'), 'true'); ok(l.querySelector('[data-jerr]').textContent.trim().length > 0, 'sem texto de erro');
    eq(linha(t, 'Expedição', 'g').querySelector('[data-jini]').getAttribute('aria-invalid'), 'true'); ok(t.doc.activeElement === i, 'o foco deveria ir ao primeiro campo com erro');
    eq(cfgDe(A, 'JANELA_Recebimento'), []); eq(cfgDe(A, 'JANELA_Expedição'), []); eq(t.erros, []);
  });
  await TA('depois de corrigir e salvar de novo, o erro some (aria-invalid removido)', async () => {
    const A = cenario(); const t = await abrirCfg(A, 'owner@x.com'); preencher(t, 'Recebimento', 'g', '08:00', ''); await t.click('#cfgJanela [data-jsalvar="g"]');
    preencher(t, 'Recebimento', 'g', undefined, '18:00'); await t.click('#cfgJanela [data-jsalvar="g"]'); const i = linha(t, 'Recebimento', 'g').querySelector('[data-jini]');
    ok(!i.hasAttribute('aria-invalid') || i.getAttribute('aria-invalid') === 'false');
    ok(cfgDe(A, 'JANELA_Recebimento').length === 1 && /^08:00-18:00/.test(cfgDe(A, 'JANELA_Recebimento')[0]));
  });
  await TA('chamada direta forjada: o servidor recusa o Site Leader no escopo global mesmo que o cliente seja adulterado', async () => {
    const A = doisHubs(); const t = await abrirCfg(A, 'sl@x.com'); let msg = '';
    await new Promise((res) => t.win.google.script.run.withSuccessHandler((r) => { msg = JSON.stringify(r); res(); }).withFailureHandler((e) => { msg = 'erro:' + e.message; res(); }).salvarJanelas({ escopo: 'global', valores: { Recebimento: '08:00-18:00' } }));
    ok(/erro:|"ok":false/.test(msg), msg); eq(cfgDe(A, 'JANELA_Recebimento'), []);
  });

  // ================= aviso na Matriz =================
  await TA('Matriz: processo fora da janela agora mostra "Fora da janela de horário agora: <processo> (HH:MM às HH:MM)"', async () => {
    const A = cenario(); const j = FECHADA(); cfg(A, 'JANELA_Recebimento', j); const t = await abrir(A, 'aud1@x.com'); await t.nav('matriz'); const a = t.$('#v-matriz ' + AVISO);
    ok(a, 'sem aviso na Matriz'); const txt = a.textContent.replace(/\s+/g, ' ').trim(); ok(PT_AVISO_MATRIZ.test(txt), txt); ok(txt.indexOf('Recebimento') >= 0, txt); ok(txt.indexOf('(' + j.slice(0, 5) + ' às ' + j.slice(6, 11) + ')') >= 0, txt); eq(t.erros, []);
  });
  await TA('Matriz: dentro da janela, sem janela ou janela inválida não mostram aviso', async () => {
    for (const v of [ABERTA(), null, '25:00-26:00']) {
      const A = cenario(); if (v) cfg(A, 'JANELA_Recebimento', v); const t = await abrir(A, 'aud1@x.com'); await t.nav('matriz'); ok(!t.$('#v-matriz ' + AVISO), 'aviso indevido para ' + v);
    }
  });
  await TA('Matriz: vários processos fora da janela aparecem todos no aviso; os abertos não', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', FECHADA()); cfg(A, 'JANELA_Expedição', FECHADA()); cfg(A, 'JANELA_Compra', ABERTA()); const t = await abrir(A, 'aud1@x.com'); await t.nav('matriz'); const txt = t.$('#v-matriz ' + AVISO).textContent;
    ok(txt.indexOf('Recebimento') >= 0 && txt.indexOf('Expedição') >= 0, txt); ok(txt.indexOf('Compra') < 0, txt);
  });
  await TA('Matriz: só conta o processo que o perfil pode auditar (janela fechada de um processo fora do escopo não aparece)', async () => {
    const A = cenario(); A.as('owner@x.com'); const r = A.call('salvarPerfil', { nome: 'SoRec', desc: 't', perms: ['auditar'], telas: ['matriz', 'form'], escopo: { modo: 'todos', processos: ['Recebimento'], turnos: [] } }, true); eq(r.ok, true);
    novoUsuario(A, 'sorec@x.com', 'So Rec', 'SoRec'); cfg(A, 'JANELA_Expedição', FECHADA()); const t = await abrir(A, 'sorec@x.com'); await t.nav('matriz'); ok(!t.$('#v-matriz ' + AVISO), 'mostrou aviso de processo fora do escopo');
  });
  await TA('Matriz por Hub: a exceção do H1 não gera aviso para o H2; LIVRE no Hub remove o aviso do global', async () => {
    const A = doisHubs(); cfg(A, 'JANELA_Recebimento@H1', FECHADA()); const t2 = await abrir(A, 'aud3@x.com'); await t2.nav('matriz'); ok(!t2.$('#v-matriz ' + AVISO), 'aviso do H2 por causa do H1');
    const B = doisHubs(); cfg(B, 'JANELA_Recebimento', FECHADA()); cfg(B, 'JANELA_Recebimento@H1', 'LIVRE'); const t1 = await abrir(B, 'aud1@x.com'); await t1.nav('matriz'); ok(!t1.$('#v-matriz ' + AVISO), 'LIVRE não removeu o aviso');
    const C = doisHubs(); cfg(C, 'JANELA_Recebimento@H1', FECHADA()); const t3 = await abrir(C, 'aud1@x.com'); await t3.nav('matriz'); ok(t3.$('#v-matriz ' + AVISO), 'o H1 deveria ver o próprio aviso');
  });
  await TA('o aviso usa o fuso tz do bootstrap (UTC no simulador) para decidir se está fora da janela', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', FECHADA()); const t = await abrir(A, 'aud1@x.com'); await t.nav('matriz'); ok(t.$('#v-matriz ' + AVISO));
  });

  // ================= aviso no formulário =================
  await TA('Formulário: processo fora da janela mostra o aviso no topo com o intervalo; Expedição (sem janela) não mostra', async () => {
    const A = cenario(); const j = FECHADA(); cfg(A, 'JANELA_Recebimento', j); const t = await abrirForm(A, 'aud1@x.com', 'Recebimento'); const a = t.$('#v-form ' + AVISO);
    ok(a, 'sem aviso no formulário'); const txt = a.textContent.replace(/\s+/g, ' ').trim(); ok(/^Fora da janela de horário/.test(txt), txt); ok(txt.indexOf(j.slice(0, 5) + ' às ' + j.slice(6, 11)) >= 0, txt); ok(txt.indexOf('seu perfil pode auditar') < 0, txt);
    t.set('#v-form [data-f="processo"]', 'Expedição'); await t.idle(); ok(!t.$('#v-form ' + AVISO), 'o aviso deveria sumir ao trocar para um processo sem janela');
  });
  await TA('Formulário: dentro da janela não mostra aviso', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', ABERTA()); const t = await abrirForm(A, 'aud1@x.com', 'Recebimento'); ok(!t.$('#v-form ' + AVISO));
  });
  await TA('Formulário: quem tem auditar_fora_janela (Admin) vê "Fora da janela de horário: seu perfil pode auditar mesmo assim (fica registrado)."', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', FECHADA()); const t = await abrirForm(A, 'owner@x.com', 'Recebimento'); const a = t.$('#v-form ' + AVISO); ok(a, 'sem aviso');
    eq(a.textContent.replace(/\s+/g, ' ').trim(), FORA_PERMITIDO);
  });
  await TA('Formulário: o aviso é só informativo, não bloqueia o botão Finalizar nem a chamada ao servidor', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', FECHADA()); const t = await abrirForm(A, 'aud1@x.com', 'Recebimento'); await escolher(t, 'Ana Souza'); await responderTudo(t);
    ok(!t.$('#bFin').disabled, 'o cliente não deve bloquear'); await t.click('#bFin'); eq(chamadasDe(t, 'salvarAuditoria').length, 1, 'a decisão é do servidor');
  });
  await TA('Formulário: a recusa do servidor aparece para o usuário (mensagem de janela) e o formulário segue aberto com as respostas', async () => {
    const A = cenario(); const j = FECHADA(); cfg(A, 'JANELA_Recebimento', j); const t = await abrirForm(A, 'aud1@x.com', 'Recebimento'); await escolher(t, 'Ana Souza'); await responderTudo(t); await t.click('#bFin');
    ok(t.texto().indexOf('Fora da janela de horário deste processo') >= 0 || t.toast().indexOf('Fora da janela de horário') >= 0, 'a mensagem do servidor não apareceu: ' + t.toast());
    eq(A.hist().d.slice(1).filter((r) => r.some((x) => x !== '' && x !== undefined)).length, 6, 'não deveria ter gravado'); eq(t.erros, []);
  });

  // ================= idiomas =================
  await TA('inglês: título do quadro, textos das seções e aviso da Matriz traduzidos, sem português sobrando no quadro', async () => {
    const A = doisHubs(); const t = await abrirCfg(A, 'sl@x.com', { lang: 'en' }); const q = t.$('#cfgJanela').textContent;
    ok(/Time window per process/.test(q), q.slice(0, 200)); ok(!/Janela de horário|Exceção deste Hub|Sem janela/.test(q), 'sobrou português: ' + q.slice(0, 300)); eq(t.erros, []);
    const B = cenario(); cfg(B, 'JANELA_Recebimento', FECHADA()); const m = await abrir(B, 'aud1@x.com', { lang: 'en' }); await m.nav('matriz'); const a = m.$('#v-matriz ' + AVISO); ok(a, 'sem aviso');
    ok(/^Outside the time window now:/.test(a.textContent.replace(/\s+/g, ' ').trim()), a.textContent); ok(!/Fora da janela/.test(a.textContent));
  });
  await TA('espanhol: título do quadro e aviso da Matriz traduzidos, sem português sobrando', async () => {
    const A = cenario(); const t = await abrirCfg(A, 'owner@x.com', { lang: 'es' }); const q = t.$('#cfgJanela').textContent; ok(/Ventana de horario por proceso/.test(q), q.slice(0, 200)); ok(!/Janela de horário/.test(q), q.slice(0, 300)); eq(t.erros, []);
    const B = cenario(); cfg(B, 'JANELA_Recebimento', FECHADA()); const m = await abrir(B, 'aud1@x.com', { lang: 'es' }); await m.nav('matriz'); const a = m.$('#v-matriz ' + AVISO); ok(a, 'sem aviso');
    ok(/^Fuera de la ventana de horario ahora:/.test(a.textContent.replace(/\s+/g, ' ').trim()), a.textContent); ok(!/Fora da janela/.test(a.textContent));
  });
  await TA('inglês e espanhol: aviso do formulário para quem pode auditar fora da janela', async () => {
    const A = cenario(); cfg(A, 'JANELA_Recebimento', FECHADA());
    const en = await abrirForm(A, 'owner@x.com', 'Recebimento', { lang: 'en' }); eq(en.$('#v-form ' + AVISO).textContent.replace(/\s+/g, ' ').trim(), 'Outside the time window: your profile can still audit (it is logged).');
    const es = await abrirForm(A, 'owner@x.com', 'Recebimento', { lang: 'es' }); const e = es.$('#v-form ' + AVISO).textContent; ok(/^Fuera de la ventana de horario:/.test(e.trim()), e); ok(!/Fora da janela|seu perfil/.test(e), e);
  });
  await TA('inglês: aviso do formulário para quem não pode auditar fora da janela traz o intervalo e nenhum português', async () => {
    const A = cenario(); const j = FECHADA(); cfg(A, 'JANELA_Recebimento', j); const t = await abrirForm(A, 'aud1@x.com', 'Recebimento', { lang: 'en' }); const x = t.$('#v-form ' + AVISO).textContent;
    ok(/^\s*Outside the time window/.test(x), x); ok(x.indexOf(j.slice(0, 5)) >= 0 && x.indexOf(j.slice(6, 11)) >= 0, x); ok(!/Fora da janela| às /.test(x), x);
  });

  // ================= coluna "Não finalizadas" no relatório de auditores (bloco E, parte 2) =================
  // Contrato: aba Auditorias_Nao_Finalizadas (9 colunas, Hub na 9); drawAuditores ganha <th class="num" data-s="n"> entre "Auditorias" e "Por semana"; célula = l.naoFin (0 se não houver).
  const NF = 'Auditorias_Nao_Finalizadas';
  const exigeAbaNF = (A) => ok(A.sheets[NF], 'aba ' + NF + ' inexistente (ABAS não a declara)');
  const linhaNF = (A, id, d, em, hub) => { const dia = A.dia(d); A.sheets[NF].d.push([id, dia, 'Recebimento', '36', em, dia + ' 10:00:00', dia + ' 23:59:30', 'Passo noturno', hub]); };
  function semeiaNaoFin(A) {
    exigeAbaNF(A);
    // aud1: 3 no período (dias -1, -2, -5); aud2: 1 no período (dia -2) e 1 fora (-400)
    [['aud1@x.com', -1], ['aud1@x.com', -2], ['aud1@x.com', -5], ['aud2@x.com', -2], ['aud2@x.com', -400]].forEach((x, i) => linhaNF(A, 'RAS-C' + i, x[1], x[0], ''));
    A.run('limparCache_()');
  }
  const celulasAud = (t) => {
    const ths = t.$$('#v-auditores table thead th'), r = {};
    t.$$('#v-auditores table tbody tr').forEach((tr) => { const td = Array.from(tr.querySelectorAll('td')), nome = td[1] ? td[1].textContent : ''; r[nome.indexOf('Audi Um') === 0 ? 'aud1' : nome.indexOf('Audi Dois') === 0 ? 'aud2' : nome] = td.map((c) => c.textContent.trim()); });
    return { ths: ths, linhas: r };
  };
  async function ranking(A, email, lang) { const t = await abrir(A, email, lang ? { lang: lang } : undefined); await t.nav('auditores'); await t.idle(); return t; }
  for (const [lang, rot] of [['pt', 'Não finalizadas'], ['en', 'Not finished'], ['es', 'No finalizadas']]) {
    await TA('Auditores (' + lang + '): coluna "' + rot + '" entre "Auditorias" e "Por semana", com o número certo por auditor', async () => {
      const A = cenario(); semeiaNaoFin(A); const t = await ranking(A, 'sl@x.com', lang === 'pt' ? '' : lang); const c = celulasAud(t);
      const i = c.ths.findIndex((th) => th.textContent.trim() === rot); ok(i > 0, 'sem a coluna "' + rot + '": ' + c.ths.map((th) => th.textContent.trim()).join(' | '));
      eq([c.ths[i].className.indexOf('num') >= 0, c.ths[i].getAttribute('data-s')], [true, 'n']);
      if (lang === 'pt') eq([c.ths[i - 1].textContent.trim(), c.ths[i + 1].textContent.trim()], ['Auditorias', 'Por semana']);
      else ok(c.ths[i - 1].textContent.trim() !== 'Auditores' && c.ths[i - 1].textContent.trim().length > 0, 'a coluna deve vir depois da de auditorias');
      eq(i, 3, 'posição: depois de #, Auditor e Auditorias');
      eq(c.linhas.aud1[i], '3', 'aud1'); eq(c.linhas.aud2[i], '1', 'aud2 (o de 400 dias atrás fica fora do período)');
      eq(c.linhas.aud1.length, c.ths.length, 'cada linha tem uma célula por cabeçalho'); eq(t.erros, []);
    });
  }
  await TA('Auditores (en/es): o rótulo em português não aparece no cabeçalho em inglês', async () => {
    const A = cenario(); semeiaNaoFin(A); const t = await ranking(A, 'sl@x.com', 'en'); const h = celulasAud(t).ths.map((th) => th.textContent.trim());
    ok(h.indexOf('Não finalizadas') < 0, 'ainda em português: ' + h.join(' | ')); ok(h.indexOf('Not finished') >= 0, 'sem o rótulo em inglês: ' + h.join(' | '));
  });
  await TA('Auditores: sem registros, a célula mostra 0 (nunca vazio nem undefined) para todos os auditores', async () => {
    const A = cenario(); exigeAbaNF(A); const t = await ranking(A, 'sl@x.com'); const c = celulasAud(t);
    const i = c.ths.findIndex((th) => th.textContent.trim() === 'Não finalizadas'); ok(i > 0, 'sem a coluna');
    Object.keys(c.linhas).forEach((k) => eq(c.linhas[k][i], '0', k)); ok(t.$('#v-auditores').textContent.indexOf('undefined') < 0, 'apareceu undefined');
  });
  await TA('Auditores: com Hubs, o Hub 1 não soma na coluna os registros do Hub 2', async () => {
    const A = doisHubs(); exigeAbaNF(A); linhaNF(A, 'RAS-H1', -1, 'aud1@x.com', 'H1'); linhaNF(A, 'RAS-H2', -1, 'aud1@x.com', 'H2'); A.run('limparCache_()');
    const t = await ranking(A, 'sl@x.com'); const c = celulasAud(t); const i = c.ths.findIndex((th) => th.textContent.trim() === 'Não finalizadas'); ok(i > 0, 'sem a coluna'); eq(c.linhas.aud1[i], '1');
  });

  console.log('Cliente v11 bloco E (janela de horário): ' + R.ok + ' passaram, ' + R.f.length + ' falharam');
  R.f.forEach((x) => console.log('  FALHA: ' + x)); process.exit(R.f.length ? 1 : 0);
})();
