/* ============================================================
   Cadastros (pessoas, estrutura, perguntas) e configurações.
   (dividido do Code.gs/Obrigacoes.gs na v10.6: mesmo código, organizado por domínio.
   No Apps Script todos os .gs compartilham o escopo global; a ordem dos arquivos não importa aqui,
   porque as constantes de topo deste arquivo são literais.)
   ============================================================ */
/* ---------- cadastros e configurações ---------- */
function validarCadastro_(aba, o, extra) {
  const e = {}, campos = ABAS[aba];
  OBRIG[aba].forEach(function (c) { if (vazio_(o[c])) e[c] = 'Campo obrigatório.'; });
  campos.forEach(function (c) {
    if (!e[c] && ENUMS[c] && !vazio_(o[c]) && ENUMS[c].indexOf(String(o[c]).trim()) < 0) e[c] = 'Valor inválido.';
    if (!e[c] && String(o[c] == null ? '' : o[c]).length > (MAXLEN[c] || 120)) e[c] = 'Máximo de ' + (MAXLEN[c] || 120) + ' caracteres.';
  });
  if (aba === 'Cad_Processos_Perguntas' && !e.Processo && !procExiste_(String(o.Processo).trim())) e.Processo = 'Valor inválido.';
  ['Identificador', 'Nome', 'ID_Subprocesso'].forEach(function (c) { if (!e[c] && /^(__proto__|constructor|prototype)$/i.test(String(o[c] == null ? '' : o[c]).trim())) e[c] = 'Nome reservado pelo sistema.'; });
  const todos = (extra && extra.todos ? extra.todos : lerDireto_(aba)).filter(function (x) { return x._row !== o._row; });
  const lideres = extra && extra.lideres ? extra.lideres : lerDireto_('Cad_Pessoas').filter(function (p) { return p.Cargo === 'Líder' && ativo_(p); }).map(function (p) { return p.Nome; });
  const igual = function (x, y) { return semAcento_(String(x).trim()).replace(/\s+/g, ' ') === semAcento_(String(y).trim()).replace(/\s+/g, ' '); }; // sem acento, caixa nem espaço duplo: é como o sistema liga líder e time
  if (aba === 'Cad_Estrutura') {
    if (!e.Cor_Simbolo) {
      const cs = canonCS_(o.Cor_Simbolo);
      if (!cs) e.Cor_Simbolo = 'Escolha a cor e o símbolo da lista.'; else o.Cor_Simbolo = cs;
    }
    if (!e.Identificador && todos.some(function (x) { return x.Tipo === o.Tipo && igual(x.Identificador, o.Identificador); })) e.Identificador = 'Já existe ' + (o.Tipo === 'Doca' ? 'uma doca' : 'um cluster') + ' com este identificador.';
    if (!vazio_(o.Lider_Padrao) && lideres.indexOf(o.Lider_Padrao) < 0) e.Lider_Padrao = 'Líder não cadastrado ou inativo.';
  }
  if (aba === 'Cad_Pessoas') {
    if (!e.Nome && /[;|]/.test(o.Nome)) e.Nome = 'O nome não pode conter ; ou |.';
    if (!e.Nome && todos.some(function (x) { return igual(x.Nome, o.Nome); })) e.Nome = 'Já existe uma pessoa com este nome.';
    if (o.Cargo === 'Colaborador') {
      if (vazio_(o.Lider)) e.Lider = 'Informe o líder do colaborador.';
      else if (lideres.indexOf(o.Lider) < 0) e.Lider = 'Líder não cadastrado ou inativo.';
    }
  }
  if (aba === 'Cad_Processos_Perguntas' && !e.Descricao_Item && !e.Processo &&
    todos.some(function (x) { return x.Processo === o.Processo && igual(x.Descricao_Item, o.Descricao_Item); })) e.Descricao_Item = 'Este item já existe neste processo.';
  return e;
}
/** Colunas que o navegador enxerga e edita (sem a coluna Hub das abas por Hub, que só o servidor grava). */
function colsDados_(aba) { return HUB_ABAS[aba] ? ABAS[aba].filter(function (c) { return c !== 'Hub'; }) : ABAS[aba]; }
function confere_(aba, row, orig) {
  if (!orig) return false;
  const s = aba_(aba), cols = colsDados_(aba);
  if (row < 2 || row > s.getLastRow()) return false;
  const v = s.getRange(row, 1, 1, cols.length).getValues()[0];
  if (HUB_ABAS[aba] && hubsAtivos_()) {
    const cel = String(s.getRange(row, HUB_ABAS[aba]).getValue()).trim(), h = hubAtual_();
    if (!h || !(cel === h || (aba === 'Cad_Estrutura' && String(v[0]) === 'Cluster' && cel === HUB_GLOBAL))) return false; // linha de outro Hub (ou sem Hub): nunca confere
  }
  return cols.every(function (c, i) { return String(v[i]) === String(orig[c] === undefined ? '' : orig[c]); });
}
/** Com o isolamento ligado, catálogos globais (perguntas, configurações, clusters) só mudam pelo Admin global. */
function exigirGlobal_(a, o) {
  if (a.hubOn && !a.hubGlobal) throw new Error('Este cadastro é padrão para todos os Hubs e só o Admin global pode alterá-lo.' + (o ? ' ' + o : ''));
}
function ehCluster_(aba, o) { return aba === 'Cad_Estrutura' && !!o && String(o.Tipo == null ? '' : o.Tipo).trim() === 'Cluster'; }
/** Troca a referência na coluna (só no Hub atual). Devolve a função que desfaz a troca (para gravarComDesfazer_). */
function renomearRef_(aba, coluna, de, para) {
  const s = aba_(aba), nada = function () {};
  if (s.getLastRow() < 2) return nada;
  const n = s.getLastRow() - 1, r = s.getRange(2, coluna, n, 1), v = r.getValues(), antes = v.map(function (l) { return [l[0]]; });
  const iso = HUB_ABAS[aba] && hubsAtivos_(), hv = iso ? s.getRange(2, HUB_ABAS[aba], n, 1).getValues() : null;
  let mudou = false;
  v.forEach(function (l, i) { if (l[0] === de && (!iso || String(hv[i][0]).trim() === hubAtual_())) { l[0] = para; mudou = true; } }); // só no Hub atual
  if (!mudou) return nada;
  r.setValues(v);
  return function () { s.getRange(2, coluna, n, 1).setValues(antes); };
}
/** v11: a marcação Feedback_Imediato foi unificada no Crítico. Ninguém mais a vê nem a define; o valor da planilha é preservado ao salvar. */
function podeImediato_(a) { return false; }
function perguntasVisiveis_(a, linhas) {
  if (podeImediato_(a)) return linhas;
  return linhas.map(function (x) { const o = Object.assign({}, x); delete o.Feedback_Imediato; return o; });
}
function cadastroVisivel_(a, aba, linhas) { return aba === 'Cad_Processos_Perguntas' ? perguntasVisiveis_(a, linhas) : linhas; }
/** Quem não recebe a marcação manda um "orig" sem ela: completa com o valor da planilha para a conferência de versão (que compara todas as colunas).
    Chamar dentro da trava. Sem isso a pessoa não consegue salvar, mover nem excluir uma pergunta marcada (e a falha revelaria quais são). */
function origComMarcacao_(a, aba, row, orig) {
  if (aba !== 'Cad_Processos_Perguntas' || podeImediato_(a) || !orig) return orig;
  const s = aba_(aba); if (!(row >= 2 && row <= s.getLastRow())) return orig;
  const v = linhaAtual_(aba, row)[ABAS[aba].indexOf('Feedback_Imediato')];
  return Object.assign({}, orig, { Feedback_Imediato: v == null ? '' : String(v) });
}
function listarCadastro(aba) {
  if (CADASTROS.indexOf(aba) < 0) throw new Error('Aba inválida.');
  const a = exigirPerm_(PERM_CAD[aba]);
  return cadastroVisivel_(a, aba, lerDireto_(aba));
}
function salvarCadastro(aba, obj, orig) {
  if (CADASTROS.indexOf(aba) < 0) throw new Error('Aba inválida.');
  const ag = exigirPerm_(PERM_CAD[aba]);
  if (aba === 'Cad_Processos_Perguntas' || ehCluster_(aba, obj) || ehCluster_(aba, orig)) exigirGlobal_(ag);
  if (COLS_NOVAS[aba]) garantirAba_(aba); // planilha ainda sem as colunas de tradução: completa o cabeçalho antes de gravar
  obj = obj || {};
  const o = { _row: obj._row ? Number(obj._row) : 0 };
  colsDados_(aba).forEach(function (c) { o[c] = obj[c] === undefined || obj[c] === null ? '' : (typeof obj[c] === 'string' ? obj[c].trim() : obj[c]); });
  if (aba === 'Cad_Pessoas' && o.Cargo === 'Líder') o.Lider = '';
  if (aba === 'Cad_Pessoas') { const m = travaLiderPessoas_(ag, o._row ? orig : null, o); if (m) return { ok: false, erros: { Lider: m } }; }
  if (hubsAtivos_() && ehCluster_(aba, o)) { o.Lider_Padrao = ''; o.Turno_Padrao = ''; } // cluster é global: não carrega o líder ou turno de um Hub
  // feedback imediato: quem não pode definir não muda a marcação (o valor da planilha é mantido, lido dentro da trava)
  const imedOculto = aba === 'Cad_Processos_Perguntas' && !podeImediato_(ag);
  if (imedOculto && obj.Feedback_Imediato !== undefined && String(obj.Feedback_Imediato == null ? '' : obj.Feedback_Imediato).trim() !== String(orig && orig.Feedback_Imediato != null ? orig.Feedback_Imediato : '').trim()) {
    return { ok: false, erros: { Feedback_Imediato: 'Esta marcação não é editável.' } };
  }
  return comLock_(function () {
    if (imedOculto) { orig = origComMarcacao_(ag, aba, o._row, orig); o.Feedback_Imediato = o._row && orig && orig.Feedback_Imediato != null ? orig.Feedback_Imediato : ''; }
    const erros = validarCadastro_(aba, o);
    if (Object.keys(erros).length) return { ok: false, erros: erros };
    if (o._row && !confere_(aba, o._row, orig)) return { ok: false, msg: 'Este registro foi alterado ou removido por outra pessoa. Clique em Atualizar e tente de novo.' };
    const linha = colsDados_(aba).map(function (c) { return limpar_(o[c]); });
    const s = aba_(aba);
    // renomear um líder grava em até 4 abas: se qualquer passo falhar, todos os anteriores são desfeitos
    gravarComDesfazer_(ag, 'salvar cadastro', function (desfaz) {
      const hl = aba === 'Cad_Pessoas' ? histCadastro_(ag, o._row ? 'Alterado' : 'Criado', o._row ? orig : null, o, o._row && orig.Cargo === 'Líder' && orig.Nome !== linha[0] ? orig.Nome : '') : [];
      // "Revertido" só entra no histórico se a reversão inteira deu certo (o histórico nunca afirma o que não aconteceu)
      if (hl.length) desfaz(function (ok) { if (ok) histRevertido_(ag, hl, new Error('alteração desfeita')); });
      if (!o._row) { anexarDesfazivel_(desfaz, aba, linha); return; }
      const linhaAntes = linhaAtual_(aba, o._row);
      desfaz(function () { restaurarLinha_(aba, o._row, linhaAntes); });
      (TEXTO_COLS[aba] || []).forEach(function (c) { s.getRange(o._row, c).setNumberFormat('@'); });
      s.getRange(o._row, 1, 1, linha.length).setValues([linha]);
      // trocar o Tipo (Doca/Cluster) muda o dono da linha: cluster é global, doca é do Hub atual
      if (HUB_ABAS[aba] && hubsAtivos_()) s.getRange(o._row, HUB_ABAS[aba]).setNumberFormat('@').setValue(ehCluster_(aba, o) ? HUB_GLOBAL : hubAtual_());
      if (aba === 'Cad_Pessoas' && orig.Cargo === 'Líder' && orig.Nome !== linha[0]) {
        desfaz(renomearRef_('Cad_Pessoas', 5, orig.Nome, linha[0]));
        desfaz(renomearRef_('Cad_Estrutura', 4, orig.Nome, linha[0]));
        desfaz(renomearTimeRegras_(orig.Nome, linha[0]));
      }
    });
    logAtiv_(ag, o._row ? 'Cadastro alterado' : 'Cadastro criado', aba, String(linha[0]) + ' ' + String(linha[1] === undefined ? '' : linha[1]));
    limparCache_();
    return { ok: true, linhas: cadastroVisivel_(ag, aba, lerDireto_(aba)) };
  });
}
/** Líder com permissão de cadastro só mexe em colaboradores do próprio time e nunca muda time, turno nem cargo (isso é do Site Leader/Admin). Vale para salvar, restaurar e excluir. */
function travaLiderPessoas_(ag, orig, novo) {
  if (ag.escopo.modo !== 'time') return '';
  const eu = semAcento_(ag.nome), MSG = 'Seu perfil só altera colaboradores do seu próprio time e não muda time, turno nem cargo. Fale com o Site Leader.';
  const proprio = function (x) { return x.Cargo === 'Colaborador' && semAcento_(x.Lider) === eu; };
  if ((orig && !proprio(orig)) || (novo && !proprio(novo)) || (orig && novo && orig.Turno !== novo.Turno)) return MSG;
  return '';
}
function excluirCadastro(aba, row, orig) {
  if (CADASTROS.indexOf(aba) < 0) throw new Error('Aba inválida.');
  const ag = exigirPerm_(PERM_CAD[aba]);
  if (aba === 'Cad_Processos_Perguntas' || ehCluster_(aba, orig)) exigirGlobal_(ag);
  return comLock_(function () {
    orig = origComMarcacao_(ag, aba, Number(row), orig);
    if (!confere_(aba, Number(row), orig)) return { ok: false, msg: 'Este registro foi alterado ou removido por outra pessoa. Clique em Atualizar e tente de novo.' };
    if (aba === 'Cad_Pessoas') { const m = travaLiderPessoas_(ag, orig, null); if (m) return { ok: false, msg: m }; }
    if (aba === 'Cad_Pessoas' && orig.Cargo === 'Líder') {
      const n = lerDireto_('Cad_Pessoas').filter(function (p) { return p.Lider === orig.Nome; }).length;
      if (n) return { ok: false, msg: 'Não é possível excluir: ' + n + ' colaborador(es) vinculado(s) a este líder. Reatribua-os antes.' };
    }
    const hl = aba === 'Cad_Pessoas' ? histCadastro_(ag, 'Excluído', orig, null, '') : 0;
    try { aba_(aba).deleteRow(Number(row)); } catch (e) { histRevertido_(ag, hl, e); throw e; }
    logAtiv_(ag, 'Cadastro excluído', aba, String(orig[ABAS[aba][0]]) + ' ' + String(orig[ABAS[aba][1]] === undefined ? '' : orig[ABAS[aba][1]]));
    limparCache_();
    return { ok: true, linhas: cadastroVisivel_(ag, aba, lerDireto_(aba)) };
  });
}
/** Troca de lugar com o item vizinho do mesmo processo (ordem do formulário). dir: -1 sobe, +1 desce. */
function moverCadastro(aba, row, orig, dir) {
  if (aba !== 'Cad_Processos_Perguntas') throw new Error('Aba inválida.');
  const ag = exigirPerm_(PERM_CAD[aba]);
  exigirGlobal_(ag);
  const r = Number(row), d = Number(dir) < 0 ? -1 : 1;
  return comLock_(function () {
    orig = origComMarcacao_(ag, aba, r, orig);
    if (!confere_(aba, r, orig)) return { ok: false, msg: 'Este registro foi alterado ou removido por outra pessoa. Clique em Atualizar e tente de novo.' };
    const todos = lerDireto_(aba), a = todos.find(function (x) { return x._row === r; }), b = todos.find(function (x) { return x._row === r + d; });
    if (!b || b.Processo !== a.Processo) return { ok: true, linhas: cadastroVisivel_(ag, aba, todos) };
    const s = aba_(aba), n = colsDados_(aba).length, topo = Math.min(r, r + d);
    const lin = function (x) { return colsDados_(aba).map(function (c) { return limpar_(x[c]); }); };
    // as duas linhas vizinhas numa gravação só: nunca fica uma duplicada e a outra perdida
    gravarComDesfazer_(ag, 'mover item', function (desfaz) {
      const antes = s.getRange(topo, 1, 2, n).getValues();
      desfaz(function () { s.getRange(topo, 1, 2, n).setValues(antes); });
      (TEXTO_COLS[aba] || []).forEach(function (c) { s.getRange(topo, c, 2, 1).setNumberFormat('@'); });
      s.getRange(topo, 1, 2, n).setValues(d > 0 ? [lin(b), lin(a)] : [lin(a), lin(b)]);
    });
    logAtiv_(ag, 'Item movido', aba, String(a.ID_Subprocesso) + (d < 0 ? ' para cima' : ' para baixo'));
    limparCache_();
    return { ok: true, linhas: cadastroVisivel_(ag, aba, lerDireto_(aba)) };
  });
}
/** Desfazer exclusão: recoloca o item na posição original (ou no fim, se a planilha mudou). */
function restaurarCadastro(aba, obj, pos) {
  if (CADASTROS.indexOf(aba) < 0) throw new Error('Aba inválida.');
  const ar = exigirPerm_(PERM_CAD[aba]);
  if (aba === 'Cad_Processos_Perguntas' || ehCluster_(aba, obj)) exigirGlobal_(ar);
  const o = { _row: 0 };
  colsDados_(aba).forEach(function (c) { o[c] = obj && obj[c] !== undefined && obj[c] !== null ? (typeof obj[c] === 'string' ? obj[c].trim() : obj[c]) : ''; });
  if (aba === 'Cad_Processos_Perguntas' && !podeImediato_(ar)) o.Feedback_Imediato = ''; // quem não define a marcação não a cria ao desfazer
  if (aba === 'Cad_Pessoas') { const m = travaLiderPessoas_(ar, null, o); if (m) return { ok: false, msg: m }; }
  return comLock_(function () {
    const erros = validarCadastro_(aba, o);
    if (Object.keys(erros).length) return { ok: false, erros: erros, msg: 'Não foi possível desfazer: o item já existe ou os dados mudaram.' };
    const s = aba_(aba), linha = colsDados_(aba).map(function (c) { return limpar_(o[c]); }), p = Number(pos);
    gravarComDesfazer_(ar, 'restaurar cadastro', function (desfaz) {
      const hl = aba === 'Cad_Pessoas' ? histCadastro_(ar, 'Restaurado', null, o, '') : [];
      if (hl.length) desfaz(function (ok) { if (ok) histRevertido_(ar, hl, new Error('restauração desfeita')); });
      if (p < 2 || p > s.getLastRow()) { anexarDesfazivel_(desfaz, aba, linha); return; }
      let inserida = false; // a linha em branco inserida sai junto se a gravação falhar
      desfaz(function () { if (inserida) s.deleteRow(p); });
      s.insertRowBefore(p); inserida = true;
      (TEXTO_COLS[aba] || []).forEach(function (c) { s.getRange(p, c).setNumberFormat('@'); });
      s.getRange(p, 1, 1, linha.length).setValues([linha]);
      if (HUB_ABAS[aba]) s.getRange(p, HUB_ABAS[aba]).setNumberFormat('@').setValue(ehCluster_(aba, o) ? HUB_GLOBAL : hubAtual_());
    });
    logAtiv_(ar, 'Cadastro restaurado', aba, String(linha[0]) + ' ' + String(linha[1] === undefined ? '' : linha[1]));
    limparCache_();
    return { ok: true, linhas: cadastroVisivel_(ar, aba, lerDireto_(aba)) };
  });
}
function gravarConfig_(param, valor) {
  const s = aba_('Configuracoes'), r = lerDireto_('Configuracoes').find(function (x) { return x.Parametro === param; });
  if (r) s.getRange(r._row, 2).setValue(valor); else s.appendRow([param, valor]);
}
/** Salva vida útil, nota de corte, nota média e a regra "vários colaboradores" por processo (valida: 0 <= corte < média <= 100). */
function salvarConfigs(p) {
  const ac = exigirPerm_('config');
  exigirGlobal_(ac);
  p = p || {};
  const dias = Number(p.dias), corte = Number(p.corte), media = Number(p.media), erros = {};
  if (vazio_(p.dias) || isNaN(dias) || dias < 1 || Math.floor(dias) !== dias) erros.dias = 'Informe um número inteiro de dias, 1 ou mais.';
  if (vazio_(p.corte) || isNaN(corte) || corte < 0 || corte > 100) erros.corte = 'Informe um valor entre 0 e 100.';
  if (vazio_(p.media) || isNaN(media) || media > 100 || media < 0) erros.media = 'Informe um valor entre 0 e 100.';
  else if (!erros.corte && media <= corte) erros.media = 'A nota média deve ser maior que a nota de corte.';
  const poucas = vazio_(p.poucas) ? null : Number(p.poucas);
  if (poucas !== null && (isNaN(poucas) || poucas < 1 || poucas > 50 || Math.floor(poucas) !== poucas)) erros.poucas = 'Informe um número inteiro entre 1 e 50.';
  const fbMin = vazio_(p.fbMin) ? null : Number(p.fbMin); // cliente antigo não manda o campo: a quantidade atual fica
  if (fbMin !== null && !fbMinValido_(fbMin)) erros.fbMin = 'Informe um número inteiro entre 1 e 50.';
  if (Object.keys(erros).length) return { ok: false, erros: erros };
  comLock_(function () {
    // tudo ou nada: corte novo com média antiga quebraria a regra "corte < média"
    const s = aba_('Configuracoes'), n0 = s.getLastRow(), antes = n0 >= 1 ? s.getRange(1, 1, n0, 2).getValues() : [];
    gravarComDesfazer_(ac, 'salvar configurações', function (desfaz) {
      desfaz(function () { for (let i = s.getLastRow(); i > n0; i--) s.deleteRow(i); if (n0 >= 1) s.getRange(1, 1, n0, 2).setValues(antes); });
      if (poucas !== null) gravarConfig_('POUCAS_AUDITORIAS', poucas);
      if (fbMin !== null) gravarConfig_('FEEDBACK_MIN_AUDITORIAS', fbMin);
      gravarConfig_('DIAS_VIDA_UTIL_AUDITORIA', dias);
      gravarConfig_('NOTA_CORTE_PCT', corte);
      gravarConfig_('NOTA_MEDIA_PCT', media);
      if (p.multi && typeof p.multi === 'object') procsTodos_().forEach(function (pr) { if (pr in p.multi) gravarConfig_('MULTI_COLAB_' + pr, p.multi[pr] === true ? 'Sim' : 'Não'); });
    });
    logAtiv_(ac, 'Configurações alteradas', '', 'Vida útil ' + dias + ' dias; corte ' + corte + '; média ' + media + (fbMin !== null ? '; feedback com ' + fbMin + ' auditorias' : ''));
    limparCache_();
  });
  return { ok: true, config: config_() };
}
/* ---------- cadastro de processos (v11.5): aba global Cad_Processos, só o Admin global ---------- */
const MSG_PROC_OUTRA_PESSOA = 'Este registro foi alterado ou removido por outra pessoa. Clique em Atualizar e tente de novo.';
function msgProcLimite_() { return 'Limite de ' + PROC_MAX_ATIVOS + ' processos ativos atingido. Inative um processo antes.'; }
const MSG_PROC_NAO_ACHADO = 'Processo não encontrado. Atualize a tela.';
const MSG_PROC_JA_ATIVO = 'Este processo já está ativo. Atualize a tela.';
const MSG_PROC_JA_INATIVO = 'Este processo já está inativo. Atualize a tela.';
const MSG_PROC_ULTIMO = 'Não é possível inativar o último processo ativo.';
const PROC_TIPOS = ['Doca', 'Cluster', ''];
const PROC_COL_ATIVO = 3, PROC_COL_ORDEM = 6;
function normNomeProc_(s) { return String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim(); }
function chaveNomeProc_(s) { return semAcento_(normNomeProc_(s)); }
function rotuloTipo_(t) { return t === 'Doca' || t === 'Cluster' ? t : 'Colaborador e líder'; }
/** Quantas auditorias, rascunhos e não finalizadas cada processo tem (todos os Hubs; lê só a coluna Processo de cada aba). */
function usosProc_() {
  const o = {};
  [['Auditorias_Historico', 3, 'hist'], ['Auditorias_Rascunho', 4, 'rasc'], ['Auditorias_Nao_Finalizadas', 3, 'naoFin']].forEach(function (d) {
    const s = aba_(d[0]), n = s ? s.getLastRow() - 1 : 0;
    if (n < 1) return;
    s.getRange(2, d[1], n, 1).getValues().forEach(function (r) {
      const p = String(r[0] == null ? '' : r[0]).trim();
      if (!p) return;
      if (!Object.prototype.hasOwnProperty.call(o, p)) o[p] = { hist: 0, rasc: 0, naoFin: 0 };
      o[p][d[2]]++;
    });
  });
  return o;
}
/** Linhas da aba na ordem de processos_(), com a linha da planilha, a contagem de perguntas e a trava de tipo. */
function linhasProcessos_() {
  if (!SpreadsheetApp.getActive().getSheetByName('Cad_Processos')) { // a leitura nunca cria a aba: devolve a semente, sem linha da planilha
    const c0 = contarPerguntas_();
    return processos_().map(function (p) { return { _row: 0, Processo: p.nome, Tipo_Alvo: p.tipo, Ativo: 'Sim', Nome_EN: '', Nome_ES: '', Ordem: String(p.ordem), Criado_Em: '', Criado_Por: '', perguntas: c0[p.nome] || 0, rascunhos: 0, tipoTravado: false }; });
  }
  const cont = contarPerguntas_(), usos = usosProc_(), cru = {}, txt = function (v) { return String(v == null ? '' : v); };
  lerBruto_('Cad_Processos').forEach(function (r) { const k = txt(r.Processo).trim(); if (k && !cru[k]) cru[k] = r; });
  return processos_().filter(function (p) { return cru[p.nome]; }).map(function (p) {
    const r = cru[p.nome], u = Object.prototype.hasOwnProperty.call(usos, p.nome) ? usos[p.nome] : { hist: 0, rasc: 0, naoFin: 0 };
    return { _row: r._row, Processo: txt(r.Processo), Tipo_Alvo: txt(r.Tipo_Alvo), Ativo: txt(r.Ativo), Nome_EN: txt(r.Nome_EN), Nome_ES: txt(r.Nome_ES), Ordem: txt(r.Ordem), Criado_Em: txt(r.Criado_Em), Criado_Por: txt(r.Criado_Por),
      perguntas: cont[p.nome] || 0, rascunhos: u.rasc, tipoTravado: u.hist + u.rasc + u.naoFin > 0 };
  });
}
function validarProcesso_(o, todos, ehNovo) {
  const e = {}, nome = normNomeProc_(o.Processo);
  if (ehNovo) {
    if (!nome) e.Processo = 'Campo obrigatório.';
    else if (nome.length > 40) e.Processo = 'Máximo de 40 caracteres.';
    else if (/^[=+\-@]/.test(nome)) e.Processo = 'O nome não pode começar com =, +, - ou @.';
    else if (/[|@]/.test(nome)) e.Processo = 'O nome não pode conter | nem @.';
    else if (/^(__proto__|constructor|prototype)$/.test(chaveNomeProc_(nome))) e.Processo = 'Nome reservado pelo sistema.';
    else if ((todos || []).some(function (x) { return chaveNomeProc_(x.Processo) === chaveNomeProc_(nome); })) e.Processo = 'Já existe um processo com este nome.';
  }
  if (typeof o.Tipo_Alvo !== 'string' || PROC_TIPOS.indexOf(o.Tipo_Alvo) < 0) e.Tipo_Alvo = 'Escolha o que o processo audita.';
  ['Nome_EN', 'Nome_ES'].forEach(function (c) { if (String(o[c] == null ? '' : o[c]).length > 40) e[c] = 'Máximo de 40 caracteres.'; });
  return e;
}
/** Dentro do lock: garante a aba (cria e semeia) e descarta a lista memorizada antes do lock, que pode estar velha. */
function abrirProcessosLock_() { aba_('Cad_Processos'); esquecerProcessos_(); }
function listarProcessos() {
  const a = exigirPerm_('cad_perguntas');
  exigirGlobal_(a);
  return linhasProcessos_();
}
function salvarProcesso(obj, orig) {
  const a = exigirPerm_('cad_perguntas');
  exigirGlobal_(a);
  obj = obj || {};
  let row = obj._row ? Number(obj._row) : 0;
  const semAba = !row && !!orig && typeof orig === 'object', ehNovo = !row && !semAba; // _row 0 com orig: edição de processo da semente, antes da aba existir
  const o = { Processo: normNomeProc_(obj.Processo), Tipo_Alvo: typeof obj.Tipo_Alvo === 'string' ? obj.Tipo_Alvo.trim() : null, Nome_EN: limpar_(normNomeProc_(obj.Nome_EN)), Nome_ES: limpar_(normNomeProc_(obj.Nome_ES)) }; // o limite de 40 vale para o texto já gravado
  return comLock_(function () {
    abrirProcessosLock_();
    const todos = linhasProcessos_();
    if (semAba) { // a aba acabou de ser criada e semeada: localiza a linha pelo nome; só vale se ninguém a editou desde a semente
      const sem = todos.find(function (x) { return normNomeProc_(x.Processo) === normNomeProc_(orig.Processo); });
      if (!sem || sem.Criado_Por !== 'migração' || sem.Nome_EN.trim() || sem.Nome_ES.trim() || sem.Tipo_Alvo.trim() !== String(orig.Tipo_Alvo || '').trim()) return { ok: false, msg: MSG_PROC_OUTRA_PESSOA };
      row = sem._row;
    }
    const atual = ehNovo ? null : todos.find(function (x) { return x._row === row; });
    if (!ehNovo && (!atual || (!semAba && !confere_('Cad_Processos', row, orig)))) return { ok: false, msg: MSG_PROC_OUTRA_PESSOA };
    const erros = validarProcesso_(o, todos, ehNovo);
    if (!ehNovo) {
      if (normNomeProc_(orig.Processo) !== normNomeProc_(obj.Processo)) erros.Processo = 'O nome não pode ser alterado. Crie outro processo e inative este.';
      if (!erros.Tipo_Alvo && o.Tipo_Alvo !== atual.Tipo_Alvo.trim() && atual.tipoTravado) erros.Tipo_Alvo = 'O tipo não pode mudar: já há auditorias, rascunhos ou não finalizadas deste processo.';
    }
    if (Object.keys(erros).length) return { ok: false, erros: erros };
    const s = aba_('Cad_Processos');
    if (ehNovo) {
      if (todos.filter(function (x) { return x.Ativo.trim() !== 'Não'; }).length >= PROC_MAX_ATIVOS) return { ok: false, msg: msgProcLimite_() };
      const ordem = todos.reduce(function (m, x) { return Math.max(m, Number(x.Ordem) || 0); }, 0) + 1;
      const linha = [limpar_(o.Processo), o.Tipo_Alvo, 'Sim', o.Nome_EN, o.Nome_ES, String(ordem), agora_(), limpar_(a.email)];
      gravarComDesfazer_(a, 'salvar processo', function (desfaz) { anexarDesfazivel_(desfaz, 'Cad_Processos', linha); });
    } else {
      gravarComDesfazer_(a, 'salvar processo', function (desfaz) {
        const antes = linhaAtual_('Cad_Processos', row), linha = antes.slice();
        linha[1] = o.Tipo_Alvo; linha[3] = o.Nome_EN; linha[4] = o.Nome_ES;
        desfaz(function () { restaurarLinha_('Cad_Processos', row, antes); });
        TEXTO_COLS.Cad_Processos.forEach(function (c) { s.getRange(row, c).setNumberFormat('@'); });
        s.getRange(row, 1, 1, linha.length).setValues([linha]);
      });
    }
    logAtiv_(a, ehNovo ? 'Processo criado' : 'Processo alterado', 'Cad_Processos', o.Processo + ' (' + rotuloTipo_(o.Tipo_Alvo) + ')');
    limparCache_();
    return { ok: true, linhas: linhasProcessos_(), boot: procsBoot_(a) };
  });
}
function definirProcessoAtivo(nome, ativo) {
  const a = exigirPerm_('cad_perguntas');
  exigirGlobal_(a);
  if (typeof ativo !== 'boolean') throw new Error('Pedido inválido.');
  nome = normNomeProc_(nome);
  return comLock_(function () {
    abrirProcessosLock_();
    const todos = linhasProcessos_(), p = todos.find(function (x) { return normNomeProc_(x.Processo) === nome; });
    if (!p) return { ok: false, msg: MSG_PROC_NAO_ACHADO };
    const nAtivos = todos.filter(function (x) { return x.Ativo.trim() !== 'Não'; }).length, estaAtivo = p.Ativo.trim() !== 'Não';
    if (estaAtivo === ativo) return { ok: false, msg: ativo ? MSG_PROC_JA_ATIVO : MSG_PROC_JA_INATIVO };
    if (!ativo && nAtivos <= 1) return { ok: false, msg: MSG_PROC_ULTIMO };
    if (ativo && nAtivos >= PROC_MAX_ATIVOS) return { ok: false, msg: msgProcLimite_() };
    if (!ativo) return inativarProcessoLock_(a, p);
    const s = aba_('Cad_Processos');
    gravarComDesfazer_(a, 'alterar situação do processo', function (desfaz) {
      const antes = s.getRange(p._row, PROC_COL_ATIVO).getValue();
      desfaz(function () { s.getRange(p._row, PROC_COL_ATIVO).setNumberFormat('@').setValue(antes); });
      s.getRange(p._row, PROC_COL_ATIVO).setNumberFormat('@').setValue(ativo ? 'Sim' : 'Não');
    });
    logAtiv_(a, ativo ? 'Processo reativado' : 'Processo inativado', 'Cad_Processos', p.Processo + ' (' + rotuloTipo_(p.Tipo_Alvo.trim()) + ')');
    limparCache_();
    return { ok: true, linhas: linhasProcessos_(), boot: procsBoot_(a) };
  });
}
/** Dentro do lock, com a linha já conferida: monta o plano com a leitura de agora e aplica tudo com compensação. */
function inativarProcessoLock_(a, p) {
  const nome = String(p.Processo).trim();
  const plano = planoInativacao_(nome, { metas: lerBrutoSeExiste_('Metas'), lider: lerBrutoSeExiste_('Metas_Lider'), ajustes: lerBrutoSeExiste_('Metas_Ajustes') }, hoje_());
  const totais = gravarComDesfazer_(a, 'inativar processo', function (desfaz) { return aplicarInativacao_(a, nome, p._row, plano, desfaz); });
  limparCache_(); bumpHv_(); if (HIST_LOTE_) HIST_LOTE_ = {};
  return { ok: true, linhas: linhasProcessos_(), boot: procsBoot_(a), totais: totais };
}
/** Grava valores numa faixa de colunas de uma linha como texto, com o desfazer (valores atuais) registrado antes. */
function gravarFaixaDesfazivel_(desfaz, aba, row, col, valores) {
  const s = aba_(aba), n = valores.length, antes = s.getRange(row, col, 1, n).getValues();
  desfaz(function () { s.getRange(row, col, 1, n).setValues(antes); });
  const faixa = s.getRange(row, col, 1, n);
  faixa.setNumberFormat('@');
  faixa.setValues([valores]);
}
function listaLog_(txt, sep) { return String(txt == null ? '' : txt).split(sep).map(function (x) { return x.trim(); }).filter(function (x) { return x; }); }
/** Texto do log "Processo inativado": totais por Hub da cascata. */
function detalheInativacao_(proc, tipo, totais, plano) {
  const porHub = function (listas) {
    const c = {};
    listas.forEach(function (l) { l.forEach(function (x) { const h = String(x.hub == null ? '' : x.hub); c[h] = (c[h] || 0) + 1; }); });
    return Object.keys(c).sort().map(function (h) { return (h || 'sem Hub') + ': ' + c[h]; });
  };
  const parte = function (n, listas) { return n + (n ? ' (' + porHub(listas).join(', ') + ')' : ''); };
  return proc + ' (' + rotuloTipo_(tipo) + '). Canceladas: ' + parte(totais.metasCanceladas + totais.progCanceladas, [plano.metas.canceladas, plano.lider.canceladas]) +
    '. Só perderam o processo: ' + parte(totais.metasAlteradas + totais.progAlteradas, [plano.metas.alteradas, plano.lider.alteradas]) +
    '. Exceções: ' + totais.excAlteradas + ' alteradas, ' + totais.excApagadas + ' apagadas.';
}
/**
 * Aplica o plano da cascata (usar DENTRO do lock e de gravarComDesfazer_): cada gravação registra o desfazer antes.
 * Ordem: Cad_Processos, Metas, Metas_Lider, Metas_Ajustes (alteradas, depois apagadas de baixo para cima), logs.
 */
function aplicarInativacao_(a, proc, linhaProc, plano, desfaz) {
  const tipo = String(linhaAtual_('Cad_Processos', linhaProc)[1]).trim();
  gravarFaixaDesfazivel_(desfaz, 'Cad_Processos', linhaProc, PROC_COL_ATIVO, ['Não']);
  plano.metas.canceladas.forEach(function (x) { gravarFaixaDesfazivel_(desfaz, 'Metas', x.row, 11, ['Não']); });
  plano.metas.alteradas.forEach(function (x) { gravarFaixaDesfazivel_(desfaz, 'Metas', x.row, 5, [x.depois]); });
  plano.lider.canceladas.forEach(function (x) { gravarFaixaDesfazivel_(desfaz, 'Metas_Lider', x.row, 14, ['Cancelada', limpar_(a.email), agora_()]); });
  plano.lider.alteradas.forEach(function (x) { gravarFaixaDesfazivel_(desfaz, 'Metas_Lider', x.row, 7, [x.depois]); });
  plano.ajustes.alteradas.forEach(function (x) { gravarFaixaDesfazivel_(desfaz, 'Metas_Ajustes', x.row, 7, [x.depois]); });
  const sa = aba_('Metas_Ajustes');
  plano.ajustes.apagadas.slice().sort(function (x, y) { return y.row - x.row; }).forEach(function (x) {
    const valores = linhaAtual_('Metas_Ajustes', x.row);
    desfaz(function () { // só recoloca se a linha saiu mesmo: a posição original já não tem o ID (linha em branco acima não atrapalha)
      if (x.row > sa.getMaxRows() || String(sa.getRange(x.row, 1).getValue()) !== String(x.id)) reinserirLinha_('Metas_Ajustes', x.row, valores);
    });
    sa.deleteRow(x.row);
  });
  const totais = { metasCanceladas: plano.metas.canceladas.length, metasAlteradas: plano.metas.alteradas.length, progCanceladas: plano.lider.canceladas.length, progAlteradas: plano.lider.alteradas.length, excAlteradas: plano.ajustes.alteradas.length, excApagadas: plano.ajustes.apagadas.length };
  const log = function (acao, alvo, detalhe, hub) { anexarDesfazivel_(desfaz, 'Log_Atividade', linhaLog_(a, acao, alvo, detalhe, hub)); };
  const dif = function (x, sep) { return 'antes: ' + listaLog_(x.antes, sep).join(', ') + '; depois: ' + listaLog_(x.depois, sep).join(', '); };
  log('Processo inativado', 'Cad_Processos', detalheInativacao_(proc, tipo, totais, plano), a.hub || '');
  plano.metas.canceladas.forEach(function (x) { log('Meta cancelada por inativação de processo', x.id, proc, x.hub); });
  plano.lider.canceladas.forEach(function (x) { log('Programação cancelada por inativação de processo', x.id, proc, x.hub); });
  plano.metas.alteradas.forEach(function (x) { log('Processo retirado da meta', x.id, dif(x, ','), x.hub); });
  plano.lider.alteradas.forEach(function (x) { log('Processo retirado da programação', x.id, dif(x, '|'), x.hub); });
  plano.ajustes.alteradas.forEach(function (x) { log('Processo retirado da exceção', x.id, dif(x, ','), x.hub); });
  plano.ajustes.apagadas.forEach(function (x) { log('Exceção apagada por inativação de processo', x.id, proc, x.hub); });
  return totais;
}
/**
 * Plano da cascata de inativação (puro: não lê nem grava planilha). `linhas` = { metas, lider, ajustes } como lerBruto_ devolve.
 * Meta ou programação ativa só com o processo é cancelada; com outros só perde o processo (ordem e separador mantidos).
 * Exceção por pessoa (Metas_Ajustes, Tipo 'Pessoa') de meta ativa que o plano não cancela, mesmo de meta intocada, e dentro da vigência (Ate vazio ou >= hoje):
 * perde o processo; se o resto fica vazio, é apagada. Lista da exceção vazia segue a meta (intocada). Outros tipos, meta inativa, cancelada ou inexistente e exceção vencida: intocados. A comparação do nome é exata.
 */
function planoInativacao_(proc, linhas, hoje) {
  const plano = { metas: { canceladas: [], alteradas: [] }, lider: { canceladas: [], alteradas: [] }, ajustes: { apagadas: [], alteradas: [] } };
  const aplicar = function (rows, ativa, lista, sep, rotulo, destino) {
    (rows || []).forEach(function (r) {
      if (!ativa(r)) return;
      const l = lista(r.Processos);
      if (!l.length || l.indexOf(proc) < 0) return;
      const item = { row: r._row, id: r.ID_Meta, hub: r.Hub, rotulo: rotulo(r), antes: String(r.Processos == null ? '' : r.Processos) };
      const resto = l.filter(function (x) { return x !== proc; }); // processo repetido na lista também deixa o resto vazio: cancela (lista vazia significaria "todos")
      if (!resto.length) { item.depois = ''; destino.canceladas.push(item); return; }
      item.depois = resto.join(sep);
      destino.alteradas.push(item);
    });
  };
  const metaAtiva = function (m) { return String(m.Ativa).trim() !== 'Não' && (dia10_(m.Fim) === '' || dia10_(m.Fim) >= hoje); };
  aplicar(linhas.metas, metaAtiva, listaTxt_, ',',
    function (m) { return String(m.Alvo) + (m.Descricao ? ' - ' + m.Descricao : ''); }, plano.metas);
  aplicar(linhas.lider, function (l) { return String(l.Status).trim() === 'Ativa' && dia10_(l.Fim) >= hoje; }, listaRegra_, '|',
    function (l) { return String(l.Lider_Nome) + (l.Descricao ? ' - ' + l.Descricao : ''); }, plano.lider);
  const canceladasIds = plano.metas.canceladas.map(function (x) { return x.id; }), metaPorId = {};
  (linhas.metas || []).forEach(function (m) { if (metaAtiva(m) && canceladasIds.indexOf(m.ID_Meta) < 0 && !Object.prototype.hasOwnProperty.call(metaPorId, m.ID_Meta)) metaPorId[m.ID_Meta] = m; });
  (linhas.ajustes || []).forEach(function (j) {
    if (j.Tipo !== 'Pessoa' || !Object.prototype.hasOwnProperty.call(metaPorId, j.ID_Meta)) return;
    if (dia10_(j.Ate) !== '' && dia10_(j.Ate) < hoje) return; // exceção vencida
    const l = listaTxt_(j.Processos);
    if (!l.length || l.indexOf(proc) < 0) return;
    const m = metaPorId[j.ID_Meta];
    const item = { row: j._row, id: j.ID_Ajuste, idMeta: j.ID_Meta, hub: j.Hub, rotulo: String(j.Email == null ? '' : j.Email) + ' - ' + (m.Descricao ? String(m.Descricao) : String(j.ID_Meta)), antes: String(j.Processos == null ? '' : j.Processos) };
    const resto = l.filter(function (x) { return x !== proc; });
    if (!resto.length) { item.depois = ''; plano.ajustes.apagadas.push(item); return; }
    item.depois = resto.join(',');
    plano.ajustes.alteradas.push(item);
  });
  return plano;
}
/** Leitura que nunca cria a aba: aba ausente = lista vazia (a prévia só lê). */
function lerBrutoSeExiste_(n) { return SpreadsheetApp.getActive().getSheetByName(n) ? lerBruto_(n) : []; }
/** Prévia da tela de confirmação de "Inativar": o que a cascata faria, por Hub. Não usa lock e não grava nada. */
function previaInativacao(nome) {
  const a = exigirPerm_('cad_perguntas');
  exigirGlobal_(a);
  nome = normNomeProc_(nome);
  const todos = linhasProcessos_(), p = todos.find(function (x) { return normNomeProc_(x.Processo) === nome; });
  if (!p) return { ok: false, msg: MSG_PROC_NAO_ACHADO };
  if (p.Ativo.trim() === 'Não') return { ok: false, msg: MSG_PROC_JA_INATIVO };
  if (todos.filter(function (x) { return x.Ativo.trim() !== 'Não'; }).length <= 1) return { ok: false, msg: MSG_PROC_ULTIMO };
  const plano = planoInativacao_(String(p.Processo).trim(), { metas: lerBrutoSeExiste_('Metas'), lider: lerBrutoSeExiste_('Metas_Lider'), ajustes: lerBrutoSeExiste_('Metas_Ajustes') }, hoje_());
  const hubs = {}, grupo = function (h) { h = String(h == null ? '' : h); if (!hubs[h]) hubs[h] = { hub: h, hubNome: '', canceladas: [], alteradas: [] }; return hubs[h]; };
  const add = function (lista, tipo, comDepois, destino) {
    lista.forEach(function (x) {
      const it = { tipo: tipo, id: x.id, rotulo: x.rotulo, antes: x.antes };
      if (comDepois) it.depois = x.depois;
      grupo(x.hub)[destino].push(it);
    });
  };
  add(plano.metas.canceladas, 'meta', false, 'canceladas'); add(plano.lider.canceladas, 'programacao', false, 'canceladas');
  add(plano.ajustes.apagadas, 'excecao', false, 'canceladas');
  add(plano.metas.alteradas, 'meta', true, 'alteradas'); add(plano.lider.alteradas, 'programacao', true, 'alteradas'); add(plano.ajustes.alteradas, 'excecao', true, 'alteradas');
  const nomes = {};
  if (hubsAtivos_()) lerAba_('Cad_Hubs').forEach(function (h) { nomes[String(h.ID_Hub)] = String(h.Nome); });
  const porHub = Object.keys(hubs).sort().map(function (k) { hubs[k].hubNome = Object.prototype.hasOwnProperty.call(nomes, k) ? nomes[k] : ''; return hubs[k]; });
  return { ok: true, nome: p.Processo, tipo: p.Tipo_Alvo.trim(), rascunhos: p.rascunhos,
    totais: { canceladas: plano.metas.canceladas.length + plano.lider.canceladas.length + plano.ajustes.apagadas.length, alteradas: plano.metas.alteradas.length + plano.lider.alteradas.length + plano.ajustes.alteradas.length }, porHub: porHub };
}
/** Sobe (-1) ou desce (+1) um processo: reescreve a coluna Ordem de todos como 1..n, numa gravação só. */
function moverProcesso(nome, dir) {
  const a = exigirPerm_('cad_perguntas');
  exigirGlobal_(a);
  nome = normNomeProc_(nome);
  const n0 = Number(dir);
  if (typeof dir === 'boolean' || !(n0 < 0 || n0 > 0)) throw new Error('Pedido inválido.');
  const d = n0 < 0 ? -1 : 1;
  return comLock_(function () {
    abrirProcessosLock_();
    const todos = linhasProcessos_(), i = todos.findIndex(function (x) { return normNomeProc_(x.Processo) === nome; });
    if (i < 0) return { ok: false, msg: MSG_PROC_NAO_ACHADO };
    if (i + d < 0 || i + d >= todos.length) return { ok: true };
    const nova = todos.slice();
    nova.splice(i + d, 0, nova.splice(i, 1)[0]);
    const s = aba_('Cad_Processos'), n = s.getLastRow() - 1;
    gravarComDesfazer_(a, 'mover processo', function (desfaz) {
      const col = s.getRange(2, PROC_COL_ORDEM, n, 1).getValues(), antes = col.map(function (r) { return [r[0]]; });
      desfaz(function () { s.getRange(2, PROC_COL_ORDEM, n, 1).setValues(antes); });
      nova.forEach(function (x, k) { col[x._row - 2][0] = String(k + 1); });
      s.getRange(2, PROC_COL_ORDEM, n, 1).setNumberFormat('@').setValues(col);
    });
    logAtiv_(a, 'Processo movido', 'Cad_Processos', todos[i].Processo + (d < 0 ? ' para cima' : ' para baixo'));
    limparCache_();
    return { ok: true, linhas: linhasProcessos_(), boot: procsBoot_(a) };
  });
}
