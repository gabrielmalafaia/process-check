/* ============================================================
   E-mail detalhado do relatório (v11, bloco H / R9): seção por auditor e "Meta diária: quem não cumpriu".
   Monta só as seções novas; EmailRelatorio.gs chama daqui. Tudo sai do mesmo portão de dados dos relatórios
   (auditorias_ com o acesso do DESTINATÁRIO), então Hub e escopo do perfil valem aqui como no aplicativo.
   No Apps Script todos os .gs compartilham o escopo global; as constantes de topo deste arquivo são literais.
   ============================================================ */
const EMAIL_HTML_MAX = 95 * 1024; // acima disto (em bytes) entra o aviso no topo; nada é cortado
/** Textos das seções novas, com as mesmas chaves nos três idiomas. */
const MAIL_DET = {
  pt: {
    secAud: 'Auditorias por auditor', qtd: 'Quantidade', mediaRot: 'Média', cData: 'Data', cProc: 'Processo', cUn: 'Doca/Cluster', cColab: 'Colaborador', cNota: 'Nota', cStatus: 'Status',
    cNC: 'Itens não conformes', cCrit: 'Crítico', cIni: 'Início', cFim: 'Fim', cDur: 'Duração', sim: 'Sim', nao: 'Não', stConf: 'Em conformidade', stObs: 'Em observação', stBad: 'Em inconformidade',
    unTime: 'Time {0}',
    secMeta: 'Meta diária: quem não cumpriu', metaDia: 'Dia: {0}', metaTodos: 'Todos cumpriram a meta diária.', metaErro: 'Não foi possível carregar a meta diária; não interprete a ausência como cumprimento.', metaPessoa: 'Pessoa', metaFeito: 'Feito / meta', metaFalta: 'Falta', metaSit: 'Situação', metaNeg: 'Não cumpriu', metaPend: 'Ainda pendente hoje',
    avisoGrande: 'Este e-mail é grande e alguns leitores cortam o final da mensagem. Nada foi omitido aqui; se o final não aparecer, abra o sistema.', abrir: 'Abrir o sistema',
    avisoResumo: 'Este e-mail foi enviado em versão resumida porque o completo ultrapassou o limite de tamanho. Para ver todas as linhas, abra o sistema.'
  },
  en: {
    secAud: 'Audits by auditor', qtd: 'Count', mediaRot: 'Average', cData: 'Date', cProc: 'Process', cUn: 'Dock/Cluster', cColab: 'Associate', cNota: 'Score', cStatus: 'Status',
    cNC: 'Non-compliant items', cCrit: 'Critical', cIni: 'Start', cFim: 'End', cDur: 'Duration', sim: 'Yes', nao: 'No', stConf: 'Compliant', stObs: 'Under observation', stBad: 'Non-compliant',
    unTime: 'Team {0}',
    secMeta: 'Daily target: who did not meet it', metaDia: 'Day: {0}', metaTodos: 'Everyone met the daily target.', metaErro: 'The daily target could not be loaded; do not read the absence as the target being met.', metaPessoa: 'Person', metaFeito: 'Done / target', metaFalta: 'Missing', metaSit: 'Situation', metaNeg: 'Not met', metaPend: 'Still pending today',
    avisoGrande: 'This e-mail is large and some readers cut off the end of the message. Nothing was left out here; if the end does not show, open the system.', abrir: 'Open the system',
    avisoResumo: 'This e-mail was sent in short form because the full version exceeded the size limit. To see every row, open the system.'
  },
  es: {
    secAud: 'Auditorías por auditor', qtd: 'Cantidad', mediaRot: 'Promedio', cData: 'Fecha', cProc: 'Proceso', cUn: 'Muelle/Cluster', cColab: 'Colaborador', cNota: 'Nota', cStatus: 'Estado',
    cNC: 'Ítems no conformes', cCrit: 'Crítico', cIni: 'Inicio', cFim: 'Fin', cDur: 'Duración', sim: 'Sí', nao: 'No', stConf: 'Conformes', stObs: 'En observación', stBad: 'No conformes',
    unTime: 'Equipo {0}',
    secMeta: 'Meta diaria: quién no cumplió', metaDia: 'Día: {0}', metaTodos: 'Todos cumplieron la meta diaria.', metaErro: 'No se pudo cargar la meta diaria; no interprete la ausencia como cumplimiento.', metaPessoa: 'Persona', metaFeito: 'Hecho / meta', metaFalta: 'Falta', metaSit: 'Situación', metaNeg: 'No cumplió', metaPend: 'Aún pendiente hoy',
    avisoGrande: 'Este correo es grande y algunos lectores cortan el final del mensaje. Aquí no se omitió nada; si no aparece el final, abra el sistema.', abrir: 'Abrir el sistema',
    avisoResumo: 'Este correo se envió en versión resumida porque la completa superó el límite de tamaño. Para ver todas las filas, abra el sistema.'
  }
};
const EST_TD = 'padding:4px 4px;border-top:1px solid #EEF0F2;vertical-align:top;';
const EST_TITULO = 'font-size:14px;font-weight:bold;margin:18px 0 6px';
/** Escape de HTML para todo valor de planilha nas seções novas (o esc_ comum não troca o apóstrofo). */
function escD_(t) { return esc_(t).replace(/'/g, '&#39;'); }
function fmtD_(t, v) { return escD_(String(t).replace('{0}', function () { return String(v == null ? '' : v); })); } // função: $& e afins do valor não são interpretados
/** Tamanho em bytes do texto em UTF-8 (o Gmail corta o HTML por bytes). */
function bytesUtf8_(s) {
  s = String(s); let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF) { n += 4; i++; } else n += 3;
  }
  return n;
}
function duracaoTxt_(seg) {
  if (seg === null || seg === undefined) return '';
  const h = Math.floor(seg / 3600), m = Math.floor(seg % 3600 / 60), s = seg % 60, p2 = function (x) { return (x < 10 ? '0' : '') + x; };
  return h ? h + 'h ' + p2(m) + 'min' : m + 'min ' + p2(s) + 's';
}
const CRONO_SEM_REGISTRO = { ini: '', fim: '', duracaoSeg: null };
/**
 * Cronologia (início, fim e duração) de TODAS as auditorias do período no Hub em contexto, lida do JSON de detalhes com a mesma função da tela de cronologia.
 * Uma leitura só (colunas 1 e 12 da faixa inteira), guardada no lote por Hub e período; célula vazia é "sem registro" (legítimo);
 * JSON quebrado, que não é lista, ou linha cujo ID não confere é { ilegivel: true } e entra numa única falha agregada.
 */
function lerCronologias_(de, ate) {
  const rows = lerHistLote_(de, ate, true), mapa = {};
  if (!rows.length) return mapa;
  const nums = rows.map(function (r) { return r._r; }), r0 = Math.min.apply(null, nums), n = Math.max.apply(null, nums) - r0 + 1, s = aba_('Auditorias_Historico');
  const ids = s.getRange(r0, 1, n, 1).getValues(), js = s.getRange(r0, 12, n, 1).getValues();
  let ruins = 0;
  rows.forEach(function (r) {
    const i = r._r - r0, cel = js[i] ? js[i][0] : '';
    if (!ids[i] || String(ids[i][0]) !== r.id) { ruins++; mapa[r.id] = { ilegivel: true }; return; }
    if (cel === '' || cel === null || cel === undefined) { mapa[r.id] = CRONO_SEM_REGISTRO; return; }
    let det = null;
    try { det = JSON.parse(cel); } catch (e) { det = null; }
    if (!Array.isArray(det)) { ruins++; mapa[r.id] = { ilegivel: true }; return; }
    mapa[r.id] = cronologiaItens_(det);
  });
  if (ruins) falhaLog_('e-mail: cronologia ilegível em ' + ruins + ' auditoria(s) de ' + de + ' a ' + ate, new Error('JSON de detalhes ilegível ou linha divergente'));
  return mapa;
}
function cronologiasDe_(f) { return cacheLote_('j|' + hubsAtivos_() + '|' + hubAtual_() + '|' + f.de + '|' + f.ate, function () { return lerCronologias_(f.de, f.ate); }); }
function celulaD_(txt, alinhar, cor, nowrap) { return '<td style="' + EST_TD + (nowrap ? 'white-space:nowrap;' : '') + (alinhar ? 'text-align:' + alinhar + ';' : '') + (cor ? 'color:' + cor + ';font-weight:bold;' : '') + '">' + txt + '</td>'; }
function cabD_(rot) { return '<td style="padding:4px 4px;font-size:10px;color:#6B7280">' + escD_(rot) + '</td>'; }
/** Agrupa as auditorias por auditor: pelo e-mail gravado ou, na auditoria antiga sem e-mail, pelo usuário de mesmo nome (como relAuditores_); homônimo não junta. */
function blocosPorAuditor_(a, rows, cfg) {
  const porNome = {}, nomeDe = {};
  usuariosVisiveis_(a, lerAba_('Cad_Usuarios')).forEach(function (u) {
    const e = emailDe_(u.Email_Google), n = semAcento_(u.Nome);
    nomeDe[e] = String(u.Nome); porNome[n] = porNome[n] === undefined ? e : '';
  });
  const por = agrupar_(rows, function (r) { return r.email || porNome[semAcento_(r.resp)] || 'nome:' + semAcento_(r.resp); });
  return Object.keys(por).map(function (k) {
    const l = por[k].slice().sort(function (x, y) { return y.ts.localeCompare(x.ts) || y.id.localeCompare(x.id); });
    return { nome: nomeDe[k] || l[0].resp, l: l, st: stat_(l, cfg) };
  }).sort(function (x, y) { return y.l.length - x.l.length || x.nome.localeCompare(y.nome, 'pt-BR'); });
}
/**
 * Seção "Auditorias por auditor": um bloco por auditor, uma linha por auditoria, sem limite de linhas. Só para quem tem a tela auditorias ou auditores.
 * Colaborador só com ver_nomes; início, fim e duração só com ver_cronologia. resumo() é a versão sem as tabelas (quantidade e média por auditor).
 */
function secaoAuditores_(a, m, idioma, rows, cfg, f) {
  const vazia = { html: '', texto: [], resumo: function () { return ''; } };
  if (!rows.length || (a.telas.indexOf('auditorias') < 0 && a.telas.indexOf('auditores') < 0)) return vazia;
  const nomes = tem_(a, 'ver_nomes'), crono = tem_(a, 'ver_cronologia'), cr = crono ? cronologiasDe_(f) : {}, trads = {};
  const nomeItem = function (proc, id) {
    const t = (trads[proc] = trads[proc] || traducoesItens_(proc))[id] || {};
    return (idioma === 'en' ? t.en : idioma === 'es' ? t.es : '') || id;
  };
  const blocos = blocosPorAuditor_(a, rows, cfg);
  const cols = [m.cData, m.cProc, m.cUn].concat(nomes ? [m.cColab] : [], [m.cNota, m.cStatus], crono ? [m.cIni, m.cFim, m.cDur] : [], [m.cNC, m.cCrit]);
  const stTxt = { verde: m.stConf, observacao: m.stObs, vermelho: m.stBad };
  const hora = function (t) { return t ? escD_(t.slice(11, 19)) : '-'; };
  const celCrono = function (c) {
    if (c.ilegivel) return celulaD_('?') + celulaD_('?') + celulaD_('?'); // JSON ilegível: não é "sem registro"
    return celulaD_(hora(c.ini)) + celulaD_(hora(c.fim)) + celulaD_(c.duracaoSeg === null ? '-' : escD_(duracaoTxt_(c.duracaoSeg)));
  };
  const linha = function (r) {
    const un = tipoProc_(r.proc) ? escD_(r.doca || '-') : (r.lider ? fmtD_(m.unTime, r.lider) : '-');
    const ncs = r.ncs.filter(function (x, i, arr) { return arr.indexOf(x) === i; }).map(function (id) { return nomeItem(r.proc, id); }).join('; ');
    return '<tr>' + celulaD_(escD_(r.ts.slice(0, 16)), '', '', true) + celulaD_(escD_(r.proc)) + celulaD_(un)
      + (nomes ? celulaD_(escD_(r.colab || '-')) : '')
      + celulaD_(r.pct.toFixed(1) + '%', '', COR_FAIXA[r.faixa]) + celulaD_(escD_(stTxt[r.faixa] || ''))
      + (crono ? celCrono(cr[r.id] || { ilegivel: true }) : '')
      + celulaD_(escD_(ncs || '-')) + celulaD_(escD_(r.crit ? m.sim : m.nao), '', r.crit ? COR_FAIXA.vermelho : '') + '</tr>';
  };
  const titulo = '<div style="' + EST_TITULO + '">' + escD_(m.secAud) + '</div>';
  const cab = function (b) {
    return '<div style="font-size:13px;font-weight:bold;margin:14px 0 2px">' + escD_(b.nome) + '</div>'
      + '<div style="font-size:12px;color:#6B7280;margin-bottom:4px">' + escD_(m.qtd) + ': ' + b.l.length + ' · ' + escD_(m.mediaRot) + ': ' + b.st.media.toFixed(1) + '%</div>';
  };
  const tabela = function (b) {
    return '<div style="max-width:100%;overflow-x:auto"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:11px;border-collapse:collapse"><tr>' + cols.map(cabD_).join('') + '</tr>' + b.l.map(linha).join('') + '</table></div>';
  };
  const texto = [m.secAud].concat(blocos.map(function (b) { return b.nome + ' - ' + m.qtd + ': ' + b.l.length + ', ' + m.mediaRot + ': ' + b.st.media.toFixed(1) + '%'; }));
  return { html: titulo + blocos.map(function (b) { return cab(b) + tabela(b); }).join(''), texto: texto, resumo: function () { return titulo + blocos.map(cab).join(''); } };
}
/**
 * Quem não cumpriu a meta diária no dia do envio (naoCumpriram_ com o acesso do destinatário). Só quem vê a tela de auditores e metas.
 * Sem meta diária ativa a seção não existe; se a leitura falhar aparece um bloco visível de erro (a ausência nunca pode parecer cumprimento) e o envio conta como parcial.
 */
function secaoMetaDia_(a, m, hoje) {
  const vazia = { html: '', texto: [], parcial: false };
  if (a.telas.indexOf('auditores') < 0) return vazia;
  const titulo = '<div style="' + EST_TITULO + '">' + escD_(m.secMeta) + '</div>';
  let falt;
  try {
    const diarias = {};
    metasLote_().forEach(function (x) { if (rotina_(x) && x.freq === 'Diario' && x.ativa && x.ini <= hoje && (!x.fim || x.fim >= hoje)) diarias[x.id] = 1; });
    if (!Object.keys(diarias).length) return vazia;
    falt = naoCumpriram_(a, hoje).filter(function (x) { return diarias[x.idMeta]; });
  } catch (e) {
    falhaLog_('e-mail: meta diária (destinatário ' + a.email + ')', e);
    return { html: titulo + '<p style="font-size:13px;margin:4px 0;color:#B42318;font-weight:bold">' + escD_(m.metaErro) + '</p>', texto: [m.secMeta, m.metaErro], parcial: true };
  }
  const dia = '<div style="font-size:12px;color:#6B7280;margin-bottom:4px">' + fmtD_(m.metaDia, hoje) + '</div>';
  if (!falt.length) return { html: titulo + dia + '<p style="font-size:13px;margin:4px 0">' + escD_(m.metaTodos) + '</p>', texto: [m.secMeta + ' (' + hoje + ')', m.metaTodos], parcial: false };
  const linha = function (x) {
    return '<tr>' + celulaD_(escD_(x.nome)) + celulaD_(escD_(x.feito + ' / ' + x.qtd)) + celulaD_(escD_(x.falta.length ? x.falta.join(', ') : '-')) + celulaD_(escD_(x.status === 'pendente' ? m.metaPend : m.metaNeg)) + '</tr>';
  };
  const html = titulo + dia
    + '<div style="max-width:100%;overflow-x:auto"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:11px;border-collapse:collapse"><tr>' + [m.metaPessoa, m.metaFeito, m.metaFalta, m.metaSit].map(cabD_).join('') + '</tr>' + falt.map(linha).join('') + '</table></div>';
  return { html: html, texto: [m.secMeta + ' (' + hoje + ')'].concat(falt.map(function (x) { return x.nome + ': ' + x.feito + ' / ' + x.qtd; })), parcial: false };
}
/** As seções novas do e-mail do destinatário `a`: { html, texto[], parcial, htmlResumo() } (htmlResumo = a mesma coisa sem as tabelas de linhas dos auditores). */
function secoesDetalhe_(a, idioma, per, rows, cfg, f) {
  const m = MAIL_DET[idiomaOk_(idioma)], s1 = secaoAuditores_(a, m, idiomaOk_(idioma), rows, cfg, f), s2 = secaoMetaDia_(a, m, hoje_());
  return { html: s1.html + s2.html, texto: s1.texto.concat(s2.texto.length ? [''] : [], s2.texto), parcial: s2.parcial, htmlResumo: function () { return s1.resumo() + s2.html; } };
}
/** Linha de aviso no topo (e-mail grande ou resumido): texto e, se houver, o link do aplicativo. */
function avisoTopoHtml_(texto, m, url) {
  return '<tr><td style="padding:12px 28px;background:#FFF7E6;border-bottom:1px solid #F5D9A8;font-size:13px;color:#7A4B00">' + escD_(texto)
    + (url ? ' <a href="' + escD_(url) + '" style="color:#D9441A;font-weight:bold">' + escD_(m.abrir) + '</a>' : '') + '</td></tr>';
}
const TAMANHO_ERRO_BYTES = 200 * 1024;
/** O MailApp recusou por tamanho? Pela mensagem do erro (cota e limite de envios não contam) ou, quando o erro vem genérico, pelo tamanho acima de 200 KB. */
function erroDeTamanho_(e, bytes) {
  const msg = String(e && e.message || e);
  if (/quota|cota|too many|many times|rate|recipient|destinat/i.test(msg)) return false;
  return /size|tamanho|limit|large|grande/i.test(msg) || bytes > TAMANHO_ERRO_BYTES;
}
/** Destinatários agrupados por Hub (ordem original dentro de cada Hub): o histórico de cada Hub é lido uma vez só no lote agendado. Se a leitura falhar, vale a ordem original. */
function ordenarPorHub_(regs) {
  try {
    const hub = {};
    lerAba_('Cad_Usuarios').forEach(function (u) { hub[emailDe_(u.Email_Google)] = String(u.Hub || '').trim(); });
    return regs.map(function (r, i) { return { r: r, i: i, h: hub[emailDe_(r.Email)] || '' }; })
      .sort(function (x, y) { return x.h < y.h ? -1 : x.h > y.h ? 1 : x.i - y.i; })
      .map(function (x) { return x.r; });
  } catch (e) { falhaLog_('ordenar destinatários por Hub (segue a ordem original)', e); return regs; }
}
