/* ============================================================
   v11 (R5): janela de horário por processo.
   Linhas em Configuracoes: JANELA_<processo> (padrão global) e JANELA_<processo>@<ID_Hub> (exceção do Hub; LIVRE = sem janela no Hub).
   Valor: HH:MM-HH:MM|1,2,3 (dias ISO, 1 = segunda; sem dias = todos). Faixa que cruza a meia-noite usa o dia em que começa.
   Quem decide é o servidor; o navegador só avisa.
   ============================================================ */
const JANELA_PREF = 'JANELA_', JANELA_LIVRE = 'LIVRE', JANELA_LOG_SEG = 600;
const MSG_FORA_JANELA = 'Fora da janela de horário deste processo';
const MSG_JANELA_FORMATO = 'Use o formato HH:MM-HH:MM (início diferente do fim) e, se quiser, |dias de 1 a 7 sem repetir.';

/** Função pura: texto -> { ini, fim (minutos do dia), dias } ou null (vazio, LIVRE ou inválido). */
function lerJanela_(txt) {
  const m = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})(?:\|([1-7](?:,[1-7])*))?$/.exec(String(txt == null ? '' : txt).trim());
  if (!m) return null;
  const h1 = Number(m[1]), m1 = Number(m[2]), h2 = Number(m[3]), m2 = Number(m[4]);
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null;
  const ini = h1 * 60 + m1, fim = h2 * 60 + m2;
  if (ini === fim) return null;
  const dias = m[5] ? m[5].split(',').map(Number) : [1, 2, 3, 4, 5, 6, 7];
  if (dias.some(function (d, i) { return dias.indexOf(d) !== i; })) return null;
  return { ini: ini, fim: fim, dias: dias.slice().sort() };
}
/** Agora (ou d) no fuso do script: dia ISO (1 = segunda) e minutos desde 0h. */
function agoraSP_(d) {
  const t = fmt_(d || new Date()), ymd = t.slice(0, 10);
  return { ymd: ymd, dia: new Date(ymd + 'T00:00:00Z').getUTCDay() || 7, min: Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16)) };
}
/** Função pura. Início inclusivo, fim exclusivo; j nulo = sempre aberta. */
function janelaAberta_(j, ag) {
  if (!j) return true;
  const tem = function (dia) { return j.dias.indexOf(dia) > -1; };
  if (j.ini < j.fim) return tem(ag.dia) && ag.min >= j.ini && ag.min < j.fim;
  return (tem(ag.dia) && ag.min >= j.ini) || (tem(ag.dia === 1 ? 7 : ag.dia - 1) && ag.min < j.fim);
}
function hhmm_(min) { return ('0' + Math.floor(min / 60)).slice(-2) + ':' + ('0' + (min % 60)).slice(-2); }
/** Textos crus: global e do Hub pedido (nunca de outro Hub). Chave repetida: vale a primeira linha. */
function janelasCrus_(hub) {
  const g = {}, h = {};
  lerAba_('Configuracoes').forEach(function (r) {
    const k = String(r.Parametro || '').trim(), i = k.indexOf('@'), base = i < 0 ? k : k.slice(0, i);
    if (base.indexOf(JANELA_PREF) !== 0) return;
    const proc = base.slice(JANELA_PREF.length);
    if (PROCESSOS.indexOf(proc) < 0) return;
    const v = String(r.Valor == null ? '' : r.Valor).trim();
    if (i < 0) { if (!(proc in g)) g[proc] = v; } else if (hub && k.slice(i + 1) === hub && !(proc in h)) h[proc] = v;
  });
  return { g: g, h: h };
}
/** Texto efetivo de cada processo: exceção válida do Hub (LIVRE = '') > global válido > '' (sem janela). */
function janelasEfetivas_(cr) {
  const out = {};
  PROCESSOS.forEach(function (p) {
    const h = cr.h[p];
    if (h !== undefined && h.toUpperCase() === JANELA_LIVRE) out[p] = '';
    else if (h !== undefined && lerJanela_(h)) out[p] = h;
    else out[p] = lerJanela_(cr.g[p]) ? cr.g[p] : '';
  });
  return out;
}
function janelasHub_() { return janelasEfetivas_(janelasCrus_(hubsAtivos_() ? hubAtual_() : '')); }
/** null = pode auditar agora. Senão { msg, livre } (livre: tem auditar_fora_janela). Rascunho iniciado dentro da janela libera. */
function foraDaJanela_(u, proc, rascIni) {
  const j = lerJanela_(janelasHub_()[proc]);
  if (!j || janelaAberta_(j, agoraSP_())) return null;
  if (rascIni && janelaAberta_(j, agoraSP_(d_(rascIni)))) return null;
  return { msg: MSG_FORA_JANELA + ' (' + hhmm_(j.ini) + ' às ' + hhmm_(j.fim) + ').', livre: tem_(u, 'auditar_fora_janela') };
}
/** Recusa no log no máximo a cada 10 minutos por usuário e processo. Falha aqui não muda a recusa. */
function logRecusaJanela_(u, proc) {
  try {
    const c = CacheService.getScriptCache(), k = 'janrec:' + u.email + ':' + proc;
    if (c.get(k)) return;
    c.put(k, '1', JANELA_LOG_SEG);
    logAtiv_(u, 'Auditoria recusada fora da janela', proc, 'Recusa fora da janela de horário (registrada no máximo a cada 10 minutos).');
  } catch (e) { falhaLog_('log da recusa fora da janela', e); }
}
/** Mesmas regras de quem edita dos parâmetros de feedback (podeParamsFb_). */
function getJanelas() {
  const a = exigirPerm_('config'), pode = podeParamsFb_(a), hub = a.hubOn ? a.hub : '', cr = janelasCrus_(hub);
  return { ok: true, global: cr.g, doHub: cr.h, efetivo: janelasEfetivas_(cr), hub: hub, podeGlobal: pode.global, podeHub: pode.hub };
}
/** p = { escopo: 'global' | 'hub', valores: { processo: texto } }. Só os processos enviados mudam. '' remove a linha; LIVRE só no Hub. */
function salvarJanelas(p) {
  const a = exigirPerm_('config'), pode = podeParamsFb_(a);
  p = p || {};
  const escopo = p.escopo === 'global' || p.escopo === 'hub' ? p.escopo : '';
  if (!escopo || !p.valores || typeof p.valores !== 'object' || Array.isArray(p.valores)) return { ok: false, msg: 'Pedido inválido.' };
  if (escopo === 'global' && !pode.global) throw new Error('O padrão global só pode ser alterado pelo Admin global.');
  if (escopo === 'hub' && !pode.hub) throw new Error('Seu perfil não pode alterar as janelas de horário do Hub.');
  const hub = escopo === 'hub' ? a.hub : '', erros = {}, grava = [];
  PROCESSOS.forEach(function (proc) {
    if (!(proc in p.valores)) return;
    const v = p.valores[proc], chave = JANELA_PREF + proc + (hub ? '@' + hub : '');
    if (typeof v !== 'string') { erros[proc] = MSG_JANELA_FORMATO; return; }
    const t = v.trim();
    if (t === '') { grava.push([chave, '']); return; }
    if (t.toUpperCase() === JANELA_LIVRE) {
      if (escopo === 'hub') grava.push([chave, JANELA_LIVRE]); else erros[proc] = '"Sem janela" só vale para a exceção do Hub.';
      return;
    }
    if (!lerJanela_(t)) { erros[proc] = MSG_JANELA_FORMATO; return; }
    grava.push([chave, t]);
  });
  if (Object.keys(erros).length) return { ok: false, erros: erros };
  if (!grava.length) return { ok: false, msg: 'Nada para salvar.' };
  gravarCfgLinhas_(a, 'salvar janelas de horário', grava, 'Janelas de horário salvas', hub || 'global');
  return Object.assign(getJanelas(), { ok: true });
}
/** Bootstrap: janela efetiva (só as definidas) dos processos que o usuário pode auditar. Falha aqui não derruba a tela: sem aviso, o servidor ainda decide. */
function janelasDoUsuario_(procs) {
  const out = {};
  try { const ef = janelasHub_(); procs.forEach(function (p) { if (ef[p]) out[p] = ef[p]; }); } catch (e) { falhaLog_('janelas no bootstrap', e); }
  return out;
}

/* ============================================================
   v11 (R5, parte 2): rascunho de processo com janela vale só no dia em que foi aberto (até 23:59).
   Depois é excluído e registrado em Auditorias_Nao_Finalizadas (só de acréscimo, um registro por ID de rascunho).
   A janela é a efetiva do Hub do rascunho no momento da verificação.
   ============================================================ */
const NAO_FIN = 'Auditorias_Nao_Finalizadas';
/** r: { Processo, Timestamp_Inicio }; ef: janelas efetivas do Hub do rascunho. */
function rascunhoVencidoJanela_(r, ef) { return !!lerJanela_((ef || {})[r.Processo]) && tsStr_(r.Timestamp_Inicio).slice(0, 10) < hoje_(); }
/** Registra os rascunhos (sem repetir ID já registrado: a aba é só de acréscimo e a nova tentativa não duplica). Hub null = carimbo do servidor. */
function registrarNaoFin_(linhas, origem) {
  if (!linhas.length) return;
  const s = aba_(NAO_FIN), n = s.getLastRow() - 1, ja = {};
  if (n > 0) s.getRange(2, 1, n, 1).getValues().forEach(function (l) { ja[String(l[0])] = 1; });
  const agora = agora_(), novas = linhas.filter(function (r) { return !ja[r.ID_Rascunho]; }).map(function (r) {
    const t = tsStr_(r.Timestamp_Inicio);
    return [r.ID_Rascunho, t.slice(0, 10), r.Processo, r.Doca_Cluster, emailDe_(r.Auditor_Email), t, agora, origem, r.Hub === undefined ? null : r.Hub];
  });
  if (novas.length) anexarLinhas_(NAO_FIN, novas);
}
/** Exclui as linhas de rascunho dadas, registrando antes as vencidas. Se a exclusão falhar, o registro fica (o relatório não conta duas vezes) e a próxima tentativa só exclui. Chamar com a trava. */
function excluirRascunhosRegistrando_(todas, vencidas, origem) {
  registrarNaoFin_(vencidas, origem);
  if (vencidas.length) { try { bumpHv_(); } catch (e) { falhaLog_('cache após auditoria não finalizada', e); } }
  const rs = aba_('Auditorias_Rascunho');
  apagarLinhasEmFaixas_(rs, todas.map(function (x) { return x._row; }));
}
/** Apaga as linhas dadas com uma chamada por faixa contígua (de baixo para cima, para as posições não mudarem). */
function apagarLinhasEmFaixas_(s, linhas) {
  const v = linhas.slice().sort(function (p, q) { return q - p; }).filter(function (r, i, a) { return a.indexOf(r) === i; });
  for (let i = 0; i < v.length;) {
    let j = i;
    while (j + 1 < v.length && v[j + 1] === v[j] - 1) j++;
    s.deleteRows(v[j], j - i + 1);
    i = j + 1;
  }
}
/** Passo noturno: todos os Hubs (o Hub vem da linha do rascunho). Lê só as colunas de chave (A a E) e a do Hub, nunca o JSON. */
function encerrarRascunhosNoturno_() {
  return comLock_(function () {
    const s = aba_('Auditorias_Rascunho'), n = s.getLastRow() - 1, on = hubsAtivos_();
    if (n < 1) return 0;
    const v = s.getRange(2, 1, n, 5).getValues(), hv = on ? s.getRange(2, HUB_ABAS.Auditorias_Rascunho, n, 1).getValues() : null, ef = {}, venc = [];
    v.forEach(function (l, i) {
      const hub = on ? String(hv[i][0]).trim() : '';
      if (on && !hub) return; // linha sem Hub é invisível para todos: fica para a limpeza do arquivamento
      if (!(hub in ef)) ef[hub] = janelasEfetivas_(janelasCrus_(hub));
      const r = { _row: i + 2, ID_Rascunho: String(l[0]), Timestamp_Inicio: tsStr_(l[1]), Auditor_Email: emailDe_(l[2]), Processo: String(l[3]), Doca_Cluster: String(l[4]), Hub: hub };
      if (rascunhoVencidoJanela_(r, ef[hub])) venc.push(r);
    });
    excluirRascunhosRegistrando_(venc, venc, 'Passo noturno');
    return venc.length;
  });
}
/** Relatório de auditores: não finalizadas por e-mail no período (aba nova + rascunhos vencidos ainda na aba), sem contar o mesmo ID duas vezes. */
function naoFinPorAuditor_(a, f) {
  const out = {}, vistos = {};
  const conta = function (id, email, proc, dia) {
    if (vistos[id] || dia < f.de || dia > f.ate || !procPermitido_(a, proc) || (f.processo && f.processo !== proc)) return;
    vistos[id] = 1; const e = emailDe_(email); out[e] = (out[e] || 0) + 1;
  };
  lerDireto_(NAO_FIN).forEach(function (r) { conta(String(r.ID_Rascunho), r.Auditor_Email, String(r.Processo), tsStr_(r.Dia).slice(0, 10)); });
  const s = aba_('Auditorias_Rascunho'), n = s.getLastRow() - 1, on = hubsAtivos_(), h = hubAtual_();
  if (n < 1 || (on && !h)) return out;
  const ef = janelasHub_(), v = s.getRange(2, 1, n, 5).getValues(), hv = on ? s.getRange(2, HUB_ABAS.Auditorias_Rascunho, n, 1).getValues() : null;
  v.forEach(function (l, i) {
    if (on && String(hv[i][0]).trim() !== h) return;
    const r = { Processo: String(l[3]), Timestamp_Inicio: tsStr_(l[1]) };
    if (rascunhoVencidoJanela_(r, ef)) conta(String(l[0]), l[2], r.Processo, r.Timestamp_Inicio.slice(0, 10));
  });
  return out;
}
