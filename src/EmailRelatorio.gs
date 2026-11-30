/* ============================================================
   Relatório por e-mail, gatilhos agendados e passo noturno.
   (dividido do Code.gs/Obrigacoes.gs na v10.6: mesmo código, organizado por domínio.
   No Apps Script todos os .gs compartilham o escopo global; a ordem dos arquivos não importa aqui,
   porque as constantes de topo deste arquivo são literais.)
   ============================================================ */
/* ---------- relatório por e-mail (v7) ---------- */
const MAIL_REL = {
  pt: {
    assunto: 'Relatório de auditorias - Process Check', titulo: 'Relatório de auditorias', periodo: 'Período', escopo: 'Dados do seu perfil',
    todos: 'Todos os dados', time: 'Equipe de {0}', proprias: 'Somente as auditorias que você realizou', so: 'Somente {0}',
    total: 'Auditorias', media: 'Nota média', meta: 'Meta', conf: 'Em conformidade', obs: 'Em observação', bad: 'Em inconformidade', crit: 'Com item crítico reprovado', pend: 'Sem auditoria no período',
    vs: 'vs. período anterior', semBase: 'sem base de comparação', pp: 'Pontos', pr: 'Por processo', col: 'Processo', n: 'Auditorias', nota: 'Média', of: 'Principais ofensores', ofLinha: '{0} falhas em {1} auditorias ({2}%)',
    aten: 'Prioridade de verificação', vazio: 'Nenhuma auditoria no seu escopo neste período.', botao: 'Abrir o sistema', rodape: 'Você recebe este e-mail porque foi incluído(a) no envio de relatórios. Ele mostra apenas os dados que o seu perfil autoriza. Para sair da lista, fale com o administrador do sistema.',
    freq: { Diario: 'diário', Semanal: 'semanal', Mensal: 'mensal' }
  },
  en: {
    assunto: 'Audit report - Process Check', titulo: 'Audit report', periodo: 'Period', escopo: 'Data of your profile',
    todos: 'All data', time: 'Team of {0}', proprias: 'Only the audits you performed', so: 'Only {0}',
    total: 'Audits', media: 'Average score', meta: 'Target', conf: 'Compliant', obs: 'Under observation', bad: 'Non-compliant', crit: 'With failed critical item', pend: 'Not audited in the period',
    vs: 'vs. previous period', semBase: 'no baseline to compare', pp: 'pts', pr: 'By process', col: 'Process', n: 'Audits', nota: 'Average', of: 'Top offenders', ofLinha: '{0} failures in {1} audits ({2}%)',
    aten: 'Priority to check', vazio: 'No audits in your scope for this period.', botao: 'Open the system', rodape: 'You receive this e-mail because you were added to the report mailing list. It only shows the data your profile allows. To leave the list, contact the system administrator.',
    freq: { Diario: 'daily', Semanal: 'weekly', Mensal: 'monthly' }
  },
  es: {
    assunto: 'Informe de auditorías - Process Check', titulo: 'Informe de auditorías', periodo: 'Período', escopo: 'Datos de su perfil',
    todos: 'Todos los datos', time: 'Equipo de {0}', proprias: 'Solo las auditorías que usted realizó', so: 'Solo {0}',
    total: 'Auditorías', media: 'Nota promedio', meta: 'Meta', conf: 'Conformes', obs: 'En observación', bad: 'No conformes', crit: 'Con ítem crítico reprobado', pend: 'Sin auditoría en el período',
    vs: 'vs. período anterior', semBase: 'sin base de comparación', pp: 'pts', pr: 'Por proceso', col: 'Proceso', n: 'Auditorías', nota: 'Promedio', of: 'Principales infractores', ofLinha: '{0} fallas en {1} auditorías ({2}%)',
    aten: 'Prioridad de verificación', vazio: 'No hay auditorías en su alcance en este período.', botao: 'Abrir el sistema', rodape: 'Usted recibe este correo porque fue incluido(a) en el envío de informes. Solo muestra los datos que su perfil autoriza. Para salir de la lista, hable con el administrador del sistema.',
    freq: { Diario: 'diario', Semanal: 'semanal', Mensal: 'mensual' }
  }
};
const COR_FAIXA = { verde: '#16A34A', observacao: '#F59E0B', vermelho: '#DC2626' };
function fmtMail_(t, args) { return String(t).replace(/\{(\d)\}/g, function (x, i) { return esc_(args[Number(i)]); }); }
/** Período do relatório: o dia de hoje (diário), os 7 dias (semanal) ou os 30 dias (mensal) terminando hoje. O envio agendado sai às 22h, depois das auditorias do dia. */
function periodoEmail_(freq) {
  const ate = hoje_(), dias = freq === 'Mensal' ? 30 : freq === 'Semanal' ? 7 : 1;
  return { de: addDias_(ate, -(dias - 1)), ate: ate };
}
function devidoHoje_(freq) {
  const d = new Date(hoje_() + 'T00:00:00Z');
  return freq === 'Diario' || (freq === 'Semanal' && d.getUTCDay() === 1) || (freq === 'Mensal' && d.getUTCDate() === 1);
}
function escopoTexto_(a, m) {
  const e = a.escopo;
  let t = e.modo === 'todos' ? m.todos : e.modo === 'time' ? fmtMail_(m.time, [a.nome]) : m.proprias;
  const lim = e.processos.filter(function (p) { return PROCESSOS.indexOf(p) > -1; }).concat(e.turnos);
  if (lim.length) t += ' · ' + fmtMail_(m.so, [lim.join(', ')]);
  return t;
}
/** Monta o e-mail com os dados que o perfil do DESTINATÁRIO enxerga (usa o mesmo portão único de dados dos relatórios). */
function montarEmailRel_(a, idioma, per) {
  const m = MAIL_REL[idiomaOk_(idioma)], cfg = config_(), f = filtros_({ de: per.de, ate: per.ate });
  const g = relGeral_(a, f, cfg), A = g.A, B = g.B, url = urlApp_();
  const cel = function (rot, val, cor) {
    return '<td style="padding:10px 8px;text-align:center;border:1px solid #E4E7EB;border-radius:6px"><div style="font-size:11px;color:#6B7280">' + esc_(rot) + '</div><div style="font-size:20px;font-weight:bold;color:' + (cor || '#1F2328') + '">' + esc_(val) + '</div></td>';
  };
  const dif = A.total && B.total ? round1_(A.media - B.media) : null;
  const cmp = dif === null ? m.semBase : (dif > 0 ? '+' : '') + dif.toFixed(1) + ' ' + m.pp + ' ' + m.vs;
  const fxA = faixa_(A.media, cfg);
  const kpis = '<table role="presentation" width="100%" cellpadding="0" cellspacing="6" border="0"><tr>'
    + cel(m.total, A.total) + cel(m.media, A.total ? A.media.toFixed(1) + '%' : '-', A.total ? COR_FAIXA[fxA] : '') + cel(m.meta, cfg.NOTA_MEDIA_PCT + '%') + '</tr><tr>'
    + cel(m.conf, A.conf, COR_FAIXA.verde) + cel(m.obs, A.obs, COR_FAIXA.observacao) + cel(m.bad, A.bad, COR_FAIXA.vermelho) + '</tr><tr>'
    + cel(m.crit, A.crit) + cel(m.pend, A.pend) + '<td></td></tr></table>';
  let corpo = '';
  if (A.total) {
    const procs = PROCESSOS.filter(function (p) { return A.pp[p]; });
    corpo += '<div style="font-size:12px;color:#6B7280;margin:4px 0 12px">' + esc_(cmp) + '</div>' + kpis
      + '<div style="font-size:14px;font-weight:bold;margin:18px 0 6px">' + esc_(m.pr) + '</div>'
      + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;border-collapse:collapse"><tr style="color:#6B7280;font-size:11px"><td style="padding:4px 0">' + esc_(m.col) + '</td><td align="right">' + esc_(m.n) + '</td><td align="right">' + esc_(m.nota) + '</td></tr>'
      + procs.map(function (p) {
        const x = A.pp[p];
        return '<tr><td style="padding:6px 0;border-top:1px solid #EEF0F2"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:' + COR_FAIXA[faixa_(x.media, cfg)] + ';margin-right:8px"></span>' + esc_(p) + '</td><td align="right" style="border-top:1px solid #EEF0F2">' + x.n + '</td><td align="right" style="border-top:1px solid #EEF0F2;font-weight:bold">' + x.media.toFixed(1) + '%</td></tr>';
      }).join('') + '</table>';
    if (g.ofd.length) {
      corpo += '<div style="font-size:14px;font-weight:bold;margin:18px 0 6px">' + esc_(m.of) + '</div><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7">'
        + g.ofd.slice(0, 5).map(function (o) {
          const t = traducoesItens_(o.proc)[o.id] || {}, nome = (idiomaOk_(idioma) === 'en' ? t.en : idiomaOk_(idioma) === 'es' ? t.es : '') || o.id;
          return '<li><b>' + esc_(o.proc + ' › ' + nome) + '</b> - ' + fmtMail_(m.ofLinha, [o.nc, o.aud, o.taxa]) + '</li>';
        }).join('') + '</ul>';
    }
    const aten = Object.keys(A.dc).map(function (k) { return [k, A.dc[k].media]; }).filter(function (x) { return x[1] < cfg.NOTA_MEDIA_PCT; }).sort(function (x, y) { return x[1] - y[1]; }).slice(0, 3);
    if (aten.length) {
      corpo += '<div style="font-size:14px;font-weight:bold;margin:18px 0 6px">' + esc_(m.aten) + '</div><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7">'
        + aten.map(function (x) { return '<li>' + esc_(x[0]) + ' - ' + x[1].toFixed(1) + '%</li>'; }).join('') + '</ul>';
    }
  } else corpo += '<p style="font-size:14px;color:#6B7280">' + esc_(m.vazio) + '</p>';
  // v11 (bloco H): seção por auditor e meta diária, do mesmo escopo do destinatário (auditorias_ com o acesso dele); código em EmailDetalhe.gs
  const det = secoesDetalhe_(a, idioma, per, auditorias_(a, f, true), cfg, f);
  const intervalo = per.de === per.ate ? per.de : per.de + ' a ' + per.ate;
  const md = MAIL_DET[idiomaOk_(idioma)];
  // moldura e corpo são montados UMA vez; o aviso de tamanho só troca o topo (pre + aviso + pos)
  const pre = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F4F5F7;padding:24px 0"><tr><td align="center">'
    + '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background:#FFFFFF;border:1px solid #E4E7EB;border-radius:10px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1F2328">'
    + '<tr><td style="background:#D9441A;padding:18px 28px;color:#FFFFFF;font-size:15px;font-weight:bold">Process Check</td></tr>';
  const pos = function (corpoHtml) {
    return '<tr><td style="padding:26px 28px 4px"><div style="font-size:22px;font-weight:bold">' + esc_(m.titulo) + '</div>'
    + '<div style="font-size:13px;color:#6B7280;margin-top:6px">' + esc_(m.periodo) + ': ' + esc_(intervalo) + '<br>' + esc_(m.escopo) + ': ' + esc_(escopoTexto_(a, m)) + '</div></td></tr>'
    + '<tr><td style="padding:8px 28px 8px">' + corpoHtml + '</td></tr>'
    + (url ? '<tr><td style="padding:14px 28px 6px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#D9441A" style="border-radius:6px"><a href="' + esc_(url) + '" style="display:inline-block;padding:11px 22px;color:#FFFFFF;font-size:14px;font-weight:bold;text-decoration:none">' + esc_(m.botao) + '</a></td></tr></table></td></tr>' : '')
    + '<tr><td style="padding:20px 28px 24px;font-size:11px;color:#9AA3AD;border-top:1px solid #EEF0F2">' + esc_(m.rodape) + '</td></tr></table></td></tr></table>';
  };
  const posCompleto = pos(corpo + det.html);
  let html = pre + posCompleto;
  const grande = bytesUtf8_(html) > EMAIL_HTML_MAX;
  if (grande) html = pre + avisoTopoHtml_(md.avisoGrande, md, url) + posCompleto; // nada é cortado: só o aviso no topo
  const txtAntes = [m.titulo, m.periodo + ': ' + intervalo, m.escopo + ': ' + escopoTexto_(a, m), '',
    m.total + ': ' + A.total, m.media + ': ' + (A.total ? A.media.toFixed(1) + '%' : '-') + ' (' + m.meta + ' ' + cfg.NOTA_MEDIA_PCT + '%)', m.conf + ': ' + A.conf, m.obs + ': ' + A.obs, m.bad + ': ' + A.bad, m.crit + ': ' + A.crit, m.pend + ': ' + A.pend,
    ''];
  const txtDepois = ['', url ? m.botao + ': ' + url : '', '', m.rodape];
  const texto = function (aviso) { return txtAntes.concat(aviso ? [aviso, ''] : [], det.texto, txtDepois).join('\n'); };
  // versão resumida (reenvio quando o MailApp recusa por tamanho): sem as tabelas de linhas dos auditores, com aviso e link no topo
  const resumir = function () { return { html: pre + avisoTopoHtml_(md.avisoResumo, md, url) + pos(corpo + det.htmlResumo()), texto: texto(md.avisoResumo + (url ? ' ' + url : '')) }; };
  return { assunto: m.assunto + ' (' + intervalo + ')', html: html, texto: texto(grande ? md.avisoGrande + (url ? ' ' + url : '') : ''), total: A.total, grande: grande, parcial: det.parcial, resumir: resumir };
}
function linhasEmailRel_() {
  return lerDireto_('Cad_Relatorio_Email').filter(function (r) { return String(r.Email || '').trim(); });
}
/** Envia a UM destinatário. Nunca lança erro: devolve { ok, motivo } para que uma falha não derrube os outros envios. */
function enviarUmRel_(a, reg, agendado) {
  const email = emailDe_(reg.Email), freq = FREQS.indexOf(reg.Frequencia) > -1 ? reg.Frequencia : 'Semanal';
  const ctxAntes = HUB_CTX; // acessoDe_ troca o contexto para o Hub do destinatário: quem chamou recebe o seu de volta (finally)
  try {
    const dest = acessoDe_(email);
    if (!dest.ok) return { email: email, ok: false, motivo: 'sem_acesso' };
    if (dest.telas.indexOf('geral') < 0) return { email: email, ok: false, motivo: 'sem_tela' };
    if (dest.hubOn && !dest.hub) return { email: email, ok: false, motivo: 'sem_hub' };
    if (typeof MailApp.getRemainingDailyQuota === 'function' && MailApp.getRemainingDailyQuota() < 1) return { email: email, ok: false, motivo: 'cota' };
    const per = periodoEmail_(freq), msg = montarEmailRel_(dest, reg.Idioma, per);
    const enviarMsg = function (x) { MailApp.sendEmail({ to: email, subject: msg.assunto, body: x.texto, htmlBody: x.html, name: 'Process Check' }); };
    let resumido = false, tamanho = 0;
    try { enviarMsg(msg); } catch (eEnvio) {
      // o MailApp recusou por tamanho: reenvia na hora a versão resumida (com aviso e link); outro erro segue como falha
      tamanho = bytesUtf8_(msg.html) + bytesUtf8_(msg.texto);
      if (!erroDeTamanho_(eEnvio, tamanho)) throw eEnvio;
      enviarMsg(msg.resumir());
      resumido = true;
    }
    // o e-mail já saiu: se só a gravação da data falhar, o envio continua contando como feito (e a falha vai para o log).
    // Só o envio agendado grava a data: um "Enviar agora" feito de dia sai parcial e não pode bloquear o envio completo das 22h.
    if (agendado) {
      try {
        comLock_(function () { // relê dentro do lock: uma exclusão de destinatário no meio do lote desloca as linhas
          const row = lerDireto_('Cad_Relatorio_Email').find(function (x) { return emailDe_(x.Email) === email; });
          if (row) aba_('Cad_Relatorio_Email').getRange(row._row, 5).setNumberFormat('@').setValue(agora_());
        });
      } catch (e0) {
        try { registrar_(a, 'Relatório enviado, data do envio não gravada', email, String(e0 && e0.message || e0)); } catch (e00) { falhaLog_('registrar a data do envio não gravada (' + email + ')', e00); }
      }
    }
    try {
      const base = 'Período: ' + per.de + ' a ' + per.ate + '; Idioma: ' + idiomaOk_(reg.Idioma) + (msg.parcial ? '; Parcial: a meta diária não pôde ser carregada' : '');
      if (resumido) registrar_(a, 'Relatório por e-mail enviado resumido', email, base + '; Enviado em versão resumida porque o MailApp recusou o tamanho original (' + tamanho + ' bytes)');
      else registrar_(a, 'Relatório por e-mail enviado', email, base);
    } catch (e1) { falhaLog_('registrar o envio do relatório (' + email + ')', e1); }
    return { email: email, ok: true, motivo: '', parcial: !!msg.parcial, resumido: resumido };
  } catch (e) {
    try { registrar_(a, 'Relatório por e-mail não enviado', email, String(e && e.message || e)); } catch (e2) { falhaLog_('registrar a falha do relatório (' + email + ')', e2); }
    return { email: email, ok: false, motivo: 'erro' }; // o detalhe fica no log; o cliente só recebe 'erro'
  } finally { HUB_CTX = ctxAntes; }
}
/**
 * Gatilhos do projeto para uma função, ou null se a consulta falhar (contada no Log).
 * null é "não sei": quem decide criar ou rodar algo com base nisso não age, para não duplicar gatilho nem execução.
 */
function gatilhosDe_(funcao, lista) {
  const doGoogle = function (t) { return t.getHandlerFunction() === funcao; };
  if (lista) return lista.filter(doGoogle); // lista já lida (estadoGatilhos_): sem nova consulta ao Google
  try { return ScriptApp.getProjectTriggers().filter(doGoogle); } catch (e) { falhaLog_('consultar gatilhos de ' + funcao, e); return null; }
}
function triggerRel_() { return gatilhosDe_('enviarRelatoriosAgendados') || []; } // só para exibir na tela
function gatilhosOuErro_(funcao) {
  const g = gatilhosDe_(funcao);
  if (g === null) throw new Error('Não foi possível consultar os gatilhos do Google agora; nada foi alterado. Tente de novo em instantes.');
  return g;
}
/** Troca os gatilhos diários de uma função: cria o novo ANTES de apagar os antigos (se a criação falhar, os antigos continuam). */
function recriarGatilhoDiario_(funcao) {
  const velhos = gatilhosOuErro_(funcao);
  ScriptApp.newTrigger(funcao).timeBased().everyDays(1).atHour(HORA_ENVIO_REL).create();
  velhos.forEach(function (t) { ScriptApp.deleteTrigger(t); });
}
/* v11 (R10): gatilhos visíveis. As três rotinas agendadas do projeto, na ordem em que aparecem na tela. */
const HORA_ENVIO_REL = 22;
const HORA_ARQUIVO_LOG = 3; // definida aqui (e não em Log.gs) porque GATILHOS_ROTINAS a lê já na carga; Log.gs usa em tempo de execução
const GATILHOS_ROTINAS = [
  { id: 'rel', funcao: 'enviarRelatoriosAgendados', hora: HORA_ENVIO_REL, chave: 'ULT_EXEC_REL' },
  { id: 'noturno', funcao: 'passoNoturno', hora: HORA_ENVIO_REL, chave: 'ULT_EXEC_NOTURNO' },
  { id: 'log', funcao: 'arquivarLog', hora: HORA_ARQUIVO_LOG, chave: 'ULT_EXEC_LOG' }
];
const ATOR_SISTEMA = { nome: 'Sistema', email: 'sistema', perfil: 'Sistema', hub: '*' };
const SELO_GATILHOS_S = 600;
const SELO_GATILHOS_DESCONHECIDO_S = 60; // com algum estado desconhecido o selo dura pouco: a consulta ao Google pode voltar logo
/** Última execução gravada; null = nunca rodou; { ilegivel: true } = a propriedade existe, mas não dá para ler (a falha é contada). */
function ultimaExec_(chave) {
  try { const o = JSON.parse(PropertiesService.getScriptProperties().getProperty(chave) || 'null'); return o && typeof o === 'object' ? o : null; } catch (e) { falhaLog_('ler última execução (' + chave + ')', e); return { ilegivel: true }; }
}
/** Grava a última execução agendada; nunca derruba a rotina (a falha só é contada). */
function gravarUltExec_(chave, ok, detalhe) {
  try { PropertiesService.getScriptProperties().setProperty(chave, JSON.stringify({ em: agora_(), ok: !!ok, detalhe: String(detalhe == null ? '' : detalhe).slice(0, 300) })); } catch (e) { falhaLog_('gravar a última execução (' + chave + ')', e); }
}
/** Adiamentos, bloqueios e falhas das rotinas agendadas também vão ao Log_Atividade, como Sistema no Hub global. */
function logSistema_(acao, alvo, detalhe) { logAtiv_(ATOR_SISTEMA, acao, alvo, detalhe); } // só Log_Atividade (Hub '*'); logAtiv_ não lança e conta a falha
/**
 * Estado de cada gatilho: ligado, desligado ou desconhecido (a consulta ao Google falhou), quantidade (duplicados) e última execução.
 * Uma única consulta a ScriptApp.getProjectTriggers() para as três rotinas. semUltima: o selo do menu não precisa das últimas execuções.
 */
function estadoGatilhos_(semUltima) {
  let todos = null;
  try { todos = ScriptApp.getProjectTriggers(); } catch (e) { falhaLog_('consultar gatilhos do projeto', e); }
  return GATILHOS_ROTINAS.map(function (r) {
    const g = todos === null ? null : gatilhosDe_(r.funcao, todos);
    const o = { id: r.id, funcao: r.funcao, hora: r.hora, estado: g === null ? 'desconhecido' : (g.length ? 'ligado' : 'desligado'), qtd: g === null ? 0 : g.length };
    o.ultima = semUltima ? null : ultimaExec_(r.chave);
    return o;
  });
}
/** Há aviso quando o relatório foi ligado (REL_AGENDA_LIGADA = Sim) e o gatilho dele ou o do passo noturno sumiu. Desconhecido não avisa. */
function gatilhoFaltando_(itens) {
  if (PropertiesService.getScriptProperties().getProperty('REL_AGENDA_LIGADA') !== 'Sim') return false;
  return itens.some(function (x) { return (x.id === 'rel' || x.id === 'noturno') && x.estado === 'desligado'; });
}
function limparSeloGatilhos_() { try { CacheService.getScriptCache().remove('gat:falta'); } catch (e) { /* expira em 10 min */ } }
/** Selo do menu (pulso): cache de 10 min, para não consultar os gatilhos do Google a cada pulso. */
function seloGatilhos_() {
  const c = CacheService.getScriptCache(); let v = null;
  try { v = c.get('gat:falta'); } catch (e) { v = null; }
  if (v === null || v === undefined) {
    const estados = estadoGatilhos_(true); // o selo não lê as últimas execuções
    v = gatilhoFaltando_(estados) ? 'S' : 'N';
    const desconhecido = estados.some(function (x) { return x.estado === 'desconhecido'; });
    try { c.put('gat:falta', v, desconhecido ? SELO_GATILHOS_DESCONHECIDO_S : SELO_GATILHOS_S); } catch (e) { /* sem cache: consulta de novo no próximo pulso */ }
  }
  return v === 'S';
}
function emailRelOut_(a) {
  const us = usuariosVisiveis_(a, lerAba_('Cad_Usuarios')), pf = perfis_(), por = {};
  us.forEach(function (u) { por[emailDe_(u.Email_Google)] = u; });
  const linhas = linhasEmailRel_().map(function (r) {
    const e = emailDe_(r.Email), u = por[e], p = u && pf[String(u.Perfil).trim()];
    return { email: e, nome: u ? String(u.Nome) : '', perfil: u ? String(u.Perfil) : '', freq: FREQS.indexOf(r.Frequencia) > -1 ? r.Frequencia : 'Semanal', idioma: idiomaOk_(r.Idioma), ativo: String(r.Ativo) !== 'Não', ultimo: String(r.Ultimo_Envio || ''), elegivel: !!(u && usuarioAtivo_(u) && p && p.telas.indexOf('geral') > -1) };
  });
  if (a.hubOn && !a.hubGlobal) { for (let i = linhas.length - 1; i >= 0; i--) if (!por[linhas[i].email]) linhas.splice(i, 1); } // destinatários de outros Hubs não aparecem
  const ja = {}; linhas.forEach(function (l) { ja[l.email] = 1; });
  const cand = us.filter(function (u) { const p = pf[String(u.Perfil).trim()]; return usuarioAtivo_(u) && p && p.telas.indexOf('geral') > -1 && !ja[emailDe_(u.Email_Google)]; })
    .map(function (u) { return { email: emailDe_(u.Email_Google), nome: String(u.Nome), perfil: String(u.Perfil) }; });
  let cota = null; try { cota = typeof MailApp.getRemainingDailyQuota === 'function' ? MailApp.getRemainingDailyQuota() : null; } catch (e) { cota = null; }
  const global = !(a.hubOn && !a.hubGlobal), out = { ok: true, linhas: linhas, candidatos: cand, agendado: false, cota: cota, podeAgenda: global && perfilGereAgenda_(a) };
  let estados = null;
  if (global) { // só o Admin global vê os gatilhos do projeto; uma consulta só serve para a lista, o aviso e o "agendado"
    try { estados = estadoGatilhos_(); out.gatilhos = estados; out.gatilhosFalta = gatilhoFaltando_(estados); } catch (e) { falhaLog_('estado dos gatilhos na tela de e-mail', e); estados = null; out.gatilhos = []; out.gatilhosErro = true; delete out.gatilhosFalta; }
  }
  const rel = estados && estados.find(function (x) { return x.id === 'rel'; });
  out.agendado = rel ? rel.estado === 'ligado' : triggerRel_().length > 0;
  return out;
}
/** Só Admin e Site Leader ligam/desligam o agendamento e reinstalam gatilhos (além de email_rel e Admin global). */
function perfilGereAgenda_(a) { return ['Admin', 'Site Leader'].indexOf(String(a.perfil || '').trim()) > -1; }
function exigirGestorAgenda_(a) {
  if (!perfilGereAgenda_(a)) throw new Error('Seu perfil não tem permissão para esta ação.');
}
function listarEmailRel() {
  const a = exigirPerm_('email_rel');
  return emailRelOut_(a);
}
function salvarEmailRel(obj) {
  const a = exigirPerm_('email_rel');
  obj = obj || {};
  const email = emailDe_(obj.email), freq = String(obj.freq || ''), idioma = idiomaOk_(obj.idioma), ativo = obj.ativo !== false;
  if (FREQS.indexOf(freq) < 0) return { ok: false, msg: 'Escolha a frequência.' };
  const recusa = comLock_(function () {
    const u = usuariosVisiveis_(a, lerAba_('Cad_Usuarios')).find(function (x) { return emailDe_(x.Email_Google) === email; });
    if (!u || !usuarioAtivo_(u)) return { ok: false, msg: 'Usuário não cadastrado ou inativo.' };
    const p = perfis_()[String(u.Perfil).trim()];
    if (!p || p.telas.indexOf('geral') < 0) return { ok: false, msg: 'O perfil deste usuário não tem acesso à Visão Geral, então não pode receber o relatório.' };
    const ex = lerDireto_('Cad_Relatorio_Email').find(function (x) { return emailDe_(x.Email) === email; });
    if (ex) aba_('Cad_Relatorio_Email').getRange(ex._row, 1, 1, 4).setValues([[email, freq, idioma, ativo ? 'Sim' : 'Não']]);
    else {
      if (linhasEmailRel_().length >= 200) return { ok: false, msg: 'Limite de 200 destinatários.' };
      anexar_('Cad_Relatorio_Email', [email, freq, idioma, ativo ? 'Sim' : 'Não', '']);
    }
    registrar_(a, ex ? 'Relatório por e-mail alterado' : 'Relatório por e-mail: destinatário incluído', email, 'Frequência: ' + freq + '; Idioma: ' + idioma + '; Ativo: ' + (ativo ? 'Sim' : 'Não'));
    return null;
  });
  return recusa || emailRelOut_(a); // a resposta (e a consulta aos gatilhos do Google) é montada fora do lock
}
function excluirEmailRel(email) {
  const a = exigirPerm_('email_rel');
  email = emailDe_(email);
  const recusa = comLock_(function () {
    const ex = lerDireto_('Cad_Relatorio_Email').find(function (x) { return emailDe_(x.Email) === email; });
    if (!ex || !emailVisivel_(a, email)) return { ok: false, msg: 'Destinatário não encontrado. Clique em Atualizar.' };
    aba_('Cad_Relatorio_Email').deleteRow(ex._row);
    registrar_(a, 'Relatório por e-mail: destinatário removido', email, '');
    return null;
  });
  return recusa || emailRelOut_(a); // fora do lock
}
/**
 * Liga ou desliga o envio agendado do relatório (um gatilho diário, às 22h; cada pessoa recebe conforme a frequência escolhida).
 * Ligar recria o gatilho (troca um antigo de outro horário) e garante o gatilho do passo noturno, que é independente:
 * desligar o relatório nunca desliga metas, feedback e reenvio de avisos.
 */
function alternarAgendamentoRel(ligar) {
  const a = exigirPerm_('email_rel');
  exigirGlobal_(a);
  exigirGestorAgenda_(a);
  return comLock_(function () {
    if (ligar) {
      // passo noturno primeiro: se o relatório falhar depois, metas e feedback já ficam agendados
      if (!gatilhosOuErro_('passoNoturno').length) recriarGatilhoDiario_('passoNoturno');
      recriarGatilhoDiario_('enviarRelatoriosAgendados');
    } else gatilhosOuErro_('enviarRelatoriosAgendados').forEach(function (t) { ScriptApp.deleteTrigger(t); });
    let aviso = '';
    try { PropertiesService.getScriptProperties().setProperty('REL_AGENDA_LIGADA', ligar ? 'Sim' : 'Não'); } // a intenção: se o gatilho sumir depois, a tela avisa
    catch (e) { falhaLog_('gravar a intenção do agendamento (REL_AGENDA_LIGADA)', e); aviso = 'Os gatilhos foram alterados, mas a intenção não foi gravada: se o gatilho sumir depois, a tela não vai avisar. Tente ligar ou desligar de novo.'; }
    limparSeloGatilhos_();
    regSeguro_(a, ligar ? 'Relatório por e-mail: agendamento ligado' : 'Relatório por e-mail: agendamento desligado', '', '');
    return Object.assign({}, emailRelOut_(a), aviso ? { msg: aviso } : {});
  });
}
/**
 * Recria só os gatilhos que faltam (relatório só se a intenção for Sim; passo noturno e arquivamento sempre). Não duplica.
 * Se a consulta ao Google falhar, não cria nada. Só roda quando o Admin global clica: nada reinstala sozinho.
 */
function reinstalarGatilhos() {
  const a = exigirPerm_('email_rel');
  exigirGlobal_(a);
  exigirGestorAgenda_(a);
  return comLock_(function () {
    const querRel = PropertiesService.getScriptProperties().getProperty('REL_AGENDA_LIGADA') === 'Sim';
    const alvos = GATILHOS_ROTINAS.filter(function (r) { return r.id !== 'rel' || querRel; });
    const faltam = [];
    for (let i = 0; i < alvos.length; i++) {
      const g = gatilhosDe_(alvos[i].funcao);
      if (g === null) return { ok: false, msg: 'Não foi possível consultar os gatilhos do Google agora; nada foi alterado. Tente de novo em instantes.' };
      if (!g.length) faltam.push(alvos[i]);
    }
    const criados = [];
    try {
      faltam.forEach(function (r) { ScriptApp.newTrigger(r.funcao).timeBased().everyDays(1).atHour(r.hora).create(); criados.push(r.funcao); });
    } catch (e) {
      falhaLog_('reinstalar gatilhos', e);
      limparSeloGatilhos_();
      if (criados.length) regSeguro_(a, 'Gatilhos reinstalados', criados.join(', '), 'Parcial: ' + String(e && e.message || e).slice(0, 300));
      return { ok: false, msg: /autoriz|authoriz|permiss/i.test(String(e && e.message)) ? 'Os gatilhos não puderam ser criados porque a autorização do Google foi revogada. O dono da planilha deve abrir o editor do Apps Script e executar "agendarPassoNoturno" para autorizar de novo.' : 'Não foi possível criar os gatilhos agora. Tente de novo em instantes.' };
    }
    limparSeloGatilhos_();
    regSeguro_(a, 'Gatilhos reinstalados', criados.join(', ') || 'nenhum faltava', '');
    return Object.assign({}, emailRelOut_(a), { criados: criados });
  });
}
function resumoEnvio_(res) {
  const out = { enviados: res.filter(function (r) { return r.ok; }).length, falhas: res.filter(function (r) { return !r.ok; }).map(function (r) { return { email: r.email, motivo: r.motivo }; }) };
  const parciais = res.filter(function (r) { return r.ok && r.parcial; }).length, resumidos = res.filter(function (r) { return r.ok && r.resumido; }).length;
  if (parciais) out.parciais = parciais; // enviados sem a meta diária (leitura falhou)
  if (resumidos) out.resumidos = resumidos; // enviados em versão resumida (o MailApp recusou o tamanho)
  return out;
}
/** Prazo do lote (desde o início da execução): deixa folga para o limite de 6 min do Apps Script; o que não couber fica pendente. */
const LOTE_PRAZO_MS = 240000;
const RETOMADA_ESPERA_MS = 5 * 60000; // espera da retomada de uso único
const RETOMADA_MAX_DIA = 5;
const REL_PENDENTES_CHAVE = 'REL_PENDENTES';
/** Envia em lote respeitando o limite de 6 min do Apps Script: o que não couber vira falha visível ("reenvie") e não é marcado como enviado. */
function enviarLote_(ator, regs, agendado, prazo) {
  const limite = typeof prazo === 'number' ? prazo : Date.now() + LOTE_PRAZO_MS, res = [];
  HIST_LOTE_ = {}; // v11 (bloco H): o histórico lido vale só durante este lote (por Hub e período); zerado aqui e ao sair
  try {
    regs.forEach(function (r) {
      const email = emailDe_(r.Email);
      if (Date.now() > limite) { res.push({ ok: false, email: email, motivo: 'Tempo de execução esgotado; envie de novo.', pendente: true }); return; }
      try { res.push(enviarUmRel_(ator, r, agendado)); } catch (e) { // enviarUmRel_ não deveria lançar; se lançar, os próximos seguem
        falhaLog_('envio do relatório (' + email + ')', e);
        res.push({ ok: false, email: email, motivo: 'erro' }); // o detalhe já foi contado em falhaLog_
      }
    });
  } finally { HIST_LOTE_ = null; }
  return res;
}
/** "Enviar agora": um destinatário (email) ou todos os ativos (email vazio). */
function enviarRelatorioAgora(email) {
  const a = exigirPerm_('email_rel');
  email = emailDe_(email);
  const regs = linhasEmailRel_().filter(function (r) { return String(r.Ativo) !== 'Não' && (!email || emailDe_(r.Email) === email) && emailVisivel_(a, emailDe_(r.Email)); });
  if (!regs.length) return { ok: false, msg: 'Nenhum destinatário ativo para enviar.' };
  const res = enviarLote_(a, regs);
  const out = resumoEnvio_(res);
  out.ok = true; out.dados = emailRelOut_(a);
  return out;
}
/** Limite de uma execução agendada do Apps Script é 6 min: cada rotina noturna para em 5,5 min (prazo único para todos os passos). */
const NOTURNO_PRAZO_MS = 330000;
const UMA_HORA_MS = 3600000;
const LOG_PORTAO_S = 3600;
/**
 * Portão das rotinas agendadas. Só o dono (no editor) ou o próprio gatilho; um gatilho antigo de antes das 22h não roda;
 * sem identidade, no máximo uma execução por hora por rotina (limita abuso). Devolve { ok, dono } ou { ok: false } para adiar.
 */
function portaoAgendado_(chaveUltima, nome) {
  const ativo = emailDe_(Session.getActiveUser().getEmail()), dono = emailDe_(Session.getEffectiveUser().getEmail());
  if (ativo && ativo !== dono) throw new Error('Acesso negado.');
  if (!ativo && Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'H')) < HORA_ENVIO_REL) {
    logPortao_('Rotina agendada adiada', nome, 'Gatilho disparado antes das ' + HORA_ENVIO_REL + 'h');
    return { ok: false };
  }
  if (!ativo) {
    // ler e gravar o limite de 1 hora sob o lock: duas chamadas simultâneas não passam juntas
    const bloqueado = comLock_(function () {
      const pr = PropertiesService.getScriptProperties(), ult = Number(pr.getProperty(chaveUltima) || 0);
      if (Date.now() - ult < UMA_HORA_MS) return true;
      pr.setProperty(chaveUltima, String(Date.now()));
      return false;
    });
    if (bloqueado) { logPortao_('Rotina agendada bloqueada', nome, 'Segunda execução dentro de 1 hora'); throw new Error('Acesso negado.'); }
  }
  return { ok: true, dono: dono };
}
/** Evento do portão no Log_Atividade no máximo uma vez por hora por rotina e evento (um disparo repetido não inunda o log). Cache falhando: conta a falha e não grava o evento. */
function logPortao_(evento, nome, detalhe) {
  try {
    const c = CacheService.getScriptCache(), k = 'gat:log:' + evento + ':' + nome;
    if (Date.now() - Number(c.get(k) || 0) < UMA_HORA_MS) return;
    c.put(k, String(Date.now()), LOG_PORTAO_S);
  } catch (e) { falhaLog_('limitar o log do portão (' + evento + ')', e); return; }
  logSistema_(evento, nome, detalhe);
}
/** Erro inesperado de uma rotina agendada: conta, registra e grava a última execução como falha (a tela não mostra o sucesso de ontem). */
function falharRotina_(nome, chaveExec, e) {
  const msg = String(e && e.message || e);
  falhaLog_('rotina agendada (' + nome + ')', e);
  logSistema_('Rotina agendada com erro', nome, msg.slice(0, 450));
  gravarUltExec_(chaveExec, false, 'Erro: ' + msg);
}
/** Portão que registra o erro inesperado e relança. O "Acesso negado." (identidade diferente do dono ou bloqueio de 1 hora) é legítimo: sem log de erro e sem ULT_EXEC. */
function portaoRegistrado_(chaveUltima, nome, chaveExec) {
  try { return portaoAgendado_(chaveUltima, nome); } catch (e) {
    if (String(e && e.message) !== 'Acesso negado.') falharRotina_(nome, chaveExec, e);
    throw e;
  }
}
/** Fechamento comum do passo noturno (gatilho próprio e ramo de compatibilidade do relatório). */
function fecharNoturno_(falhas) {
  if (falhas.length) logSistema_('Passo noturno com falhas', falhas.length + ' passo(s)', falhas.join('; ').slice(0, 450));
  gravarUltExec_('ULT_EXEC_NOTURNO', !falhas.length, falhas.length ? 'Falhas: ' + falhas.join('; ') : 'Concluído');
}
/** Passos noturnos de metas e feedback, cada um isolado: a falha de um é contada e os outros seguem. Todos param no mesmo prazo. */
function passoNoturnoCore_(prazo) {
  const passos = [
    ['reenvio de avisos de meta', function () { return reenviarAvisosMetas_(prazo); }],
    ['gatilho de feedback', function () { return gerarFeedbackTodosHubs_(prazo); }],
    ['reenvio de avisos de feedback', function () { return reenviarAvisosFeedback_(prazo); }],
    ['rascunhos não finalizados', function () { return encerrarRascunhosNoturno_(); }]
  ];
  const falhas = [];
  passos.forEach(function (p) {
    if (Date.now() > prazo) { falhaLog_(p[0], new Error('Tempo esgotado antes de começar; fica para a próxima execução.')); falhas.push(p[0]); return; }
    try { p[1](); } catch (e) { falhaLog_(p[0], e); falhas.push(p[0]); }
  });
  return falhas;
}
/** Gatilho diário próprio (22h) de metas, feedback e reenvio de avisos: independente do relatório por e-mail. */
function passoNoturno() {
  if (!portaoRegistrado_('ULT_NOTURNO', 'Passo noturno', 'ULT_EXEC_NOTURNO').ok) return { adiado: true };
  fecharNoturno_(passoNoturnoCore_(Date.now() + NOTURNO_PRAZO_MS));
  return { ok: true };
}
/** Roda no editor (dono): instala ou recria o gatilho diário do passo noturno. */
function agendarPassoNoturno() {
  soEditor_(); manutencao_();
  recriarGatilhoDiario_('passoNoturno');
  return 'Gatilho do passo noturno instalado (todo dia às ' + HORA_ENVIO_REL + 'h).';
}
/** Chamada pelo gatilho diário. Só o dono (ou o próprio gatilho) pode executar; envia apenas quem vence hoje e ainda não recebeu hoje. */
function enviarRelatoriosAgendados() {
  const ini = Date.now(), pt = portaoRegistrado_('ULT_AGENDADO', 'Relatório por e-mail', 'ULT_EXEC_REL');
  // um gatilho antigo (de antes das 22h) não pode enviar um relatório parcial nem marcar o dia como enviado
  if (!pt.ok) return { enviados: 0, falhas: [], adiado: true };
  const hoje = hoje_(), ator = { nome: 'Agendamento', email: pt.dono };
  let regs;
  try {
    regs = linhasEmailRel_().filter(function (r) {
      return String(r.Ativo) !== 'Não' && devidoHoje_(FREQS.indexOf(r.Frequencia) > -1 ? r.Frequencia : 'Semanal') && String(r.Ultimo_Envio || '').slice(0, 10) !== hoje;
    });
  } catch (e) { falharRotina_('Relatório por e-mail', 'ULT_EXEC_REL', e); throw e; } // a tela não pode mostrar o sucesso de ontem
  let resumo = { enviados: 0, falhas: [] }, erroEnvio = '', agendouRetomada = 0;
  try {
    // prazo absoluto desde o início desta execução; o que não couber fica pendente e uma retomada de uso único envia o resto no mesmo dia
    const res = enviarLote_(ator, ordenarPorHub_(regs), true, ini + LOTE_PRAZO_MS), pend = res.filter(function (r) { return r.pendente; }).map(function (r) { return r.email; });
    if (pend.length && agendarRetomadaRel_(hoje, pend, 0)) agendouRetomada = pend.length;
    resumo = resumoEnvio_(agendouRetomada ? res.filter(function (r) { return !r.pendente; }) : res);
  } catch (e) { erroEnvio = String(e && e.message || e); falhaLog_('envio agendado de relatórios', e); }
  // publicação antiga, sem o gatilho próprio: os passos noturnos ainda rodam aqui, no tempo que sobrar (consulta falhou = não roda: evita rodar em dobro)
  const pn = gatilhosDe_('passoNoturno');
  if (pn && !pn.length) {
    let falhasNoturno;
    try { falhasNoturno = passoNoturnoCore_(ini + NOTURNO_PRAZO_MS); } catch (e) { falhaLog_('passo noturno (ramo de compatibilidade)', e); falhasNoturno = ['passo noturno: ' + String(e && e.message || e)]; }
    fecharNoturno_(falhasNoturno);
  }
  if (resumo.falhas.length || erroEnvio) {
    logSistema_('Agendamento com falhas', resumo.falhas.length + '/' + (resumo.enviados + resumo.falhas.length), (erroEnvio ? 'Erro: ' + erroEnvio + '; ' : '') + resumo.falhas.map(function (x) { return x.email + ' (' + x.motivo + ')'; }).join('; ').slice(0, 450));
  }
  if (resumo.parciais) logSistema_('Agendamento com envios parciais', resumo.parciais + ' de ' + resumo.enviados, 'A meta diária não pôde ser carregada nestes envios (veja o Log de permissões).');
  gravarUltExec_('ULT_EXEC_REL', !resumo.falhas.length && !erroEnvio, erroEnvio ? 'Erro: ' + erroEnvio : 'Enviados: ' + resumo.enviados + '; falhas: ' + resumo.falhas.length + detalheExtraRel_(resumo, agendouRetomada));
  return resumo;
}
/** Complemento do texto da última execução: parciais, resumidos e pendentes (retomada agendada). */
function detalheExtraRel_(resumo, pendentes) {
  return (resumo.parciais ? '; parciais: ' + resumo.parciais : '') + (resumo.resumidos ? '; resumidos: ' + resumo.resumidos : '') + (pendentes ? '; pendentes: ' + pendentes + ' (retomada agendada)' : '');
}
/**
 * Marca os e-mails que não couberam no prazo (REL_PENDENTES: { dia, emails, retomadas }) e agenda UMA execução de retomada daqui a alguns minutos.
 * No máximo RETOMADA_MAX_DIA retomadas por dia: depois disso os pendentes são descartados (e registrados) e viram falha visível. Devolve true se agendou.
 */
function agendarRetomadaRel_(dia, emails, retomadasFeitas) {
  const props = PropertiesService.getScriptProperties();
  try {
    if (retomadasFeitas >= RETOMADA_MAX_DIA) {
      props.deleteProperty(REL_PENDENTES_CHAVE);
      logSistema_('Retomada do relatório esgotada', emails.length + ' e-mail(s)', ('Limite de ' + RETOMADA_MAX_DIA + ' retomadas no dia; sem envio: ' + emails.join(', ')).slice(0, 450));
      return false;
    }
    props.setProperty(REL_PENDENTES_CHAVE, JSON.stringify({ dia: dia, emails: emails, retomadas: retomadasFeitas + 1 }));
    ScriptApp.newTrigger('retomarRelatoriosAgendados').timeBased().after(RETOMADA_ESPERA_MS).create();
  } catch (e) {
    falhaLog_('agendar a retomada do relatório', e);
    try { props.deleteProperty(REL_PENDENTES_CHAVE); } catch (e2) { falhaLog_('limpar os pendentes do relatório', e2); }
    logSistema_('Retomada do relatório não agendada', emails.length + ' e-mail(s)', String(e && e.message || e).slice(0, 300));
    return false;
  }
  logSistema_('Retomada do relatório agendada', emails.length + ' e-mail(s) pendente(s)', ('Retomada ' + (retomadasFeitas + 1) + ' de ' + RETOMADA_MAX_DIA + ' em ' + Math.round(RETOMADA_ESPERA_MS / 60000) + ' min: ' + emails.join(', ')).slice(0, 450));
  return true;
}
function lerPendentesRel_() {
  let o = null;
  try { o = JSON.parse(PropertiesService.getScriptProperties().getProperty(REL_PENDENTES_CHAVE) || 'null'); } catch (e) { falhaLog_('ler os pendentes do relatório', e); return { ilegivel: true }; }
  return o && typeof o === 'object' && Array.isArray(o.emails) ? o : null;
}
/** Desfaz a reserva dos pendentes (texto original da propriedade), a menos que já exista outro valor gravado. Falha é contada. */
function devolverPendentesRel_(bruto) {
  try { comLock_(function () { const pr = PropertiesService.getScriptProperties(); if (bruto && !pr.getProperty(REL_PENDENTES_CHAVE)) pr.setProperty(REL_PENDENTES_CHAVE, bruto); }); } catch (e) { falhaLog_('devolver os pendentes do relatório', e); }
}
/** Apaga os gatilhos de retomada (o de uso único que acabou de disparar); falha é contada, nunca impede a retomada. */
function apagarGatilhosRetomada_() {
  const g = gatilhosDe_('retomarRelatoriosAgendados');
  (g || []).forEach(function (t) { try { ScriptApp.deleteTrigger(t); } catch (e) { falhaLog_('apagar o gatilho de retomada', e); } });
}
/**
 * Retomada do envio das 22h (gatilho de uso único criado por enviarRelatoriosAgendados). Só o dono (no editor) ou o próprio gatilho (sem identidade);
 * não passa pelo portão de 1 hora do envio agendado: o que impede o envio em dobro é a reserva dos pendentes. Só age se houver pendentes DO DIA.
 * Reserva antes do efeito externo: sob a trava lê e consome REL_PENDENTES (uma execução simultânea não os encontra), envia FORA da trava
 * e, se o envio falhar por inteiro, devolve os pendentes. Apaga o próprio gatilho antes de começar (assim também some se der erro)
 * e, se ainda sobrar, agenda outra (até RETOMADA_MAX_DIA por dia).
 */
function retomarRelatoriosAgendados() {
  const ativo = emailDe_(Session.getActiveUser().getEmail()), dono = emailDe_(Session.getEffectiveUser().getEmail());
  if (ativo && ativo !== dono) throw new Error('Acesso negado.');
  apagarGatilhosRetomada_();
  const ini = Date.now(), hoje = hoje_(), props = PropertiesService.getScriptProperties();
  let bruto = null;
  const p = comLock_(function () {
    const lido = lerPendentesRel_();
    if (!lido) return null;
    bruto = props.getProperty(REL_PENDENTES_CHAVE);
    props.deleteProperty(REL_PENDENTES_CHAVE); // reserva: quem chegar depois não encontra estes pendentes
    return lido;
  });
  if (!p) return { ok: true, pendentes: 0 };
  try {
    if (p.ilegivel) { logSistema_('Retomada do relatório descartada', 'pendentes ilegíveis', 'A propriedade ' + REL_PENDENTES_CHAVE + ' não pôde ser lida.'); return { ok: false, descartados: 0 }; }
    if (p.dia !== hoje) {
      logSistema_('Retomada do relatório descartada', p.emails.length + ' e-mail(s) de ' + p.dia, ('Pendentes de outro dia: ' + p.emails.join(', ')).slice(0, 450));
      return { ok: true, descartados: p.emails.length };
    }
    const alvo = {}; p.emails.forEach(function (e) { alvo[emailDe_(e)] = 1; });
    const regs = linhasEmailRel_().filter(function (r) { return String(r.Ativo) !== 'Não' && alvo[emailDe_(r.Email)] && String(r.Ultimo_Envio || '').slice(0, 10) !== hoje; });
    let res;
    try { res = enviarLote_({ nome: 'Agendamento', email: dono }, ordenarPorHub_(regs), true, ini + LOTE_PRAZO_MS); } catch (eLote) {
      devolverPendentesRel_(bruto); // o envio falhou por inteiro: desfaz a reserva
      throw eLote;
    }
    const sobra = res.filter(function (r) { return r.pendente; }).map(function (r) { return r.email; });
    const agendou = sobra.length ? agendarRetomadaRel_(hoje, sobra, Number(p.retomadas) || 0) : false;
    const resumo = resumoEnvio_(agendou ? res.filter(function (r) { return !r.pendente; }) : res);
    if (resumo.falhas.length) logSistema_('Retomada do relatório com falhas', resumo.falhas.length + '/' + (resumo.enviados + resumo.falhas.length), resumo.falhas.map(function (x) { return x.email + ' (' + x.motivo + ')'; }).join('; ').slice(0, 450));
    gravarUltExec_('ULT_EXEC_REL', !resumo.falhas.length, 'Retomada: enviados ' + resumo.enviados + '; falhas: ' + resumo.falhas.length + detalheExtraRel_(resumo, agendou ? sobra.length : 0));
    return resumo;
  } catch (e) { falharRotina_('Retomada do relatório', 'ULT_EXEC_REL', e); throw e; }
}
