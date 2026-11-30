// Lote 16 (v11): verificação do carimbo do Hub em todas as abas com coluna Hub (HUB_ABAS).
// Roda os fluxos que gravam nessas abas em dois Hubs e confere, linha a linha, que a coluna Hub
// existe na posição declarada e vem preenchida com o Hub de quem gravou (ou '*' para cluster).
const { teste, eq, resumo } = require('./harness');
const { novo } = require('../seed.js');

const ok = (c, m) => { if (!c) throw new Error(m || 'esperava verdadeiro'); };
const naoVazia = (r) => r.some((x) => x !== '' && x !== undefined && x !== null);

function doisHubs() {
  const A = novo();
  A.as('owner@x.com');
  A.ctx.anexar_('Cad_Hubs', ['H1', 'Hub Um', 'Operação A', 'Sim']);
  A.ctx.anexar_('Cad_Hubs', ['H2', 'Hub Dois', 'Operação B', 'Sim']);
  A.call('migrarV10'); // feedback obrigatório (pendências e registros)
  A.call('ativarHubs');
  [['sl2@x.com', 'Sandra Dois', 'Site Leader', 'H2'], ['aud3@x.com', 'Audi Tres', 'Auditor', 'H2']].forEach((u) => A.ctx.anexar_('Cad_Usuarios', [u[0], u[1], u[2], 'Sim', u[3]]));
  A.run('limparCache_()');
  return A;
}

/** Lista as linhas de abas por Hub com cabeçalho fora do lugar ou Hub vazio/estranho. */
function falhasHub(A) {
  const mapa = A.J(A.run('HUB_ABAS')), falhas = [];
  Object.keys(mapa).forEach((aba) => {
    const s = A.sheets[aba];
    if (!s) return;
    const hc = mapa[aba], cab = s.d[0] || [];
    if (String(cab[hc - 1]) !== 'Hub') falhas.push(aba + ': cabeçalho da coluna ' + hc + ' é "' + cab[hc - 1] + '"');
    s.d.slice(1).forEach((l, i) => {
      if (!naoVazia(l)) return;
      const v = String(l[hc - 1] === undefined || l[hc - 1] === null ? '' : l[hc - 1]).trim();
      if (['H1', 'H2', '*'].indexOf(v) < 0) falhas.push(aba + ' linha ' + (i + 2) + ': Hub "' + v + '" | ' + JSON.stringify(l).slice(0, 160));
    });
  });
  return falhas;
}
const hubDe = (A, aba, filtro) => {
  const hc = A.J(A.run('HUB_ABAS'))[aba];
  return A.sheets[aba].d.slice(1).filter(naoVazia).filter(filtro).map((l) => String(l[hc - 1]));
};

/** Cenário único que passa por todos os caminhos de gravação cobertos. */
function cenarioCompleto() {
  const A = doisHubs(), passos = {};
  const tenta = (nome, fn) => { try { passos[nome] = fn(); } catch (e) { passos[nome] = 'ERRO: ' + e.message; } };
  // H1: auditorias (histórico e colaboradores), três reprovadas para gerar pendência de feedback
  tenta('auditoria H1', () => A.audit('aud1@x.com', 'Recebimento', { conf: 10, f: { doca: '36', colaboradores: ['Ana Souza'] } }).id);
  for (let i = 0; i < 3; i++) tenta('reprovada H1 ' + i, () => A.audit('aud1@x.com', 'Expedição', { conf: 5, f: { doca: '07', colaboradores: ['Carla Dias'] } }).id);
  tenta('rascunho H1', () => { A.as('aud1@x.com'); return A.call('salvarRascunho', { processo: 'Recebimento', chave: '01', estado: { colaboradores: [], resp: {} } }); });
  tenta('meta H1', () => { A.as('ana@x.com'); return A.call('salvarMeta', { tipo: 'Pessoa', alvo: 'aud1@x.com', qtd: 1, processos: [], ini: A.dia(0), fim: A.dia(5), desc: '' }); });
  tenta('ajuste H1', () => { A.as('sl@x.com'); return A.call('salvarAjusteMeta', { tipo: 'Dispensa', idMeta: '*', email: '*', de: A.dia(1), ate: A.dia(1), motivo: 'Feriado' }); });
  tenta('pessoa nova H1', () => { A.as('sl@x.com'); return A.call('salvarCadastro', 'Cad_Pessoas', { Nome: 'Gil Novo', Cargo: 'Colaborador', Turno: 'T1', Status_Ativo: 'Sim', Lider: 'Carlos Lider' }); });
  tenta('pessoa editada H1', () => {
    A.as('sl@x.com'); const p = A.call('listarCadastro', 'Cad_Pessoas'); const lista = p.linhas || p.rows || p;
    const orig = lista.find((x) => x.Nome === 'Bruno Lima');
    return A.call('salvarCadastro', 'Cad_Pessoas', Object.assign({}, orig, { Lider: 'Dora Lider', Turno: 'T2' }), orig);
  });
  tenta('doca nova H1', () => { A.as('sl@x.com'); return A.call('salvarCadastro', 'Cad_Estrutura', { Tipo: 'Doca', Identificador: '50', Cor_Simbolo: 'Azul/Triângulo', Lider_Padrao: 'Carlos Lider', Turno_Padrao: 'T1' }); });
  // passo noturno (sem contexto de acesso): pendências de feedback
  // (o passo noturno das auditorias não finalizadas já é conferido por Hub no lote14, seção N5)
  tenta('pendências (noturno)', () => { A.run('HUB_CTX = null'); return A.run('gerarFeedbackTodosHubs_()'); });
  tenta('registro de feedback H1', () => {
    const pend = A.sheets.Feedback_Pendencias.d.slice(1).filter(naoVazia);
    if (!pend.length) return 'sem pendência';
    A.as('sl@x.com'); const d = A.call('designarFeedback', String(pend[0][0]), 'aud2@x.com');
    if (d && d.ok === false) return d;
    A.as('aud2@x.com'); return A.call('registrarFeedback', String(pend[0][0]),'Conversei com o colaborador sobre os itens reprovados e combinamos reforçar a conferência antes de liberar a doca.');
  });
  // H2: cadastros do próprio Hub, auditoria e meta
  tenta('líder H2', () => { A.as('sl2@x.com'); return A.call('salvarCadastro', 'Cad_Pessoas', { Nome: 'Lia Lider', Cargo: 'Líder', Turno: 'T1', Status_Ativo: 'Sim', Lider: '' }); });
  tenta('pessoa H2', () => { A.as('sl2@x.com'); return A.call('salvarCadastro', 'Cad_Pessoas', { Nome: 'Rui Dois', Cargo: 'Colaborador', Turno: 'T1', Status_Ativo: 'Sim', Lider: 'Lia Lider' }); });
  tenta('doca H2', () => { A.as('sl2@x.com'); return A.call('salvarCadastro', 'Cad_Estrutura', { Tipo: 'Doca', Identificador: '90', Cor_Simbolo: 'Azul/Triângulo', Lider_Padrao: 'Lia Lider', Turno_Padrao: 'T1' }); });
  tenta('auditoria H2', () => A.audit('aud3@x.com', 'Recebimento', { conf: 10, f: { doca: '90', colaboradores: ['Rui Dois'] } }).id);
  tenta('rascunho H2', () => { A.as('aud3@x.com'); return A.call('salvarRascunho', { processo: 'Recebimento', chave: '90', estado: { colaboradores: [], resp: {} } }); });
  tenta('meta H2', () => { A.as('sl2@x.com'); return A.call('salvarMeta', { tipo: 'Pessoa', alvo: 'aud3@x.com', qtd: 1, processos: [], ini: A.dia(0), fim: A.dia(5), desc: '' }); });
  tenta('ajuste H2', () => { A.as('sl2@x.com'); return A.call('salvarAjusteMeta', { tipo: 'Dispensa', idMeta: '*', email: '*', de: A.dia(2), ate: A.dia(2), motivo: 'Feriado' }); });
  // H2: carga em massa de pessoas (Import.gs) e de docas
  tenta('carga pessoas H2', () => { A.as('sl2@x.com'); return A.call('importarConfirmar', 'pessoas', 'Nome\tCargo\tTurno\tStatus_Ativo\tLider\nIvo Carga\tColaborador\tT1\tSim\tLia Lider'); });
  tenta('carga docas H2', () => { A.as('sl2@x.com'); return A.call('importarConfirmar', 'docas', 'Tipo\tIdentificador\tCor_Simbolo\tLider_Padrao\tTurno_Padrao\nDoca\t91\tAzul/Triângulo\tLia Lider\tT1'); });
  // H1: meta de auditoria por líder (Metas_Lider)
  tenta('meta por líder H1', () => {
    A.as('owner@x.com');
    A.call('salvarPerfil', { nome: 'LiderAud', desc: 't', perms: ['auditar', 'ver_nomes'], telas: ['matriz', 'form', 'minhas', 'auditorias', 'colab'], escopo: { modo: 'time', processos: [], turnos: [] } }, true);
    A.ctx.anexar_('Cad_Usuarios', ['carlosa@x.com', 'Carlos Lider', 'LiderAud', 'Sim', 'H1']); A.run('limparCache_()');
    A.as('sl@x.com'); return A.call('salvarMetaLider', { email: 'carlosa@x.com', qtd: 1, ini: A.dia(0), fim: A.dia(3), desc: '', times: [], turnos: [], cores: [], processos: [] });
  });
  // H1: excluir e desfazer (restaurarCadastro) uma pessoa
  tenta('restaurar pessoa H1', () => {
    A.as('sl@x.com'); const p = A.call('listarCadastro', 'Cad_Pessoas'); const lista = p.linhas || p.rows || p;
    const orig = lista.find((x) => x.Nome === 'Eva Nunes');
    const ex = A.call('excluirCadastro', 'Cad_Pessoas', orig._row, orig);
    if (ex && ex.ok === false) return ex;
    return A.call('restaurarCadastro', 'Cad_Pessoas', orig, orig._row);
  });
  A.passos = passos;
  return A;
}

const C = cenarioCompleto();
if (process.env.VER_PASSOS) console.log(JSON.stringify(C.passos, null, 1));

teste('todos os passos do cenário rodaram sem erro', () => {
  const erros = Object.keys(C.passos).filter((k) => /^ERRO/.test(String(C.passos[k]))).map((k) => k + ' -> ' + C.passos[k]);
  eq(erros, []);
});
teste('toda linha das abas por Hub tem a coluna Hub no lugar e preenchida', () => {
  eq(falhasHub(C), []);
});
teste('auditorias do H1 gravam H1 e as do H2 gravam H2 (histórico e colaboradores)', () => {
  eq([...new Set(hubDe(C, 'Auditorias_Historico', (l) => l[12] === 'aud1@x.com'))], ['H1']);
  eq([...new Set(hubDe(C, 'Auditorias_Historico', (l) => l[12] === 'aud3@x.com'))], ['H2']);
  eq([...new Set(hubDe(C, 'Auditorias_Colaboradores', (l) => l[1] === 'Rui Dois'))], ['H2']);
  eq([...new Set(hubDe(C, 'Auditorias_Colaboradores', (l) => l[1] === 'Carla Dias'))], ['H1']);
});
teste('rascunhos, metas e ajustes recebem o Hub de quem gravou', () => {
  eq(hubDe(C, 'Auditorias_Rascunho', (l) => l[2] === 'aud3@x.com'), ['H2']);
  eq(hubDe(C, 'Auditorias_Rascunho', (l) => l[2] === 'aud1@x.com'), ['H1']);
  eq(hubDe(C, 'Metas', (l) => l[2] === 'aud3@x.com'), ['H2']);
  eq(hubDe(C, 'Metas', (l) => l[2] === 'aud1@x.com'), ['H1']);
  eq(hubDe(C, 'Metas_Ajustes', () => true).sort(), ['H1', 'H2']);
});
teste('cadastros novos e o histórico de pessoas recebem o Hub de quem gravou', () => {
  eq(hubDe(C, 'Cad_Pessoas', (l) => l[0] === 'Rui Dois'), ['H2']);
  eq(hubDe(C, 'Cad_Pessoas', (l) => l[0] === 'Gil Novo'), ['H1']);
  eq(hubDe(C, 'Cad_Estrutura', (l) => String(l[1]) === '90'), ['H2']);
  eq(hubDe(C, 'Cad_Estrutura', (l) => String(l[1]) === '50'), ['H1']);
  const ph = hubDe(C, 'Pessoas_Historico', (l) => l[1] === 'Bruno Lima');
  ok(ph.length > 0, 'edição de líder não gerou histórico'); eq([...new Set(ph)], ['H1']);
  eq([...new Set(hubDe(C, 'Pessoas_Historico', (l) => l[1] === 'Rui Dois'))], ['H2']);
});
teste('passo noturno e registro de feedback gravam o Hub da auditoria (H1)', () => {
  const p = hubDe(C, 'Feedback_Pendencias', () => true);
  ok(p.length > 0, 'nenhuma pendência gerada: ' + JSON.stringify(C.passos['pendências (noturno)']));
  eq([...new Set(p)], ['H1']);
  eq([...new Set(hubDe(C, 'Feedback_Registros', () => true))], ['H1']);
});

teste('carga em massa, meta por líder e restauração de cadastro gravam o Hub de quem gravou', () => {
  ['carga pessoas H2', 'carga docas H2', 'meta por líder H1', 'restaurar pessoa H1'].forEach((k) => ok(C.passos[k] && C.passos[k].ok !== false, k + ': ' + JSON.stringify(C.passos[k]).slice(0, 200)));
  eq(hubDe(C, 'Cad_Pessoas', (l) => l[0] === 'Ivo Carga'), ['H2']);
  eq(hubDe(C, 'Cad_Estrutura', (l) => String(l[1]) === '91'), ['H2']);
  eq(hubDe(C, 'Metas_Lider', (l) => l[1] === 'carlosa@x.com'), ['H1']);
  eq(hubDe(C, 'Cad_Pessoas', (l) => l[0] === 'Eva Nunes'), ['H1']);
});

resumo();
