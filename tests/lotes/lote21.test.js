/* Lote 21: quatro correções aprovadas pelo usuário.
   1. Rascunhos: chave validada no servidor (doca/cluster do Hub ou colaborador ativo), limite de rascunhos abertos por usuário
      e limpeza/exclusão em faixas contíguas (sem deleteRow em laço).
   2. Dispensas visíveis só para Site Leader e Admin: os demais perfis recebem 'fora' no lugar de 'dispensado' e a recusa de início em
      dispensa usa a mesma mensagem de uma data inicial inválida.
   3. E-mail: retomada dos pendentes sob trava (sem envio em dobro) e motivo de falha devolvido ao cliente só como 'erro'.
   4. prepararHist_: não renomeia mais cabeçalho preenchido; divergência recusa a gravação e vai ao log no máximo uma vez por hora. */
const { teste, eq, resumo } = require('./harness');
const { novo, cenario } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const naoVazia = (r) => r.some((x) => x !== '' && x !== undefined);
const add = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const segundaDe = (ymd) => add(ymd, -((new Date(ymd + 'T00:00:00Z').getUTCDay() + 6) % 7));
const REC = 'Recebimento', IND = 'Indução';
/** Mensagem do erro lançado por fn, ou null se não lançou. */
const erroDe = (fn) => { try { fn(); return null; } catch (e) { return String(e && e.message); } };
const logAtiv = (A, acao) => A.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === acao);

function doisHubs() {
  const A = novo();
  A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
  A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('ativarHubs');
  [['sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2'], ['aud3@x.com', 'Audi Tres', 'Auditor', 'H2'], ['an2@x.com', 'Anita Dois', 'Analista', 'H2']].forEach((u) => A.ctx.anexar_('Cad_Usuarios', [u[0], u[1], u[2], 'Sim', u[3]]));
  A.run('limparCache_()');
  return A;
}

// ============================================================
//  1. Rascunhos
// ============================================================
const rasc = (A, email, processo, chave) => { A.as(email); return A.call('salvarRascunho', { processo, chave, estado: { obs: 'x' } }); };
const linhasRasc = (A) => A.sheets.Auditorias_Rascunho.d.slice(1).filter(naoVazia);

console.log('1a: chave do rascunho validada no servidor');
teste('doca inexistente, cluster no lugar de doca e colaborador no lugar de doca são recusados sem gravar', () => {
  const A = novo();
  eq(erroDe(() => rasc(A, 'aud1@x.com', REC, '999')), 'Doca não cadastrada.');
  eq(erroDe(() => rasc(A, 'aud1@x.com', REC, 'A-10')), 'Doca não cadastrada.');
  eq(erroDe(() => rasc(A, 'aud1@x.com', REC, 'Ana Souza')), 'Doca não cadastrada.');
  eq(erroDe(() => rasc(A, 'aud1@x.com', 'Separação', '36')), 'Cluster não cadastrado.');
  eq(linhasRasc(A).length, 0, 'nada pode ser gravado');
});
teste('Indução: colaborador inexistente, inativo ou de cargo Líder é recusado; colaborador ativo passa', () => {
  const A = novo();
  eq(erroDe(() => rasc(A, 'aud1@x.com', IND, 'Fulano')), 'Colaborador não cadastrado ou inativo: Fulano.');
  eq(erroDe(() => rasc(A, 'aud1@x.com', IND, 'Fabio Saiu')), 'Colaborador não cadastrado ou inativo: Fabio Saiu.');
  eq(erroDe(() => rasc(A, 'aud1@x.com', IND, 'Carlos Lider')), 'Colaborador não cadastrado ou inativo: Carlos Lider.');
  eq(linhasRasc(A).length, 0);
  ok(!!rasc(A, 'aud1@x.com', IND, 'Bruno Lima'), 'colaborador ativo devia gravar');
});
teste('chave válida continua gravando (doca e cluster)', () => {
  const A = novo();
  ok(!!rasc(A, 'aud1@x.com', REC, '36')); ok(!!rasc(A, 'aud1@x.com', 'Separação', 'A-10'));
  eq(linhasRasc(A).length, 2);
});
teste('dois Hubs: doca e colaborador de outro Hub são recusados; os do próprio Hub passam', () => {
  const A = doisHubs();
  const noHub = (aba, l) => { const hc = A.run('HUB_ABAS')[aba]; while (l.length < hc - 1) l.push(''); l[hc - 1] = 'H2'; A.ctx.anexar_(aba, l); };
  noHub('Cad_Estrutura', ['Doca', 'H2-77', 'Azul/Triângulo', 'Hugo Dois', 'T1']); noHub('Cad_Pessoas', ['Hugo Dois', 'Colaborador', 'T1', 'Sim', '']); A.run('limparCache_()');
  eq(erroDe(() => rasc(A, 'aud1@x.com', REC, 'H2-77')), 'Doca não cadastrada.', 'aud1 (H1) não vê a doca do H2');
  eq(erroDe(() => rasc(A, 'aud3@x.com', REC, '36')), 'Doca não cadastrada.', 'aud3 (H2) não vê a doca do H1');
  eq(erroDe(() => rasc(A, 'aud1@x.com', IND, 'Hugo Dois')), 'Colaborador não cadastrado ou inativo: Hugo Dois.');
  eq(erroDe(() => rasc(A, 'aud3@x.com', IND, 'Ana Souza')), 'Colaborador não cadastrado ou inativo: Ana Souza.');
  ok(!!rasc(A, 'aud3@x.com', REC, 'H2-77')); ok(!!rasc(A, 'aud3@x.com', IND, 'Hugo Dois')); ok(!!rasc(A, 'aud1@x.com', REC, '36'));
  eq(linhasRasc(A).length, 3);
});

console.log('1b: limite de rascunhos abertos por usuário');
function muitasDocas(A, n) { for (let i = 1; i <= n; i++) A.ctx.anexar_('Cad_Estrutura', ['Doca', 'X' + String(i).padStart(2, '0'), 'Azul/Triângulo', 'Carlos Lider', 'T1']); A.run('limparCache_()'); }
teste('o 51º rascunho novo é recusado com mensagem amigável; atualizar um existente não conta; outro usuário não é afetado', () => {
  const A = novo(); muitasDocas(A, 55);
  const MAX = A.run('RASCUNHO_MAX_USUARIO'); eq(MAX, 50);
  for (let i = 1; i <= MAX; i++) rasc(A, 'aud1@x.com', REC, 'X' + String(i).padStart(2, '0'));
  eq(linhasRasc(A).length, 50);
  const msg = erroDe(() => rasc(A, 'aud1@x.com', REC, 'X51'));
  ok(msg && /50 rascunhos/.test(msg), 'mensagem: ' + msg); eq(linhasRasc(A).length, 50, 'o 51º não pode gravar');
  ok(!!rasc(A, 'aud1@x.com', REC, 'X07'), 'atualizar o existente passa'); eq(linhasRasc(A).length, 50);
  ok(!!rasc(A, 'aud2@x.com', REC, 'X51'), 'outro usuário tem a própria cota'); eq(linhasRasc(A).length, 51);
  A.as('aud1@x.com'); A.call('descartarRascunho', REC, 'X01');
  ok(!!rasc(A, 'aud1@x.com', REC, 'X51'), 'depois de descartar um, cabe outro'); eq(linhasRasc(A).length, 51);
});
teste('rascunho vencido (mais de 3 dias) não conta como aberto', () => {
  const A = novo(); muitasDocas(A, 52);
  for (let i = 1; i <= 50; i++) rasc(A, 'aud1@x.com', REC, 'X' + String(i).padStart(2, '0'));
  const velho = A.dia(-5) + ' 10:00:00'; for (let r = 2; r <= 4; r++) A.sheets.Auditorias_Rascunho.d[r - 1][1] = velho;
  A.run('limparCache_()');
  ok(!!rasc(A, 'aud1@x.com', REC, 'X51'), 'os 3 vencidos liberam 3 vagas');
});

console.log('1c: exclusão e limpeza noturna em faixas contíguas');
const FIXA = '08:00-18:00';
function cfgJanela(A, proc) { A.sheets.Configuracoes.d.push(['JANELA_' + proc, FIXA]); A.run('limparCache_()'); }
/** Linhas: V = vencido pela janela (Recebimento de ontem), K = fica (Indução de hoje). */
function montaRasc(A, padrao) {
  padrao.split('').forEach((c, i) => {
    const v = c === 'V', ts = (v ? A.dia(-1) : A.hojeStr) + ' 09:00:00';
    A.ctx.anexar_('Auditorias_Rascunho', ['RAS-' + c + i, ts, 'aud1@x.com', v ? REC : IND, v ? 'D' + i : 'Bruno Lima', '{}']);
  });
  A.run('limparCache_()');
}
/** Conta as chamadas de escrita de uma aba durante fn(). */
function contaEscritas(s, fn) {
  const c = { deleteRow: 0, deleteRows: 0, setValue: 0, setValues: 0 }, dr = s.deleteRow, drs = s.deleteRows, gr = s.getRange;
  s.deleteRow = (...a) => { c.deleteRow++; return dr(...a); }; s.deleteRows = (...a) => { c.deleteRows++; return drs(...a); };
  s.getRange = (...a) => { const R = gr(...a), sv = R.setValues, s1 = R.setValue; R.setValues = (...x) => { c.setValues++; return sv(...x); }; R.setValue = (...x) => { c.setValue++; return s1(...x); }; return R; };
  try { fn(); } finally { s.deleteRow = dr; s.deleteRows = drs; s.getRange = gr; }
  return c;
}
teste('passo noturno: várias linhas vencidas intercaladas saem em faixas contíguas e o resultado é o mesmo de antes', () => {
  const A = novo(); cfgJanela(A, REC);
  montaRasc(A, 'VVKVKKVVV'); // linhas 2-3, 5 e 8-10 vencidas (3 faixas)
  const s = A.sheets.Auditorias_Rascunho; let n;
  const c = contaEscritas(s, () => { A.as(''); n = A.run('encerrarRascunhosNoturno_()'); });
  eq(n, 6); eq(c.deleteRow, 0, 'sem deleteRow em laço'); eq(c.deleteRows, 3, 'uma chamada por faixa contígua');
  eq(linhasRasc(A).map((l) => String(l[0])), ['RAS-K2', 'RAS-K4', 'RAS-K5'], 'ficam as não vencidas, na ordem');
  const nf = A.sheets.Auditorias_Nao_Finalizadas.d.slice(1).filter(naoVazia);
  eq(nf.map((l) => String(l[0])).sort(), ['RAS-V0', 'RAS-V1', 'RAS-V3', 'RAS-V6', 'RAS-V7', 'RAS-V8']);
  eq(nf.every((l) => l[7] === 'Passo noturno'), true);
});
teste('passo noturno: o registro das não finalizadas lê a coluna A uma vez só e não repete ID já registrado', () => {
  const A = novo(); cfgJanela(A, REC); montaRasc(A, 'VVVKV');
  A.as(''); A.run('encerrarRascunhosNoturno_()');
  const nfs = A.sheets.Auditorias_Nao_Finalizadas; const gr = nfs.getRange; let leituras = 0;
  nfs.getRange = (r, c, nr, nc) => { if (r === 2 && c === 1 && nc === 1) leituras++; return gr(r, c, nr, nc); };
  montaRasc(A, 'VVVKV'); // mesmos IDs da primeira rodada: o ID repetido não duplica
  try { A.run('encerrarRascunhosNoturno_()'); } finally { nfs.getRange = gr; }
  eq(leituras, 1, 'leituras da coluna A');
  eq(nfs.d.slice(1).filter(naoVazia).length, 4, 'IDs repetidos não duplicam');
});
teste('exclusão de rascunhos (descartar com vencido) usa deleteRows e mantém o registro', () => {
  const A = novo(); cfgJanela(A, REC); montaRasc(A, 'VKV');
  A.as('aud1@x.com'); const s = A.sheets.Auditorias_Rascunho;
  const c = contaEscritas(s, () => A.call('descartarRascunho', REC, 'D0'));
  eq(c.deleteRow, 0); eq(c.deleteRows, 1); eq(linhasRasc(A).map((l) => String(l[0])), ['RAS-K1', 'RAS-V2']);
  eq(A.sheets.Auditorias_Nao_Finalizadas.d.slice(1).filter(naoVazia).map((l) => [String(l[0]), l[7]]), [['RAS-V0', 'Ao descartar']]);
});

// ============================================================
//  2. Dispensas visíveis só para Site Leader e Admin
// ============================================================
const META = (A, o) => Object.assign({ tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 1, processos: [], ini: A.dia(-10), fim: '', freq: 'Diario', modo: 'Livre', dias: [1, 2, 3, 4, 5, 6, 7], desc: '' }, o || {});
const salvaMeta = (A, o, quem) => { A.as(quem || 'ana@x.com'); return A.call('salvarMeta', META(A, o)); };
function criaMeta(A, o, quem) {
  const r = salvaMeta(A, o, quem); eq(r.ok, true, 'salvarMeta recusou: ' + JSON.stringify(r));
  const l = A.sheets.Metas.d.filter(naoVazia); return String(l[l.length - 1][0]);
}
const dispensa = (A, o, quem) => { A.as(quem || 'sl@x.com'); const r = A.call('salvarAjusteMeta', Object.assign({ tipo: 'Dispensa', idMeta: '*', email: 'aud1@x.com', de: A.dia(0), ate: A.dia(0), motivo: 'Feriado' }, o || {})); eq(r.ok, true, JSON.stringify(r)); };
const alvoRel = (A, quem, id, email) => {
  A.as(quem); const m = A.call('relatorio', 'auditores', A.F(), {}).metas.find((x) => x.id === id); ok(!!m, 'meta ausente para ' + quem);
  return m.alvos.find((x) => x.email === (email || 'aud1@x.com'));
};

console.log('2: dispensa só aparece para Site Leader e Admin');
teste('Diária: Analista (metas + tela auditores) vê "fora"; Site Leader e Admin continuam vendo "dispensado"', () => {
  const A = novo(); const id = criaMeta(A); dispensa(A, { de: A.dia(-3), ate: A.dia(0) });
  const sl = alvoRel(A, 'sl@x.com', id), ad = alvoRel(A, 'owner@x.com', id), an = alvoRel(A, 'ana@x.com', id);
  eq([sl.hoje, sl.status, ad.hoje, ad.status], ['dispensado', 'dispensado', 'dispensado', 'dispensado']);
  eq([an.hoje, an.status], ['fora', 'fora']);
  eq([an.qtdHoje, an.positivos, an.exigidos], [1, sl.positivos, sl.exigidos], 'qtd da meta e os mesmos totais (dia dispensado já ficava fora da conta)');
  ok(JSON.stringify(an).indexOf('dispens') < 0, 'nada do alvo do Analista cita dispensa: ' + JSON.stringify(an));
});
teste('Semanal: semana inteira dispensada mostra qtdHoje da meta (e não 0) para o Analista; o Site Leader vê "dispensado"', () => {
  const A = novo(); const id = criaMeta(A, { freq: 'Semanal', qtd: 3, ini: A.dia(-70) }); const seg = segundaDe(A.hojeStr);
  dispensa(A, { de: seg, ate: add(seg, 6) });
  const sl = alvoRel(A, 'sl@x.com', id), an = alvoRel(A, 'ana@x.com', id);
  eq([sl.hoje, sl.qtdHoje], ['dispensado', 0]); eq([an.hoje, an.status, an.qtdHoje], ['fora', 'fora', 3]);
});
teste('minhasMetas: o auditor dispensado vê "fora" (hoje e ult7); o Site Leader dispensado continua vendo "dispensado"', () => {
  const A = novo(); const id = criaMeta(A); dispensa(A, { de: A.dia(-2), ate: A.dia(0) });
  A.as('aud1@x.com'); const m = A.call('minhasMetas').find((x) => x.id === id);
  eq(m.hoje.status, 'fora'); ok(JSON.stringify(m).indexOf('dispens') < 0, JSON.stringify(m));
  eq(m.ult7.slice(-3).map((u) => u.status), ['fora', 'fora', 'fora']);
  const A2 = novo(); const id2 = criaMeta(A2, { alvo: 'sl@x.com' }); dispensa(A2, { email: 'sl@x.com', de: A2.dia(-2), ate: A2.dia(0) });
  A2.as('sl@x.com'); eq(A2.call('minhasMetas').find((x) => x.id === id2).hoje.status, 'dispensado');
});
teste('salvarMeta com início dentro da dispensa: Analista recebe a mesma mensagem de data inicial inválida; Site Leader e Admin recebem a explicação', () => {
  const A = novo(); dispensa(A, { de: A.dia(-12), ate: A.dia(-8) });
  const comum = salvaMeta(A, { ini: '' }, 'ana@x.com');
  eq(comum.erros.ini, 'Informe a data inicial.');
  const an = salvaMeta(A, { ini: A.dia(-10) }, 'ana@x.com'); eq(an.ok, false); eq(an.erros, comum.erros, 'indistinguível de uma data inicial inválida');
  const sl = salvaMeta(A, { ini: A.dia(-10) }, 'sl@x.com'); eq(sl.ok, false); ok(/dispensado/.test(sl.erros.ini), JSON.stringify(sl));
  const ad = salvaMeta(A, { ini: A.dia(-10) }, 'owner@x.com'); eq(ad.ok, false); ok(/dispensado/.test(ad.erros.ini), JSON.stringify(ad));
});
teste('dois Hubs: cada Hub mascara para o seu Analista e mostra para o seu Site Leader; um Hub não vê a meta do outro', () => {
  const A = doisHubs();
  A.as('sl2@x.com'); const r = A.call('salvarMeta', META(A, { alvo: 'aud3@x.com' })); eq(r.ok, true, JSON.stringify(r));
  const id = String(A.sheets.Metas.d.filter(naoVazia).pop()[0]);
  dispensa(A, { email: 'aud3@x.com', de: A.dia(-2), ate: A.dia(0) }, 'sl2@x.com');
  eq(alvoRel(A, 'sl2@x.com', id, 'aud3@x.com').hoje, 'dispensado');
  const an2 = alvoRel(A, 'an2@x.com', id, 'aud3@x.com'); eq([an2.hoje, an2.status], ['fora', 'fora']);
  A.as('ana@x.com'); eq(A.call('relatorio', 'auditores', A.F(), {}).metas.some((m) => m.id === id), false, 'o Hub 1 não vê a meta do Hub 2');
  A.as('sl@x.com'); eq(A.call('relatorio', 'auditores', A.F(), {}).metas.some((m) => m.id === id), false);
});

// ============================================================
//  3. E-mail
// ============================================================
const semEnvio = (A) => { A.sheets.Cad_Relatorio_Email.d.forEach((l, i) => { if (i) l[4] = ''; }); A.run('limparCache_()'); };
const comoGatilho = (A) => { A.as(''); A.efetivo = 'owner@x.com'; };
const pendentes = (A) => (A.props || {}).REL_PENDENTES ? JSON.parse(A.props.REL_PENDENTES) : null;
function baseEmail() {
  const A = cenario(); A.as('owner@x.com');
  ['sl@x.com', 'ana@x.com'].forEach((e) => A.call('salvarEmailRel', { email: e, freq: 'Diario', idioma: 'pt', ativo: true }));
  semEnvio(A);
  A.props = A.props || {}; A.props.REL_PENDENTES = JSON.stringify({ dia: A.hojeStr, emails: ['sl@x.com', 'ana@x.com'], retomadas: 1 });
  A.emails.length = 0;
  return A;
}

console.log('3a: retomada dos pendentes sob trava');
teste('duas retomadas concorrentes (a segunda dispara no meio do envio da primeira) não enviam o mesmo e-mail duas vezes', () => {
  const A = baseEmail(); comoGatilho(A);
  const envio = A.ctx.MailApp.sendEmail; let reentrou = false, interna;
  A.ctx.MailApp.sendEmail = (m) => { envio(m); if (!reentrou) { reentrou = true; interna = A.call('retomarRelatoriosAgendados'); } };
  try { A.call('retomarRelatoriosAgendados'); } finally { A.ctx.MailApp.sendEmail = envio; }
  eq(A.emails.map((m) => m.to).sort(), ['ana@x.com', 'sl@x.com'], 'cada destinatário recebe uma vez só');
  eq(interna.pendentes, 0, 'a segunda execução não encontra pendentes');
  eq(pendentes(A), null);
});
teste('retomada que falha antes de enviar devolve os pendentes (a reserva é desfeita)', () => {
  const A = baseEmail(); comoGatilho(A); A.ctx.enviarLote_ = () => { throw new Error('quebrou a retomada'); };
  ok(/quebrou a retomada/.test(erroDe(() => A.call('retomarRelatoriosAgendados'))));
  eq(pendentes(A), { dia: A.hojeStr, emails: ['sl@x.com', 'ana@x.com'], retomadas: 1 });
});
teste('retomada normal continua enviando e limpando os pendentes', () => {
  const A = baseEmail(); comoGatilho(A);
  const r = A.call('retomarRelatoriosAgendados');
  eq(r.enviados, 2); eq(A.emails.map((m) => m.to).sort(), ['ana@x.com', 'sl@x.com']); eq(pendentes(A), null);
});

console.log('3b: motivo de falha devolvido ao cliente');
teste('falha de envio volta só como "erro" na resposta e o detalhe fica no log', () => {
  const A = cenario(); A.as('owner@x.com'); A.call('salvarEmailRel', { email: 'ana@x.com', freq: 'Diario', idioma: 'pt', ativo: true }); semEnvio(A);
  A.mailFalhaPara = 'ana@x.com';
  const r = A.call('enviarRelatorioAgora', 'ana@x.com'); A.mailFalhaPara = '';
  eq(r.falhas, [{ email: 'ana@x.com', motivo: 'erro' }]);
  const l = A.call('lerDireto_', 'Log_Permissoes').filter((x) => x.Acao === 'Relatório por e-mail não enviado' && x.Alvo === 'ana@x.com');
  eq(l.length, 1); ok(/Endereço recusado/.test(l[0].Detalhe), l[0].Detalhe);
});
teste('exceção dentro do lote também volta só como "erro" (o detalhe vai para a contagem de falhas)', () => {
  const A = cenario(); A.as('owner@x.com'); A.call('salvarEmailRel', { email: 'ana@x.com', freq: 'Diario', idioma: 'pt', ativo: true }); semEnvio(A);
  A.ctx.enviarUmRel_ = () => { throw new Error('estourou com segredo interno'); };
  const f0 = Number((A.props || {}).LOG_FALHAS || 0);
  const r = A.call('enviarRelatorioAgora', 'ana@x.com');
  eq(r.falhas, [{ email: 'ana@x.com', motivo: 'erro' }]); ok(Number((A.props || {}).LOG_FALHAS || 0) > f0, 'falha contada');
});

// ============================================================
//  4. prepararHist_
// ============================================================
const MSG_HIST = 'A estrutura da aba Auditorias_Historico está diferente do esperado. Peça ao administrador para rodar o diagnóstico.';
const COLS_HIST = (A) => A.J(A.run('ABAS')).Auditorias_Historico;
const grava = (A) => A.audit('aud1@x.com', REC, { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } });
const nHist = (A) => A.hist().d.slice(1).filter(naoVazia).length;

console.log('4: prepararHist_ não renomeia cabeçalho preenchido');
teste('cabeçalho certo grava (com e sem cache)', () => {
  const A = novo(); A.cache.clear();
  eq(grava(A).ok, true); eq(grava(A).ok, true); eq(nHist(A), 2); eq(A.hist().d[0].slice(0, 17), COLS_HIST(A));
});
teste('cabeçalho com colunas trocadas recusa a gravação, não grava nada, não renomeia e registra no log uma vez por hora', () => {
  const A = novo(); A.cache.clear(); const cab = A.hist().d[0]; const t = cab[2]; cab[2] = cab[3]; cab[3] = t;
  const antes = cab.slice(), nColab = A.sheets.Auditorias_Colaboradores.d.length;
  eq(erroDe(() => grava(A)), MSG_HIST);
  eq(nHist(A), 0); eq(A.sheets.Auditorias_Colaboradores.d.length, nColab, 'nem a lista de colaboradores'); eq(A.hist().d[0], antes, 'cabeçalho intacto');
  const l = logAtiv(A, 'Estrutura da aba divergente'); eq(l.length, 1);
  ok(/Auditorias_Historico/.test(l[0].Alvo + l[0].Detalhe) && /coluna 3/.test(l[0].Detalhe) && /esperado "Processo"/.test(l[0].Detalhe) && /achado "Doca_Cluster"/.test(l[0].Detalhe), l[0].Detalhe);
  eq(erroDe(() => grava(A)), MSG_HIST); eq(logAtiv(A, 'Estrutura da aba divergente').length, 1, 'no máximo uma vez por hora');
});
teste('cabeçalho com células vazias é completado e a auditoria grava', () => {
  const A = novo(); A.cache.clear(); const cab = A.hist().d[0]; cab[3] = ''; cab[16] = '';
  eq(grava(A).ok, true); eq(A.hist().d[0].slice(0, 17), COLS_HIST(A)); eq(nHist(A), 1);
});
teste('cabeçalho vazio com outra coluna divergente: não completa nada e recusa', () => {
  const A = novo(); A.cache.clear(); const cab = A.hist().d[0]; cab[3] = ''; cab[5] = 'Outro_Nome'; const antes = cab.slice();
  eq(erroDe(() => grava(A)), MSG_HIST); eq(A.hist().d[0], antes);
});
teste('migrarV6 (outro chamador) também recusa cabeçalho divergente em vez de renomear', () => {
  const A = novo(); A.cache.clear(); A.hist().d[0][4] = 'Pessoa'; A.as('owner@x.com');
  eq(erroDe(() => A.call('migrarV6')), MSG_HIST); eq(A.hist().d[0][4], 'Pessoa');
});

resumo();
