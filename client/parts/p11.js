/* ---------- cadastro de processos (v11.5): estado, rótulos, aba Processos e confirmações ---------- */
/** Copia o bootstrap para o estado: S.procs (todos os permitidos, para consultar), S.procsForm (ativos com perguntas, para auditar). */
function aplicarBootProcs(b) {
  S.procs = b.processos || []; S.tipos = b.tipos || {}; S.procsInfo = b.procsInfo || []; S.procsForm = b.procsForm || S.procs;
  if (!S.mp || S.procsForm.indexOf(S.mp) < 0) S.mp = S.procsForm[0] || '';
}
function procInfo(p) { return (S.procsInfo || []).find(function (x) { return x.nome === p; }) || null; }
/** Nome na língua da tela; sem tradução cadastrada, o nome em português. */
function nomeProc(p) {
  const i = procInfo(p), t = i ? (LANG === 'en' ? i.en : LANG === 'es' ? i.es : '') : '';
  return t || p;
}
function rotuloProc(p) { const i = procInfo(p); return nomeProc(p) + (i && !i.ativo ? ' ' + tr('(inativo)') : ''); }
function rotuloTipoProc(t) { return t === 'Doca' ? tr('Doca') : t === 'Cluster' ? tr('Cluster') : tr('Colaborador e líder'); }
function procsAtivosCli() { return (S.procsInfo || []).filter(function (x) { return x.ativo; }).map(function (x) { return x.nome; }); }
/** Ativos mais os já marcados na meta que estão inativos (editar uma meta não pode apagar processo em silêncio). */
function procsComMarcados(sel) {
  const a = procsAtivosCli();
  return a.concat((sel || []).filter(function (p) { return a.indexOf(p) < 0; }));
}
function opcoesProc(lista, sel) {
  const l = sel && lista.indexOf(sel) < 0 ? lista.concat([sel]) : lista;
  return l.map(function (p) { return '<option value="' + esc(p) + '"' + (p === sel ? ' selected' : '') + '>' + esc(rotuloProc(p)) + '</option>'; }).join('');
}
const aspasSel = function (v) { return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"'); };
const campoProcTxt = { Processo: 1, Nome_EN: 1, Nome_ES: 1 };

/* ----- tela Processos (aba de Cadastros) ----- */
async function carregarProcessos() {
  if (S.procCarregando) return;
  S.procCarregando = true; S.procFalhou = false;
  try { S.procLinhas = await rpc('listarProcessos'); } catch (e) { S.procFalhou = true; /* o aviso já foi exibido */ } finally { S.procCarregando = false; }
  if (S.v === 'cad' && S.cad === 'Cad_Processos') renderCad();
}
function linhaProc(l, i, n) {
  const ativo = String(l.Ativo).trim() !== 'Não', nome = l.Processo, a = esc(nome), tipo = String(l.Tipo_Alvo).trim();
  const semPerg = ativo && !l.perguntas ? '<br><small class="muted">' + esc(tr('sem perguntas, ainda não aparece no formulário')) + '</small>' : '';
  const mover = function (dir, ic0, rot, dis) { return '<button type="button" class="btn sm ico" data-pm="' + a + '" data-dir="' + dir + '" aria-label="' + esc(tpl(tr(rot), [nome])) + '"' + (dis ? ' disabled' : '') + '>' + ic(ic0, 14) + '</button>'; };
  return '<tr class="' + (ativo ? '' : 'inativo') + '"><td><b data-nt>' + a + '</b>' + (l.Nome_EN || l.Nome_ES ? '<br><small class="muted" data-nt>' + esc([l.Nome_EN, l.Nome_ES].filter(Boolean).join(' / ')) + '</small>' : '') + '</td>' +
    '<td>' + esc(rotuloTipoProc(tipo)) + '</td><td>' + pill(ativo ? 'verde' : 'neutro', ativo ? 'Ativo' : 'Inativo') + '</td><td>' + esc(l.perguntas || 0) + semPerg + '</td>' +
    '<td class="ta"><div class="acts"><button type="button" class="btn sm" data-pe="' + a + '" aria-label="' + esc(tr('Editar') + ' ' + nome) + '">' + ic('pencil', 14) + esc(tr('Editar')) + '</button>' +
    '<button type="button" class="btn sm" ' + (ativo ? 'data-pi' : 'data-pr') + '="' + a + '" aria-label="' + esc(tr(ativo ? 'Inativar' : 'Reativar') + ' ' + nome) + '">' + esc(tr(ativo ? 'Inativar' : 'Reativar')) + '</button>' +
    mover(-1, 'arrow-up', 'Subir {0}', i === 0) + mover(1, 'arrow-down', 'Descer {0}', i === n - 1) + '</div></td></tr>';
}
function listaProcessosHtml() {
  if (S.procFalhou) return vz('Não foi possível carregar os processos. Clique em Atualizar e tente de novo.');
  if (!S.procLinhas) return skel(3);
  const L = S.procLinhas;
  return '<div class="scroll"><table><thead><tr><th>' + esc(tr('Processo')) + '</th><th>' + esc(tr('Tipo')) + '</th><th>' + esc(tr('Situação')) + '</th><th>' + esc(tr('Perguntas')) + '</th><th></th></tr></thead><tbody>' +
    L.map(function (l, i) { return linhaProc(l, i, L.length); }).join('') + '</tbody></table></div>';
}
function campoProc(c, v, ed, travado) {
  const n = c[0], idErr = 'pcErr-' + n, idMot = 'pcMot-' + n, req = c[2] ? ' <span class="req">*</span>' : '';
  let h, mot = '';
  if (n === 'Tipo_Alvo') {
    const dis = ed && travado;
    if (dis) mot = tr('O tipo não pode mudar: já há auditorias, rascunhos ou não finalizadas deste processo.');
    h = '<select data-c="' + n + '"' + (dis ? ' disabled aria-describedby="' + idMot + '"' : ' aria-describedby="' + idErr + '"') + '>' + (ed ? '' : '<option value="__"' + (v === '__' || v == null ? ' selected' : '') + '>' + esc(tr('Escolha...')) + '</option>') +
      [['Doca', tr('Doca')], ['Cluster', tr('Cluster')], ['', tr('Colaborador e líder')]].map(function (o) { return '<option value="' + o[0] + '"' + (v === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  } else {
    const ro = n === 'Processo' && ed;
    if (ro) mot = tr('O nome não pode ser alterado depois de criado.');
    h = '<input data-c="' + n + '" value="' + esc(v == null ? '' : v) + '" maxlength="' + (c[4] || 40) + '"' + (ro ? ' readonly aria-describedby="' + idMot + '"' : ' aria-describedby="' + idErr + '"') + '>';
  }
  return '<label>' + esc(tr(c[3])) + req + h + '</label>' + (mot ? '<small class="muted" id="' + idMot + '">' + esc(mot) + '</small>' : '') + '<span class="err" data-err="' + n + '" id="' + idErr + '"></span>';
}
function renderCadProcessos(preset) {
  const aba = 'Cad_Processos', ed = preset ? preset.edit : S.edit;
  if (preset) S.cadOpen = true;
  S.edit = ed || null;
  if (!S.procLinhas && !S.procFalhou) carregarProcessos();
  const tabs = abasCad().map(function (k) { return '<button type="button" class="' + (k === aba ? 'on' : '') + '" data-t="' + k + '">' + ABA_NOME[k] + '</button>'; }).join('');
  const vals = preset ? preset.vals : (ed || {}), titulo = ed ? ABA_EDIT[aba] : ABA_NOVO[aba];
  const campos = SCH[aba].map(function (c) { return campoProc(c, vals[c[0]], ed, ed && ed.tipoTravado); }).join('');
  $('#v-cad').innerHTML = '<div class="tabs">' + tabs + '</div>' +
    '<div class="card"><div class="toolbar cbar"><span class="muted">' + esc(tr('Processos')) + '</span><span class="sp"></span><button type="button" class="btn pri" id="cNovo">' + ic('plus', 16) + ABA_NOVO[aba] + '</button></div><div id="cList">' + listaProcessosHtml() + '</div></div>' +
    '<div class="dr-ov' + (S.cadOpen ? '' : ' hidden') + '" data-dr-close></div>' +
    '<aside class="drawer' + (S.cadOpen ? ' open' : ' hidden') + '" role="dialog" aria-modal="true" aria-labelledby="drT"><div class="dr-hd"><h2 id="drT">' + titulo + '</h2><button type="button" class="btn ico" data-dr-close aria-label="Fechar">' + ic('x', 16) + '</button></div>' +
    '<div class="dr-bd"><div class="grid1">' + campos + '</div></div>' +
    '<div class="dr-ft"><small class="muted">Campos com <span class="req">*</span> são obrigatórios.</small><span class="sp"></span><button type="button" class="btn" id="cCancel">Cancelar</button><button type="button" class="btn pri" id="cSalvar">' + (ed ? 'Salvar alteração' : 'Adicionar') + '</button></div></aside>';
  if (preset && preset.erros) mostrarErrosCad(preset.erros);
  if (S.cadOpen && !preset) { const f = $('#v-cad .drawer [data-c]'); if (f && f.focus) f.focus(); }
  if (S.cadOpen) abrirDialogo('#v-cad .drawer.open', preset ? $('#v-cad .drawer .invalid') : null, S.cadVolta || '#cNovo');
  else fecharDialogo('#v-cad .drawer.open');
}
function abrirProcesso(linha) {
  S.cadVolta = '#v-cad [data-pe="' + aspasSel(linha.Processo) + '"]'; S.edit = linha; S.cadPre = null; S.cadOpen = true; renderCad();
}
function lerFormProc() {
  const o = {};
  $$('#v-cad [data-c]').forEach(function (i) { o[i.dataset.c] = i.value.trim(); });
  return o;
}
/** Grava o que o servidor devolveu (lista e bootstrap) e redesenha. */
function aplicarRetornoProc(r) {
  if (r.linhas) S.procLinhas = r.linhas;
  if (r.boot) aplicarBootProcs(r.boot);
  S.mx = {}; fbarFill();
}
async function salvarProcessoUI() {
  if (S.busy) return;
  const o = lerFormProc(), ed = S.edit, e = {};
  $$('#v-cad .invalid').forEach(function (i) { i.classList.remove('invalid'); });
  $$('#v-cad [data-err]').forEach(function (s) { s.textContent = ''; });
  if (!ed && !o.Processo) e.Processo = 'Campo obrigatório.';
  if (o.Tipo_Alvo === '__') e.Tipo_Alvo = 'Escolha o que o processo audita.';
  if (Object.keys(e).length) { mostrarErrosCad(e); toast('Há campos obrigatórios ou inválidos. Veja os destaques em vermelho.', true); return; }
  S.busy = true;
  try {
    const obj = ed ? { _row: ed._row, Processo: ed.Processo, Tipo_Alvo: o.Tipo_Alvo, Nome_EN: o.Nome_EN, Nome_ES: o.Nome_ES } : o;
    const r = await rpc('salvarProcesso', obj, ed ? ed : null);
    if (!r.ok) { renderCad({ vals: o, edit: ed, erros: r.erros || {} }); toast(r.msg || 'O servidor recusou o cadastro. Corrija os campos destacados.', true); return; }
    aplicarRetornoProc(r); S.edit = null; S.cadOpen = false; S.cadPre = null; renderCad(); toast('Processo salvo.');
  } catch (x) { renderCad({ vals: o, edit: ed }); } finally { S.busy = false; }
}
async function moverProcessoUI(nome, dir) {
  if (S.busy) return;
  S.busy = true;
  try {
    const r = await rpc('moverProcesso', nome, dir);
    if (!r.ok) { toast(r.msg, true); await carregarProcessos(); return; }
    if (r.linhas) { aplicarRetornoProc(r); renderCad(); }
    const b = $('#v-cad [data-pm="' + aspasSel(nome) + '"][data-dir="' + dir + '"]') || $('#v-cad [data-pe="' + aspasSel(nome) + '"]'); if (b && b.focus) b.focus();
  } catch (x) { /* o aviso já foi exibido */ } finally { S.busy = false; }
}

/* ----- confirmações de inativar e reativar ----- */
function itemPrevia(x, comDepois) {
  return '<li><b>' + esc(tr(x.tipo === 'programacao' ? 'Programação' : (x.tipo === 'excecao' ? 'Exceção' : 'Meta'))) + '</b>: <span data-nt>' + esc(x.rotulo) + '</span>' +
    (comDepois ? ' <small class="muted" data-nt>(' + esc(tpl(tr('{0} passa a {1}'), [x.antes, x.depois])) + ')</small>' : '') + '</li>';
}
function secaoPrevia(h) {
  const nome = h.hubNome || h.hub, sec = function (id, tit, itens, comDepois) { return itens.length ? '<div data-sec="' + id + '"><h4>' + esc(tr(tit)) + '</h4><ul>' + itens.map(function (x) { return itemPrevia(x, comDepois); }).join('') + '</ul></div>' : ''; };
  return '<section>' + (nome ? '<h3 data-nt>' + esc(nome) + '</h3>' : '') + sec('canceladas', 'Serão canceladas', h.canceladas, false) + sec('alteradas', 'Só perdem o processo', h.alteradas, true) + '</section>';
}
function abrirDlgProc(html, volta, okTxt, okFn) {
  fecharDlgProc();
  document.body.insertAdjacentHTML('beforeend', '<div id="dlgProc" class="aviso-tela" role="dialog" aria-modal="true" aria-labelledby="dlgProcT" aria-describedby="dlgProcD"><div class="box">' + html +
    '<div class="toolbar" style="margin-top:16px"><span class="sp"></span><button type="button" class="btn" id="dlgProcCancel">' + esc(tr('Cancelar')) + '</button><button type="button" class="btn pri" id="dlgProcOk">' + esc(tr(okTxt)) + '</button></div></div></div>');
  S.dlgProcOk = okFn;
  abrirDialogo('#dlgProc', $('#dlgProcCancel'), volta);
}
function fecharDlgProc() {
  const d = $('#dlgProc'); if (!d) return;
  d.remove(); S.dlgProcOk = null; fecharDialogo('#dlgProc');
}
async function pedirInativacao(nome) {
  if (S.busy) return;
  const volta = '#v-cad [data-pi="' + aspasSel(nome) + '"]';
  let p;
  S.busy = true;
  try { p = await rpc('previaInativacao', nome); } catch (e) { return; } finally { S.busy = false; }
  if (!p.ok) { toast(p.msg, true); carregarProcessos(); return; }
  const corpo = p.porHub.map(secaoPrevia).join('') || '<p>' + esc(tr('Nenhuma meta ou programação ativa usa este processo.')) + '</p>';
  abrirDlgProc('<h2 id="dlgProcT" data-nt>' + esc(tpl(tr('Inativar o processo {0}?'), [p.nome])) + '</h2><div id="dlgProcD">' +
    (p.rascunhos ? '<p data-nt>' + esc(tpl(tr('Rascunhos abertos deste processo: {0}. Depois de inativar, eles não poderão ser abertos nem finalizados.'), [p.rascunhos])) + '</p>' : '') + corpo + '</div>',
    volta, 'Inativar', function () { return alterarSituacaoProc(p.nome, false); });
}
async function pedirReativacao(nome) {
  if (S.busy) return;
  abrirDlgProc('<h2 id="dlgProcT" data-nt>' + esc(tpl(tr('Reativar o processo {0}?'), [nome])) + '</h2><div id="dlgProcD"><p>' +
    esc(tr('Reativar não desfaz: metas e programações canceladas continuam canceladas, e as que perderam o processo não o recebem de volta.')) + '</p></div>',
    '#v-cad [data-pr="' + aspasSel(nome) + '"]', 'Reativar', function () { return alterarSituacaoProc(nome, true); });
}
async function alterarSituacaoProc(nome, ativo) {
  if (S.busy) return;
  S.busy = true;
  try {
    const r = await rpc('definirProcessoAtivo', nome, ativo);
    fecharDlgProc();
    if (!r.ok) { toast(r.msg, true); await carregarProcessos(); return; }
    aplicarRetornoProc(r); renderCad(); toast(ativo ? 'Processo reativado.' : 'Processo inativado.');
    const b = $('#v-cad [' + (ativo ? 'data-pi' : 'data-pr') + '="' + aspasSel(nome) + '"]'); if (b && b.focus) b.focus();
  } catch (x) { /* o aviso já foi exibido (falha com tudo desfeito): o diálogo continua aberto para tentar de novo */ } finally { S.busy = false; }
}
document.addEventListener('click', function (e) {
  const t = e.target; if (!t.closest) return;
  const b = t.closest('button'); if (!b) return;
  if (b.id === 'dlgProcCancel') { if (!S.busy) fecharDlgProc(); return; }
  if (b.id === 'dlgProcOk') { if (S.dlgProcOk) S.dlgProcOk(); return; }
  if (!t.closest('#v-cad') || S.cad !== 'Cad_Processos') return;
  const d = b.dataset;
  if (d.pe !== undefined) { if (!S.busy) { const l = (S.procLinhas || []).find(function (x) { return x.Processo === d.pe; }); if (l) abrirProcesso(l); } }
  else if (d.pi !== undefined) pedirInativacao(d.pi);
  else if (d.pr !== undefined) pedirReativacao(d.pr);
  else if (d.pm !== undefined) moverProcessoUI(d.pm, Number(d.dir));
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('#dlgProc') && !S.busy) fecharDlgProc(); });
