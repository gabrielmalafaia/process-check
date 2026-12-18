// v11.5 (Tarefa 6): aplicação da cascata de inativação sob lock, com log e compensação.
const { T, eq, ok, nega, fim } = require('./lib.js');
const { cenario } = require('./seed.js');

const A = cenario();
const hoje = A.hojeStr;
const meta = (id, procs, o) => { o = o || {}; A.sheets.Metas.d.push([id, 'Pessoa', 'aud1@x.com', 5, procs, o.ini || A.dia(-5), o.fim !== undefined ? o.fim : A.dia(20), 'd', 'Owner', '2026-12-01 10:00:00', o.ativa || 'Sim', o.hub || '', o.freq || '', o.modo || '', o.dias || '']); A.run('limparCache_()'); };
const prog = (id, procs, o) => { o = o || {}; A.sheets.Metas_Lider.d.push([id, 'carlos@x.com', 'Carlos Lider', '', '', '', procs, 3, A.dia(-5), o.fim || A.dia(20), 'd', 'sl@x.com', '2026-12-01 10:00:00', o.status || 'Ativa', '', '', '', '', o.hub || '']); A.run('limparCache_()'); };
const exc = (id, idMeta, procs) => { A.sheets.Metas_Ajustes.d.push([id, idMeta, 'Pessoa', 'aud1@x.com', '', '', procs, '', '', '', 'm', 'sl@x.com', '2026-12-01 10:00:00', '']); A.run('limparCache_()'); };
const col = (aba, id, c) => A.sheets[aba].d.find((l) => l[0] === id)[c - 1];
const logs = (acao) => A.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === acao);
const inativa = () => { A.as('owner@x.com'); return A.call('definirProcessoAtivo', 'Compra', false); };
// só a PRIMEIRA escrita de valores na aba falha; as seguintes (inclusive o desfazer) funcionam
const quebrar = (aba) => { const s = A.sheets[aba], g = s.getRange; let resta = 1; const talvez = (fn) => (...v) => { if (resta-- > 0) throw new Error('falha simulada em ' + aba); return fn(...v); }; s.getRange = (...x) => { const f = g.apply(s, x); return Object.assign({}, f, { setValues: talvez(f.setValues), setValue: talvez(f.setValue) }); }; return () => { s.getRange = g; }; };
const quebrarN = (aba, n) => { const s = A.sheets[aba], g = s.getRange; let k = 0; s.getRange = (...x) => { const f = g.apply(s, x); return Object.assign({}, f, { setValues: (...v) => { if (++k === n) throw new Error('falha simulada em ' + aba); return f.setValues(...v); } }); }; return () => { s.getRange = g; }; };
const zerar = () => { ['Metas', 'Metas_Lider', 'Metas_Ajustes'].forEach((n) => { A.sheets[n].d.length = 1; }); A.as('owner@x.com'); A.call('definirProcessoAtivo', 'Compra', true); A.run('limparCache_()'); };
const fotos = () => ['Cad_Processos', 'Metas', 'Metas_Lider', 'Metas_Ajustes'].map((n) => JSON.stringify(A.sheets[n].d));
const antes = (id) => A.sheets.Metas.d.find((l) => l[0] === id).slice();

T('meta ativa só com o processo fica Ativa=Não; programação fica Cancelada com quem e quando', () => {
  zerar(); meta('M1', 'Compra'); prog('P1', 'Compra');
  ok(inativa().ok); eq(col('Metas', 'M1', 11), 'Não');
  eq([col('Metas_Lider', 'P1', 14), col('Metas_Lider', 'P1', 15)], ['Cancelada', 'owner@x.com']); ok(col('Metas_Lider', 'P1', 16) !== '');
});
T('meta com o processo e outros continua ativa, sem ele, com quantidade, modo e datas iguais', () => {
  zerar(); meta('M2', 'Sorting,Compra,Expedição', { freq: 'Diario', modo: 'Rodizio', dias: '1,2,3' });
  const a0 = antes('M2'); inativa(); const dep = A.sheets.Metas.d.find((l) => l[0] === 'M2');
  eq(dep[4], 'Sorting,Expedição'); eq(dep[10], 'Sim'); [3, 5, 6, 12, 13, 14].forEach((i) => eq(dep[i], a0[i]));
  eq(logs('Processo retirado da meta').pop().Detalhe, 'antes: Sorting, Compra, Expedição; depois: Sorting, Expedição');
});
T('programação com vários processos perde o processo e mantém o separador |', () => {
  zerar(); prog('P2', 'Compra|Sorting'); inativa();
  eq(col('Metas_Lider', 'P2', 7), 'Sorting'); eq(col('Metas_Lider', 'P2', 14), 'Ativa');
  eq(logs('Processo retirado da programação').pop().Detalhe, 'antes: Compra, Sorting; depois: Sorting');
});
T('lista vazia, meta vencida, meta inativa, programação vencida ou cancelada não mudam', () => {
  zerar(); meta('M3', ''); meta('M4', 'Compra', { fim: A.dia(-1) }); meta('M5', 'Compra', { ativa: 'Não' }); prog('P3', 'Compra', { fim: A.dia(-1) }); prog('P4', 'Compra', { status: 'Cancelada' });
  const f = JSON.stringify([A.sheets.Metas.d, A.sheets.Metas_Lider.d]); inativa();
  eq(JSON.stringify([A.sheets.Metas.d, A.sheets.Metas_Lider.d]), f);
});
T('F2: meta de rotina sem Fim é cancelada ou perde o processo', () => {
  zerar(); meta('R1', 'Compra', { fim: '', freq: 'Diario', modo: 'Livre', dias: '1,2,3,4,5' }); meta('R2', 'Compra,Sorting', { fim: '', freq: 'Diario', modo: 'Livre', dias: '1,2,3,4,5' });
  inativa(); eq(col('Metas', 'R1', 11), 'Não'); eq(col('Metas', 'R2', 5), 'Sorting');
});
T('I2: exceção de meta intocada (lista vazia ou sem o processo) é apagada ou alterada de fato, com log; vencida e Dispensa não mudam', () => {
  zerar(); meta('MV', ''); meta('MS', 'Sorting');
  exc('K1', 'MV', 'Compra'); exc('K2', 'MS', 'Compra,Sorting'); exc('K3', 'MV', 'Compra');
  A.sheets.Metas_Ajustes.d.find((l) => l[0] === 'K3')[5] = A.dia(-1); // vencida
  A.sheets.Metas_Ajustes.d.push(['K4', '*', 'Dispensa', 'aud1@x.com', '', '', 'Compra', '', '', '', 'm', 'sl@x.com', '2026-12-01 10:00:00', '']); A.run('limparCache_()');
  const k3 = A.sheets.Metas_Ajustes.d.find((l) => l[0] === 'K3').slice(), k4 = A.sheets.Metas_Ajustes.d.find((l) => l[0] === 'K4').slice();
  ok(inativa().ok);
  ok(!A.sheets.Metas_Ajustes.d.some((l) => l[0] === 'K1'));
  eq(col('Metas_Ajustes', 'K2', 7), 'Sorting');
  eq(A.sheets.Metas_Ajustes.d.find((l) => l[0] === 'K3'), k3); eq(A.sheets.Metas_Ajustes.d.find((l) => l[0] === 'K4'), k4);
  ok(logs('Exceção apagada por inativação de processo').some((l) => l.Alvo === 'K1'));
  eq(logs('Processo retirado da exceção').pop().Detalhe, 'antes: Compra, Sorting; depois: Sorting');
  eq(col('Metas', 'MV', 5), ''); eq(col('Metas', 'MS', 5), 'Sorting');
});
T('exceções por pessoa seguem a regra de 5.1', () => {
  zerar(); meta('M6', 'Compra,Sorting'); exc('J1', 'M6', 'Compra,Sorting'); exc('J2', 'M6', 'Compra'); exc('J3', 'M6', ''); inativa();
  eq(col('Metas_Ajustes', 'J1', 7), 'Sorting'); ok(!A.sheets.Metas_Ajustes.d.some((l) => l[0] === 'J2')); eq(col('Metas_Ajustes', 'J3', 7), '');
  ok(logs('Exceção apagada por inativação de processo').some((l) => l.Alvo === 'J2'));
  ok(logs('Processo retirado da exceção').some((l) => l.Alvo === 'J1'));
});
T('log: uma entrada "Processo inativado" com os totais e uma por meta/programação', () => {
  zerar(); const n0 = logs('Processo inativado').length, c0 = logs('Meta cancelada por inativação de processo').length, p0 = logs('Programação cancelada por inativação de processo').length;
  meta('M1', 'Compra'); meta('M2', 'Compra,Sorting'); prog('P1', 'Compra'); prog('P2', 'Compra|Sorting'); inativa();
  const l = logs('Processo inativado'); eq(l.length, n0 + 1);
  ok(/Canceladas: 2/.test(l[l.length - 1].Detalhe)); ok(/Só perderam o processo: 2/.test(l[l.length - 1].Detalhe));
  eq(logs('Meta cancelada por inativação de processo').slice(c0).map((x) => x.Alvo), ['M1']);
  eq(logs('Programação cancelada por inativação de processo').slice(p0).map((x) => x.Alvo), ['P1']);
});
T('dois Hubs: metas canceladas nos dois e cada log com o Hub certo', () => {
  const B = cenario(); B.as('owner@x.com');
  B.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']); B.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']); B.call('ativarHubs');
  ['H1M', 'H2M'].forEach((id, i) => { B.sheets.Metas.d.push([id, 'Pessoa', 'aud1@x.com', 5, 'Compra', B.dia(-5), B.dia(20), 'd', 'Owner', '2026-12-01 10:00:00', 'Sim', 'H' + (i + 1), '', '', '']); });
  B.run('limparCache_()');
  const r = B.call('definirProcessoAtivo', 'Compra', false); ok(r.ok);
  const lg = (acao) => B.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === acao);
  eq(lg('Meta cancelada por inativação de processo').map((l) => [l.Alvo, l.Hub]).sort(), [['H1M', 'H1'], ['H2M', 'H2']]);
  ok(/H1: 1, H2: 1/.test(lg('Processo inativado')[0].Detalhe));
});
T('compensação: falha ao gravar Metas_Lider desfaz processo e metas e devolve erro', () => {
  zerar(); meta('M1', 'Compra'); meta('M2', 'Compra,Sorting'); prog('P1', 'Compra'); exc('J2', 'M2', 'Compra');
  const f0 = fotos(), volta = quebrar('Metas_Lider');
  try { nega(inativa, 'nada foi alterado'); } finally { volta(); }
  eq(fotos(), f0); eq(A.run("procAtivo_('Compra')"), true);
});
T('compensação: falha no log desfaz tudo, inclusive exceção apagada e entradas de log já gravadas', () => {
  zerar(); meta('M1', 'Compra'); meta('M2', 'Compra,Sorting'); prog('P1', 'Compra'); exc('J2', 'M2', 'Compra');
  const f0 = fotos(), c0 = logs('Meta cancelada por inativação de processo').length, n0 = A.sheets.Log_Atividade.d.length, volta = quebrarN('Log_Atividade', 3);
  try { nega(inativa, 'nada foi alterado'); } finally { volta(); }
  eq(fotos(), f0); eq(logs('Meta cancelada por inativação de processo').length, c0); eq(A.run("procAtivo_('Compra')"), true);
  const novas = A.sheets.Log_Atividade.d.slice(n0).filter((r) => r[5] !== 'Alteração desfeita após falha');
  eq(novas, []);
});
T('concorrência: segunda inativação não cancela, não altera e não duplica log', () => {
  zerar(); meta('M1', 'Compra'); inativa();
  const f = JSON.stringify(A.sheets.Metas.d), n = A.sheets.Log_Atividade.d.length;
  eq(inativa(), { ok: false, msg: 'Este processo já está inativo. Atualize a tela.' });
  eq(JSON.stringify(A.sheets.Metas.d), f); eq(A.sheets.Log_Atividade.d.length, n);
});
T('reativação: processo volta, metas continuam canceladas, listas não recebem o processo e nenhum log de meta', () => {
  zerar(); const r0 = logs('Processo retirado da meta').length; meta('M1', 'Compra'); meta('M2', 'Compra,Sorting'); prog('P1', 'Compra'); inativa();
  const nMeta = logs('Meta cancelada por inativação de processo').length;
  ok(A.call('definirProcessoAtivo', 'Compra', true).ok);
  eq(col('Metas', 'M1', 11), 'Não'); eq(col('Metas', 'M2', 5), 'Sorting'); eq(col('Metas_Lider', 'P1', 14), 'Cancelada');
  eq(logs('Meta cancelada por inativação de processo').length, nMeta); eq(logs('Processo retirado da meta').length, r0 + 1);
});
T('progresso: meta que perdeu o processo conta só os processos restantes', () => {
  zerar(); meta('MP', 'Compra,Sorting', { ini: A.dia(-1) });
  A.audit('aud1@x.com', 'Compra', { conf: 10, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } });
  A.audit('aud1@x.com', 'Sorting', { conf: 10, f: { doca: 'B-20', lider: 'Carlos Lider', turno: 'T1' } });
  A.as('aud1@x.com'); eq(A.call('minhasMetas').find((m) => m.id === 'MP').feito, 2);
  inativa(); A.as('aud1@x.com'); eq(A.call('minhasMetas').find((m) => m.id === 'MP').feito, 1);
});
T('compensação: falha na primeira escrita (Cad_Processos) não altera nada', () => {
  zerar(); meta('M1', 'Compra'); const f0 = fotos(), volta = quebrar('Cad_Processos');
  try { nega(inativa, 'nada foi alterado'); } finally { volta(); }
  eq(fotos(), f0); eq(A.run("procAtivo_('Compra')"), true);
});
T('compensação: linha em branco acima da exceção apagada e falha no log reinserem a exceção', () => {
  zerar(); meta('M2', 'Compra,Sorting'); A.sheets.Metas_Ajustes.d.push(['', '', '', '', '', '', '', '', '', '', '', '', '', '']); exc('J2', 'M2', 'Compra');
  const util = () => JSON.stringify(A.sheets.Metas_Ajustes.d.filter((r) => r[0])), f0 = util(), volta = quebrarN('Log_Atividade', 2);
  try { nega(inativa, 'nada foi alterado'); } finally { volta(); }
  eq(util(), f0); ok(A.sheets.Metas_Ajustes.d.some((l) => l[0] === 'J2'));
});
T('compensação: duas exceções apagadas não adjacentes voltam às posições originais após falha no log', () => {
  zerar(); meta('M2', 'Compra,Sorting'); exc('J1', 'M2', 'Compra'); exc('J9', 'M2', 'Sorting'); exc('J2', 'M2', 'Compra'); exc('J8', 'M2', 'Sorting'); exc('J3', 'M2', 'Compra');
  const f0 = JSON.stringify(A.sheets.Metas_Ajustes.d), volta = quebrarN('Log_Atividade', 2);
  try { nega(inativa, 'nada foi alterado'); } finally { volta(); }
  eq(JSON.stringify(A.sheets.Metas_Ajustes.d), f0);
  eq(A.sheets.Metas_Ajustes.d.map((l) => l[0]).slice(1), ['J1', 'J9', 'J2', 'J8', 'J3']);
});
fim('server26 (aplicação da cascata)');
