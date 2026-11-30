/* Lote 14 (v11, bloco E, parte 2 / R5): rascunho de processo com janela vence às 23:59 e vira "auditoria não finalizada".
   Regra: rascunho de processo COM janela efetiva no Hub do rascunho só vale no dia em que foi aberto (Timestamp_Inicio.slice(0,10) === hoje).
   Processo sem janela (ou LIVRE no Hub) continua com a validade de RASCUNHO_DIAS e não gera registro.
   Registro na aba Auditorias_Nao_Finalizadas (isolada por Hub), feito por: passo noturno ('Passo noturno'), salvarRascunho sobre rascunho vencido ('Ao retomar'),
   finalização da auditoria ('Ao finalizar') e descarte ('Ao descartar'). O relatório de auditores ganha naoFin por auditor e totalNaoFin.
   Fase RED: estes testes descrevem o comportamento novo e devem falhar até a implementação. */
const { teste, eq, lanca, resumo } = require('./harness');
const { novo, cenario } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const copia = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));

// ---------- montagem ----------
const base = () => { const A = novo(); A.as('owner@x.com'); A.call('migrarV10'); return A; };
const novoUsuario = (A, email, nome, perfil, hub) => { A.as('owner@x.com'); A.ctx.anexar_('Cad_Usuarios', [email, nome, perfil, 'Sim', hub || '']); A.run('limparCache_()'); };
function doisHubs() {
  const A = cenario();
  A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
  A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  novoUsuario(A, 'sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2');
  novoUsuario(A, 'aud3@x.com', 'Audi Tres', 'Auditor', 'H2');
  // o rascunho só aceita doca cadastrada no Hub (lote 21): o H2 ganha as docas usadas nestes testes
  ['36', '01'].forEach((d) => { const hc = A.run('HUB_ABAS').Cad_Estrutura, l = ['Doca', d, 'Azul/Triângulo', 'Carlos Lider', 'T1']; l[hc - 1] = 'H2'; A.ctx.anexar_('Cad_Estrutura', l); });
  A.run('limparCache_()');
  return A;
}
function cfg(A, chave, valor) {
  const s = A.sheets.Configuracoes, i = s.d.findIndex((l, n) => n > 0 && String(l[0]) === chave);
  if (i > 0) s.d[i][1] = valor; else s.appendRow([chave, valor]);
  A.run('limparCache_()');
}

// ---------- relógio e janelas ----------
const DIA_MIN = 1440;
const pad2 = (n) => String(n).padStart(2, '0');
const hm = (m) => { const x = ((m % DIA_MIN) + DIA_MIN) % DIA_MIN; return pad2(Math.floor(x / 60)) + ':' + pad2(x % 60); };
const agoraMin = () => { const d = new Date(); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const jan = (de, dur) => { const n = agoraMin(); return hm(n + de) + '-' + hm(n + de + dur); };
const FECHADA = () => jan(120, 60);   // abre daqui a 2 h: agora está fora
const ABERTA = () => jan(-60, 120);   // abriu há 1 h e fecha daqui a 1 h: agora está dentro
const FIXA = '08:00-18:00';           // para os testes em que só importa EXISTIR janela (a regra de 23:59 não depende da hora de agora)
const HORA = 3600000;
const MSG_FORA = 'Fora da janela de horário deste processo';

// ---------- aba nova ----------
const NF = 'Auditorias_Nao_Finalizadas';
const CAB_NF = ['ID_Rascunho', 'Dia', 'Processo', 'Doca_Cluster', 'Auditor_Email', 'Inicio_Rascunho', 'Registrado_Em', 'Origem', 'Hub'];
const naoVazia = (r) => r.some((x) => x !== '' && x !== undefined);
/** Linhas de dados da aba nova como objetos de texto, na ordem da planilha. Aba ausente = lista vazia (os testes que exigem a aba checam isso à parte). */
const nf = (A) => (A.sheets[NF] ? A.sheets[NF].d.slice(1).filter(naoVazia).map((r) => { const o = {}; CAB_NF.forEach((c, i) => { o[c] = r[i] === undefined ? '' : String(r[i]); }); return o; }) : []);
const exigeAba = (A) => ok(!!A.sheets[NF], 'aba ' + NF + ' inexistente (ABAS não a declara)');
let seq = 0;
/** Grava direto na aba nova (como se o servidor já tivesse registrado). Hub e todas as colunas como texto, sem passar pelo carimbo do servidor. */
function reg(A, o) {
  exigeAba(A);
  const dia = o.dia || A.dia(-1), n = ++seq;
  A.sheets[NF].d.push([o.id || 'RAS-T' + n, dia, o.proc || 'Recebimento', o.doca === undefined ? '36' : o.doca, o.email || 'aud1@x.com', o.inicio || dia + ' 10:00:00', o.reg || dia + ' 23:59:30', o.origem || 'Passo noturno', o.hub === undefined ? 'H1' : o.hub]);
  A.run('limparCache_()');
}

// ---------- rascunhos ----------
const linhasRasc = (A) => (A.sheets.Auditorias_Rascunho ? A.sheets.Auditorias_Rascunho.d.slice(1).filter(naoVazia) : []);
const nHist = (A) => A.hist().d.slice(1).filter(naoVazia).length;
const ontem = (A, hms) => A.dia(-1) + ' ' + (hms || '10:00:00');
const rascPayload = (proc, chave, obs) => ({ processo: proc || 'Recebimento', chave: chave || '36', estado: { colaboradores: [], lider: '', turno: '', obs: obs || '', resp: {} } });
/** Cria o rascunho pelo servidor (sem janela configurada ainda) e recua o início para `ts`. Devolve o ID. */
function rascCria(A, email, proc, chave, ts, obs) {
  const ant = A.email; A.as(email || 'aud1@x.com');
  let id; try { id = A.call('salvarRascunho', rascPayload(proc, chave, obs)); } finally { A.as(ant); }
  const s = A.sheets.Auditorias_Rascunho, i = s.d.findIndex((l, k) => k > 0 && String(l[0]) === String(id));
  ok(i > 0, 'rascunho não foi gravado: ' + JSON.stringify(id));
  if (ts) s.d[i][1] = ts;
  A.run('limparCache_()');
  return id;
}
const temRasc = (A, id) => linhasRasc(A).some((l) => String(l[0]) === id);
const getRasc = (A, email, proc, chave) => { A.as(email || 'aud1@x.com'); return A.call('getRascunho', proc || 'Recebimento', chave || '36'); };
/** Chama salvarRascunho e devolve a mensagem de recusa ou null se gravou. */
function recusaRasc(A, email, proc, chave) {
  const ant = A.email; A.as(email || 'aud1@x.com');
  try {
    const r = A.call('salvarRascunho', rascPayload(proc, chave));
    if (r && typeof r === 'object' && r.ok === false) return String((r.erros && r.erros.processo) || r.msg || 'recusado');
    return null;
  } catch (e) { return String(e && e.message); } finally { A.as(ant); }
}
const DOCA = { Recebimento: '36', Expedição: '01' };
function auditar(A, proc, email) {
  const ant = A.email; A.as(email || 'aud1@x.com');
  try {
    return A.call('salvarAuditoria', { processo: proc, doca: DOCA[proc] || '36', colaboradores: ['Ana Souza'], observacoes: '', respostas: A.perg(proc).map((x) => ({ k: x._row, ok: true })) });
  } finally { A.as(ant); }
}

// ---------- passo noturno ----------
/** Troca os três passos antigos por espiões (não mexem em nada) e roda passoNoturnoCore_ como o gatilho: sem usuário ativo. Devolve os nomes dos passos antigos chamados. */
function noturno(A, op) {
  op = op || {};
  A.run("__cham = []; ['reenviarAvisosMetas_', 'gerarFeedbackTodosHubs_', 'reenviarAvisosFeedback_'].forEach(function (n) { this[n] = function () { __cham.push(n); if (n === " + JSON.stringify(op.falha || '') + ") throw new Error('falha simulada em ' + n); return 0; }; }, this)");
  const ant = A.email; A.as('');
  try { A.run('passoNoturnoCore_(' + (op.prazo || 'Date.now() + 60000') + ')'); } finally { A.as(ant); }
  return A.run('__cham');
}
const falhasLog = (A) => Number(A.run("PropertiesService.getScriptProperties().getProperty('LOG_FALHAS')") || 0);

// ---------- relatório de auditores ----------
function rel(A, email, extra) { A.as(email); A.run('limparCache_()'); return A.call('relatorio', 'auditores', A.F(extra), {}); }
const naoFinPor = (r) => { const o = {}; r.linhas.forEach((l) => { o[l.email] = l.naoFin; }); return o; };

// ======================================================================
console.log('N1: aba nova Auditorias_Nao_Finalizadas (esquema)');
teste('a aba existe com as 9 colunas na ordem da especificação', () => {
  const A = base(); exigeAba(A); eq(A.run('ABAS')[NF], CAB_NF); eq(A.sheets[NF].d[0].slice(0, 9).map(String), CAB_NF);
});
teste('todas as colunas são texto (TEXTO_COLS 1 a 9) e o Hub fica na coluna 9 (HUB_ABAS)', () => {
  const A = base(); exigeAba(A); eq(A.run('TEXTO_COLS')[NF], [1, 2, 3, 4, 5, 6, 7, 8, 9]); eq(A.run('HUB_ABAS')[NF], 9);
});

// ======================================================================
console.log('N2: regra de validade (getRascunho, getRascunhoLider, salvarAuditoria)');
teste('processo com janela: rascunho aberto ontem não vale mais (getRascunho devolve null)', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'texto de ontem'); cfg(A, 'JANELA_Recebimento', FIXA);
  eq(getRasc(A), null);
});
teste('processo com janela: rascunho aberto hoje continua valendo, mesmo fora da janela agora', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', null, 'texto de hoje'); cfg(A, 'JANELA_Recebimento', FECHADA());
  const r = getRasc(A); ok(r && r.obs === 'texto de hoje', 'devia devolver o rascunho de hoje: ' + JSON.stringify(r));
});
teste('processo SEM janela: rascunho de ontem continua valendo (3 dias) e nada é registrado', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'texto de ontem');
  const r = getRasc(A); ok(r && r.obs === 'texto de ontem', 'devia devolver: ' + JSON.stringify(r)); eq(nf(A), []);
});
teste('janela LIVRE no Hub (com janela global): H1 mantém o rascunho de ontem; H2, que herda a janela global, perde o dele', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'h1'); rascCria(A, 'aud3@x.com', 'Recebimento', '36', ontem(A), 'h2');
  cfg(A, 'JANELA_Recebimento', FIXA); cfg(A, 'JANELA_Recebimento@H1', 'LIVRE');
  ok(getRasc(A, 'aud1@x.com') !== null, 'H1 LIVRE devia manter'); eq(getRasc(A, 'aud3@x.com'), null);
});
teste('exceção do Hub vale: janela só no H1 vence o rascunho do H1 e não toca o do H2', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'h1'); rascCria(A, 'aud3@x.com', 'Recebimento', '36', ontem(A), 'h2');
  cfg(A, 'JANELA_Recebimento@H1', FIXA);
  eq(getRasc(A, 'aud1@x.com'), null); ok(getRasc(A, 'aud3@x.com') !== null, 'H2 sem janela devia manter');
});
teste('janela inválida (texto quebrado) conta como sem janela: rascunho de ontem continua valendo', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', '25:00-26:00'); ok(getRasc(A) !== null);
});
teste('só o processo com janela vence: Expedição sem janela mantém o rascunho de ontem', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'r'); rascCria(A, 'aud1@x.com', 'Expedição', '01', ontem(A), 'e'); cfg(A, 'JANELA_Recebimento', FIXA);
  eq(getRasc(A, 'aud1@x.com', 'Recebimento', '36'), null); ok(getRasc(A, 'aud1@x.com', 'Expedição', '01') !== null);
});
teste('a janela é avaliada na hora: removida depois, o rascunho de ontem volta a valer; criada depois, vence', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x');
  cfg(A, 'JANELA_Recebimento', FIXA); eq(getRasc(A), null);
  cfg(A, 'JANELA_Recebimento', ''); ok(getRasc(A) !== null, 'sem janela de novo, devia voltar a valer');
  cfg(A, 'JANELA_Recebimento', FIXA); eq(getRasc(A), null);
});
teste('o limite de 3 dias continua valendo para processo sem janela (rascunho de 4 dias atrás não vale) e não gera registro', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', A.dia(-4) + ' 10:00:00', 'velho'); eq(getRasc(A), null); eq(nf(A), []);
});
teste('com Hubs desligados: janela global vence o rascunho de ontem', () => {
  const A = base(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA); eq(getRasc(A), null);
});
teste('getRascunhoLider (Indução): com janela, rascunho de ontem do líder não vale; sem janela, vale', () => {
  const A = doisHubs(); const p = rascPayload('Indução', 'Ana Souza'); p.estado.lider = 'Carlos Lider';
  A.as('aud1@x.com'); const id = A.call('salvarRascunho', p);
  const s = A.sheets.Auditorias_Rascunho, i = s.d.findIndex((l, k) => k > 0 && String(l[0]) === id); s.d[i][1] = ontem(A); A.run('limparCache_()');
  A.as('aud1@x.com'); ok(A.call('getRascunhoLider', 'Carlos Lider') !== null, 'sem janela devia valer');
  cfg(A, 'JANELA_Indução', FIXA); A.as('aud1@x.com'); eq(A.call('getRascunhoLider', 'Carlos Lider'), null);
});
teste('salvarAuditoria: rascunho de ontem iniciado dentro da janela NÃO libera a finalização fora da janela', () => {
  const A = doisHubs(); const n = nHist(A);
  rascCria(A, 'aud1@x.com', 'Recebimento', '36', new Date(Date.now() - 27 * HORA).toISOString().slice(0, 19).replace('T', ' '), 'x');
  cfg(A, 'JANELA_Recebimento', jan(-240, 120)); // o início (27 h atrás) cai dentro desta janela; agora está fora
  const r = auditar(A, 'Recebimento'); eq(r.ok, false, JSON.stringify(r)); ok(JSON.stringify(r).indexOf(MSG_FORA) >= 0, 'mensagem: ' + JSON.stringify(r)); eq(nHist(A), n);
});
teste('salvarAuditoria: quem tem auditar_fora_janela finaliza com rascunho vencido e o rascunho vira registro "Ao finalizar"', () => {
  const A = doisHubs(); A.as('owner@x.com');
  ok(A.call('salvarPerfil', { nome: 'ForaOk', desc: 't', perms: ['auditar', 'auditar_fora_janela'], telas: ['matriz', 'form'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true).ok === true, 'perfil');
  novoUsuario(A, 'foraok@x.com', 'Fora Ok', 'ForaOk', 'H1'); const id = rascCria(A, 'foraok@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FECHADA());
  const r = auditar(A, 'Recebimento', 'foraok@x.com'); eq(r.ok, true, JSON.stringify(r));
  const l = nf(A); eq(l.length, 1); eq(l[0].ID_Rascunho, id); eq(l[0].Origem, 'Ao finalizar'); eq(temRasc(A, id), false);
});

// ======================================================================
console.log('N3: salvarRascunho sobre rascunho vencido (Origem "Ao retomar")');
teste('dentro da janela: registra o vencido, exclui a linha velha e cria um rascunho NOVO com outro ID', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A, '09:30:15'), 'SEGREDO-DO-JSON'); cfg(A, 'JANELA_Recebimento', ABERTA());
  eq(recusaRasc(A, 'aud1@x.com'), null);
  const l = nf(A); eq(l.length, 1, JSON.stringify(l)); const r = l[0];
  eq([r.ID_Rascunho, r.Dia, r.Processo, r.Doca_Cluster, r.Auditor_Email, r.Inicio_Rascunho, r.Origem, r.Hub], [id, A.dia(-1), 'Recebimento', '36', 'aud1@x.com', A.dia(-1) + ' 09:30:15', 'Ao retomar', 'H1']);
  ok(r.Registrado_Em.slice(0, 10) === A.hojeStr, 'Registrado_Em deve ser de hoje: ' + r.Registrado_Em);
  eq(temRasc(A, id), false); eq(linhasRasc(A).length, 1); ok(String(linhasRasc(A)[0][0]) !== id, 'o rascunho novo precisa de ID novo');
  ok(String(linhasRasc(A)[0][1]).slice(0, 10) === A.hojeStr, 'o início do rascunho novo é hoje');
  ok(JSON.stringify(nf(A)).indexOf('SEGREDO-DO-JSON') < 0, 'o JSON das respostas não pode ir para a aba nova');
});
teste('fora da janela: registra e exclui o vencido, e o rascunho novo é recusado (nada fica gravado como rascunho)', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FECHADA());
  const msg = recusaRasc(A, 'aud1@x.com'); ok(msg && msg.indexOf(MSG_FORA) >= 0, 'devia recusar: ' + msg);
  const l = nf(A); eq(l.length, 1); eq([l[0].ID_Rascunho, l[0].Origem], [id, 'Ao retomar']); eq(linhasRasc(A).length, 0);
});
teste('Hub certo no registro: o rascunho do H2 é registrado com Hub H2 e o H1 não vê nem altera o dele', () => {
  const A = doisHubs(); const i1 = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'a'); const i2 = rascCria(A, 'aud3@x.com', 'Recebimento', '36', ontem(A), 'b'); cfg(A, 'JANELA_Recebimento', ABERTA());
  eq(recusaRasc(A, 'aud3@x.com'), null);
  const l = nf(A); eq(l.length, 1); eq([l[0].ID_Rascunho, l[0].Hub, l[0].Auditor_Email], [i2, 'H2', 'aud3@x.com']); eq(temRasc(A, i1), true, 'o rascunho do H1 não podia ser tocado');
});
teste('rascunho de hoje existente é atualizado (mesmo ID), mesmo fora da janela, sem registro', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', null, 'antes'); cfg(A, 'JANELA_Recebimento', FECHADA());
  eq(recusaRasc(A, 'aud1@x.com'), null); eq(nf(A), []); eq(linhasRasc(A).length, 1); eq(String(linhasRasc(A)[0][0]), id);
});
teste('processo sem janela: rascunho de ontem é atualizado no mesmo ID e não gera registro', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'antes');
  eq(recusaRasc(A, 'aud1@x.com'), null); eq(nf(A), []); eq(linhasRasc(A).length, 1); eq(String(linhasRasc(A)[0][0]), id);
});
teste('idempotência: ID já registrado (falha anterior após registrar) não é registrado de novo ao retomar', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); reg(A, { id: id, origem: 'Passo noturno' }); cfg(A, 'JANELA_Recebimento', ABERTA());
  eq(recusaRasc(A, 'aud1@x.com'), null); eq(nf(A).length, 1); eq(temRasc(A, id), false);
});
teste('falha ao excluir: o registro fica (aba só de acréscimo) e a nova tentativa não duplica', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', ABERTA());
  const s = A.sheets.Auditorias_Rascunho, orig = s.deleteRows; s.deleteRows = () => { throw new Error('falha simulada ao excluir'); };
  try { ok(recusaRasc(A, 'aud1@x.com') !== null, 'devia falhar'); } finally { s.deleteRows = orig; }
  eq(nf(A).length, 1, 'o registro fica'); eq(temRasc(A, id), true);
  eq(recusaRasc(A, 'aud1@x.com'), null); eq(nf(A).length, 1); eq(nf(A)[0].ID_Rascunho, id);
});

// ======================================================================
console.log('N4: removerRascunhos_ pelo descarte e pela finalização');
const descartar = (A, email, proc, chave) => { A.as(email || 'aud1@x.com'); return A.call('descartarRascunho', proc || 'Recebimento', chave || '36'); };
teste('descarte de rascunho vencido (processo com janela): registra "Ao descartar" e exclui', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'SEGREDO'); cfg(A, 'JANELA_Recebimento', FIXA);
  descartar(A); const l = nf(A); eq(l.length, 1); eq([l[0].ID_Rascunho, l[0].Origem, l[0].Dia, l[0].Hub, l[0].Auditor_Email], [id, 'Ao descartar', A.dia(-1), 'H1', 'aud1@x.com']); eq(temRasc(A, id), false);
  ok(JSON.stringify(l).indexOf('SEGREDO') < 0, 'JSON copiado');
});
teste('descarte de rascunho do mesmo dia NÃO é registrado (só excluído)', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', null, 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  descartar(A); eq(nf(A), []); eq(temRasc(A, id), false);
});
teste('descarte de rascunho de ontem em processo sem janela: só exclui, sem registro', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); descartar(A); eq(nf(A), []); eq(temRasc(A, id), false);
});
teste('descarte idempotente: ID já registrado não duplica', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); reg(A, { id: id }); cfg(A, 'JANELA_Recebimento', FIXA);
  descartar(A); eq(nf(A).length, 1); eq(temRasc(A, id), false);
});
teste('finalização dentro da janela com rascunho de ontem: o rascunho vencido não vale, a auditoria grava e o vencido é registrado "Ao finalizar"', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', ABERTA()); const n = nHist(A);
  const r = auditar(A, 'Recebimento'); eq(r.ok, true, JSON.stringify(r)); eq(nHist(A), n + 1);
  const l = nf(A); eq(l.length, 1); eq([l[0].ID_Rascunho, l[0].Origem, l[0].Hub], [id, 'Ao finalizar', 'H1']); eq(temRasc(A, id), false);
});
teste('finalização com rascunho do mesmo dia: grava, exclui o rascunho e NÃO registra', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', null, 'x'); cfg(A, 'JANELA_Recebimento', ABERTA());
  eq(auditar(A, 'Recebimento').ok, true); eq(nf(A), []); eq(temRasc(A, id), false);
});
teste('finalização em processo sem janela com rascunho de ontem: grava, exclui e não registra', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); eq(auditar(A, 'Recebimento').ok, true); eq(nf(A), []); eq(temRasc(A, id), false);
});
teste('isolamento: o descarte do aud2 não registra nem apaga o rascunho vencido do aud1 (mesmo processo e chave)', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  descartar(A, 'aud2@x.com'); eq(nf(A), []); eq(temRasc(A, id), true);
});

// ======================================================================
console.log('N5: passo noturno (passoNoturnoCore_) exclui e registra os vencidos de todos os Hubs');
teste('registra e exclui os vencidos do H1 e do H2 com o Hub certo; não toca o de hoje nem o de processo sem janela', () => {
  const A = doisHubs();
  const a1 = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A, '08:15:00'), 'SEGREDO-1'), a3 = rascCria(A, 'aud3@x.com', 'Recebimento', '36', A.dia(-2) + ' 17:00:00', 'SEGREDO-3');
  const hoje = rascCria(A, 'aud2@x.com', 'Recebimento', '36', null, 'hoje'), semJ = rascCria(A, 'aud1@x.com', 'Expedição', '01', ontem(A), 'sem janela');
  cfg(A, 'JANELA_Recebimento', FIXA);
  noturno(A);
  const l = nf(A).sort((x, y) => x.ID_Rascunho.localeCompare(y.ID_Rascunho)); eq(l.length, 2, JSON.stringify(l));
  const por = {}; l.forEach((r) => { por[r.ID_Rascunho] = r; });
  eq([por[a1].Hub, por[a1].Dia, por[a1].Auditor_Email, por[a1].Processo, por[a1].Doca_Cluster, por[a1].Origem, por[a1].Inicio_Rascunho], ['H1', A.dia(-1), 'aud1@x.com', 'Recebimento', '36', 'Passo noturno', A.dia(-1) + ' 08:15:00']);
  eq([por[a3].Hub, por[a3].Dia, por[a3].Auditor_Email, por[a3].Origem], ['H2', A.dia(-2), 'aud3@x.com', 'Passo noturno']);
  ok(por[a1].Registrado_Em.slice(0, 10) === A.hojeStr, 'Registrado_Em de hoje');
  eq(temRasc(A, a1), false); eq(temRasc(A, a3), false); eq(temRasc(A, hoje), true); eq(temRasc(A, semJ), true);
  ok(JSON.stringify(l).indexOf('SEGREDO') < 0, 'o JSON das respostas não pode ir para a aba nova');
});
teste('idempotente: rodar o passo duas vezes não duplica registros nem apaga mais nada', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); rascCria(A, 'aud3@x.com', 'Recebimento', '36', ontem(A), 'y'); cfg(A, 'JANELA_Recebimento', FIXA);
  noturno(A); const antes = JSON.stringify(nf(A)); eq(nf(A).length, 2); noturno(A); eq(JSON.stringify(nf(A)), antes); eq(linhasRasc(A).length, 0);
});
teste('idempotente com falha parcial: ID já registrado mas rascunho ainda na aba é só excluído, sem segundo registro', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); reg(A, { id: id }); cfg(A, 'JANELA_Recebimento', FIXA);
  noturno(A); eq(nf(A).length, 1); eq(temRasc(A, id), false);
});
teste('exceção de Hub: janela só no H1 registra o rascunho do H1 e deixa o do H2 (sem janela) intacto', () => {
  const A = doisHubs(); const a1 = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'), a3 = rascCria(A, 'aud3@x.com', 'Recebimento', '36', ontem(A), 'y'); cfg(A, 'JANELA_Recebimento@H1', FIXA);
  noturno(A); eq(nf(A).map((r) => r.ID_Rascunho), [a1]); eq(temRasc(A, a3), true);
});
teste('LIVRE no H1 com janela global: só o H2 é registrado', () => {
  const A = doisHubs(); const a1 = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'), a3 = rascCria(A, 'aud3@x.com', 'Recebimento', '36', ontem(A), 'y'); cfg(A, 'JANELA_Recebimento', FIXA); cfg(A, 'JANELA_Recebimento@H1', 'LIVRE');
  noturno(A); eq(nf(A).map((r) => [r.ID_Rascunho, r.Hub]), [[a3, 'H2']]); eq(temRasc(A, a1), true);
});
teste('sem nenhuma janela: nada é registrado nem excluído', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); noturno(A); eq(nf(A), []); eq(linhasRasc(A).length, 1);
});
teste('Hubs desligados: usa a janela global e o registro fica com Hub vazio', () => {
  const A = base(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  noturno(A); const l = nf(A); eq(l.length, 1); eq([l[0].ID_Rascunho, l[0].Hub, l[0].Origem], [id, '', 'Passo noturno']); eq(temRasc(A, id), false);
});
teste('vários vencidos do mesmo auditor em processos diferentes: um registro para cada', () => {
  const A = doisHubs(); const r1 = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'), r2 = rascCria(A, 'aud1@x.com', 'Expedição', '01', ontem(A), 'y'); cfg(A, 'JANELA_Recebimento', FIXA); cfg(A, 'JANELA_Expedição', FIXA);
  noturno(A); eq(nf(A).map((r) => r.ID_Rascunho).sort(), [r1, r2].sort());
});
teste('lê só as colunas de chave (A a E) e a do Hub: nunca a coluna do JSON (6) nem a aba inteira', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  const s = A.sheets.Auditorias_Rascunho, oR = s.getRange, oD = s.getDataRange, chamadas = [];
  s.getRange = (...a) => { chamadas.push(a); return oR(...a); }; s.getDataRange = (...a) => { chamadas.push(['dataRange']); return oD(...a); };
  try { noturno(A); } finally { s.getRange = oR; s.getDataRange = oD; }
  eq(nf(A).length, 1, 'o passo precisa ter registrado para o teste valer');
  const leJson = chamadas.filter((c) => c[0] === 'dataRange' || (c.length >= 4 && c[1] <= 6 && c[1] + c[3] - 1 >= 6 && c[2] > 0));
  eq(leJson.length, 0, 'leu a coluna do JSON: ' + JSON.stringify(leJson));
});
teste('falha isolada: se excluir o rascunho falhar, a falha é contada, os outros passos rodam e o passo não lança', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  const s = A.sheets.Auditorias_Rascunho, orig = s.deleteRows; s.deleteRows = () => { throw new Error('falha simulada ao excluir'); };
  const f0 = falhasLog(A); let cham;
  try { cham = noturno(A); } finally { s.deleteRows = orig; }
  eq(cham, ['reenviarAvisosMetas_', 'gerarFeedbackTodosHubs_', 'reenviarAvisosFeedback_']); ok(falhasLog(A) > f0, 'falha devia ser contada (LOG_FALHAS)');
  eq(temRasc(A, id), true); noturno(A); eq(nf(A).filter((r) => r.ID_Rascunho === id).length, 1, 'a nova tentativa registra uma única vez'); eq(temRasc(A, id), false);
});
teste('falha isolada no sentido contrário: se um passo antigo falhar, o dos rascunhos ainda roda', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  const f0 = falhasLog(A); noturno(A, { falha: 'reenviarAvisosMetas_' }); ok(falhasLog(A) > f0, 'falha do passo antigo contada'); eq(nf(A).map((r) => r.ID_Rascunho), [id]); eq(temRasc(A, id), false);
});
teste('respeita o prazo: com o prazo vencido o passo dos rascunhos não começa (nada é registrado nem excluído) e a falha é contada', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  const f0 = falhasLog(A); noturno(A, { prazo: 'Date.now() - 1000' }); eq(nf(A), []); eq(temRasc(A, id), true); ok(falhasLog(A) > f0, 'falha contada');
});

// ======================================================================
console.log('N6: relatório de auditores (naoFin por auditor e totalNaoFin)');
/** H1: aud1 2 no período (Recebimento -1, Expedição -2) + 1 fora (-40); aud2 1 (Recebimento -3). H2: aud3 1 e um registro de e-mail aud1 no H2. */
function relCenario() {
  const A = doisHubs();
  reg(A, { email: 'aud1@x.com', proc: 'Recebimento', dia: A.dia(-1), hub: 'H1' });
  reg(A, { email: 'aud1@x.com', proc: 'Expedição', doca: '01', dia: A.dia(-2), hub: 'H1' });
  reg(A, { email: 'aud2@x.com', proc: 'Recebimento', dia: A.dia(-3), hub: 'H1' });
  reg(A, { email: 'aud1@x.com', proc: 'Recebimento', dia: A.dia(-40), hub: 'H1' });
  reg(A, { email: 'aud3@x.com', proc: 'Recebimento', dia: A.dia(-1), hub: 'H2' });
  reg(A, { email: 'aud1@x.com', proc: 'Recebimento', dia: A.dia(-1), hub: 'H2' });
  return A;
}
teste('cada linha traz naoFin do auditor no período (inclusive zero) e a saída traz totalNaoFin', () => {
  const A = relCenario(); const r = rel(A, 'sl@x.com'); const p = naoFinPor(r);
  eq([p['aud1@x.com'], p['aud2@x.com']], [2, 1]); r.linhas.forEach((l) => eq(typeof l.naoFin, 'number', 'naoFin de ' + l.email)); eq(r.totalNaoFin, 3);
});
teste('auditor sem nenhum registro tem naoFin 0 e o total é 0 quando não há registros', () => {
  const A = doisHubs(); const r = rel(A, 'sl@x.com'); r.linhas.forEach((l) => eq(l.naoFin, 0, l.email)); eq(r.totalNaoFin, 0);
});
teste('período: Dia igual ao início e ao fim conta; um dia antes e um dia depois não contam', () => {
  const A = doisHubs();
  reg(A, { dia: A.dia(-5) }); reg(A, { dia: A.dia(-1) }); reg(A, { dia: A.dia(-6) }); reg(A, { dia: A.hojeStr });
  const r = rel(A, 'sl@x.com', { de: A.dia(-5), ate: A.dia(-1) }); eq(naoFinPor(r)['aud1@x.com'], 2); eq(r.totalNaoFin, 2);
});
teste('filtro de processo: só os registros do processo filtrado', () => {
  const A = relCenario(); const r = rel(A, 'sl@x.com', { processo: 'Recebimento' }); const p = naoFinPor(r);
  eq([p['aud1@x.com'], p['aud2@x.com']], [1, 1]); eq(r.totalNaoFin, 2);
  const e = rel(A, 'sl@x.com', { processo: 'Expedição' }); eq([naoFinPor(e)['aud1@x.com'], naoFinPor(e)['aud2@x.com']], [1, 0]); eq(e.totalNaoFin, 1);
});
teste('perfil com escopo só de Recebimento: não conta (nem soma no total) registros de outros processos', () => {
  const A = relCenario(); A.as('owner@x.com');
  const pr = A.call('salvarPerfil', { nome: 'SoRecRel', desc: 't', perms: [], telas: ['auditores'], escopo: { modo: 'todos', processos: ['Recebimento'], turnos: [] } }, true); ok(pr.ok === true, 'perfil: ' + JSON.stringify(pr));
  novoUsuario(A, 'sorecrel@x.com', 'So Rec Rel', 'SoRecRel', 'H1');
  const r = rel(A, 'sorecrel@x.com'); const p = naoFinPor(r); eq([p['aud1@x.com'], p['aud2@x.com']], [1, 1]); eq(r.totalNaoFin, 2);
});
teste('isolamento entre Hubs: o H1 não conta registros do H2 (nem do mesmo e-mail) e o H2 vê só os seus', () => {
  const A = relCenario(); const h1 = rel(A, 'sl@x.com'), h2 = rel(A, 'sl2@x.com');
  eq(naoFinPor(h1)['aud1@x.com'], 2, 'o registro do aud1 no H2 vazou para o H1'); ok(!('aud3@x.com' in naoFinPor(h1)), 'aud3 é do H2'); eq(h1.totalNaoFin, 3);
  eq(naoFinPor(h2)['aud3@x.com'], 1); eq(h2.totalNaoFin, 1, JSON.stringify(naoFinPor(h2))); ok(JSON.stringify(h2).indexOf('aud2@x.com') < 0, 'o H2 não pode ver o aud2');
});
teste('inclui rascunho vencido que ainda está na aba de rascunhos (Dia do início, dentro do período)', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  const r = rel(A, 'sl@x.com'); eq(naoFinPor(r)['aud1@x.com'], 1); eq(r.totalNaoFin, 1);
  eq(rel(A, 'sl@x.com', { de: A.hojeStr, ate: A.hojeStr }).totalNaoFin, 0, 'o Dia do rascunho é ontem: fora do período');
});
teste('não conta rascunho de hoje com janela, nem rascunho de ontem de processo sem janela', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', null, 'hoje'); rascCria(A, 'aud1@x.com', 'Expedição', '01', ontem(A), 'sem janela'); cfg(A, 'JANELA_Recebimento', FIXA);
  const r = rel(A, 'sl@x.com'); eq(naoFinPor(r)['aud1@x.com'], 0); eq(r.totalNaoFin, 0);
});
teste('respeita o filtro de processo também para rascunhos vencidos ainda na aba', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Expedição', '01', ontem(A), 'x'); cfg(A, 'JANELA_Expedição', FIXA);
  eq(rel(A, 'sl@x.com', { processo: 'Recebimento' }).totalNaoFin, 0); eq(rel(A, 'sl@x.com', { processo: 'Expedição' }).totalNaoFin, 1);
});
teste('sem dupla contagem: o mesmo ID_Rascunho na aba nova e na aba de rascunhos conta uma vez', () => {
  const A = doisHubs(); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA); reg(A, { id: id, email: 'aud1@x.com', dia: A.dia(-1) });
  const r = rel(A, 'sl@x.com'); eq(naoFinPor(r)['aud1@x.com'], 1); eq(r.totalNaoFin, 1);
});
teste('depois do passo noturno o número não muda: o rascunho que virou registro continua contando uma vez', () => {
  const A = doisHubs(); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  const antes = rel(A, 'sl@x.com').totalNaoFin; noturno(A); const depois = rel(A, 'sl@x.com'); eq(antes, 1); eq(depois.totalNaoFin, 1); eq(naoFinPor(depois)['aud1@x.com'], 1);
});
teste('rascunho vencido do H2 só aparece para o H2', () => {
  const A = doisHubs(); rascCria(A, 'aud3@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  eq(rel(A, 'sl@x.com').totalNaoFin, 0); const h2 = rel(A, 'sl2@x.com'); eq(naoFinPor(h2)['aud3@x.com'], 1); eq(h2.totalNaoFin, 1);
});
// ======================================================================
console.log('N7: negativos (perfil sem a tela, chamada direta não grava)');
teste('perfil sem a tela de auditores não chama o relatório e nada é gravado na aba nova', () => {
  const A = doisHubs(); A.as('owner@x.com');
  ok(A.call('salvarPerfil', { nome: 'SoGeral', desc: 't', perms: [], telas: ['geral'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true).ok === true, 'perfil');
  novoUsuario(A, 'ger2@x.com', 'Ger Dois', 'SoGeral', 'H1'); exigeAba(A); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  A.as('ger2@x.com'); lanca(() => A.call('relatorio', 'auditores', A.F(), {}), /acesso/i); eq(nf(A), []); eq(linhasRasc(A).length, 1);
});
teste('o auditor comum (sem a tela) também é negado e não grava nada', () => {
  const A = doisHubs(); exigeAba(A); rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  A.as('aud1@x.com'); lanca(() => A.call('relatorio', 'auditores', A.F(), {}), /acesso/i); eq(nf(A), []);
});
teste('chamada direta de passoNoturno pelo navegador (usuário comum) é negada e não registra nem exclui', () => {
  const A = doisHubs(); exigeAba(A); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  A.as('aud1@x.com'); lanca(() => A.call('passoNoturno'), /Acesso negado/); eq(nf(A), []); eq(temRasc(A, id), true);
});
teste('leituras não gravam: getRascunho, getRascunhoLider e o relatório de auditores deixam a aba nova e os rascunhos como estavam', () => {
  const A = doisHubs(); exigeAba(A); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', FIXA);
  getRasc(A); A.as('aud1@x.com'); A.call('getRascunhoLider', 'Carlos Lider'); rel(A, 'sl@x.com');
  eq(nf(A), []); eq(temRasc(A, id), true); eq(linhasRasc(A).length, 1);
});
teste('quem não tem a permissão de auditar não consegue salvar rascunho (nada gravado na aba nova)', () => {
  const A = doisHubs(); A.as('owner@x.com');
  ok(A.call('salvarPerfil', { nome: 'SoGeral', desc: 't', perms: [], telas: ['geral'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true).ok === true, 'perfil');
  novoUsuario(A, 'ger2@x.com', 'Ger Dois', 'SoGeral', 'H1'); exigeAba(A); const id = rascCria(A, 'aud1@x.com', 'Recebimento', '36', ontem(A), 'x'); cfg(A, 'JANELA_Recebimento', ABERTA());
  A.as('ger2@x.com'); lanca(() => A.call('salvarRascunho', rascPayload()), /./); eq(nf(A), []); eq(temRasc(A, id), true);
});

resumo();
