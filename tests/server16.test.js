// v10.9: feedback imediato. Na v11 a marcação Feedback_Imediato foi unificada no Crítico (decisão do usuário, PLANO_v11 item 5):
// ninguém mais vê nem define a marcação (o valor da planilha é preservado até a migração), e o que gera a pendência na hora
// é o item crítico reprovado. As garantias da v10.9 continuam: destaque e motivo para o Site Leader, o auditor não vê nada,
// quem dá o feedback recebe o motivo sem saber quem auditou, e o gatilho normal não conta de novo a auditoria coberta.
const { T, eq, ok, fim } = require('./lib.js');
const { cenario } = require('./seed.js');
const A = cenario();
A.as('owner@x.com'); A.call('migrarV10');
const pend = () => A.sheets.Feedback_Pendencias.d.slice(1).filter((r) => r.some((x) => x !== '' && x !== undefined));
const lista = (e) => { A.as(e || 'sl@x.com'); return A.call('listarFeedbacks'); };
const perg = (proc, desc) => { A.as('owner@x.com'); return A.call('listarCadastro', 'Cad_Processos_Perguntas').find((x) => x.Processo === proc && x.Descricao_Item === desc); };
const marcaNaPlanilha = (proc, desc) => { const o = perg(proc, desc), c = A.sheets.Cad_Processos_Perguntas.d[0].indexOf('Feedback_Imediato'); A.sheets.Cad_Processos_Perguntas.d[o._row - 1][c] = 'Sim'; A.run('limparCache_()'); };
const marcaDaPlanilha = (proc, desc) => { const o = perg(proc, desc), c = A.sheets.Cad_Processos_Perguntas.d[0].indexOf('Feedback_Imediato'); return String(A.sheets.Cad_Processos_Perguntas.d[o._row - 1][c] || ''); };
const critico = (proc, desc) => { const o = perg(proc, desc); return A.call('salvarCadastro', 'Cad_Processos_Perguntas', Object.assign({}, o, { Requisito_Critico: 'Sim' }), o); };
// conf 9 e nc 1: só o item 10 fica não conforme
const auditar = (colab, proc) => A.audit('aud1@x.com', proc || 'Recebimento', { conf: 9, nc: 1, f: { doca: '36', colaboradores: [colab] } });

T('ninguém define mais a marcação: Analista, Site Leader e Admin não mudam o valor; o da planilha continua', () => {
  marcaNaPlanilha('Recebimento', 'Recebimento item 9');
  ['ana@x.com', 'sl@x.com', 'owner@x.com'].forEach((e) => {
    const o = perg('Recebimento', 'Recebimento item 9'); A.as(e);
    A.call('salvarCadastro', 'Cad_Processos_Perguntas', Object.assign({}, o, { Feedback_Imediato: 'Não' }), o);
    eq(marcaDaPlanilha('Recebimento', 'Recebimento item 9'), 'Sim', e + ' mudou a marcação');
  });
});
T('quem edita a pergunta não a recebe nem a perde', () => {
  ['ana@x.com', 'sl@x.com'].forEach((e) => {
    const o = perg('Recebimento', 'Recebimento item 9'); A.as(e);
    const visto = A.call('listarCadastro', 'Cad_Processos_Perguntas').find((x) => x._row === o._row);
    ok(!('Feedback_Imediato' in visto), e + ' não deveria receber a marcação');
  });
  A.as('owner@x.com'); const visto = A.call('listarCadastro', 'Cad_Processos_Perguntas').find((x) => x.Descricao_Item === 'Recebimento item 9');
  const r = A.call('salvarCadastro', 'Cad_Processos_Perguntas', Object.assign({}, visto, { Descricao_EN: 'Item nine' }), visto); eq(r.ok, true, JSON.stringify(r));
  eq(marcaDaPlanilha('Recebimento', 'Recebimento item 9'), 'Sim', 'a marcação continua');
});
T('o auditor não vê a marcação (nem no formulário, nem na resposta ao salvar)', () => {
  A.as('aud1@x.com'); const b = A.call('bootstrap', false);
  ok(b.db.Cad_Processos_Perguntas.every((x) => !('Feedback_Imediato' in x)), 'o formulário do auditor recebeu a marcação');
  const r = auditar('Ana Souza'); eq(r.ok, true, JSON.stringify(r)); eq(Object.keys(r).sort(), ['id', 'ok', 'pct', 'status']);
});
T('item só marcado (sem ser crítico) e reprovado não gera mais pendência na hora', () => {
  marcaNaPlanilha('Recebimento', 'Recebimento item 10');
  const n0 = pend().length; eq(auditar('Bruno Lima').ok, true); eq(pend().length, n0);
});
T('item crítico reprovado gera na hora uma pendência a designar (Chave CRIT|)', () => {
  A.as('owner@x.com'); eq(critico('Recebimento', 'Recebimento item 10').ok, true);
  const n0 = pend().length; const r = auditar('Bruno Lima');
  const novas = pend().slice(n0); eq(novas.length, 1); eq(novas[0][2], 'Bruno Lima'); eq(novas[0][8], r.id); eq(novas[0][11], 'Aberta');
  ok(String(novas[0][1]).indexOf('CRIT|') === 0);
});
T('item não conforme e não crítico não gera pendência na hora', () => {
  const n0 = pend().length; eq(A.audit('aud1@x.com', 'Expedição', { conf: 9, nc: 1, f: { doca: '07', colaboradores: ['Carla Dias'] } }).ok, true); eq(pend().length, n0);
});
T('Site Leader vê a pendência de crítico primeiro, destacada e com o motivo (a pergunta); Admin também', () => {
  const l = lista('sl@x.com'), p = l.pendencias.find((x) => x.colaborador === 'Bruno Lima');
  eq(p.imediato, true); eq(p.critico, true); eq(p.motivos.map((m) => m.desc), ['Recebimento item 10']);
  ok(l.pendencias.filter((x) => x.status === 'Aberta')[0].imediato, 'crítico deveria vir primeiro');
  ok(lista('owner@x.com').pendencias.some((x) => x.critico));
  ok(l.pendencias.filter((x) => !x.imediato).every((x) => !(x.motivos || []).length));
});
T('designar e registrar seguem o fluxo normal; quem dá o feedback vê o motivo, mas não quem auditou', () => {
  const id = lista('sl@x.com').pendencias.find((x) => x.colaborador === 'Bruno Lima').id;
  eq(A.call('designarFeedback', id, 'aud2@x.com').ok, true);
  A.as('aud2@x.com'); const m = A.call('meusFeedbacks').find((x) => x.id === id);
  eq(m.critico, true); eq(m.motivos.map((x) => x.desc), ['Recebimento item 10']); ok(!/aud1@x\.com|Audi Um/.test(JSON.stringify(m)), 'vazou quem auditou');
});
T('o gatilho normal continua: auditoria coberta pelo crítico não conta de novo', () => {
  A.as('owner@x.com'); const n = A.run('gerarPendenciasFeedback_()'); ok(n >= 0);
  const doBruno = pend().filter((p) => p[2] === 'Bruno Lima'); eq(doBruno.length, 1, 'não duplica a pendência do Bruno');
});
// revisão de segurança: outros caminhos do cadastro e a resposta de quem dá o feedback
const semMarca = (l) => (l || []).every((x) => !('Feedback_Imediato' in x));
T('Analista move e exclui pergunta marcada; nenhuma resposta do cadastro traz a marcação', () => {
  const visto = () => { A.as('ana@x.com'); return A.call('listarCadastro', 'Cad_Processos_Perguntas').find((x) => x.Processo === 'Recebimento' && x.Descricao_Item === 'Recebimento item 9'); };
  let o = visto(); let r = A.call('moverCadastro', 'Cad_Processos_Perguntas', o._row, o, -1);
  eq(r.ok, true, 'mover: ' + JSON.stringify(r).slice(0, 200)); ok(semMarca(r.linhas), 'mover devolveu a marcação');
  eq(marcaDaPlanilha('Recebimento', 'Recebimento item 9'), 'Sim', 'mover não mexe na marcação');
  o = visto(); r = A.call('excluirCadastro', 'Cad_Processos_Perguntas', o._row, o);
  eq(r.ok, true, 'excluir: ' + JSON.stringify(r).slice(0, 200)); ok(semMarca(r.linhas), 'excluir devolveu a marcação');
  r = A.call('restaurarCadastro', 'Cad_Processos_Perguntas', o, o._row); eq(r.ok, true); ok(semMarca(r.linhas), 'restaurar devolveu a marcação');
});
T('quem dá o feedback recebe o motivo, mas nenhuma etiqueta "imed" nos itens', () => {
  A.as('aud2@x.com'); const m = A.call('meusFeedbacks').find((x) => x.critico);
  ok(m && m.motivos.length, 'sem o motivo'); ok(!/"imed"/.test(JSON.stringify(m.auditorias)), 'itens com a etiqueta imed');
});
fim('v10.9 feedback imediato (v11: unificado no Crítico)');
