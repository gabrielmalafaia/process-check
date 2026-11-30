/* Lote 12 (v11, bloco D / R3): cronologia das respostas.
   O navegador manda o horário de cada resposta (t) e o relógio dele no envio; o servidor corrige o desvio, valida a janela
   da sessão (início do rascunho ou 12 h antes do fechamento, com 2 min de tolerância) e grava t no JSON de detalhes.
   Só quem tem a permissão ver_cronologia recebe os horários e a duração. Auditoria antiga mostra "sem registro".
   Fase RED: estes testes descrevem o comportamento novo e devem falhar até a implementação. */
const { teste, eq, lanca, resumo } = require('./harness');
const { novo, cenario } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const existe = (A, nome) => ok(typeof A.ctx[nome] === 'function', 'função ' + nome + ' inexistente');

// ---------- constantes de tempo ----------
const MIN = 60000, HORA = 3600000, TOL = 2 * MIN, LIMITE_JSON = 50000;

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
  return A;
}
/** Texto no formato da planilha (yyyy-MM-dd HH:mm:ss, fuso do script = UTC nos testes) para um instante em ms. */
const fmt = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
/** Instante em ms de um texto yyyy-MM-dd HH:mm:ss (UTC). */
const ms = (s) => Date.parse(String(s).replace(' ', 'T') + 'Z');
const FORMATO = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
/** Isto é o que o navegador manda: respostas com t por posição do item e o relógio do navegador (padrão = agora). */
function auditar(A, o) {
  o = o || {};
  const proc = o.proc || 'Recebimento', T = Date.now(), ant = A.email; A.as(o.email || 'aud1@x.com');
  try {
    const tempos = o.tempos || {};
    const payload = Object.assign({
      processo: proc, doca: '36', colaboradores: ['Ana Souza'], observacoes: '',
      respostas: A.perg(proc).map((x, i) => {
        const it = { k: x._row, ok: o.ok ? o.ok(i) : true };
        if (i in tempos) it.t = typeof tempos[i] === 'function' ? tempos[i](T) : tempos[i];
        return it;
      }),
    }, o.relogio === undefined ? { relogio: T } : (o.relogio === null ? {} : { relogio: typeof o.relogio === 'function' ? o.relogio(T) : o.relogio }), o.extra || {});
    return { r: A.call('salvarAuditoria', payload), T: T };
  } finally { A.as(ant); }
}
/** Atalho: grava e confere que gravou. Devolve { id, T, det } com o JSON de detalhes já lido da planilha. */
function gravar(A, o) {
  const x = auditar(A, o);
  ok(x.r.ok === true, 'a auditoria deveria gravar: ' + JSON.stringify(x.r));
  return { id: x.r.id, T: x.T, det: detDe(A, x.r.id), r: x.r };
}
const linhaHist = (A, id) => A.hist().d.slice(1).find((l) => String(l[0]) === id);
const detDe = (A, id) => JSON.parse(linhaHist(A, id)[11]);
const comT = (det) => det.filter((d) => 't' in d);
const logDe = (A, acao) => (A.sheets.Log_Atividade ? A.sheets.Log_Atividade.d.slice(1).filter((l) => String(l[5]) === acao) : []);
/** Rascunho do auditor para a doca 36 com o início em `inicioMs` (grava pelo servidor e ajusta a coluna 2 da aba). */
function rascunho(A, inicioMs, email, proc, chave) {
  const ant = A.email; A.as(email || 'aud1@x.com');
  try {
    A.call('salvarRascunho', { processo: proc || 'Recebimento', chave: chave || '36', estado: { colaboradores: [], lider: '', turno: '', obs: '', resp: {} } });
    const s = A.sheets.Auditorias_Rascunho, linha = s.d.slice(1).findIndex((l) => String(l[2]) === (email || 'aud1@x.com') && String(l[3]) === (proc || 'Recebimento')) + 1;
    ok(linha > 0, 'rascunho não foi gravado');
    s.d[linha][1] = fmt(inicioMs); A.run('limparCache_()');
  } finally { A.as(ant); }
}
/** Detalhe da auditoria como `email` (lança erro se o perfil for negado). */
const detalhe = (A, email, id) => { A.as(email); return A.call('relatorio', 'itensAuditoria', A.F(), { id: id }); };
/** Acrescenta texto à descrição do primeiro item do processo, até o JSON de detalhes (todos conformes, sem t) ter `alvo` caracteres. */
function encherJson(A, proc, alvo) {
  const perg = A.perg(proc), tam = () => JSON.stringify(A.perg(proc).map((x) => ({ k: x._row, id: x.ID_Subprocesso, desc: x.Descricao_Item, critico: x.Requisito_Critico === 'Sim', ok: true }))).length;
  const falta = alvo - tam(); ok(falta > 0, 'o alvo já está abaixo do tamanho atual');
  const s = A.sheets.Cad_Processos_Perguntas; let feito = false;
  s.d.forEach((l, i) => { if (!feito && i > 0 && l[0] === proc && l[2] === perg[0].Descricao_Item) { l[2] = l[2] + 'x'.repeat(falta); feito = true; } });
  A.run('limparCache_()'); eq(tam(), alvo, 'tamanho base do JSON');
}

// ======================================================================
console.log('D1: função pura validarCronologia_(tempos, relogio, inicioMs, fimMs)');
const F = 1700000000000, I = F - HORA;
const vc = (A, tempos, relogio, ini, fim) => { existe(A, 'validarCronologia_'); return A.ctx.validarCronologia_(tempos, relogio, ini === undefined ? I : ini, fim === undefined ? F : fim); };
teste('horário dentro da sessão e com o relógio certo é mantido como veio', () => {
  const A = base(); eq(vc(A, { 5: F - 30 * MIN, 6: F - 10 * MIN }, F), { 5: F - 30 * MIN, 6: F - 10 * MIN });
});
teste('tolerância de 2 min antes do início: exatamente 2 min vale, 1 ms a mais é descartado', () => {
  const A = base(); eq(vc(A, { 1: I - TOL }, F), { 1: I - TOL }); eq(vc(A, { 1: I - TOL - 1 }, F), {});
});
teste('tolerância de 2 min depois do fechamento: exatamente 2 min vale (gravado como o fechamento), 1 ms a mais é descartado', () => {
  const A = base(); eq(vc(A, { 1: F + TOL }, F), { 1: F }); eq(vc(A, { 1: F + TOL + 1 }, F), {});
});
teste('horário entre o fechamento e a tolerância nunca fica no futuro: vira o instante do fechamento', () => {
  const A = base(); eq(vc(A, { 1: F + 1, 2: F + 90 * 1000, 3: F }, F), { 1: F, 2: F, 3: F });
});
teste('horário muito no futuro (10 min, 1 dia) é descartado só nele; os outros ficam', () => {
  const A = base(); eq(vc(A, { 1: F + 10 * MIN, 2: F + 24 * HORA, 3: F - MIN }, F), { 3: F - MIN });
});
teste('horário antes do início (sessão de 1 h, horário de 3 h atrás) é descartado', () => {
  const A = base(); eq(vc(A, { 1: F - 3 * HORA, 2: F - 30 * MIN }, F), { 2: F - 30 * MIN });
});
teste('relógio do navegador atrasado (desvio positivo): o horário é corrigido para o relógio do servidor', () => {
  const A = base(); const relogio = F - 3 * HORA; // o navegador achava que eram 3 h antes
  eq(vc(A, { 1: relogio - 60 * 1000, 2: relogio - 20 * MIN }, relogio), { 1: F - 60 * 1000, 2: F - 20 * MIN });
});
teste('relógio do navegador adiantado (desvio negativo): o horário é corrigido para trás', () => {
  const A = base(); const relogio = F + 5 * HORA;
  eq(vc(A, { 1: relogio - 60 * 1000, 2: relogio - 20 * MIN }, relogio), { 1: F - 60 * 1000, 2: F - 20 * MIN });
});
teste('a tolerância vale sobre o horário já corrigido (desvio de 1 s: borda inferior e 1 ms antes dela)', () => {
  const A = base(); const relogio = F + 1000;
  eq(vc(A, { 1: I - TOL + 1000 }, relogio), { 1: I - TOL }); eq(vc(A, { 1: I - TOL + 999 }, relogio), {});
});
teste('sem relógio válido (ausente, null, texto, NaN, Infinity) o desvio é 0', () => {
  const A = base();
  [undefined, null, 'abc', NaN, Infinity, -Infinity, {}].forEach((rel) => eq(vc(A, { 1: F - 1000 }, rel), { 1: F - 1000 }, 'relógio ' + String(rel)));
});
teste('valor que não é número finito (texto, texto numérico, null, NaN, Infinity, objeto, lista, booleano) é descartado', () => {
  const A = base();
  eq(vc(A, { 1: 'abc', 2: String(F - 1000), 3: null, 4: NaN, 5: Infinity, 6: -Infinity, 7: {}, 8: [F - 1000], 9: true, 10: undefined }, F), {});
});
teste('descartar um valor ruim não atrapalha os bons do mesmo objeto', () => {
  const A = base(); eq(vc(A, { 1: 'x', 2: F - 5 * MIN, 3: NaN, 4: F - 2 * MIN }, F), { 2: F - 5 * MIN, 4: F - 2 * MIN });
});
teste('entrada que não é objeto (null, undefined, texto, número, booleano) devolve objeto vazio, sem erro', () => {
  const A = base(); [null, undefined, 'abc', 42, true, []].forEach((x) => eq(vc(A, x, F), {}, 'entrada ' + JSON.stringify(x)));
});
teste('tempos vazio devolve objeto vazio', () => { const A = base(); eq(vc(A, {}, F), {}); });
teste('o resultado traz milissegundos inteiros mesmo com horário fracionário ou desvio fracionário', () => {
  const A = base(); const r = vc(A, { 1: F - 1000.7, 2: F - 2000.2 }, F + 0.5);
  Object.keys(r).forEach((k) => ok(Number.isInteger(r[k]), 'não inteiro: ' + r[k])); eq(Object.keys(r).length, 2);
  ok(Math.abs(r[1] - (F - 1000)) <= 2 && Math.abs(r[2] - (F - 2000)) <= 3, JSON.stringify(r));
});
teste('não altera o objeto recebido (imutabilidade) e as chaves continuam as linhas dos itens', () => {
  const A = base(); const entrada = Object.freeze({ 12: F - MIN, 13: 'x' }); const r = vc(A, entrada, F - 1000);
  eq(Object.keys(r), ['12']); eq(JSON.stringify(entrada), JSON.stringify({ 12: F - MIN, 13: 'x' }));
});
teste('10 mil horários: resolve em tempo razoável e mantém só os válidos', () => {
  const A = base(); const t = {}; for (let i = 0; i < 10000; i++) t[i] = i % 2 ? F - 1000 : 'ruim';
  const t0 = Date.now(); const r = vc(A, t, F); ok(Date.now() - t0 < 2000, 'lento: ' + (Date.now() - t0) + ' ms'); eq(Object.keys(r).length, 5000);
});

// ======================================================================
console.log('D2: salvarAuditoria grava o horário de cada resposta');
teste('com horários válidos, cada item ganha t no formato yyyy-MM-dd HH:mm:ss em UTC e os sem horário ficam sem a chave t', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T - 30 * MIN, 1: (T) => T - 20 * MIN, 4: (T) => T - 5 * MIN } });
  eq(x.det.length, 10); eq(comT(x.det).length, 3);
  [0, 1, 4].forEach((i) => ok(FORMATO.test(x.det[i].t), 'formato: ' + x.det[i].t));
  [2, 3, 5, 6, 7, 8, 9].forEach((i) => ok(!('t' in x.det[i]), 'item ' + i + ' não deveria ter t'));
  ok(Math.abs(ms(x.det[0].t) - (x.T - 30 * MIN)) <= 2000, 'item 0: ' + x.det[0].t); ok(Math.abs(ms(x.det[4].t) - (x.T - 5 * MIN)) <= 2000, 'item 4: ' + x.det[4].t);
});
teste('os campos de sempre continuam no JSON (k, id, desc, critico, ok) e o t vem como texto, não número', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T - MIN } });
  ['k', 'id', 'desc', 'critico', 'ok'].forEach((c) => ok(c in x.det[0], 'faltou ' + c)); eq(typeof x.det[0].t, 'string'); ok(!('imed' in x.det[0]));
});
teste('nota, status, itens não conformes, crítico e nota dos importantes não mudam por causa dos horários', () => {
  const A = base(); const ok1 = (i) => i !== 0 && i !== 3;
  const a = gravar(A, { ok: ok1 }), b = gravar(A, { ok: ok1, tempos: { 0: (T) => T - 9 * MIN, 1: (T) => T - 8 * MIN, 2: (T) => T - 7 * MIN } });
  const la = linhaHist(A, a.id), lb = linhaHist(A, b.id);
  [8, 9, 13, 14, 16].forEach((c) => eq(lb[c], la[c], 'coluna ' + (c + 1))); eq(b.r.pct, a.r.pct); eq(b.r.status, a.r.status); eq(Object.keys(b.r).sort(), ['id', 'ok', 'pct', 'status']);
});
teste('sem rascunho a sessão começa 12 h antes do fechamento: 11 h atrás vale, 13 h atrás é descartado', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T - 11 * HORA, 1: (T) => T - 13 * HORA, 2: (T) => T - MIN } });
  eq(comT(x.det).map((d) => d.k), [x.det[0].k, x.det[2].k]); ok(!('t' in x.det[1]));
});
teste('limite de 12 h com a tolerância: 12 h + 1 min vale, 12 h + 3 min é descartado', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T - 12 * HORA - MIN, 1: (T) => T - 12 * HORA - 3 * MIN } });
  ok('t' in x.det[0], 'dentro da tolerância deveria valer'); ok(!('t' in x.det[1]), 'fora da tolerância deveria cair');
});
teste('com rascunho iniciado há 2 h, vale a partir do início do rascunho: 1 h atrás vale, 3 h atrás é descartado (mesmo dentro de 12 h)', () => {
  const A = base(); rascunho(A, Date.now() - 2 * HORA);
  const x = gravar(A, { tempos: { 0: (T) => T - HORA, 1: (T) => T - 3 * HORA } });
  ok('t' in x.det[0], 'o de 1 h deveria valer'); ok(!('t' in x.det[1]), 'o de 3 h é anterior ao rascunho');
});
teste('com rascunho, a tolerância de 2 min vale sobre o início dele: 1 min antes vale, 5 min antes cai', () => {
  const A = base(); rascunho(A, Date.now() - 2 * HORA);
  const x = gravar(A, { tempos: { 0: (T) => T - 2 * HORA - MIN, 1: (T) => T - 2 * HORA - 5 * MIN } });
  ok('t' in x.det[0]); ok(!('t' in x.det[1]));
});
teste('rascunho de outro auditor não define a sessão: o horário de 5 h atrás vale pela regra das 12 h', () => {
  const A = base(); rascunho(A, Date.now() - HORA, 'aud2@x.com');
  const x = gravar(A, { tempos: { 0: (T) => T - 5 * HORA } });
  ok('t' in x.det[0], 'usou o rascunho do outro auditor');
});
teste('rascunho de outro processo ou de outra doca não define a sessão', () => {
  const A = base(); rascunho(A, Date.now() - HORA, 'aud1@x.com', 'Expedição', '01'); rascunho(A, Date.now() - HORA, 'aud1@x.com', 'Recebimento', '01');
  const x = gravar(A, { tempos: { 0: (T) => T - 5 * HORA } });
  ok('t' in x.det[0], 'usou rascunho de outra chave');
});
teste('rascunho vencido (mais de 3 dias) não vale: cai na regra das 12 h', () => {
  const A = base(); rascunho(A, Date.now() - 4 * 24 * HORA);
  const x = gravar(A, { tempos: { 0: (T) => T - 5 * HORA, 1: (T) => T - 13 * HORA } });
  ok('t' in x.det[0]); ok(!('t' in x.det[1]));
});
teste('relógio do navegador 3 h atrasado: o horário é corrigido para o do servidor antes de gravar', () => {
  const A = base(); const x = gravar(A, { relogio: (T) => T - 3 * HORA, tempos: { 0: (T) => T - 3 * HORA - 10 * MIN } });
  ok('t' in x.det[0], 'deveria ter sido corrigido e gravado'); ok(Math.abs(ms(x.det[0].t) - (x.T - 10 * MIN)) <= 2000, x.det[0].t);
});
teste('relógio do navegador 5 h adiantado: o horário é corrigido para trás', () => {
  const A = base(); const x = gravar(A, { relogio: (T) => T + 5 * HORA, tempos: { 0: (T) => T + 5 * HORA - 10 * MIN } });
  ok('t' in x.det[0]); ok(Math.abs(ms(x.det[0].t) - (x.T - 10 * MIN)) <= 2000, x.det[0].t);
});
teste('sem relogio no payload (cliente antigo), vale o horário como veio', () => {
  const A = base(); const x = gravar(A, { relogio: null, tempos: { 0: (T) => T - 10 * MIN } });
  ok(Math.abs(ms(x.det[0].t) - (x.T - 10 * MIN)) <= 2000, JSON.stringify(x.det[0]));
});
teste('horário no futuro dentro da tolerância é gravado como o fechamento, nunca depois dele; além da tolerância é descartado', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T + MIN, 1: (T) => T + 10 * MIN } });
  ok('t' in x.det[0], 'dentro da tolerância deveria valer'); ok(ms(x.det[0].t) <= Date.now() + 1000, 'gravou horário futuro: ' + x.det[0].t); ok(!('t' in x.det[1]), 'futuro além da tolerância');
});
teste('todos os horários inválidos: a auditoria grava normalmente, sem nenhum t', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T - 30 * HORA, 1: (T) => T + 5 * HORA, 2: 'ontem', 3: null } });
  eq(comT(x.det).length, 0); eq(x.det.length, 10);
});
teste('item sem t e payload sem nenhum horário: grava como sempre, sem a chave t', () => {
  const A = base(); const x = gravar(A, {}); eq(comT(x.det).length, 0);
});
teste('Hub e rascunho: a gravação com horários apaga o rascunho como antes', () => {
  const A = base(); rascunho(A, Date.now() - HORA); gravar(A, { tempos: { 0: (T) => T - MIN } });
  eq(A.sheets.Auditorias_Rascunho.d.slice(1).filter((l) => l.some((c) => c !== '' && c !== undefined)).length, 0);
});

// ======================================================================
console.log('D3: chamada direta com valores forjados (o servidor não confia no navegador)');
const forjado = (valor) => { const A = base(); const x = gravar(A, { tempos: { 0: valor, 1: (T) => T - MIN } }); return { A, x }; };
teste('t como texto numérico, texto livre ou data em texto é descartado; a auditoria grava e o item vizinho fica', () => {
  [String(Date.now() - 1000), 'ontem', '2026-11-27 10:00:00', '<script>alert(1)</script>', "'; DROP TABLE x;--"].forEach((v) => {
    const { x } = forjado(v); ok(!('t' in x.det[0]), 'aceitou ' + v); ok('t' in x.det[1], 'perdeu o item bom');
  });
});
teste('t como objeto, lista, booleano ou null é descartado', () => {
  [{ $gt: 0 }, [Date.now()], true, false, null, { valueOf: 1 }].forEach((v) => { const { x } = forjado(v); ok(!('t' in x.det[0]), 'aceitou ' + JSON.stringify(v)); });
});
teste('t numérico absurdo (0, negativo, Infinity, NaN, 1e308, MAX_SAFE_INTEGER) é descartado', () => {
  [0, -1, -Date.now(), Infinity, -Infinity, NaN, 1e308, Number.MAX_SAFE_INTEGER, Date.now() * 1000].forEach((v) => { const { x } = forjado(v); ok(!('t' in x.det[0]), 'aceitou ' + v); });
});
teste('relogio forjado (texto, objeto, NaN, Infinity) é ignorado como relogio ausente: a auditoria grava e vale o horário como veio', () => {
  ['abc', { a: 1 }, NaN, Infinity, [1], null, true].forEach((rel) => {
    const A = base(); const x = gravar(A, { relogio: () => rel, tempos: { 0: (T) => T - 10 * MIN } });
    ok(Math.abs(ms(x.det[0].t) - (x.T - 10 * MIN)) <= 2000, 'relogio ' + JSON.stringify(rel) + ': ' + JSON.stringify(x.det[0]));
  });
});
teste('relogio forjado muito longe do servidor (um ano) não deixa passar horário fora da sessão', () => {
  // desvio de um ano: o horário corrigido continua precisando cair na janela da sessão; quem diz a hora certa é o servidor
  const A = base(); const x = gravar(A, { relogio: (T) => T - 365 * 24 * HORA, tempos: { 0: (T) => T - 365 * 24 * HORA - 30 * MIN, 1: (T) => T - 365 * 24 * HORA + 10 * HORA } });
  ok('t' in x.det[0] && ms(x.det[0].t) <= Date.now() + 1000 && ms(x.det[0].t) >= x.T - 12 * HORA - TOL - 2000, JSON.stringify(x.det[0]));
  ok(!('t' in x.det[1]), 'horário que cai depois do fechamento além da tolerância');
});
teste('t em item que não existe no processo, ou com k repetido ou estranho, não derruba a auditoria nem aparece no JSON', () => {
  const A = base(); const T = Date.now(); A.as('aud1@x.com');
  const resp = A.perg('Recebimento').map((x) => ({ k: x._row, ok: true, t: T - MIN })).concat([{ k: 99999, ok: true, t: T - MIN }, { k: 'constructor', ok: true, t: T - MIN }, { k: '__proto__', ok: true, t: T - MIN }]);
  const r = A.call('salvarAuditoria', { processo: 'Recebimento', doca: '36', colaboradores: ['Ana Souza'], observacoes: '', respostas: resp, relogio: T });
  ok(r.ok === true, JSON.stringify(r)); const det = detDe(A, r.id); eq(det.length, 10); eq(A.run('({}).t'), undefined, 'poluiu Object.prototype');
});
teste('o texto gravado em t nunca contém o que o cliente mandou: só o formato da planilha (sem injeção de fórmula ou HTML)', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T - MIN, 1: '=HYPERLINK("http://x")', 2: '<img src=x>' } });
  comT(x.det).forEach((d) => ok(FORMATO.test(d.t), 'fora do formato: ' + d.t)); eq(comT(x.det).length, 1);
});
teste('Usuário sem a permissão auditar continua recusado, mesmo com horários no payload', () => {
  const A = base(); A.as('owner@x.com'); A.call('salvarPerfil', { nome: 'SoLeitura', desc: 't', perms: ['ver_nomes'], telas: ['geral'], escopo: { modo: 'todos', processos: [], turnos: [] } }, true);
  novoUsuario(A, 'leit@x.com', 'Leitor', 'SoLeitura'); A.as('leit@x.com'); const T = Date.now();
  lanca(() => A.call('salvarAuditoria', { processo: 'Recebimento', doca: '36', colaboradores: ['Ana Souza'], observacoes: '', relogio: T, respostas: A.perg('Recebimento').map((x) => ({ k: x._row, ok: true, t: T - MIN })) }));
  eq(A.hist().d.slice(1).filter((l) => l[0]).length, 0);
});
teste('a recusa por outro motivo (item faltando) continua igual: horários não a mascaram nem a causam', () => {
  const A = base(); const x = auditar(A, { tempos: { 0: (T) => T - MIN }, extra: { respostas: [] } });
  eq(x.r.ok, false); ok(x.r.erros && x.r.erros.itens, JSON.stringify(x.r)); eq(A.hist().d.slice(1).filter((l) => l[0]).length, 0);
});

// ======================================================================
console.log('D4: limite de 50.000 caracteres no JSON de detalhes');
teste('JSON de detalhes que fica com mais de 50.000 caracteres só por causa dos horários: grava sem nenhum t e registra "Cronologia descartada" com o ID', () => {
  const A = base(); encherJson(A, 'Recebimento', LIMITE_JSON - 100);
  const tem = {}; for (let i = 0; i < 10; i++) tem[i] = (T) => T - (i + 1) * MIN;
  const x = gravar(A, { tempos: tem });
  eq(comT(x.det).length, 0, 'deveria ter gravado sem horários'); ok(linhaHist(A, x.id)[11].length <= LIMITE_JSON, 'o JSON gravado passou do limite');
  const lg = logDe(A, 'Cronologia descartada'); eq(lg.length, 1, 'esperava 1 registro no log'); eq(String(lg[0][6]), x.id, 'alvo do log');
});
teste('exatamente no limite (50.000 com os horários) mantém os horários e não registra nada', () => {
  const A = base(); encherJson(A, 'Recebimento', LIMITE_JSON - 26 * 10); // cada t acrescenta ,"t":"yyyy-MM-dd HH:mm:ss" (26 caracteres)
  const tem = {}; for (let i = 0; i < 10; i++) tem[i] = (T) => T - (i + 1) * MIN;
  const x = gravar(A, { tempos: tem });
  eq(comT(x.det).length, 10); eq(linhaHist(A, x.id)[11].length, LIMITE_JSON); eq(logDe(A, 'Cronologia descartada').length, 0);
});
teste('um caractere acima do limite derruba todos os horários (não só alguns)', () => {
  const A = base(); encherJson(A, 'Recebimento', LIMITE_JSON - 26 * 10 + 1);
  const tem = {}; for (let i = 0; i < 10; i++) tem[i] = (T) => T - (i + 1) * MIN;
  const x = gravar(A, { tempos: tem });
  eq(comT(x.det).length, 0); eq(logDe(A, 'Cronologia descartada').length, 1);
});
teste('JSON já grande sem nenhum horário no payload: grava igual e não registra descarte (nada foi descartado)', () => {
  const A = base(); encherJson(A, 'Recebimento', LIMITE_JSON - 100);
  const x = gravar(A, {}); eq(comT(x.det).length, 0); eq(logDe(A, 'Cronologia descartada').length, 0);
});
teste('horário enviado e descartado deixa rastro: "Cronologia parcial" com válidos de enviados; tudo válido não registra', () => {
  const A = base();
  const x = gravar(A, { tempos: { 0: (T) => T - MIN, 1: (T) => T + 60 * MIN, 2: 'texto' } });
  eq(comT(x.det).length, 1); const lg = logDe(A, 'Cronologia parcial'); eq(lg.length, 1); eq(String(lg[0][6]), x.id); ok(/1 de 3/.test(String(lg[0][7])), String(lg[0][7]));
  gravar(A, { tempos: { 0: (T) => T - MIN } }); eq(logDe(A, 'Cronologia parcial').length, 1, 'tudo válido não registra');
});
teste('sem o relógio do navegador: o log parcial avisa', () => {
  const A = base(); gravar(A, { relogio: null, tempos: { 0: (T) => T - 13 * 60 * MIN } });
  const lg = logDe(A, 'Cronologia parcial'); eq(lg.length, 1); ok(/sem o relógio/.test(String(lg[0][7])), String(lg[0][7]));
});
teste('o descarte por tamanho não muda nota nem status e a auditoria não é recusada', () => {
  const A = base(); encherJson(A, 'Recebimento', LIMITE_JSON - 100);
  const x = gravar(A, { ok: (i) => i !== 2, tempos: { 0: (T) => T - MIN, 1: (T) => T - 2 * MIN, 2: (T) => T - 3 * MIN, 3: (T) => T - 4 * MIN, 4: (T) => T - 5 * MIN, 5: (T) => T - 6 * MIN, 6: (T) => T - 7 * MIN, 7: (T) => T - 8 * MIN, 8: (T) => T - 9 * MIN, 9: (T) => T - 10 * MIN } });
  eq(x.r.pct, 90); eq(linhaHist(A, x.id)[8], 90);
});

// ======================================================================
console.log('D5: detalhe da auditoria (itensAuditoria) e permissão ver_cronologia');
const T3 = { 0: (T) => T - 10 * MIN, 1: (T) => T - 7 * MIN - 30 * 1000, 2: (T) => T - 2 * MIN };
teste('perfis de teste: Admin e Site Leader têm ver_cronologia; Analista e Auditor não', () => {
  const A = base(); A.as('owner@x.com'); const ps = A.call('listarAcessos').perfis;
  const tem = (n) => ps.find((p) => p.nome === n).perms.indexOf('ver_cronologia') > -1;
  eq([tem('Admin'), tem('Site Leader'), tem('Analista'), tem('Auditor')], [true, true, false, false]);
});
teste('Admin vê cronologia: true, t em cada item (texto ou vazio) e duracaoSeg entre o menor e o maior horário', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); const d = detalhe(A, 'owner@x.com', x.id);
  eq(d.cronologia, true); eq(d.itens.length, 10); d.itens.forEach((i) => ok(typeof i.t === 'string', 'item sem t texto'));
  eq(d.itens.filter((i) => i.t !== '').length, 3); d.itens.filter((i) => i.t !== '').forEach((i) => ok(FORMATO.test(i.t), i.t));
  const ts = d.itens.filter((i) => i.t).map((i) => ms(i.t)); eq(d.duracaoSeg, (Math.max.apply(null, ts) - Math.min.apply(null, ts)) / 1000, 'duração coerente com os horários mostrados');
  ok(Math.abs(d.duracaoSeg - 480) <= 1, 'esperava cerca de 480 s, veio ' + d.duracaoSeg);
});
teste('Site Leader do mesmo Hub vê a cronologia', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); const d = detalhe(A, 'sl@x.com', x.id);
  eq(d.cronologia, true); eq(d.itens.filter((i) => i.t !== '').length, 3); ok(typeof d.duracaoSeg === 'number');
});
teste('a ordem dos itens e os campos de antes continuam iguais com a cronologia', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); const d = detalhe(A, 'owner@x.com', x.id);
  eq(d.itens.map((i) => i.desc), A.perg('Recebimento').map((p) => p.Descricao_Item)); ['id', 'proc', 'doca', 'lider', 'turno', 'pct', 'faixa', 'ts', 'itens'].forEach((c) => ok(c in d, 'faltou ' + c));
});
teste('duracaoSeg é a diferença entre o menor e o maior horário mesmo com os itens respondidos fora de ordem', () => {
  const A = base(); const x = gravar(A, { tempos: { 0: (T) => T - 2 * MIN, 5: (T) => T - 12 * MIN, 9: (T) => T - 6 * MIN } });
  ok(Math.abs(detalhe(A, 'owner@x.com', x.id).duracaoSeg - 600) <= 1);
});
teste('com um só horário a duração é null; com nenhum, também (e cronologia continua true)', () => {
  const A = base(); const a = gravar(A, { tempos: { 3: (T) => T - MIN } }), b = gravar(A, {});
  const da = detalhe(A, 'owner@x.com', a.id), db = detalhe(A, 'owner@x.com', b.id);
  eq(da.cronologia, true); eq(da.duracaoSeg, null); eq(da.itens.filter((i) => i.t !== '').length, 1); eq(db.cronologia, true); eq(db.duracaoSeg, null); eq(db.itens.filter((i) => i.t !== '').length, 0);
});
teste('dois itens no mesmo instante: duração 0 (e não null)', () => {
  const A = base(); const T = Date.now(); const x = gravar(A, { relogio: () => T, tempos: { 0: () => T - 5 * MIN, 1: () => T - 5 * MIN } });
  eq(detalhe(A, 'owner@x.com', x.id).duracaoSeg, 0);
});
teste('auditoria antiga (JSON sem t): com a permissão, itens com t vazio e duracaoSeg null', () => {
  const A = base(); const r = A.audit('aud1@x.com', 'Recebimento', { conf: 8, nc: 2, f: { doca: '36', colaboradores: ['Ana Souza'] } });
  ok(comT(detDe(A, r.id)).length === 0, 'a auditoria "antiga" já tem t');
  const d = detalhe(A, 'owner@x.com', r.id); eq(d.cronologia, true); eq(d.duracaoSeg, null); eq(d.itens.length, 10); d.itens.forEach((i) => eq(i.t, ''));
});
teste('JSON de detalhes corrompido: o detalhe não quebra (itens vazios) e a duração é null', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); linhaHist(A, x.id)[11] = '{quebrado';
  const d = detalhe(A, 'owner@x.com', x.id); eq(d.itens, []); eq(d.duracaoSeg, null);
});
teste('Analista (sem a permissão): nenhum campo t, cronologia ou duracaoSeg, e o horário gravado não aparece em lugar nenhum da resposta', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); ok(comT(x.det).length === 3, 'o horário precisa estar gravado para o teste valer');
  const d = detalhe(A, 'ana@x.com', x.id); const txt = JSON.stringify(d);
  ok(!('cronologia' in d) && !('duracaoSeg' in d), 'campos de cronologia presentes'); d.itens.forEach((i) => ok(!('t' in i), 'item com t'));
  comT(x.det).forEach((i) => ok(txt.indexOf(i.t) < 0, 'vazou ' + i.t)); ok(!/"t":/.test(txt) && !/cronologia|duracaoSeg/.test(txt), txt.slice(0, 200));
});
teste('Auditor (sem a permissão): se consegue abrir o detalhe, não recebe horário; se é negado, também não vaza', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); let txt = '';
  try { txt = JSON.stringify(detalhe(A, 'aud1@x.com', x.id)); } catch (e) { txt = String(e.message); }
  comT(x.det).forEach((i) => ok(txt.indexOf(i.t) < 0, 'vazou ' + i.t)); ok(!/"t":|cronologia|duracaoSeg/.test(txt), txt.slice(0, 200));
});
teste('quem perde a permissão deixa de receber os horários na hora (perfil editado, cache limpo)', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); eq(detalhe(A, 'sl@x.com', x.id).cronologia, true);
  A.as('owner@x.com'); const perf = A.call('listarAcessos').perfis.find((p) => p.nome === 'Site Leader');
  const r = A.call('salvarPerfil', Object.assign({}, perf, { perms: perf.perms.filter((p) => p !== 'ver_cronologia') }), false); eq(r.ok, true, JSON.stringify(r));
  const d = detalhe(A, 'sl@x.com', x.id); ok(!('cronologia' in d) && !('duracaoSeg' in d)); d.itens.forEach((i) => ok(!('t' in i)));
});
teste('Analista com a permissão liberada pelo Admin passa a ver a cronologia', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); A.as('owner@x.com'); const perf = A.call('listarAcessos').perfis.find((p) => p.nome === 'Analista');
  const r = A.call('salvarPerfil', Object.assign({}, perf, { perms: perf.perms.concat(['ver_cronologia']) }), false); eq(r.ok, true, JSON.stringify(r));
  eq(detalhe(A, 'ana@x.com', x.id).cronologia, true);
});
teste('Hub: o Site Leader de outro Hub não acessa o detalhe (nem os horários); o do mesmo Hub vê', () => {
  const A = doisHubs(); const x = gravar(A, { tempos: T3 }); eq(linhaHist(A, x.id)[15], 'H1');
  const d = detalhe(A, 'sl@x.com', x.id); eq(d.cronologia, true); eq(d.itens.filter((i) => i.t !== '').length, 3);
  let txt = ''; try { txt = JSON.stringify(detalhe(A, 'sl2@x.com', x.id)); } catch (e) { txt = 'NEGADO ' + e.message; }
  ok(/^NEGADO/.test(txt), 'o Site Leader de H2 não deveria abrir a auditoria de H1: ' + txt.slice(0, 120)); comT(x.det).forEach((i) => ok(txt.indexOf(i.t) < 0, 'vazou ' + i.t));
});
teste('Hub: a cronologia é gravada com Hubs ligados e a janela de rascunho respeita o Hub', () => {
  const A = doisHubs(); rascunho(A, Date.now() - 2 * HORA);
  const x = gravar(A, { tempos: { 0: (T) => T - HORA, 1: (T) => T - 3 * HORA } }); ok('t' in x.det[0]); ok(!('t' in x.det[1]));
});

// ======================================================================
console.log('D6: os outros leitores do JSON não devolvem horário');
function comPendencia(A) {
  const x = gravar(A, { ok: (i) => i !== 0, tempos: { 0: (T) => T - 9 * MIN, 1: (T) => T - 4 * MIN, 2: (T) => T - 2 * MIN }, extra: { colaboradores: ['Ana Souza'] } });
  ok(comT(x.det).length === 3, 'sem horário gravado o teste não vale'); return x;
}
const vazou = (txt, det) => comT(det).filter((i) => txt.indexOf(i.t) > -1).map((i) => i.t);
teste('listarFeedbacks (Site Leader) não contém o horário gravado nem a chave t', () => {
  const A = base(); const x = comPendencia(A); A.as('sl@x.com'); const r = A.call('listarFeedbacks'); const txt = JSON.stringify(r);
  ok(r.pendencias.length >= 1, 'a pendência precisa existir para o teste valer'); eq(vazou(txt, x.det), []); ok(!/"t":"\d{4}-/.test(txt), 'chave t com horário na resposta');
});
teste('meusFeedbacks (quem recebeu a designação) não contém o horário gravado nem a chave t', () => {
  const A = base(); const x = comPendencia(A); A.as('sl@x.com'); const id = A.call('listarFeedbacks').pendencias[0].id; A.call('designarFeedback', id, 'aud2@x.com');
  A.as('aud2@x.com'); const r = A.call('meusFeedbacks'); const txt = JSON.stringify(r);
  ok(r.length >= 1, 'a designação precisa existir para o teste valer'); eq(vazou(txt, x.det), []); ok(!/"t":"\d{4}-/.test(txt));
});
teste('relatórios de lista (auditorias e colaboradores) não contêm o horário nem a chave t, mesmo para o Admin', () => {
  const A = base(); const x = comPendencia(A); A.as('owner@x.com');
  ['auditorias', 'colaboradores', 'auditores', 'processos'].forEach((tipo) => {
    let txt = ''; try { txt = JSON.stringify(A.call('relatorio', tipo, A.F())); } catch (e) { txt = ''; }
    eq(vazou(txt, x.det), [], 'relatório ' + tipo); ok(!/"t":"\d{4}-/.test(txt), 'chave t no relatório ' + tipo);
  });
});
teste('a gravação de uma auditoria nova não devolve horário ao navegador (resposta continua id, ok, pct, status)', () => {
  const A = base(); const x = gravar(A, { tempos: T3 }); eq(Object.keys(x.r).sort(), ['id', 'ok', 'pct', 'status']);
});

resumo();
