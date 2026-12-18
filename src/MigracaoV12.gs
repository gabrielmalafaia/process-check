/* ============================================================
   v11.5: migração migrarV12. Cria a aba global Cad_Processos e semeia os 6 processos atuais.
   Só pelo editor do Apps Script, por Admin, sob trava. Idempotente: nunca altera linha existente
   (processo inativado ou acrescentado depois da primeira execução continua como está); só devolve à aba
   os processos da semente que não estão nela. Segunda execução: inseridos = 0.
   ============================================================ */
function migrarV12() {
  const efetivo = soEditor_();
  manutencao_();
  const ss = SpreadsheetApp.getActive(), t0 = Date.now(), rel = { ok: true, criada: false, inseridos: 0, ms: 0 };
  comLock_(function () {
    try {
      rel.criada = !ss.getSheetByName('Cad_Processos');
      const antes = rel.criada ? 0 : lerBruto_('Cad_Processos').length;
      garantirAba_('Cad_Processos'); // aba nova já nasce semeada
      semearProcessos_(); // aba que já existia
      formatarTexto_(ss.getSheetByName('Cad_Processos'), 'Cad_Processos');
      rel.inseridos = lerBruto_('Cad_Processos').length - antes;
      logAtiv_({ nome: 'Editor do projeto', email: efetivo, perfil: 'Editor', hub: '*' }, 'Migração v12', 'Cad_Processos', 'aba criada: ' + (rel.criada ? 'sim' : 'não') + '; inseridos: ' + rel.inseridos, '*');
    } finally {
      rel.ms = Date.now() - t0;
      limparCache_();
    }
  });
  return rel;
}
