/* ============================================================
   Metas gerais por perfil e progresso.
   (dividido do Code.gs/Obrigacoes.gs na v10.6: mesmo código, organizado por domínio.
   No Apps Script todos os .gs compartilham o escopo global; a ordem dos arquivos não importa aqui,
   porque as constantes de topo deste arquivo são literais.)
   v11 (bloco F): metas de rotina (Frequencia Diario ou Semanal, Modo Livre, Rodizio ou Todos, Dias_Semana),
   ajustes por pessoa e dispensas na aba Metas_Ajustes. Meta com Frequencia vazia é a meta de período antiga, sem mudança.
   ============================================================ */
const ROTINA_JANELA_DIAS = 35;
const ROTINA_FREQS = ['Diario', 'Semanal'];
const ROTINA_MODOS = ['Livre', 'Rodizio', 'Todos'];
/* ---------- metas ---------- */
function statusMeta_(feito, qtd, ini, fim, hoje) {
  if (feito >= qtd) return 'atingida';
  if (hoje < ini) return 'futura';
  if (hoje > fim) return 'nao_atingida';
  const total = difDias_(ini, fim) + 1, dec = difDias_(ini, hoje) + 1, esperado = qtd * dec / total;
  return feito >= esperado * 0.8 ? 'no_ritmo' : 'em_risco';
}
function listaTxt_(s) { return String(s == null ? '' : s).split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function metaOut_(m) {
  return { id: m.ID_Meta, tipo: m.Tipo_Alvo, alvo: m.Alvo, qtd: Number(m.Quantidade), processos: listaTxt_(m.Processos), ini: dia10_(m.Inicio), fim: dia10_(m.Fim), desc: m.Descricao, criadaPor: m.Criada_Por, criadaEm: m.Criada_Em, ativa: String(m.Ativa) !== 'Não',
    freq: String(m.Frequencia || ''), modo: String(m.Modo || ''), dias: listaTxt_(m.Dias_Semana).map(Number) };
}
/** Só auditorias FINALIZADAS contam (rascunho não está no histórico). Conta por auditor, no período e nos processos da meta. */
function contarMeta_(rows, m, user) {
  const nome = semAcento_(user.nome);
  return rows.filter(function (r) {
    const d = r.ts.slice(0, 10);
    if (d < m.ini || d > m.fim) return false;
    if (m.processos.length && m.processos.indexOf(r.proc) < 0) return false;
    return r.email ? r.email === user.email : semAcento_(r.resp) === nome;
  }).length;
}
function alvosMeta_(m, users) {
  return users.filter(function (u) { return m.tipo === 'Pessoa' ? String(u.Email_Google).trim().toLowerCase() === String(m.alvo).trim().toLowerCase() : u.Perfil === m.alvo; })
    .map(function (u) { return { email: String(u.Email_Google).trim().toLowerCase(), nome: String(u.Nome) }; });
}
function metasProgresso_(a, hoje, users) {
  const metas = lerDireto_('Metas').map(metaOut_).filter(function (m) { return !m.fim || m.fim >= addDias_(hoje, -90); });
  if (!metas.length) return [];
  const lim = limMetas_(metas, hoje);
  if ((difDias_(lim.de, lim.ate)) > MAX_PERIODO_DIAS * 2) lim.de = addDias_(lim.ate, -MAX_PERIODO_DIAS * 2);
  const rows = auditorias_(a, lim, false), temRot = metas.some(rotina_), aj = temRot ? lerDireto_('Metas_Ajustes') : [];
  // v11 (decisão do usuário): a rotina conta todas as auditorias finalizadas da pessoa, não só as do escopo de quem consulta
  const rowsRot = temRot ? (escopoTotal_(a) ? rows : auditorias_(semEscopo_(a), lim, false)) : [], porEmail = {};
  return metas.map(function (m) {
    m.alvos = alvosMeta_(m, users).map(function (u) {
      if (rotina_(m)) return alvoRotina_(m, aj, u, porEmail[u.email] || (porEmail[u.email] = audsPessoa_(rowsRot, u)), hoje, !podeAjustes_(a));
      const feito = contarMeta_(rows, m, { email: u.email, nome: u.nome }); return { email: u.email, nome: u.nome, feito: feito, status: m.ativa ? statusMeta_(feito, m.qtd, m.ini, m.fim, hoje) : 'inativa' };
    });
    return m;
  });
}
function minhasMetas() { return minhasMetas_(exigirTela_('minhas')); }
/** As metas de desempenho do próprio usuário com progresso (também usada pelo selo do menu, sem nova checagem de acesso). */
function minhasMetas_(a) {
  const hoje = hoje_(), proprio = Object.assign({}, a, { escopo: { modo: 'proprias', processos: [], turnos: [] } });
  const metas = lerDireto_('Metas').map(metaOut_).filter(function (m) {
    return m.ativa && (!m.fim || m.fim >= addDias_(hoje, -30)) && metaDoUsuario_(m, a);
  });
  if (!metas.length) return [];
  const rows = auditorias_(proprio, limMetas_(metas, hoje), false), aj = metas.some(rotina_) ? lerDireto_('Metas_Ajustes') : [];
  return metas.map(function (m) {
    if (rotina_(m)) {
      const ls = diasRotina_(m, aj, a.email, audsPessoa_(rows, a), m.freq === 'Semanal' ? addDias_(segundaIso_(hoje), -42) : addDias_(hoje, -6), hoje, hoje, !podeAjustes_(a)), h = ls[ls.length - 1];
      m.rotina = true; m.feito = h.feito; m.status = h.status;
      m.hoje = { status: h.status, feito: h.feito, qtd: h.qtd, falta: h.falta, repetidas: h.repetidas };
      m.ult7 = ls.map(function (u) { return { dia: u.dia, status: u.status }; });
      return m;
    }
    const feito = contarMeta_(rows, m, a); m.feito = feito; m.status = statusMeta_(feito, m.qtd, m.ini, m.fim, hoje); return m;
  });
}
function dataYmdOk_(x) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(x))) return false; const d = new Date(x + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === x; }
/** Dias da semana 1 (segunda) a 7 (domingo): lista não vazia, inteiros, sem repetir. Devolve a lista em números ou null. */
function diasValidos_(x) {
  if (!Array.isArray(x) || !x.length) return null;
  const v = x.map(function (n) { return typeof n === 'number' || typeof n === 'string' ? Number(n) : NaN; });
  return v.every(function (n, i) { return Number.isInteger(n) && n >= 1 && n <= 7 && v.indexOf(n) === i; }) ? v : null;
}
function salvarMeta(obj) {
  const a = exigirPerm_('metas'), erros = {}, o = obj || {};
  const pf = perfis_(), users = usuariosVisiveis_(a, lerAba_('Cad_Usuarios')).filter(ativo_);
  const tipo = String(o.tipo || '').trim(), alvo = String(o.alvo || '').trim().toLowerCase() === '' ? '' : String(o.alvo).trim();
  const qtd = Number(o.qtd);
  if (['Pessoa', 'Perfil'].indexOf(tipo) < 0) erros.tipo = 'Escolha pessoa ou perfil.';
  else if (!alvo) erros.alvo = 'Selecione para quem é a meta.';
  else if (tipo === 'Pessoa' && !users.some(function (u) { return String(u.Email_Google).trim().toLowerCase() === alvo.toLowerCase() && pf[u.Perfil] && tem_({ perms: pf[u.Perfil].perms }, 'auditar'); })) erros.alvo = 'Usuário ativo com permissão de auditar não encontrado.';
  else if (tipo === 'Perfil' && !(pf[alvo] && pf[alvo].perms.indexOf('auditar') > -1)) erros.alvo = 'Perfil inexistente ou sem permissão de auditar.';
  if (vazio_(o.qtd) || isNaN(qtd) || qtd < 1 || qtd > 9999 || Math.floor(qtd) !== qtd) erros.qtd = 'Informe um número inteiro entre 1 e 9999.';
  // v11: Frequencia vazia = meta de período antiga; Diario ou Semanal = meta de rotina (Fim opcional)
  const freq = String(o.freq || '').trim(), rot = freq !== '';
  let modo = '', dias = [];
  if (rot && ROTINA_FREQS.indexOf(freq) < 0) erros.freq = 'Frequência inválida.';
  if (rot) {
    modo = String(o.modo || 'Livre').trim();
    if (ROTINA_MODOS.indexOf(modo) < 0) erros.modo = 'Modo inválido.';
    else if (modo === 'Todos' && freq === 'Semanal') erros.modo = '"Todos no dia" só vale para a meta diária.';
    dias = diasValidos_(o.dias);
    if (!dias) { erros.dias = 'Marque ao menos um dia da semana.'; dias = []; }
  }
  if (!dataYmdOk_(o.ini)) erros.ini = 'Informe a data inicial.';
  const semFim = rot && vazio_(o.fim);
  if (!semFim && !dataYmdOk_(o.fim)) erros.fim = 'Informe a data final.';
  if (!semFim && !erros.ini && !erros.fim && String(o.ini) > String(o.fim)) erros.fim = 'A data final deve ser igual ou posterior à inicial.';
  const procs = (Array.isArray(o.processos) ? o.processos : []).map(String);
  const inativos = procs.filter(function (p) { return procExiste_(p) && !procAtivo_(p); });
  if (procs.some(function (p) { return !procExiste_(p); })) erros.processos = 'Processo inválido.';
  else if (inativos.length) erros.processos = 'Processo inativo: ' + inativos.join(', ') + '.';
  else if ((modo === 'Rodizio' || modo === 'Todos') && !procs.length) erros.processos = 'Escolha ao menos um processo para este modo.';
  const desc = String(o.desc || '').trim();
  if (desc.length > 200) erros.desc = 'Máximo de 200 caracteres.';
  if (Object.keys(erros).length) return { ok: false, erros: erros };
  if (COLS_NOVAS.Metas) garantirAba_('Metas'); // planilha da v10 ainda sem as colunas 13 a 15: completa o cabeçalho antes de gravar
  const r = comLock_(function () {
    const ant = o.id ? lerDireto_('Metas').find(function (m) { return m.ID_Meta === String(o.id); }) : null;
    const mudouAlvo = !!ant && (String(ant.Tipo_Alvo) !== tipo || String(ant.Alvo).trim().toLowerCase() !== alvo.toLowerCase());
    const aj = tipo === 'Pessoa' || ant ? lerDireto_('Metas_Ajustes') : [];
    // v11 (decisão do usuário): meta por pessoa não começa dentro de uma dispensa dela (ao criar, ao mudar o início e ao trocar a pessoa)
    if (tipo === 'Pessoa' && (!ant || mudouAlvo || dia10_(ant.Inicio) !== String(o.ini)) && dispensado_(aj, '*', alvo, String(o.ini))) {
      // quem não vê as dispensas recebe a mesma mensagem de uma data inicial inválida (decisão do usuário): a recusa não revela a dispensa
      return { ok: false, erros: { ini: podeAjustes_(a) ? 'Este auditor está dispensado na data de início. Escolha um início fora da dispensa.' : 'Informe a data inicial.' } };
    }
    // v11 (decisão do usuário): ao deixar de ser de rotina ou trocar o tipo ou o alvo, as exceções por pessoa da meta saem junto; só Site Leader e Admin
    const exc = ant && (mudouAlvo || (String(ant.Frequencia || '') !== '' && !rot)) ? excecoesDaMeta_(aj, ant.ID_Meta) : [];
    if (exc.length && !podeAjustes_(a)) return { ok: false, msg: 'Esta meta tem exceções por pessoa: peça a um Site Leader ou Admin para fazer esta alteração.' };
    const s = aba_('Metas'), linha = [null, tipo, tipo === 'Pessoa' ? alvo.toLowerCase() : alvo, qtd, procs.join(','), o.ini, semFim ? '' : o.fim, limpar_(desc), limpar_(a.nome), agora_(), o.ativa === false ? 'Não' : 'Sim'];
    const novas = [freq, modo, dias.join(',')];
    if (o.id) {
      const ex = ant;
      if (!ex) return { ok: false, msg: 'Meta não encontrada. Atualize a tela.' };
      linha[0] = ex.ID_Meta; linha[8] = ex.Criada_Por; linha[9] = ex.Criada_Em;
      (TEXTO_COLS.Metas || []).forEach(function (c) { s.getRange(ex._row, c).setNumberFormat('@'); });
      // uma gravação só das 15 colunas: a coluna 12 (Hub) recebe o próprio valor que já estava na célula
      s.getRange(ex._row, 1, 1, 15).setValues([linha.concat([s.getRange(ex._row, 12).getValue()], novas)]);
    } else { linha[0] = 'MET-' + Date.now() + '-' + Math.floor(Math.random() * 9000 + 1000); anexar_('Metas', linha.concat([null], novas)); }
    const apagadas = apagarExcecoes_(exc);
    logAtiv_(a, o.id ? 'Meta alterada' : 'Meta criada', linha[0], tipo + ' ' + linha[2] + ': ' + qtd + (rot ? ' (' + freq + ', ' + modo + ')' : '') + (exc.length ? '; ' + apagadas + ' de ' + exc.length + ' exceção(ões) por pessoa excluída(s) junto' : ''));
    bumpHv_();
    return { ok: true };
  });
  return comMetas_(a, r);
}
/** Exceções por pessoa de uma meta (as dispensas não dependem de meta). */
function excecoesDaMeta_(aj, idMeta) { return aj.filter(function (x) { return String(x.Tipo) === 'Pessoa' && String(x.ID_Meta) === idMeta; }); }
/** Apaga as exceções de baixo para cima e devolve quantas saíram; uma falha é registrada e não desfaz o que já foi gravado (exceção órfã não conta). */
function apagarExcecoes_(exc) {
  let n = 0;
  try { exc.map(function (x) { return x._row; }).sort(function (p, q) { return q - p; }).forEach(function (row) { aba_('Metas_Ajustes').deleteRow(row); n++; }); } catch (e) { falhaLog_('exceções por pessoa da meta', e); }
  return n;
}
/** Depois da trava: recalcula as metas para a tela (leitura pesada fora do lock). Se falhar, a gravação vale e a tela pede para recarregar. */
function comMetas_(a, r) {
  if (!r || !r.ok) return r;
  try { r.metas = metasProgresso_(a, hoje_(), usuariosVisiveis_(a, lerAba_('Cad_Usuarios')).filter(ativo_)); } catch (e) { falhaLog_('progresso das metas após gravar', e); r.recarregar = true; }
  return r;
}
function excluirMeta(id) {
  const a = exigirPerm_('metas');
  const r = comLock_(function () {
    const ex = lerDireto_('Metas').find(function (m) { return m.ID_Meta === String(id); });
    if (!ex) return { ok: false, msg: 'Meta não encontrada. Atualize a tela.' };
    // v11 (decisões do usuário): as exceções por pessoa desta meta saem junto, só por Site Leader ou Admin; as dispensas não dependem de meta e ficam
    const exc = excecoesDaMeta_(lerDireto_('Metas_Ajustes'), ex.ID_Meta);
    if (exc.length && !podeAjustes_(a)) return { ok: false, msg: 'Esta meta tem exceções por pessoa: peça a um Site Leader ou Admin para excluí-la.' };
    aba_('Metas').deleteRow(ex._row); // a meta primeiro: se as exceções falharem, ficam órfãs e não contam
    const apagadas = apagarExcecoes_(exc);
    logAtiv_(a, 'Meta excluída', ex.ID_Meta, exc.length ? apagadas + ' de ' + exc.length + ' exceção(ões) por pessoa excluída(s) junto' : '');
    bumpHv_();
    const out = { ok: true };
    if (podeAjustes_(a)) out.ajustes = listaAjustes_();
    return out;
  });
  return comMetas_(a, r);
}

/* ---------- v11 (bloco F): cálculo da meta de rotina (funções puras, sem planilha) ---------- */
function rotina_(m) { return ROTINA_FREQS.indexOf(m.freq) > -1; }
function dowIso_(d) { return (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7 + 1; }
function segundaIso_(d) { return addDias_(d, 1 - dowIso_(d)); }
function dia10_(x) { return String(x == null ? '' : x).trim().slice(0, 10); }
/** Regra da pessoa no dia: o ajuste 'Pessoa' vigente mais recente (por Criado_Em) troca os campos preenchidos; os vazios herdam da meta. */
function regraPessoa_(meta, ajustes, email, dia) {
  const em = String(email).trim().toLowerCase();
  let ult = null;
  (ajustes || []).forEach(function (x) {
    if (String(x.Tipo) !== 'Pessoa' || String(x.ID_Meta) !== String(meta.id) || String(x.Email).trim().toLowerCase() !== em) return;
    const de = dia10_(x.De), ate = dia10_(x.Ate);
    if ((de && dia < de) || (ate && dia > ate)) return;
    // mais recente por Criado_Em; no mesmo segundo, desempata pelo ID (que leva o carimbo em milissegundos)
    if (!ult || String(x.Criado_Em) > String(ult.Criado_Em) || (String(x.Criado_Em) === String(ult.Criado_Em) && String(x.ID_Ajuste) > String(ult.ID_Ajuste))) ult = x;
  });
  const r = { procs: meta.processos.slice(), modo: meta.modo, qtd: Number(meta.qtd), dias: meta.dias.slice() };
  if (ult) {
    if (listaTxt_(ult.Processos).length) r.procs = listaTxt_(ult.Processos);
    if (!vazio_(ult.Modo)) r.modo = String(ult.Modo).trim();
    if (!vazio_(ult.Quantidade)) r.qtd = Number(ult.Quantidade);
    if (listaTxt_(ult.Dias_Semana).length) r.dias = listaTxt_(ult.Dias_Semana).map(Number);
  }
  return r;
}
function dispensado_(ajustes, idMeta, email, dia) {
  const em = String(email).trim().toLowerCase();
  return (ajustes || []).some(function (x) {
    if (String(x.Tipo) !== 'Dispensa') return false;
    if (String(x.ID_Meta) !== '*' && String(x.ID_Meta) !== String(idMeta)) return false;
    if (String(x.Email).trim() !== '*' && String(x.Email).trim().toLowerCase() !== em) return false;
    const de = dia10_(x.De), ate = dia10_(x.Ate);
    return !!de && !!ate && de <= dia && dia <= ate;
  });
}
/** Marca cada auditoria (já em ordem de horário) como 'conta', 'repetida' ou null, e guarda o que falta no ciclo do Rodízio depois de cada uma. */
function marcarAuds_(meta, regra, conta, ord, hoje) {
  const inicioCiclo = meta.ini > addDias_(hoje, -ROTINA_JANELA_DIAS) ? meta.ini : addDias_(hoje, -ROTINA_JANELA_DIAS);
  let cob = {};
  const marca = [], fotos = [];
  ord.forEach(function (x, i) {
    marca[i] = null;
    if (!conta(x.dia)) return;
    const r = regra(x.dia);
    if (r.procs.length && r.procs.indexOf(x.proc) < 0) return;
    if (r.modo !== 'Rodizio') { marca[i] = 'conta'; return; }
    if (x.dia < inicioCiclo) return;
    if (cob[x.proc]) marca[i] = 'repetida';
    else {
      cob[x.proc] = 1; marca[i] = 'conta';
      if (r.procs.every(function (p) { return cob[p]; })) cob = {};
    }
    fotos.push({ dia: x.dia, falta: r.procs.filter(function (p) { return !cob[p]; }) });
  });
  return { marca: marca, fotos: fotos };
}
/**
 * Unidades (dias na Diario, semanas ISO pela segunda-feira na Semanal) de `de` a `ate` para uma pessoa.
 * Status: fora, inativo (só Diario), dispensado, futuro, pendente (unidade corrente não cumprida), positivo, negativo.
 * ocultaDispensa (quem não é Site Leader nem Admin, ver podeAjustes_): a unidade dispensada sai como 'fora', com a quantidade da meta, para a dispensa não aparecer.
 */
function diasRotina_(meta, ajustes, email, auds, de, ate, hoje, ocultaDispensa) {
  const em = String(email).trim().toLowerCase(), sem = meta.freq === 'Semanal';
  // só os ajustes desta pessoa e desta meta (ou de todos), e a regra e a dispensa de cada dia calculadas uma vez
  const aj = (ajustes || []).filter(function (x) {
    const e = String(x.Email).trim().toLowerCase(), m = String(x.ID_Meta);
    return (e === '*' || e === em) && (m === '*' || m === String(meta.id));
  });
  const memoR = {}, memoD = {};
  const vig = function (d) { return meta.ativa && d >= meta.ini && (!meta.fim || d <= meta.fim); };
  const regra = function (d) { return memoR[d] || (memoR[d] = regraPessoa_(meta, aj, email, d)); };
  const ativo = function (d) { return regra(d).dias.indexOf(dowIso_(d)) > -1; };
  const disp = function (d) { return memoD[d] !== undefined ? memoD[d] : (memoD[d] = dispensado_(aj, meta.id, email, d)); };
  const conta = function (d) { return vig(d) && ativo(d) && !disp(d); };
  const ord = (auds || []).slice().sort(function (x, y) { return String(x.ts) < String(y.ts) ? -1 : String(x.ts) > String(y.ts) ? 1 : 0; });
  const mk = marcarAuds_(meta, regra, conta, ord, hoje);
  const chave = function (d) { return sem ? segundaIso_(d) : d; };
  const resumo = function (k, r) {
    const out = { feito: 0, repetidas: [], feitos: [] };
    ord.forEach(function (x, i) {
      if (chave(x.dia) !== k) return;
      if (mk.marca[i] === 'conta') { out.feito++; out.feitos.push(x.proc); } else if (mk.marca[i] === 'repetida') out.repetidas.push(x.proc);
    });
    if (r.modo === 'Todos') out.falta = r.procs.filter(function (p) { return out.feitos.indexOf(p) < 0; });
    else if (r.modo === 'Rodizio') {
      const f = mk.fotos.filter(function (x) { return chave(x.dia) <= k; }).pop();
      out.falta = f ? f.falta : r.procs.slice();
    } else out.falta = [];
    return out;
  };
  const fecha = function (k, r, qtd, corrente) {
    const s = resumo(k, r), okM = s.feito >= qtd && (r.modo !== 'Todos' || !s.falta.length);
    return { dia: k, status: okM ? 'positivo' : (corrente ? 'pendente' : 'negativo'), feito: s.feito, qtd: qtd, falta: s.falta, repetidas: s.repetidas };
  };
  const vaziaU = function (k, st, qtd) { return { dia: k, status: st, feito: 0, qtd: qtd, falta: [], repetidas: [] }; };
  const out = [];
  if (!sem) {
    for (let d = de; d <= ate; d = addDias_(d, 1)) {
      const r = regra(d);
      if (!vig(d)) out.push(vaziaU(d, 'fora', r.qtd));
      else if (!ativo(d)) out.push(vaziaU(d, 'inativo', r.qtd));
      else if (disp(d)) out.push(vaziaU(d, ocultaDispensa ? 'fora' : 'dispensado', r.qtd));
      else if (d > hoje) out.push(vaziaU(d, 'futuro', r.qtd));
      else out.push(fecha(d, r, r.qtd, d === hoje));
    }
    return out;
  }
  for (let w = segundaIso_(de); w <= segundaIso_(ate); w = addDias_(w, 7)) {
    const dias = [0, 1, 2, 3, 4, 5, 6].map(function (n) { return addDias_(w, n); }).filter(vig), ativos = dias.filter(ativo);
    const base = regra(ativos.length ? ativos[0] : (dias[0] || w)), livres = ativos.filter(function (d) { return !disp(d); });
    if (!ativos.length) { out.push(vaziaU(w, 'fora', base.qtd)); continue; }
    const qtd = Math.ceil(base.qtd * livres.length / ativos.length);
    if (!livres.length) out.push(ocultaDispensa ? vaziaU(w, 'fora', base.qtd) : vaziaU(w, 'dispensado', qtd));
    else if (w > hoje) out.push(vaziaU(w, 'futuro', qtd));
    else out.push(fecha(w, base, qtd, w === segundaIso_(hoje)));
  }
  return out;
}

/* ---------- v11 (bloco F): leitura e telas da meta de rotina ---------- */
function escopoTotal_(a) { return a.escopo.modo === 'todos' && !a.escopo.processos.length && !a.escopo.turnos.length; }
function semEscopo_(a) { return Object.assign({}, a, { escopo: { modo: 'todos', processos: [], turnos: [] } }); }
/** v11 (decisão do usuário): dispensas e exceções por pessoa são geridas e vistas só por Site Leader e Admin. */
function podeAjustes_(a) { return tem_(a, 'metas') && (a.perfil === 'Site Leader' || a.perfil === 'Admin'); }
function metaDoUsuario_(m, a) { return (m.tipo === 'Pessoa' && String(m.alvo).trim().toLowerCase() === a.email) || (m.tipo === 'Perfil' && m.alvo === a.perfil); }
/** Período de leitura do histórico para um conjunto de metas: as antigas pelo período delas; as de rotina até 35 dias (7 semanas na Semanal) para trás. */
function limMetas_(metas, hoje) {
  let de = null, ate = hoje;
  metas.forEach(function (m) {
    let i = m.ini, f = m.fim || hoje;
    if (rotina_(m)) {
      const r = m.freq === 'Semanal' ? addDias_(segundaIso_(hoje), -42) : addDias_(hoje, -ROTINA_JANELA_DIAS);
      if (i < r) i = r;
      f = hoje;
    }
    if (de === null || i < de) de = i;
    if (f > ate) ate = f;
  });
  return { de: de > ate ? ate : de, ate: ate, processo: '', doca: '', turno: '', lider: '', colaborador: '', auditor: '', faixa: '' };
}
function audsPessoa_(rows, u) {
  const nome = semAcento_(u.nome);
  return rows.filter(function (r) { return r.email ? r.email === u.email : semAcento_(r.resp) === nome; })
    .map(function (r) { return { dia: r.ts.slice(0, 10), proc: r.proc, ts: r.ts }; });
}
/** Alvo de meta de rotina na tela Auditores e metas: status de hoje e dias positivos sobre exigidos nos últimos 30 dias. */
function alvoRotina_(m, aj, u, auds, hoje, ocultaDispensa) {
  const ls = diasRotina_(m, aj, u.email, auds, addDias_(hoje, -29), hoje, hoje, ocultaDispensa), h = ls[ls.length - 1];
  const pos = ls.filter(function (x) { return x.status === 'positivo'; }).length, neg = ls.filter(function (x) { return x.status === 'negativo'; }).length;
  return { email: u.email, nome: u.nome, feito: h.feito, status: m.ativa ? h.status : 'inativa', hoje: h.status, qtdHoje: h.qtd, falta: h.falta, positivos: pos, exigidos: pos + neg };
}
/** Aviso do formulário: o processo já coberto no ciclo do Rodízio (a auditoria grava, mas não conta) ou o que falta hoje no Todos no dia. Só dados de quem chama. */
function avisoRotina(processo) {
  const a = exigirPerm_('auditar');
  if (typeof processo !== 'string' || !procAtivo_(processo)) return { avisos: [] };
  // a chave tem a versão dos dados (toda gravação troca), então o aviso não fica velho depois de uma auditoria nova
  const c = CacheService.getScriptCache(), k = 'ar:' + hv_() + ':' + (a.hub || '') + ':' + a.email + ':' + semAcento_(processo);
  let v = null;
  try { v = c.get(k); } catch (e) { v = null; }
  if (v) return JSON.parse(v);
  let out;
  try { out = avisoRotinaCalc_(a, processo); } catch (e) { falhaLog_('avisoRotina', e); return { avisos: [] }; } // o aviso é só ajuda: o servidor decide ao gravar
  try { c.put(k, JSON.stringify(out), CONTADOR_SEG); } catch (e) { /* sem cache: calcula de novo na próxima */ }
  return out;
}
function avisoRotinaCalc_(a, processo) {
  const hoje = hoje_(), metas = lerDireto_('Metas').map(metaOut_).filter(function (m) {
    return rotina_(m) && m.ativa && m.ini <= hoje && (!m.fim || m.fim >= hoje) && metaDoUsuario_(m, a);
  });
  if (!metas.length) return { avisos: [] };
  const proprio = Object.assign({}, a, { escopo: { modo: 'proprias', processos: [], turnos: [] } });
  const auds = audsPessoa_(auditorias_(proprio, limMetas_(metas, hoje), false), a), aj = lerDireto_('Metas_Ajustes'), avisos = [];
  metas.forEach(function (m) {
    const h = diasRotina_(m, aj, a.email, auds, hoje, hoje, hoje)[0];
    if (['positivo', 'negativo', 'pendente'].indexOf(h.status) < 0) return;
    const r = regraPessoa_(m, aj, a.email, hoje);
    if (r.modo === 'Rodizio' && r.procs.indexOf(processo) > -1 && h.falta.indexOf(processo) < 0) avisos.push({ meta: m.id, tipo: 'repetida', procs: [processo] });
    if (r.modo === 'Todos' && h.falta.length) avisos.push({ meta: m.id, tipo: 'faltam', procs: h.falta });
  });
  return { avisos: avisos };
}
/** Para o e-mail (bloco H): quem não cumpriu a unidade de rotina que contém `dia` (negativo, ou pendente quando é hoje). Respeita Hub e escopo de `a`. */
function naoCumpriram_(a, dia) {
  const hoje = hoje_();
  if (!dataYmdOk_(dia) || dia > hoje) throw new Error('naoCumpriram_: dia inválido (' + dia + ').');
  // v11 (bloco H): o resultado só depende do Hub e do dia (os usuários são os do Hub do contexto), então no lote de e-mails vale para todos os destinatários do Hub
  return cacheLote_('N|' + hubsAtivos_() + '|' + hubAtual_() + '|' + dia, function () { return naoCumpriramCalc_(a, dia, hoje); });
}
/** Leituras de Metas e Metas_Ajustes guardadas por Hub durante um lote de e-mails (cacheLote_ de Relatorios.gs); fora do lote leem direto. */
function metasLote_() { return cacheLote_('M|' + hubsAtivos_() + '|' + hubAtual_(), function () { return lerDireto_('Metas').map(metaOut_); }); }
function ajustesLote_() { return cacheLote_('J|' + hubsAtivos_() + '|' + hubAtual_(), function () { return lerDireto_('Metas_Ajustes'); }); }
function naoCumpriramCalc_(a, dia, hoje) {
  const metas = metasLote_().filter(function (m) { return rotina_(m) && m.ativa; });
  if (!metas.length) return [];
  // Admin global com Hubs ligados enxerga todos os usuários: aqui só entram os do Hub em contexto (as metas já são desse Hub)
  let users = usuariosVisiveis_(a, lerAba_('Cad_Usuarios')).filter(ativo_);
  if (a.hubOn) users = users.filter(function (u) { return String(u.Hub || '').trim() === a.hub; });
  const lim = limMetas_(metas, hoje);
  if (dia < lim.de) lim.de = dia;
  // todas as auditorias finalizadas da pessoa contam (decisão do usuário); `users` limita quem aparece
  const rows = auditorias_(semEscopo_(a), lim, false), aj = ajustesLote_(), out = [], porEmail = {};
  metas.forEach(function (m) {
    alvosMeta_(m, users).forEach(function (u) {
      const h = diasRotina_(m, aj, u.email, porEmail[u.email] || (porEmail[u.email] = audsPessoa_(rows, u)), dia, dia, hoje)[0];
      if (h && (h.status === 'negativo' || (h.status === 'pendente' && dia === hoje))) out.push({ email: u.email, nome: u.nome, idMeta: m.id, status: h.status, feito: h.feito, qtd: h.qtd, falta: h.falta });
    });
  });
  return out;
}

/* ---------- v11 (bloco F): ajustes por pessoa e dispensas (aba Metas_Ajustes) ---------- */
function listaAjustes_() {
  return lerDireto_('Metas_Ajustes').map(function (x) {
    return { id: String(x.ID_Ajuste), idMeta: String(x.ID_Meta), tipo: String(x.Tipo), email: String(x.Email), de: dia10_(x.De), ate: dia10_(x.Ate), processos: listaTxt_(x.Processos), modo: String(x.Modo || ''),
      qtd: vazio_(x.Quantidade) ? '' : Number(x.Quantidade), dias: listaTxt_(x.Dias_Semana).map(Number), motivo: String(x.Motivo || ''), criadoPor: String(x.Criado_Por || ''), criadoEm: String(x.Criado_Em || '') };
  });
}
function txtAj_(x) { return typeof x === 'string' || typeof x === 'number' ? String(x).trim() : ''; }
function auditorVisivel_(email, users, pf) {
  return users.some(function (u) { return String(u.Email_Google).trim().toLowerCase() === email && pf[u.Perfil] && tem_({ perms: pf[u.Perfil].perms }, 'auditar'); });
}
/**
 * Valida a entrada de salvarAjusteMeta. Devolve { erros, linha } com a linha das colunas 1 a 11 (sem ID).
 * v11 (decisões do usuário): ajuste e dispensa só para quem audita; a dispensa é da pessoa (ID_Meta sempre '*');
 * a exceção por pessoa é de uma meta de rotina e precisa mudar ao menos um campo.
 */
function validarAjuste_(o, metas, users, pf) {
  const erros = {}, tipo = txtAj_(o.tipo), email = txtAj_(o.email).toLowerCase(), de = txtAj_(o.de), ate = txtAj_(o.ate), motivo = txtAj_(o.motivo);
  let idMeta = txtAj_(o.idMeta), procs = [], modo = '', qtd = '', dias = [];
  if (['Pessoa', 'Dispensa'].indexOf(tipo) < 0) erros.tipo = 'Escolha ajuste por pessoa ou dispensa.';
  if (tipo === 'Dispensa') {
    idMeta = '*';
    if (email !== '*' && !auditorVisivel_(email, users, pf)) erros.email = 'Escolha um auditor ativo do seu Hub ou "Todos".';
    if (!dataYmdOk_(de)) erros.de = 'Informe a data inicial.';
    if (!dataYmdOk_(ate)) erros.ate = 'Informe a data final.';
  }
  if (tipo === 'Pessoa') {
    const meta = metas.find(function (m) { return m.id === idMeta && rotina_(m); });
    if (!meta) erros.idMeta = 'Escolha uma meta de rotina.';
    if (!auditorVisivel_(email, users, pf) || (meta && !alvosMeta_(meta, users).some(function (u) { return u.email === email; }))) erros.email = 'Escolha uma pessoa ativa que seja alvo da meta.';
    if (de && !dataYmdOk_(de)) erros.de = 'Data inicial inválida.';
    if (ate && !dataYmdOk_(ate)) erros.ate = 'Data final inválida.';
    if (o.processos !== undefined && o.processos !== null && !Array.isArray(o.processos)) erros.processos = 'Processo inválido.';
    procs = (Array.isArray(o.processos) ? o.processos : []).map(String).filter(function (p, i, l) { return l.indexOf(p) === i; });
    if (procs.some(function (p) { return !procExiste_(p); })) erros.processos = 'Processo inválido.';
    else if (procs.some(function (p) { return !procAtivo_(p); })) erros.processos = 'Processo inativo: ' + procs.filter(function (p) { return !procAtivo_(p); }).join(', ') + '.';
    modo = txtAj_(o.modo);
    if (modo && ROTINA_MODOS.indexOf(modo) < 0) erros.modo = 'Modo inválido.';
    else if (modo === 'Todos' && meta && meta.freq === 'Semanal') erros.modo = '"Todos no dia" só vale para a meta diária.';
    else if (meta && !erros.processos && (modo || meta.modo) !== 'Livre' && !(procs.length ? procs : meta.processos).length) erros.processos = 'Escolha ao menos um processo para este modo.';
    if (!vazio_(o.qtd)) { qtd = Number(o.qtd); if (typeof o.qtd === 'boolean' || isNaN(qtd) || qtd < 1 || qtd > 9999 || Math.floor(qtd) !== qtd) erros.qtd = 'Informe um número inteiro entre 1 e 9999.'; }
    if (o.dias !== undefined && o.dias !== null && !(Array.isArray(o.dias) && !o.dias.length)) { dias = diasValidos_(o.dias); if (!dias) { erros.dias = 'Dias da semana inválidos.'; dias = []; } }
    if (!Object.keys(erros).length && !procs.length && !modo && qtd === '' && !dias.length) erros.qtd = 'Preencha ao menos um campo da exceção.';
  }
  if (!erros.de && !erros.ate && de && ate && de > ate) erros.ate = 'A data final deve ser igual ou posterior à inicial.';
  if (motivo.length > 200) erros.motivo = 'Máximo de 200 caracteres.';
  return { erros: erros, linha: [null, idMeta, tipo, email, de, ate, procs.join(','), modo, qtd, dias.join(','), limpar_(motivo)] };
}
/** O ajuste guardado pertence a alguém que o ator enxerga (ou é de todos). Vale para editar e para excluir. */
function ajusteVisivel_(ex, users) {
  const em = String(ex.Email).trim().toLowerCase();
  return em === '*' || users.some(function (u) { return String(u.Email_Google).trim().toLowerCase() === em; });
}
function exigirAjustes_() {
  const a = exigirPerm_('metas');
  if (!podeAjustes_(a)) throw new Error('Seu perfil não tem permissão para esta ação.');
  return a;
}
function salvarAjusteMeta(obj) {
  const a = exigirAjustes_();
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, msg: 'Dados inválidos.' };
  if (!vazio_(obj.id) && typeof obj.id !== 'string') return { ok: false, msg: 'Dados inválidos.' };
  const id = txtAj_(obj.id);
  const r = comLock_(function () {
    const todos = usuariosVisiveis_(a, lerAba_('Cad_Usuarios')), v = validarAjuste_(obj, lerDireto_('Metas').map(metaOut_), todos.filter(usuarioAtivo_), perfis_());
    if (Object.keys(v.erros).length) return { ok: false, erros: v.erros };
    const linha = v.linha;
    if (id) {
      const ex = lerDireto_('Metas_Ajustes').find(function (x) { return String(x.ID_Ajuste) === id; });
      if (!ex) return { ok: false, msg: 'Ajuste não encontrado. Atualize a tela.' };
      if (!ajusteVisivel_(ex, todos)) return { ok: false, msg: 'Ajuste fora do seu escopo.' };
      linha[0] = ex.ID_Ajuste;
      const s = aba_('Metas_Ajustes');
      s.getRangeList((TEXTO_COLS.Metas_Ajustes || []).filter(function (c) { return c <= 13; }).map(function (c) { return colLetra_(c) + ex._row + ':' + colLetra_(c) + ex._row; })).setNumberFormat('@');
      s.getRange(ex._row, 1, 1, 13).setValues([linha.concat([ex.Criado_Por, ex.Criado_Em])]); // a coluna 14 (Hub) não é tocada
    } else { linha[0] = 'AJU-' + Date.now() + '-' + Math.floor(Math.random() * 9000 + 1000); anexar_('Metas_Ajustes', linha.concat([limpar_(a.nome), agora_(), null])); }
    logAtiv_(a, id ? 'Ajuste de meta alterado' : 'Ajuste de meta criado', linha[0], linha[2] + ' ' + linha[3] + (linha[1] !== '*' ? ' (' + linha[1] + ')' : '') + (linha[4] || linha[5] ? ' ' + linha[4] + ' a ' + linha[5] : '') + (linha[8] !== '' ? ' qtd ' + linha[8] : '') + (linha[7] ? ' ' + linha[7] : ''));
    bumpHv_();
    return { ok: true, ajustes: listaAjustes_() };
  });
  return comMetas_(a, r);
}
function excluirAjusteMeta(id) {
  const a = exigirAjustes_();
  if (typeof id !== 'string' || !id.trim()) return { ok: false, msg: 'Ajuste não encontrado. Atualize a tela.' };
  const r = comLock_(function () {
    const ex = lerDireto_('Metas_Ajustes').find(function (x) { return String(x.ID_Ajuste) === id.trim(); });
    if (!ex) return { ok: false, msg: 'Ajuste não encontrado. Atualize a tela.' };
    if (!ajusteVisivel_(ex, usuariosVisiveis_(a, lerAba_('Cad_Usuarios')))) return { ok: false, msg: 'Ajuste fora do seu escopo.' };
    aba_('Metas_Ajustes').deleteRow(ex._row);
    logAtiv_(a, 'Ajuste de meta excluído', ex.ID_Ajuste, String(ex.Tipo) + ' ' + String(ex.Email).trim().toLowerCase() + ' ' + dia10_(ex.De) + ' a ' + dia10_(ex.Ate));
    bumpHv_();
    return { ok: true, ajustes: listaAjustes_() };
  });
  return comMetas_(a, r);
}
