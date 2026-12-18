# Process Check v11

## Estado

- Em desenvolvimento. Sem commit.
- Blocos concluídos: Bloco 0 (base), Bloco A (R1), Bloco C (R8), Bloco D (R3), Bloco E (R5) e Bloco F (R2). Blocos documentados nesta atualização: G (R10), H (R9), I, J (R7), K e R12 (migração migrarV11). Não há bloco pendente; a última seção deste documento confirma.
- Testes: tests/lotes/lote11.test.js 74/74; tests/lotes/lote12.test.js 69/69; tests/client11.test.js 24/24; Bloco E: tests/lotes/lote13.test.js 81/81, tests/lotes/lote14.test.js 59/59 e tests/client12.test.js 38/38; Bloco F: tests/lotes/lote15.test.js 193/193 e tests/client13.test.js 46/46.
- A suíte completa (bash tests/run-all.sh) estava verde até o Bloco D, e lint e verificação de duplicados ok até o Bloco D. Ambas devem ser rodadas de novo com o Bloco E antes do Portão 2.

## Bloco 0: base

- `hubCarimba_` (src/Hubs.gs) preenche só o Hub vazio, linha a linha. Hub explícito é mantido.
- Esquema novo: COLS_NOVAS inclui Metas_Ajustes.

## Bloco A: formulário de auditoria (R1)

- Pergunta longa não desloca os botões Conforme / Não conforme / N/A. O texto fica em `<span class="it-t">`, que quebra linha.
- O grupo de botões `.rb` tem largura fixa de 350px no desktop. Até 860px, os botões ocupam a largura toda, com altura mínima de 44px.
- Teste visual `tests/visual/r1.mjs` (fora do run-all.sh): 5 larguras (320, 360, 768, 880, 1280) x 3 idiomas = 15 combinações, todas certas.
- O teste usa o Playwright de `../process-check/e2e` com o Chrome instalado. Variáveis: PC_E2E e PC_CANAL.

## Bloco C: feedback (R8)

### Pesos por pergunta

- Cada pergunta tem dois pesos: Crítico (Sim) ou Importante (Não).
- Rótulo do cadastro: "Peso: Crítico (Sim) ou Importante (Não)".
- A marcação Feedback_Imediato foi unificada no Crítico. Ninguém mais vê nem edita essa marcação; o valor da planilha é preservado até a migração. Tentativa de mudar por chamada direta devolve "Esta marcação não é editável.".

### Histórico de auditorias

- Nova coluna 17 em Auditorias_Historico: Nota_Importantes_Pct. Guarda a nota só dos itens não críticos, arredondada a 0,1. Fica vazia se não houver Importante avaliado.
- O JSON de detalhes não leva mais "imed".

### Geração de pendência por crítico reprovado

- Auditoria com crítico reprovado, por colaborador: se houver pendência não concluída, ela recebe a auditoria (Janela_Fim, Qtd e IDs atualizados numa só escrita).
- Se não houver pendência não concluída, cria pendência com Chave `CRIT|auditoria|colaborador` quando o número de críticos não cobertos chega a FB_MIN_CRITICOS (padrão 1).
- A contagem vale desde o último feedback registrado do colaborador no Hub ou desde FB_CRIT_INICIO (o mais recente), nunca antes de 365 dias. Sem nenhum dos dois, a contagem vale dentro da janela.
- Falha nessa geração vai para o log e não afeta a auditoria.

### Reconciliação

- Com FB_MIN_CRITICOS = 1 e FB_CRIT_INICIO definido, o gatilho diário gera a pendência do crítico que falhou na hora. Só para colaboradores ativos. A operação é idempotente.

### Caminho da nota

- Auditoria com crítico reprovado não conta para a nota.
- As demais auditorias usam a nota dos Importantes (ou a nota geral nas linhas antigas sem a coluna 17) contra a nota de corte.

### Parâmetros de feedback por Hub

- Em Configuracoes, há parâmetros globais (chave `CHAVE`) e por Hub (chave `CHAVE@ID_Hub`):
  - FEEDBACK_MIN_AUDITORIAS (1 a 50)
  - FB_JANELA_DIAS (1 a 365)
  - FB_NOTA_CORTE_PCT (0,1 a 100)
  - FB_MIN_CRITICOS (1 a 50)
  - FB_PRAZO_DIAS (1 a 90)
- Valor inválido é ignorado e vale o do nível acima.
- Funções públicas novas: `getParamsFeedback` e `salvarParamsFeedback` (permissão `config`).
  - Padrão global: só o Admin global.
  - Exceção do Hub: o Admin global ou o Site Leader do Hub.
  - O Hub vem só do servidor.
  - Valor em branco remove a exceção.
- Tela: quadro "Parâmetros de feedback" em Configurações.

### Lista de feedback

- Mostra a hora de cada auditoria.
- Mostra o motivo "Crítico" com os itens críticos reprovados.

### Textos (i18n)

- `client/parts/i18n_12.js` com os trios PT/EN/ES novos.

## Bloco D: cronologia das respostas (R3)

### Captura no formulário

- O formulário guarda o horário de cada resposta (o último clique em cada item), também no rascunho, e envia na finalização junto com o relógio do navegador.

### Validação no servidor

- `validarCronologia_` corrige o desvio do relógio (servidor menos navegador).
- Aceita só horários entre o início da sessão e o fechamento, com tolerância de 2 minutos. O que passa do fechamento dentro da tolerância vira o fechamento.
- Horário inválido é descartado só naquele item. A auditoria nunca é recusada por horário.
- Início da sessão: o Timestamp_Inicio do rascunho válido da mesma chave. Sem rascunho, 12 horas antes do fechamento.

### Armazenamento

- Os horários ficam no JSON de detalhes (coluna 12 de Auditorias_Historico), no campo `t` (yyyy-MM-dd HH:mm:ss, fuso do script). Não há coluna nova.
- Acima de 50.000 caracteres, o JSON é gravado sem horários e o log registra "Cronologia descartada".
- Quando algum horário enviado é descartado, o log registra "Cronologia parcial" com quantos eram válidos. O aviso indica também se faltou o relógio do navegador.

### Detalhe da auditoria

- Com a permissão ver_cronologia (padrão Site Leader e Admin), aparecem a coluna Horário e a linha Duração (do primeiro ao último horário válido; "sem registro" se não houver dois).
- Sem a permissão, o servidor não envia nenhum horário.
- Auditorias antigas mostram "sem registro".

### Textos (i18n)

- `client/parts/i18n_13.js`: Horário/Time/Hora, Duração/Duration/Duración, sem registro/no record/sin registro.

### Testes

- `tests/lotes/lote12.test.js` 69/69.
- `tests/client11.test.js` 24/24 (novo, registrado em `tests/run-all.sh`).
- Lint e verificação de duplicados ok.

## Bloco E: janela de horário por processo (R5)

### Configuração

- Chaves na aba `Configuracoes`: `JANELA_<processo>` (padrão global) e `JANELA_<processo>@<ID_Hub>` (exceção do Hub). Chave cujo processo não existe na lista de processos é ignorada.
- Formato do valor: `HH:MM-HH:MM|dias`, com dias ISO de 1 (segunda) a 7 (domingo), separados por vírgula. Sem `|dias`, vale todos os dias. Horas de 00:00 a 23:59, com início diferente do fim. O início é inclusivo e o fim é exclusivo (às 06:00 a janela já está fechada). Dia repetido ou fora de 1 a 7 torna o valor inválido.
- Faixa que passa da meia-noite (início maior que o fim) vale para o dia em que começa. Exemplo: `22:00-06:00|1` fica aberta de segunda às 22:00 até terça às 05:59.
- A exceção válida do Hub tem prioridade. Sem exceção, vale o padrão global. Valor inválido na planilha é ignorado e vale o nível acima. Padrão global inválido equivale a sem janela.
- "Sem janela" (valor `LIVRE`) existe só na exceção do Hub e libera o processo naquele Hub, mesmo com janela no global. Exceção em branco remove a exceção e volta ao global. Padrão global em branco remove a linha, e o processo fica sem janela.
- Quem edita: o padrão global só o Admin global (ou quem trabalha com os Hubs desligados). A exceção do Hub, o Admin global ou o Site Leader do próprio Hub com a permissão `obrigacoes`. O Hub vem só do servidor. Toda gravação entra no log ("Janelas de horário salvas").

### Bloqueio no servidor

- Auditoria nova fora da janela é recusada com a mensagem "Fora da janela de horário deste processo (HH:MM às HH:MM)." Nada é gravado.
- Rascunho novo fora da janela é recusado com a mesma regra. Atualizar um rascunho que já existe continua livre.
- Liberam a gravação: rascunho iniciado dentro da janela (enquanto válido, ver a seção seguinte) e o perfil com a permissão `auditar_fora_janela` (padrão só Admin). Nesse caso a auditoria é gravada e o log registra "Auditoria fora da janela" com o ID. Cada uso fica registrado.
- A recusa vai para o log como "Auditoria recusada fora da janela", no máximo uma vez a cada 10 minutos por usuário e processo (controle por cache do script). Falha no log não muda a recusa.

### Rascunhos não finalizados

- Decisão do usuário: o rascunho de processo com janela é excluído e registrado como auditoria não finalizada às 23:59 do dia em que foi aberto. Esse registro consta no relatório.
- Vale só para processos com janela efetiva no Hub do rascunho. Processo sem janela, ou com "Sem janela" no Hub, mantém a validade de RASCUNHO_DIAS (3 dias) e não gera registro.
- Regra de validade: o rascunho de processo com janela só vale se o `Timestamp_Inicio` for do dia de hoje (fuso do script). A partir da meia-noite ele está vencido, mesmo que o passo noturno ainda não tenha rodado. Vale o menor prazo entre essa regra e RASCUNHO_DIAS.
- Aba nova `Auditorias_Nao_Finalizadas`, com 9 colunas: ID_Rascunho, Dia, Processo, Doca_Cluster, Auditor_Email, Inicio_Rascunho, Registrado_Em, Origem e Hub. Todas são texto e a aba é só de acréscimo. `Dia` é o dia do início. `Origem` é uma de: "Passo noturno", "Ao retomar", "Ao finalizar" ou "Ao descartar". O JSON das respostas parciais não é copiado.
- O mesmo ID_Rascunho é registrado uma vez só. Rodar o passo duas vezes não duplica.
- Quando roda: no passo noturno (passo "rascunhos não finalizados", que percorre todos os Hubs e fica isolado dos demais passos); no arquivamento do log (src/Log.gs); e na hora, ao retomar o rascunho, ao descartar e ao finalizar a auditoria. Na hora, o servidor já trata como vencido qualquer rascunho desse tipo de dia anterior, então nada passa das 23:59 mesmo que o gatilho atrase.
- Rascunho de hoje e rascunho de processo sem janela não são tocados pelo passo.

### Relatório

- O relatório de auditores ganha a coluna "Não finalizadas" (campo `naoFin`), entre "Auditorias" e "Por semana". Conta os registros da aba nova do auditor no período filtrado, respeitando o filtro de processo e os processos que o perfil vê, mais os rascunhos vencidos que ainda estão na aba de rascunhos. O mesmo ID nunca conta duas vezes.
- A saída ganha `totalNaoFin`, a soma das linhas. Cada Hub vê só os próprios registros.

### Interface

- Configurações: quadro "Janela de horário por processo" (`#cfgJanela`), com uma linha por processo (Início, Fim e os dias Seg a Dom). Na seção da exceção do Hub há a opção "Sem janela". As seções de padrão global e de exceção do Hub aparecem conforme a permissão do perfil. Erros do servidor aparecem na linha do processo.
- Matriz: aviso "Fora da janela de horário agora: <processo> (HH:MM às HH:MM)" para os processos do usuário que estão fechados neste momento.
- Formulário: aviso no topo para o processo escolhido. Quem tem `auditar_fora_janela` vê que pode auditar mesmo assim e que a auditoria fica registrada.
- O aviso usa o relógio do navegador, convertido para o fuso do script (campo `tz` do bootstrap, via Intl). O aviso só informa. Quem decide é o servidor.
- O bootstrap ganha o campo `janelas` (janela efetiva do Hub, só dos processos que o usuário pode auditar e que têm janela) e o campo `tz`.

### Textos

- `client/parts/i18n_14.js`, com trios PT, EN e ES para o quadro, os avisos, os erros e a coluna "Não finalizadas".

### Testes

- `tests/lotes/lote13.test.js`: 81/81. Função pura de janela, permissões e isolamento por Hub, recusa e liberação na auditoria e no rascunho, limitação do log, `LIVRE` e rascunho iniciado dentro da janela.
- `tests/lotes/lote14.test.js`: 59/59. Rascunhos vencidos, registro por origem, passo noturno, relatório de auditores (sem dupla contagem e com isolamento por Hub) e casos negativos.
- `tests/client12.test.js`: 38/38. Quadro de configurações por perfil, avisos da Matriz e do formulário, coluna "Não finalizadas" e textos PT/EN/ES.
- Contagens executadas nesta atualização, sobre o código atual.

## Bloco F: meta de rotina, dispensas e exceções por pessoa (R2)

### Meta de rotina

- Colunas novas em `Metas`: 13 Frequencia (Diario ou Semanal), 14 Modo (Livre, Rodizio ou Todos) e 15 Dias_Semana (1 a 7).
- Frequência vazia = meta de período antiga, sem mudança.
- Rotina tem início obrigatório e fim opcional. O cálculo olha até 35 dias.
- Diária: mínimo por dia.
  - Livre conta cada repetição.
  - Rodízio só conta processo ainda não coberto no ciclo. Repetida é gravada, avisa e não conta. Dia pulado não reinicia o ciclo.
  - Todos exige, no dia, todos os processos da lista no mesmo dia.
- Semanal: quantidade na semana ISO, contando só dias ativos. Só Livre e Rodízio.
  - Dispensa reduz a quantidade da semana proporcionalmente, arredondando para cima.

### Dispensas e exceções (aba Metas_Ajustes)

- Aba nova `Metas_Ajustes`, com 14 colunas: ID_Ajuste, ID_Meta, Tipo, Email, De, Ate, Processos, Modo, Quantidade, Dias_Semana, Motivo, Criado_Por, Criado_Em e Hub.
- Dispensa: da pessoa, sem meta. ID_Meta é sempre "*". Email é de um auditor ou "*" para todos. De e Até são obrigatórios.
- Exceção por pessoa (Tipo Pessoa): de uma meta de rotina, para a pessoa alvo da meta. Muda quantidade, modo, processos ou dias. Ao menos um campo é obrigatório. Período é opcional.
- Quem gere e vê: só Site Leader e Admin (função `podeAjustes_`: permissão `metas` e perfil Site Leader ou Admin). Só para quem audita (usuário ativo com a permissão `auditar`).

### Funções e cache

- Funções públicas novas: `salvarAjusteMeta`, `excluirAjusteMeta` e `avisoRotina`.
- `avisoRotina` tem cache por usuário e processo na versão dos dados, de 10 minutos.
- O relatório de auditores devolve `podeAjustes` e, só para quem pode, `ajustes`.
- Gravações de meta e de ajuste recalculam o progresso fora da trava. Se o recálculo falhar, a gravação vale e a tela pede para atualizar.

### Regras decididas na revisão

- Meta por pessoa com início dentro de uma dispensa da pessoa é recusada: ao criar, ao mudar o início e ao trocar a pessoa.
- Quem não é Site Leader ou Admin recebe a mensagem "Informe a data inicial.", a mesma de data inválida (ajustado na Fase 3).
- Excluir meta com exceções, por quem não é Site Leader ou Admin, é bloqueado com aviso.
- O Site Leader ou Admin que exclui a meta apaga as exceções junto. A meta sai primeiro. Falha nas exceções é registrada e a exceção órfã não conta.
- Editar uma meta de rotina para Período, ou trocar o tipo ou o alvo, apaga as exceções dela junto. Isso só é permitido a Site Leader ou Admin quando há exceções. A contagem vai para o log.
- Cumprimento conta todas as auditorias finalizadas da pessoa, independente do escopo de quem consulta.
- Dias positivos nas telas Auditores e metas: últimos 30 dias.

### Interface

- Modal da meta: Frequência, Modo e Dias da semana.
- Caixa de metas: status do dia (Pendente, Cumprida, Não cumprida, Dispensado, Fora da vigência, Futuro) e "X de Y dias positivos (30 dias)".
- Seção "Ajustes e dispensas" (só Site Leader e Admin), com Novo ajuste e Excluir.
- Minhas metas: "Hoje: X de Y" ou "Esta semana: X de Y", "Faltam", "Repetidas (não contam)" e as marcas dos últimos 7 dias ou semanas.
- Aviso no formulário (`#avRot`, role=status) para processo repetido no Rodízio e para o que falta no Todos no dia.
- Textos em `client/parts/i18n_15.js` (PT, EN e ES).

### Testes

- `tests/lotes/lote15.test.js`: 193/193.
- `tests/client13.test.js`: 46/46. Registrado em `tests/run-all.sh`.

### Limites conhecidos

- Leitura de dado inválido na planilha (dias ou quantidade não numéricos, Frequência ou Modo desconhecidos) é ignorada sem `falhaLog_`.
- Sem retenção para `Metas_Ajustes` e `Auditorias_Nao_Finalizadas`.
- Semanal usa a regra do primeiro dia ativo da semana.
- Minhas metas semanal lê 7 semanas.
- `excluirMeta` não tem desfazer e apaga as exceções linha a linha.
- O ramo de edição de ajuste do servidor não tem botão na tela (sem edição pela interface).
- Ajuste de pessoa removida do cadastro não pode ser excluído pela tela.
- O Admin global valida a pessoa contra todos os Hubs.
- Os nomes de perfil Site Leader e Admin estão fixos em `podeAjustes_`.
- `salvarMeta` e `naoCumpriram_` usam `ativo_` (Status vazio conta como ativo). `salvarAjusteMeta` usa `usuarioAtivo_`.
- A lista de ajustes não tem paginação.

## Bloco G: gatilhos e saúde das rotinas (R10)

### Tela de gatilhos no relatório por e-mail

- Quadro "Gatilhos agendados" na tela do relatório por e-mail (`erGatilhosHtml` em `client/parts/p6.js`). O servidor monta os dados em `emailRelOut_` (`src/EmailRelatorio.gs`) só para o Admin global.
- Uma linha por rotina de `GATILHOS_ROTINAS` (`src/EmailRelatorio.gs`), na ordem da tela:
  - `rel`: envio agendado do relatório (`enviarRelatoriosAgendados`, 22h).
  - `noturno`: passo noturno (`passoNoturno`, 22h).
  - `log`: arquivamento do log (`arquivarLog`, 3h, constante `HORA_ARQUIVO_LOG`).
- Situação: ligado, desligado ou desconhecido. Desconhecido quer dizer que a consulta ao Google falhou. Nesse caso a tela mostra "Não foi possível consultar os gatilhos agora." e não dá aviso de falta.
- Última execução: lida das propriedades `ULT_EXEC_REL`, `ULT_EXEC_NOTURNO` e `ULT_EXEC_LOG`. Cada uma é gravada por `gravarUltExec_` como JSON com data, resultado e detalhe de até 300 caracteres.
- O bloqueio de 1 hora das rotinas usa outras chaves (`ULT_AGENDADO` e `ULT_NOTURNO`). As `ULT_EXEC_*` servem só para a tela.
- Aviso "Gatilho faltando" (com `role="alert"`) quando `REL_AGENDA_LIGADA` é `Sim` e o gatilho do `rel` ou do `noturno` está desligado (`gatilhoFaltando_`).

### Reinstalar gatilhos e ligar ou desligar o envio agendado

- Botões "Reinstalar gatilhos" (`reinstalarGatilhos`) e "Ligar envio agendado" / "Desligar envio agendado" (`alternarAgendamentoRel`).
- Ambos exigem a permissão `email_rel`, o Admin global (`exigirGlobal_`) e o perfil Admin ou Site Leader (`exigirGestorAgenda_`, pela função `perfilGereAgenda_`). A restrição de perfil é decisão do usuário.
- `reinstalarGatilhos` recria só os gatilhos que faltam. O do `rel` entra só se `REL_AGENDA_LIGADA` for `Sim`. Se a consulta ao Google falhar, nada é criado. Nada é reinstalado sozinho: só quando o botão é clicado.
- `alternarAgendamentoRel(true)` cria primeiro o gatilho do passo noturno, se faltar, e depois o do relatório. `alternarAgendamentoRel(false)` remove só o do relatório; o passo noturno continua.
- A intenção fica em `REL_AGENDA_LIGADA` (`Sim` ou `Não`). Se essa gravação falhar, a tela avisa que a intenção não foi salva e que o aviso de gatilho faltando pode não aparecer depois.
- As duas ações entram no log (`regSeguro_`).

### Selo de gatilho faltando no menu

- O pulso (`src/Online.gs`) chama `seloGatilhos_` (`src/EmailRelatorio.gs`), que devolve o campo `gatilhosFalta`. O resultado fica em cache de 10 min (`SELO_GATILHOS_S`). Com algum estado desconhecido, o cache dura 1 min (`SELO_GATILHOS_DESCONHECIDO_S`).
- O selo aparece no item `cfg` do menu (`client/parts/p5.js`, rota `cfg`). Vale para quem tem `email_rel` e não está em Hub sem visão global.

### Portão do agendado: 1 registro por hora por rotina e evento

- `logPortao_` (`src/EmailRelatorio.gs`) grava no `Log_Atividade` no máximo um evento por hora para cada par de rotina e evento. A chave de cache é `gat:log:<evento>:<rotina>`, com 3600 s.
- Eventos afetados: "Rotina agendada adiada" (gatilho disparado antes das 22h) e "Rotina agendada bloqueada" (segunda execução dentro de 1 hora).
- Se o cache falhar, a falha é contada e o evento não é gravado. O bloqueio de 1 hora continua valendo, porque usa outra chave.
- Erro inesperado de rotina (`falharRotina_`) não passa por esse limite: sempre grava "Rotina agendada com erro".

### Eventos do Sistema vão só para o Log de atividade

- Mudança de comportamento: `logSistema_` (`src/EmailRelatorio.gs`) grava só em `Log_Atividade`, com ator Sistema e Hub `*`. Não grava mais em `Log_Permissoes`.
- Vale para todos os eventos do Sistema, inclusive "Falha ao arquivar o log" (`src/Log.gs`, em `arquivarLog`).
- Eventos de usuário continuam nos dois logs, porque `registrar_` (`src/Code.gs`) grava em `Log_Permissoes` e em `Log_Atividade`.
- Entradas antigas do Sistema que já estão em `Log_Permissoes` continuam lá. A mudança não as move.

### Diagnóstico de Hub (somente leitura)

- `diagnostico()` (`src/Acessos.gs`) devolve `r.hubColunas`, calculado por `hubColunasDiag_`. Para cada aba de `HUB_ABAS` (`src/Hubs.gs`) que existe na planilha, traz:
  - `aba`: nome da aba.
  - `esperada`: posição da coluna Hub que o código grava.
  - `achada`: posição do cabeçalho "Hub" na linha 1 (0 = não existe).
  - `ok`: `true` se `achada` for igual a `esperada`.
  - `semHub`: linhas com dado na coluna A e célula do Hub vazia. Vale -1 se a leitura falhou; nesse caso há o campo `erro`.
- Contexto do problema relatado: a escrita grava o Hub pela posição fixa (`HUB_ABAS`), e a leitura acha a coluna pelo nome do cabeçalho. Se as duas coisas não batem, a leitura procura o Hub numa coluna que a escrita não preencheu.
- Somente leitura: a função só lê a linha 1, a coluna A e a coluna esperada. Não grava nada. Antes de ler, `diagnostico()` chama `manutencao_` (`src/Code.gs`), que só verifica permissão.

Como rodar no editor:

1. Abra o editor do Apps Script do projeto, vinculado à planilha.
2. No seletor de funções, escolha `diagnostico` e clique em Executar. Autorize se o editor pedir.
3. Abra os registros de execução (menu Exibir, Registros, ou o painel de execuções, em editores mais novos).
4. Procure a linha JSON que começa com `{"abas":`. Em `hubColunas` há uma entrada por aba. O valor devolvido não aparece na tela do editor; o que aparece é esse registro.
5. Se a execução falhar com "Acesso negado.", a conta do editor não é Admin global cadastrado em `Cad_Usuarios`.

O que fazer se `ok` for `false`:

- Não rode migração, `hubCarimba_` nem o setup em cima dessa aba até entender a divergência.
- Compare `achada` com `esperada` e com a ordem de colunas da aba em `ABAS` (`src/Code.gs`). O cabeçalho "Hub" da planilha deve estar na coluna `esperada`.
- Se `achada` for 0, a aba não tem cabeçalho "Hub".
- Se `semHub` for maior que 0, há linhas com Hub vazio. `hubCarimba_` preenche só o Hub vazio (Bloco 0), mas isso só é seguro depois que a coluna estiver na posição certa.
- Não corrija por tentativa. Confirme qual posição está certa, mova a coluna ou ajuste o código com essa definição e avise quem mantém o projeto.

### Limites conhecidos

- O evento "Agendamento com envios parciais" fica só no Log de atividade, mas o detalhe de cada envio parcial (registro "Relatório por e-mail enviado", com "Parcial: a meta diária não pôde ser carregada") continua no Log de permissões, que é para onde a mensagem aponta.
- Entradas antigas do Sistema em `Log_Permissoes` não são movidas para `Log_Atividade`.

## Bloco H: e-mail detalhado (R9)

### Seção por auditor

- `secaoAuditores_` (`src/EmailDetalhe.gs`) monta a seção. Ela sai para quem tem a tela `auditorias` ou `auditores`, e só quando há auditorias no período.
- Colaborador aparece só com `ver_nomes`. Início, fim e duração aparecem só com `ver_cronologia`.
- As linhas são agrupadas por auditor (`blocosPorAuditor_`), com quantidade e média por auditor.

### Meta diária: quem não cumpriu

- `secaoMetaDia_` (`src/EmailDetalhe.gs`) sai só para quem tem a tela `auditores`.
- Lista as pessoas com meta diária ativa no dia que ainda não cumpriram (`naoCumpriram_`). Se não houver meta diária ativa, a seção não sai. Se todas cumpriram, a seção diz "Todos cumpriram a meta diária.".

### Falha ao carregar a meta

- Se a meta não carregar, a seção não é omitida. O e-mail mostra um aviso visível em vermelho: "Não foi possível carregar a meta diária; não interprete a ausência como cumprimento.".
- A falha vai para `falhaLog_` e o envio sai marcado como parcial, o que entra na contagem da execução agendada.

### Cronologia das auditorias

- Célula de horário vazia mostra "-". Duração sem dois horários válidos também mostra "-".
- Célula com JSON ilegível mostra "?" nos três campos (início, fim e duração).
- "?" não é o mesmo que "sem registro", que é a versão da tela.

### Tamanho do e-mail

- Acima de 95 KB (`EMAIL_HTML_MAX`, 95 x 1024 bytes em UTF-8), o e-mail sai completo com aviso e link para o sistema no topo. Nada é cortado.
- Se o `MailApp` recusar por tamanho, o envio é refeito na hora na versão resumida (`resumir`). A versão resumida tem só o título e a quantidade e média por auditor, com aviso e link no topo.
- A detecção (`erroDeTamanho_`) procura mensagens de tamanho ou limite. Cota e destinatário não contam. Erro genérico conta como tamanho quando passa de 200 KB.
- O reenvio resumido é registrado como "Relatório por e-mail enviado resumido" (`registrar_`, nos dois logs) e contado em `resumidos` na última execução.

### Lote das 22h e retomada

- O lote tem prazo de 240 s (`LOTE_PRAZO_MS`), contado desde o início da execução.
- Quem não couber vai para `REL_PENDENTES` (propriedade com dia, e-mails e número de retomadas). Se a retomada não puder ser agendada, esses envios viram falha visível.
- A retomada é feita por `retomarRelatoriosAgendados`, um gatilho de uso único criado 5 min depois (`RETOMADA_ESPERA_MS`).
- No máximo 5 retomadas por dia (`RETOMADA_MAX_DIA`). Esgotado o limite, os pendentes são descartados com log ("Retomada do relatório esgotada").
- Pendentes de outro dia são descartados com log ("Retomada do relatório descartada") e não são enviados.
- Propriedade de pendentes ilegível também é descartada com log.

### Limites conhecidos

- A moldura do e-mail tem 600 px: `width="600"` e `width:600px;max-width:100%` (`src/EmailRelatorio.gs`). Em clientes que ignoram `max-width`, ela não encolhe em telas de 360 px.
- As datas não quebram linha (`nowrap`).

## Bloco I: tela de Acessos

### Abas agrupadas

- `AC_GRUPOS` (`client/parts/p4.js`) reúne as abas de Acessos. O grupo "Pessoas" traz Autorizações e Usuários. O grupo "Perfis e permissões" traz Perfis de acesso e Segurança. Regras de auditoria, Hubs e Histórico de alterações ficam sem rótulo de grupo.
- O rótulo da aba de perfis é "Perfis de acesso" (`AC_NOME`).
- Cada grupo com rótulo é um `div` com `role="group"` e `aria-labelledby` apontando para o rótulo. O contêiner das abas tem `role="group"` e nome "Seções de Acessos".

### Regras de auditoria: Audita e Vê

- `regraPartes` (`client/parts/p8.js`) monta o resumo em duas partes:
  - "Audita:": próprio time, outros times, turnos, cores e símbolos e processos.
  - "Vê:": resultados do próprio time e histórico, conforme `Ver_Outros`.
- As duas partes aparecem como prévia no editor de regras (`data-prev="audita"` e `data-prev="ve"`).
- Avisos do editor: sem próprio time e sem outros times, a regra não deixa o líder auditar ninguém. Com "histórico dos times que pode auditar" e sem "outros times", a opção não tem efeito.

## Bloco J: menu lateral recolhível (R7)

### Funcionamento

- As seções Operação, Análise e Administração (`NAV` em `client/parts/p1.js`) recolhem e expandem pelo cabeçalho (`navCabecalho`, `navAlternar`).
- A preferência fica no localStorage, na chave `pcNavFechadas` (`NAV_CHAVE`). É só visual: não vai ao servidor e não muda acesso nem permissão.
- A seção da tela atual fica sempre aberta, e o cabeçalho dela fica desabilitado (`aria-disabled`). Ao ir para uma tela, a seção dela abre e a escolha é gravada (`navAbrirDe`).
- Selo de atenção no cabeçalho: com a seção recolhida e itens que precisam de atenção, aparece um selo com a soma. Se só há gatilho faltando, o selo mostra "!". O nome acessível do cabeçalho descreve o total.

### Menu de ícones

- No modo de ícones (`body.col`), os cabeçalhos de seção ficam com `visibility:hidden` (`src/Styles.html`) e saem da ordem de Tab.

## Bloco K: visão de auditorias

### Ver_Outros: todos

- `VER_OUTROS` (`src/Regras.gs`) passa a aceitar `todos`, além de `proprias` e `time`.
- Na coluna `Ver_Outros` de `Cad_Regras_Lider`, `todos` corresponde à opção "De outros times: todos os times" do editor de regras (`client/parts/p8.js`). Valor fora da lista deixa a regra inválida (falha fechada).
- Com `todos`, o líder vê as auditorias de todos os times. A decisão de visibilidade fica em `visaoLider_` (`src/Regras.gs`).

### Próprias auditorias

- Em `visaoLider_` (`src/Regras.gs`), a auditoria que o próprio líder fez fica sempre visível, com os colaboradores e líderes daquela auditoria, mesmo com `Ver_Proprio` desmarcado.
- Auditoria com e-mail do auditor é comparada pelo e-mail.
- Auditoria antiga, sem e-mail, é comparada pelo nome, e só quando não há homônimo. O homônimo é calculado em `src/Relatorios.gs`: outro usuário ativo do Hub com o mesmo nome. Havendo homônimo, a auditoria antiga não é tratada como própria (falha fechada).

## R12: migração (migrarV11)

Arquivo: `src/MigracaoV11.gs`. Função pública: `migrarV11()`. Ela é idempotente: rodar de novo completa o que falta e não repete o que já foi feito.

### Como rodar

- Só pelo editor do Apps Script do projeto, vinculado à planilha. `soEditor_` (`src/Hubs.gs`) recusa a execução fora do editor, com "Acesso negado: rode esta função no editor do Apps Script.".
- Só Admin global. `manutencao_` (`src/Code.gs`) exige perfil Admin e, com Hubs ligados, Admin global. Se `Cad_Usuarios` estiver vazia, só o dono do projeto passa.
- Sob trava: a execução inteira roda dentro de `comLock_` (`src/Code.gs`). A trava espera até 15 s. Se estiver ocupada, a função para sem gravar, com "Sistema ocupado. Tente novamente em instantes.".
- Rodar fora do horário de auditoria. Enquanto a migração roda, a trava segura as gravações das auditorias.
- Prazo interno: `V11_PRAZO_MS` (5 min). É conferido antes de cada passo, a partir do segundo. Estourado o prazo, a migração para com relatório parcial ("Migração v11 parcial até o passo X") e devolve `prazoEsgotado`. Rodar de novo retoma o que falta.
- Retorno: o relatório `rel` traz `ok`, `passo` (último passo iniciado), `ms` e, por passo, os campos das seções abaixo. Em erro de execução, traz `erro`.

### Passos e o que cada um devolve

1. Cópias de segurança (`rel.backups`: `criados`, `abas`, `puladas`).
   - Cópia por inteiro de Cad_Processos_Perguntas, Cad_Perfis, Configuracoes e Metas.
   - De Auditorias_Historico, só ID_Auditoria, Timestamp e Nota_Importantes_Pct, por valores (a coluna vai como texto antes).
   - Nome: `bkp_v11_<aba>_<aaaammdd>`. Pula só a aba que já tem cópia do mesmo dia.
   - Depois, a conferência do cabeçalho nas abas lidas por posição. Divergência em qualquer uma devolve `ok: false` com `divergencias` (aba, coluna, esperado e achado) e para ali. As cópias já foram criadas antes da conferência; nada além delas é gravado. Colunas novas vazias (Metas 13 a 15 e Auditorias_Historico 17) não contam como divergência.
2. Colunas e abas novas (`rel.esquema`: `abasCriadas`, `colunasAcrescentadas`, `detalhe`, `reparadas`).
   - Cria `Metas_Ajustes` e `Auditorias_Nao_Finalizadas` se faltarem, e acrescenta as colunas 13 a 15 de Metas e a 17 de Auditorias_Historico.
   - Coluna nova com cabeçalho vazio mas com dados (código v11 publicado antes da migração) recebe o nome e é listada em `reparadas` (aba, coluna e nome).
3. Feedback_Imediato vira Requisito_Critico (`rel.criticos.convertidos`).
   - Linha com Feedback_Imediato = Sim passa a Requisito_Critico = Sim, numa gravação só da coluna. Feedback_Imediato não é alterado.
   - Grava a marca `V11_CRITICOS_CONVERTIDOS` em Configuracoes, com a data de hoje. Com a marca, o passo não roda de novo e devolve 0. Assim, um Crítico tirado depois continua tirado.
4. ver_cronologia no Site Leader (`rel.perfil.siteLeaderAtualizado`).
   - Acrescenta `ver_cronologia` às permissões gravadas do perfil Site Leader em Cad_Perfis, se faltar. Devolve quantas linhas mudaram.
5. Padrões de feedback (`rel.feedback`: `padroesGravados`, `critInicioGravado`, `critInicioInvalido`).
   - Grava, só das chaves que faltam: FEEDBACK_MIN_AUDITORIAS (3), FB_JANELA_DIAS (30), FB_PRAZO_DIAS (7) e FB_MIN_CRITICOS (1).
   - FB_NOTA_CORTE_PCT não é gravado: sem valor, a nota de corte segue a nota média.
   - FB_CRIT_INICIO recebe a data de hoje, como texto, se a chave faltar ou se o valor estiver vazio ou inválido (fora do formato aaaa-mm-dd). Conta em `critInicioGravado` ou `critInicioInvalido`.
6. Nota_Importantes_Pct dos últimos 30 dias (`rel.notas`: `calculadas`, `ilegiveis`, `semImportante`).
   - Preenche só as células vazias das auditorias dos últimos 30 dias, numa gravação só da coluna. A janela é a constante FB_JANELA (30), não o parâmetro FB_JANELA_DIAS de cada Hub.
   - Item antigo com `imed` verdadeiro conta como crítico e fica fora da nota dos Importantes. JSON ilegível vai para `ilegiveis`. Sem Importante avaliado, a célula fica vazia e vai para `semImportante`.
7. Relatório agendado (`rel.relatorio`: `destinatariosAtivos`, `agendaPropriedade`).
   - Só informa: conta os destinatários ativos de Cad_Relatorio_Email e mostra o valor de REL_AGENDA_LIGADA (`null` se nunca foi gravada).
   - Não grava nada e não liga o envio.
8. Fechamento (`rel.avisos`, `rel.gatilhos`).
   - `rel.avisos.pendenciasImediatasAbertas` conta as pendências imediatas antigas ainda abertas (chave IMED, não concluídas). Elas passam a receber também os críticos novos.
   - `rel.gatilhos` lê o estado dos gatilhos, sem alterar nada.
   - Grava o log "Migração v11" com o resumo (cortado em 900 caracteres).
   - No fim, em sucesso ou erro, limpa o cache (`limparCache_`).

Log da execução: "Migração v11 iniciada" no início; "Migração v11 parcial até o passo X" em prazo ou erro; "Migração v11 interrompida: cabeçalho divergente" em divergência; "Migração v11" com o resumo no fim.

### Segunda execução

- No mesmo dia, as contagens de gravação voltam a zero: `backups.criados` = 0 (com as 5 abas em `puladas`), `esquema.colunasAcrescentadas` = 0, `criticos.convertidos` = 0, `perfil.siteLeaderAtualizado` = 0, `feedback.padroesGravados` = 0, `feedback.critInicioGravado` = 0 e `notas.calculadas` = 0.
- Em outro dia, o passo 1 cria cópias novas com a data nova. Os demais passos continuam zerados.

### Se vier ok:false com divergencias

- Corrigir o cabeçalho à mão (ou chamar o suporte) e rodar `migrarV11` de novo.
- Relacionar com o problema de Hub não gravado: antes de corrigir, conferir `diagnostico()` em `r.hubColunas` (Bloco G, "Diagnóstico de Hub"). A leitura do Hub depende da posição do cabeçalho, então a divergência de cabeçalho pode ser a mesma causa.

### Ordem de publicação

1. Publicar o código.
2. Rodar `migrarV11` logo em seguida, antes de usar as telas novas. O código v11 numa planilha não migrada pode dar erro ao gravar metas.
3. Rodar `diagnostico()` e conferir `r.hubColunas`.
4. Ligar o envio agendado na tela, se desejado.
5. Rodar `reinstalarGatilhos`.

### Volta para a v10.10

- Reimplantar a v10.10. As colunas novas ficam no fim das abas e são ignoradas.
- Para desfazer a unificação no Crítico, restaurar a coluna Requisito_Critico a partir de `bkp_v11_Cad_Processos_Perguntas_<aaaammdd>`, pelo ID da pergunta. Não restaurar a aba inteira, para não perder edições feitas depois.

### Testes

- `tests/lotes/lote20.test.js`: 41 testes. Cobrem o acesso (só editor e Admin global), as cópias, a segunda execução, cada passo e a marca de Críticos.
- `tests/golden/esquema.json`: gerado do esquema atual, porque não havia registro da v10. Congela as chaves `abas`, `permissoes`, `telas`, `perfisBase`, `hubAbas` (HUB_ABAS), `textoCols` (TEXTO_COLS) e `colunasNumericas` (COLUNAS_NUMERICAS).
  - Testes ligados: HUB_ABAS não muda de posição; TEXTO_COLS e COLUNAS_NUMERICAS só crescem; e o invariante da posição do Hub (a posição gravada do Hub, em cada aba de HUB_ABAS, é a do cabeçalho Hub em ABAS).
  - Regravar com `GERAR_GOLDEN=1` só em mudança intencional.
- `tests/perf11.test.js` (em `tests/run-all.sh`): 20 mil auditorias nos últimos 29 dias e 200 destinatários.
  - Envio: limite de 800 mil células lidas (medido cerca de 655 mil). Com 200 destinatários, o custo não passa de 1,5 vez o de 10.
  - Feedback noturno: limite de 360 mil células (medido cerca de 320 mil) e menos de 10 s.

### Limites conhecidos

- O passo 1 faz as cópias antes da conferência do cabeçalho. Em divergência, as cópias ficam na planilha.
- O prazo de 5 min é conferido só entre passos: um passo longo pode passar desse tempo.
- A recusa por trava ocupada acontece antes de qualquer gravação, mas depois das checagens de acesso.
- `prepararHist_` (`src/Code.gs`) não renomeia mais o cabeçalho de Auditorias_Historico: completa só as células vazias e recusa a gravação se divergir (corrigido na Fase 3).
- Código antigo apenas apontado, sem mudança:
  - `listarCadastro` (`src/Cadastros.gs`) sem uso na tela (só nos testes).
  - Classe `td.cell-ell` (`src/Styles.html`) sem uso.
  - Classe `.skip` (`src/Styles.html`) sem uso, só aparece na regra de impressão.
  - `gerarFbImediato_` mantida (ver Limites conhecidos e pontos em aberto).

## Passos de publicação

A completar no Portão 2.

- Bloco E: a aba `Auditorias_Nao_Finalizadas` é criada na primeira gravação e pela migração v11 (seção R12). Conferir na planilha publicada que ela existe, com o cabeçalho de 9 colunas.
- Bloco E: conferir que o gatilho diário do passo noturno está instalado na planilha publicada (função em src/EmailRelatorio.gs que instala ou recria o gatilho, às 22h). O registro dos rascunhos que ninguém retomou, descartou ou finalizou depende do passo noturno e do arquivamento do log.
- Bloco E: rodar a suíte completa (`bash tests/run-all.sh`) antes da publicação. Nesta atualização só os três lotes do bloco E foram executados.
- Bloco F: a aba `Metas_Ajustes` e as colunas 13 a 15 de `Metas` são criadas por `garantirAba_` na primeira gravação e pela migração v11 (seção R12). Conferir na planilha publicada que a aba tem 14 colunas e que `Metas` tem as colunas 13 a 15.
- Publicação (Bloco G): depois de publicar e de rodar `migrarV11` (ordem na seção R12), rodar `diagnostico()` para conferir `r.hubColunas` e, por último, rodar `reinstalarGatilhos` no editor (o projeto tinha 0 acionadores).
  - `reinstalarGatilhos` recria o gatilho do relatório só se `REL_AGENDA_LIGADA` for `Sim`. Se o envio agendado deve voltar, ligue-o pela tela antes de reinstalar.
  - A conta do editor precisa passar nas checagens de `reinstalarGatilhos`: `email_rel`, Admin global e perfil Admin ou Site Leader.
  - Em `r.hubColunas`, cada aba deve ter `ok` igual a `true`. Se algum for `false`, seguir o procedimento do Bloco G antes de publicar.

## Limites conhecidos e pontos em aberto

- FEEDBACK_MIN_AUDITORIAS é editável em dois lugares: na tela antiga de configurações e no quadro novo "Parâmetros de feedback".
- `gerarFbImediato_` (src/Feedback.gs) ficou sem chamador após a unificação. Foi mantido por regra: código antigo só é apontado.
- Botões de rádio do formulário sem role radiogroup (pré-existente).
- Feedback_Registros é carimbado com o Hub de quem registra.
- Admin com Hub "*" em src/Acessos.gs:200 (achado MEDIUM pré-existente).
- Migração R12 (migrarV11): requisitos atendidos; ver a seção R12.
- Horários marcados antes do primeiro salvamento do rascunho (por exemplo, antes de escolher a doca ou o colaborador) e mais de 2 minutos antes dele são descartados. Ficam no log como "Cronologia parcial".
- O auditor controla os horários enviados dentro da janela da sessão (limite de integridade aceito na decisão D2). Com rascunho, a janela pode chegar a 3 dias (RASCUNHO_DIAS).
- Rascunho retomado em outro aparelho com relógio diferente pode perder horários.
- O limite de 50.000 caracteres é igual ao da célula do Sheets. A revisão de desempenho sugeriu 45.000 como folga; mantido o valor aprovado. Se o formulário sem horários já passar desse tamanho, a gravação falha como antes (pré-existente).
- `gravarConfig_` (src/Cadastros.gs) compara a chave sem trim (anterior ao bloco).
- `foraDaJanela_` (src/Janela.gs) não trata falha de leitura da configuração.
- Chave `JANELA_` com nome de processo inexistente é ignorada sem aviso.
- O throttle de recusa grava o cache antes do log (`logRecusaJanela_`). Se o log falhar, a recusa não volta a ser registrada por 10 minutos.
- Salvar sem mudança ainda grava log.
- O aviso do formulário não considera se há rascunho válido.
- `S.janelas` não se atualiza no cliente depois de salvar. Só muda ao recarregar a página.
- O passo noturno das 22h só registra no dia seguinte. O relatório já conta os vencidos na hora.
- A janela é avaliada no momento da verificação, não no do início da auditoria.
- A aba nova não tem retenção, e `naoFinPorAuditor_` lê a aba inteira.
- `totalNaoFin` soma só os auditores listados.
- Rascunho sem Hub com Hubs ligados é pulado.
- Origem sem validação de valores.
- O formatador Intl é recriado a cada desenho.
- Catch silencioso antigo na limpeza de rascunhos em src/Log.gs (anterior ao bloco).
- Cronologia é autodeclarada pelo navegador, dentro da sessão. Não usar a duração como prova disciplinar.
- Rascunho aberto dentro da janela pode ser finalizado depois dela, no mesmo dia, sem log específico.
- Contagens da tela de auditores são do Hub inteiro, fora do escopo de quem consulta (decisão do Bloco F).
- Nota dos Importantes usa 30 dias fixos (FB_JANELA, src/Feedback.gs), não a janela por Hub (FB_JANELA_DIAS).

## Blocos pendentes

- Bloco F: documentado acima.
- Blocos G, H, I, J e K: documentados acima.
- R12 (migração migrarV11): documentado acima.

## Fase 3: endurecimento e correções de segurança

### Verificações

- Suíte completa (`bash tests/run-all.sh`): saída 0, nenhuma falha. Inclui os testes de servidor, de cliente e os lotes de `tests/lotes`.
- Lint: ESLint direto (`node node_modules/eslint/bin/eslint.js --no-eslintrc --env es2021 --rule "no-undef: 0" --ext .gs src`), sem erros. `npm run lint` falha no Windows pelas aspas do script.
- Duplicados (`tests/duplicados.test.js`): ok, sem declarações duplicadas entre os .gs.
- Desempenho (`tests/perf10.test.js`, 3000 registros e 600 pendências), igual à v10.10: registrar 33.377 células, listar 15.257 e bootstrap 12.161.
- Inventário e golden (Fase 0a): 68/68.
- Migração rodada duas vezes: coberta por `tests/lotes/lote20.test.js` (41/41). Na segunda execução, as contagens de gravação voltam a zero.
- Teste de volta v11 -> v10.10 -> v11: 56/56 (verificação feita uma vez com um script fora do repositório, que carrega o código do commit 3ca8567 sobre a planilha migrada; não faz parte da suíte).
  - Metas de rotina não aparecem na v10.10, porque não têm fim. Os dados ficam intactos.
  - Auditorias gravadas pela v10.10 ficam sem Nota_Importantes_Pct até rodar `migrarV11` de novo, que só preenche os últimos 30 dias.
- Varredura claude-security: não rodou. A sessão não tinha a ferramenta de workflows, e ela só lê commits. No lugar, foi feita revisão de segurança consolidada: 0 crítico, 0 alto.

### Correções

1. Rascunho (`src/Auditoria.gs` e `src/Janela.gs`):
   - A chave do rascunho é validada contra o cadastro antes de gravar (`erroChaveRascunho_`, em `src/Auditoria.gs`): doca ou cluster cadastrado, ou colaborador ativo do Hub do contexto.
   - Limite de 50 rascunhos abertos por usuário (`RASCUNHO_MAX_USUARIO`, em `src/Auditoria.gs`). Ao atingir o limite, a gravação é recusada.
   - A exclusão de rascunhos apaga as linhas em faixas contíguas (`apagarLinhasEmFaixas_`, em `src/Janela.gs`), de baixo para cima.
2. Dispensa escondida (`src/Metas.gs`):
   - Para quem não é Site Leader nem Admin (`podeAjustes_`), o dia dispensado sai como "Fora da vigência", com a quantidade da meta, e a dispensa não aparece.
   - Recusa de início dentro de dispensa: para quem não é Site Leader ou Admin, a mensagem é "Informe a data inicial.", a mesma de data inválida. Para os demais, a mensagem específica indica a dispensa.
3. E-mail (`src/EmailRelatorio.gs`):
   - `retomarRelatoriosAgendados` consome `REL_PENDENTES` sob `comLock_`, reservando os pendentes antes do envio. Retomadas concorrentes não enviam em dobro.
   - Se o lote falhar por inteiro, os pendentes voltam à propriedade (`devolverPendentesRel_`).
   - A tela recebe só "erro"; o detalhe vai ao log (`tests/lotes/lote21.test.js`).
4. Histórico (`prepararHist_`, em `src/Code.gs`):
   - Não renomeia mais o cabeçalho: completa só as células vazias.
   - Se alguma célula divergir, a auditoria é recusada com `MSG_HIST_ESTRUTURA` e o log registra "Estrutura da aba divergente" (no máximo uma vez por hora).
   - `migrarV6` também recusa, porque chama `prepararHist_`.

### Riscos remanescentes

- Os riscos remanescentes desta fase estão em "Limites conhecidos e pontos em aberto", no fim deste documento.
- Ajustados nesta fase: as menções à mensagem "Início indisponível" e ao renomeio silencioso de `prepararHist_` nos limites anteriores.

## v11.2: selo de metas em aberto

- O número vermelho do menu **Minhas metas** passa a contar as metas em aberto da própria pessoa:
  - meta de Programação ou de desempenho vigente e ainda não atingida (No ritmo ou Em risco);
  - meta de rotina com o dia de hoje (ou a semana corrente) pendente.
- Abrir a tela não apaga mais o número. Ele só diminui quando a meta é cumprida. Meta que ainda não começou ou que já venceu não conta.
- A etiqueta "Nova" na tela continua como antes: some depois que a pessoa abre a tela.
- Servidor: `metaEmAberto_` e `contarMetasNovas_` em `src/MetasLider.gs` (os nomes `metasNovas` e `contarMetasNovas` foram mantidos por compatibilidade). Cliente: `metaEmAberto` em `client/parts/p3.js`.
- Desempenho: o contador agora calcula o progresso das metas (lê as auditorias do período, como a tela Minhas metas). Fica 10 minutos em cache por versão dos dados e por dia; toda auditoria nova troca a versão e obriga a recalcular no próximo pulso.
- Testes: `tests/server18.test.js` e `tests/client19.test.js`; `server13` e `client9` ajustados à regra nova.

## v11.3: ranking de líderes e rótulos dos gráficos

- Os rótulos dos gráficos passam a dizer "N auditorias" no lugar de "n=".
- Ranking de líderes na Visão Geral e coluna Posição na tabela Equipes (mesma ordem nas duas).
- Critério: nota média, desempate por número de auditorias, e % conformes = nota >= 90%. Empate de nota média e de número de auditorias divide a posição (1, 1, 3); a ordem entre as empatadas é alfabética.
- Equipes com menos de 5 auditorias ficam no fim, sem posição. O mínimo vem de `LIDER_MIN_AUDITORIAS` (`minLider` na resposta dos relatórios).
- Auditoria com vários líderes conta para cada um deles.
- A linha do ranking só é clicável para quem tem a tela Colaboradores e equipes.

## v11.4: ajuda por pergunta

- Cada pergunta do formulário de auditoria ganha o botão **Ajuda** (nome acessível "Ajuda da pergunta N"), que abre um diálogo com "Como auditar", "Qual é o correto" e "Nº do procedimento". Só aparecem os blocos preenchidos; o botão só aparece se houver pelo menos um dos três.
- Colunas novas no fim de `Cad_Processos_Perguntas` (todas opcionais, texto): `Como_Auditar`, `Padrao_Correto`, `Num_Procedimento`, `Como_Auditar_EN`, `Como_Auditar_ES`, `Padrao_Correto_EN`, `Padrao_Correto_ES`.
- O número do procedimento não tem versão EN/ES (em geral não muda por idioma). EN e ES vazios mostram o texto em português.
- Limites: 1000 caracteres em `Como_Auditar` e `Padrao_Correto` (e nas versões EN/ES) e 60 em `Num_Procedimento`. Texto iniciado por `=`, `+`, `-` ou `@` recebe um espaço na frente (anti-fórmula), como nas outras colunas.
- Onde preencher: Cadastros, aba Perguntas, Nova pergunta ou Editar (permissão `cad_perguntas`). O cabeçalho das planilhas antigas é completado sozinho ao salvar ou ao rodar `migrarV6`, sem tocar nos dados e sem efeito se repetido.
- Textos de ajuda vindos dos dados não passam pelo tradutor automático da tela (`data-nt`).
- Testes: `tests/server20.test.js` e `tests/client21.test.js`; `server4` ajustado para o cabeçalho de 16 colunas e o golden `baseline.json` ganhou só as 7 chaves novas.

## v11.5: cadastro de processos

- A lista de processos deixa de ser fixa no código (`PROCESSOS` e `TIPO_PROC`) e passa a vir da aba nova `Cad_Processos`. Cadastros ganha a aba **Processos** (antes de Perguntas), onde o Admin cria, edita, inativa, reativa e reordena os processos.
- Colunas de `Cad_Processos` (todas texto, nesta ordem): `Processo`, `Tipo_Alvo`, `Ativo`, `Nome_EN`, `Nome_ES`, `Ordem`, `Criado_Em`, `Criado_Por`. `Tipo_Alvo` é `Doca`, `Cluster` ou vazio (vazio = "Colaborador e líder"); `Ativo` é `Sim` ou `Não`.
- A aba é global: vale para todos os Hubs e não está em `HUB_ABAS`. Quem altera é o Admin global (com Hubs ligados, o Admin de Hub `*`), com a permissão `cad_perguntas`. Não há permissão nova.
- Regras do nome: obrigatório, até 40 caracteres, espaços colapsados, sem `|` e `@`, sem começar por `=`, `+`, `-` ou `@`, único sem caixa e sem acento ("Inducao" colide com "Indução"). O nome não pode ser alterado depois de criado. `Nome_EN` e `Nome_ES` são opcionais (até 40 caracteres); vazios, a tela mostra o nome em português.
- Regras do tipo: obrigatório (a tela começa em "Escolha..."). Só muda enquanto não houver auditoria, rascunho ou auditoria não finalizada do processo em nenhum Hub; depois disso o campo fica travado, com o motivo escrito na tela.
- Processo ativo sem perguntas fica fora do formulário e da Matriz. A lista mostra "sem perguntas, ainda não aparece no formulário". Não há exclusão de processo e não se inativa o último processo ativo. Limite de 30 processos ativos (`PROC_MAX_ATIVOS`).
- Inativar encerra ou ajusta, na mesma operação, as metas (`Metas`) e programações (`Metas_Lider`) ativas que usam o processo:
  - só o processo na lista: a meta é cancelada (`Ativa = Não`) e a programação passa a `Cancelada`, com o e-mail do Admin e a data;
  - com outros processos: a meta ou a programação só perde o processo, mantendo ordem e separador; a lista nunca fica vazia.
  - Meta de rotina sem `Fim` conta como ativa.
- Exceções por pessoa (`Metas_Ajustes`, Tipo Pessoa), decisão do usuário em 2026-12-18 ("Mesma regra"): toda exceção que cita o processo, de meta ativa que a cascata não cancela (inclusive meta intocada, de lista vazia ou sem o processo), perde o processo; se o resto fica vazio, a exceção é apagada. Ficam intocadas: lista da exceção vazia (segue a meta), exceção vencida (`Ate` anterior a hoje), exceção de meta cancelada pelo plano, inativa, vencida ou inexistente, e Dispensa. As exceções aparecem na confirmação (tipo "Exceção", nas seções "Serão canceladas" e "Só perdem o processo", somadas nos totais) e vão para o log ("Exceção apagada por inativação de processo", "Processo retirado da exceção").
- A tela de confirmação mostra, antes de inativar, os rascunhos abertos e, por Hub, as metas e programações que serão canceladas e as que só perdem o processo (com a lista antes e depois).
- Log em `Log_Atividade`, alvo `Cad_Processos`: "Processo criado", "Processo alterado", "Processo inativado", "Processo reativado", "Processo movido". Cada efeito da cascata tem a sua linha, no Hub da meta ou programação: "Meta cancelada por inativação de processo", "Programação cancelada por inativação de processo", "Processo retirado da meta", "Processo retirado da programação" (mais as de exceção).
- Reversão em caso de falha: a cascata roda sob `gravarComDesfazer_`. Se qualquer gravação ou log falhar, tudo o que já foi gravado volta ao estado anterior e a tela avisa que nada mudou.
- Reativar só volta o processo à lista: metas e programações canceladas continuam canceladas e as listas alteradas não recebem o processo de volta.
- Relatórios: o histórico de processo inativo continua. Período com auditorias de um processo inativo continua mostrando esses dados, e o filtro de processo marca "Compra (inativo)". Os pendentes da Visão Geral contam só processos ativos (e com perguntas). Perfil com escopo restrito a um processo inativo continua vendo o histórico do período; o formulário dele fica sem processos ("Seu perfil não tem processos liberados para auditoria.").
- Listas por finalidade: criar ou auditar usam só ativos (`procsAtivos_`); validação de dado gravado e relatórios usam todos (`procsTodos_`); Matriz e formulário usam os ativos permitidos e com perguntas (`procsForm` no bootstrap); `procsInfo` leva nome, tipo, situação e rótulos EN/ES ao cliente. Quem estava com a Matriz num processo inativado e clica Atualizar passa ao primeiro processo do formulário, sem erro.
- Migração `migrarV12` (`src/MigracaoV12.gs`): rodar uma vez, pelo editor do Apps Script, como dono. Cria a aba e semeia os 6 processos atuais (Recebimento = Doca, Indução = vazio, Separação = Cluster, Sorting = Cluster, Compra = Cluster, Expedição = Doca; ordem 1 a 6; `Criado_Por = migração`). Devolve `ok: true`, `criada`, `inseridos` e `ms` (duração em milissegundos). `inseridos` é 6 na primeira vez e 0 só se a aba já tiver os 6 processos da semente; numa aba existente a que faltem processos da semente (por exemplo, criada à mão e incompleta), devolve a quantidade que faltava. É idempotente: nunca altera linha existente, só devolve à aba processos da semente que não estejam nela.
- Se `migrarV12` não for rodada: aba inexistente equivale à semente com os 6 ativos (o sistema funciona como antes, mas não dá para cadastrar). `setupPlanilha`, `migrarV6` e `migrarV8` criam a aba já semeada. Aba existente e vazia significa zero processos; não a esvazie à mão.
- Testes: `tests/server21.test.js` a `tests/server26.test.js` (leitura, tipos, relatórios, cadastro, plano da cascata e aplicação com compensação) e `tests/client22.test.js` (aba Processos, rótulos, confirmações). Ajustados pelas regras novas: `lote4`, `server2`, `server6`, `server7` e `server9` (lista do INVENTARIO e contagens); `lote5`, `client` e o `harness` dos lotes (DOM falso e fiação); `tests/run-all.sh` (inclui os testes novos). Os golden `baseline.json` e `esquema.json` ganharam só as chaves novas.
- Golden: `tests/golden/esquema.json` ganha só a aba `Cad_Processos`; `tests/golden/baseline.json` ganha só as chaves `procsInfo` e `procsForm` do bootstrap dos 4 perfis. `menu.json` e `acessos.json` não mudam.

### Passo a passo: inativar Compra e Separação

1. Publicar a versão nova (implantação nova do Apps Script).
2. No editor do Apps Script, como dono, rodar `migrarV12` uma vez. O resultado deve trazer `ok: true` e `inseridos: 6` (ou `0`, se a aba já existir com os 6 processos da semente). Rodar de novo não muda nada.
3. Abrir o sistema como Admin global (com Hubs ligados, o Admin de Hub `*`).
4. Ir em Cadastros, aba Processos.
5. Na linha de Compra, clicar **Inativar**. Na confirmação, conferir quantos rascunhos abertos existem e, por Hub, as metas e programações que serão canceladas e as que só perdem o processo (com a lista antes e depois). Clicar **Inativar**.
6. Repetir para Separação.
7. Conferir:
   - Compra e Separação aparecem como "Inativo" na lista;
   - não aparecem no Formulário, na Matriz, em Nova meta nem na Programação;
   - os relatórios de períodos com auditorias delas continuam mostrando os dados, e o filtro de processo mostra "Compra (inativo)" e "Separação (inativo)";
   - o Log de atividade traz "Processo inativado" e as entradas de cada meta ou programação cancelada ou alterada, no Hub de cada uma.
8. Para voltar atrás: **Reativar** na mesma tela. Metas e programações canceladas continuam canceladas e as listas alteradas não recebem o processo de volta; recrie as metas se precisar.

## v11.6: uso no celular

- Problema: ao tocar em **Ajuda** (e em outros diálogos) no celular, a tela não rolava e travava: a camada inteira rolava, o X de fechar saía da tela e o fundo continuava se mexendo por baixo.
- Correção: os diálogos (`#modal`, avisos de tela, drawer de Cadastros e `#dlgProc`) passam a rolar por dentro, com altura máxima da tela (`dvh`) e `overscroll-behavior: contain`. O cabeçalho do diálogo fica fixo e o X tem 44 px, sempre visível. O fundo trava enquanto houver diálogo aberto: `dlgAtualizarFundo` (`client/parts/p1.js`) liga a classe `dlg-aberto` no `<html>` quando algum diálogo da pilha está visível, e a desliga ao fechar ou ao sair da tela do diálogo.
- Campos com 16 px no celular (entradas, selects, áreas de texto, busca e Ctrl+K), para o iOS não aplicar zoom ao focar.
- Alvos de toque de 44 px em botões, chips, abas, botões segmentados, itens do menu e campos; caixas de marcar e opções com 20 px (a linha do rótulo já tem 44 px).
- Menu lateral aberto ganha camada escura por trás e fecha ao tocar fora (`client/parts/p5.js`); tocar dentro não fecha.
- Cabeçalho deixa de ser fixo no celular (`position: static`): a busca e o Atualizar não acompanham a rolagem, em troca de mais espaço no formulário.
- A barra de ações do formulário (`.bar`) fica compacta: três botões lado a lado, o seletor e a paginação em linhas próprias. Fluxo e regras iguais.
- `html { scrollbar-gutter: stable }` evita o salto de layout quando a barra de rolagem some com o diálogo aberto. Também: `100dvh` no `#app`, no menu e na tela de espera, `env(safe-area-inset-bottom)` no rodapé do drawer, aviso (toast) em largura total e sem realce de linha por hover em telas de toque.
- A regra `dlg-aberto` vale também no desktop; o `#modal` continua rolando por dentro, como antes.
- Revisão final: `getRascunhoLider(lider, processo)` agora recebe o processo (o cliente passa o do card; sem o argumento, usa Indução por compatibilidade) e só aceita processo de tipo "Colaborador e líder"; `salvarRascunho` e `salvarAuditoria` relêem a lista de processos e a contagem de perguntas já dentro da trava; o aviso (`#toast`, inclusive "Sistema ocupado" e "nada foi alterado") fica acima dos diálogos (`z-index` 10000, sem capturar cliques); "Editar" de processo da semente antes de `migrarV12` cria e semeia a aba dentro da trava e edita a linha pelo nome (recusado se outro Admin já a alterou).
- Testes: `tests/client23.test.js` (11 testes: classe `dlg-aberto` em modal, Ajuda e drawer, sair e voltar de Cadastros com o drawer aberto, menu que fecha ao tocar fora, `scrollbar-gutter`); `tests/lotes/lote5.test.js` ganhou `documentElement.classList.toggle` no DOM falso, sem mudar asserção.
- Limites conhecidos:
  - testado só em Chromium (emulação de 375 x 667, inclusive dentro de iframe); falta validar em iPhone real, no iframe do Apps Script, com Safari;
  - os cabeçalhos ordenáveis de tabela (`th[data-s]`) ficam com 43 px, abaixo dos 44 px;
  - ficaram de fora: esconder Imprimir e Atualizado no celular e reorganizar os filtros dos relatórios (mudam o que aparece na tela), `viewport-fit=cover` em `Code.gs` (mexe no servidor; sem ele `env(safe-area-inset-*)` vale 0, inofensivo), pista de rolagem nas tabelas, `min-width` a 320 px (sem estouro medido em 375 px);
  - a Ajuda na Matriz não existe no código atual, então não foi tratada.
