# Cadastro de processos: desenho

Data: 2026-12-10. Situação: desenho aprovado para planejamento. Nada aqui foi implementado.

Pedido do usuário: "Quero a possibilidade de criar processos na plataforma, são alguns com perguntas, inativaria Compra e Separação."

## 1. Intenção

Hoje a lista de processos e o que cada um audita estão fixos no código (`src/Code.gs:16-18`). Processo novo exige alteração de código e nova publicação. Processo que não se audita mais continua no formulário, nas metas e nos relatórios. O objetivo é que o Admin crie e inative processos pela tela, e que o código leia a lista da planilha.

Objetivos:
- Criar processo escolhendo o que ele audita: Doca, Cluster ou Colaborador/Líder (o tipo vazio de hoje, como em Indução). Não existe tipo "Time".
- Inativar e reativar. Inativo some do formulário de auditoria, da criação de metas e da programação dos líderes, e as metas e programações ativas dele são encerradas na mesma operação (seção 5).
- O histórico de um processo inativo continua nos relatórios dos períodos em que houve auditoria.
- As perguntas continuam em `Cad_Processos_Perguntas`, ligadas pelo nome do processo.

Não objetivos:
- Excluir processo. Não haverá exclusão.
- Inativar Compra e Separação por código. O usuário fará isso na tela depois da entrega.
- Novo tipo de unidade auditada, regras de pontuação por processo ou janela de horário nova (a janela já existe em `src/Janela.gs`).
- Mexer nas colunas de ajuda de `Cad_Processos_Perguntas` (Como_Auditar, Padrao_Correto, Num_Procedimento e variantes EN/ES). Outro trabalho, em paralelo, está acrescentando essas colunas. Este desenho não altera `ABAS.Cad_Processos_Perguntas`, `TEXTO_COLS` nem `MAXLEN` dessa aba; o construtor deve partir da versão que já contém essas colunas.

Anti-objetivos (o que não pode acontecer):
- Perder ou esconder histórico: auditoria de processo inativo some de relatório, exportação ou e-mail.
- Processo inativo aparecer no formulário, em "Nova meta" ou na programação de líderes.
- Renomear processo e deixar auditorias, rascunhos, metas, regras ou configurações antigas apontando para um nome que não existe.
- Trocar o tipo de um processo com histórico e reinterpretar a coluna `Doca_Cluster` de auditorias antigas.
- Planilha sem a aba nova derrubar o sistema (antes da migração rodar).

## 2. Restrições

- Google Apps Script, sem pacotes novos, sem build novo. A planilha é o banco.
- Leitura por `lerAba_` (`src/Code.gs:465`) com cache de script; abas de cadastro listadas em `CACHE_ABAS` (`src/Code.gs:77`); toda gravação chama `limparCache_` (`src/Code.gs:476`).
- Hubs: catálogo global vale para todos os Hubs e dados são por Hub (`src/Hubs.gs:1-11`). Alteração de catálogo exige `exigirGlobal_` (`src/Cadastros.gs:53`).
- i18n pt/en/es: hoje o nome do processo não é traduzido em lugar nenhum (só subprocesso e descrição das perguntas têm EN/ES). Decisão do usuário: o nome pt é a chave; `Nome_EN` e `Nome_ES` são opcionais e, vazios, aparece o português.
- Acessibilidade: a tela nova segue o padrão das telas de Cadastros (rótulos, `aria-label`, foco devolvido ao fechar o painel via `abrirDialogo`, mensagens de erro ligadas ao campo). Marcação de "inativo" não pode depender só de cor.
- Colunas sempre TEXTO (`TEXTO_COLS`, `src/Code.gs:61-72`) para o Sheets não converter valores.
- Golden de esquema e menu em `tests/golden/esquema.json` e `tests/golden/menu.json` mudam de forma intencional.

## 3. Abordagens consideradas

(a) Aba nova `Cad_Processos` com uma função de leitura com cache, semeada pela migração a partir das constantes atuais. Prós: segue o padrão dos outros cadastros (validação, log, cache, tela, golden); cabe ativo, tipo, ordem e rótulos traduzidos; histórico de quem criou. Contras: toca cerca de 15 arquivos que hoje leem a constante; exige migração.

(b) Lista em `Configuracoes` (por exemplo `PROCESSO_<nome>=Doca|Sim`). Prós: sem aba nova. Contras: chave e valor como texto livre, sem validação de cadastro, sem tela natural, mistura catálogo com parâmetros; `Configuracoes` já carrega `MULTI_COLAB_<p>` e `JANELA_<p>@<hub>`, e um terceiro padrão de chave codificada aumenta o risco de erro.

(c) Manter `PROCESSOS`/`TIPO_PROC` e somar uma lista extra de processos criados e uma de inativos. Prós: mudança menor no começo. Contras: duas fontes da verdade para sempre; cada ponto do código precisa unir as duas listas e subtrair os inativos; Compra e Separação nunca deixam de estar no código.

Escolhida: (a). É a única que tira os processos do código de fato, e o custo extra (trocar as leituras) é o mesmo trabalho que (c) exigiria, só que uma vez.

## 4. Modelo de dados e migração

Aba nova `Cad_Processos`, global (não entra em `HUB_ABAS`), todas as colunas TEXTO:

| Coluna | Conteúdo |
|---|---|
| Processo | Nome em pt, chave. Único, imutável depois de criado. |
| Tipo_Alvo | `Doca`, `Cluster` ou vazio (Colaborador/Líder). Na tela, o vazio aparece como "Colaborador e líder". |
| Ativo | `Sim` ou `Não`. |
| Nome_EN, Nome_ES | Rótulo traduzido opcional; vazio cai no nome pt. |
| Ordem | Número em texto; define a ordem nas listas. |
| Criado_Em, Criado_Por | Carimbo da criação (e-mail). |

Registrar em `ABAS` (`src/Code.gs:31-56`), `TEXTO_COLS`, `CACHE_ABAS`, `OBRIG` e `ENUMS` (`Tipo_Alvo`, `Ativo`). Não entra em `COLS_NOVAS` (aba nova, não colunas novas). As constantes atuais viram `PROCESSOS_SEMENTE` e `TIPO_PROC_SEMENTE`, usadas só pela migração e pelo fallback abaixo.

Funções novas em `Code.gs` (nomes sugeridos):
- `processos_()`: lê a aba por `lerAba_`, normaliza e devolve `[{ nome, tipo, ativo, en, es, ordem }]` na ordem. Se a aba não existir (planilha ainda não migrada), devolve a semente com todos ativos. Falha aberta só nesse caso; aba existente e vazia significa zero processos.
- `procsTodos_()`, `procsAtivos_()`, `tipoProc_(p)`, `procExiste_(p)`, `procAtivo_(p)`.

Migração `migrarV12()` (ou o próximo número livre; ver `src/MigracaoV11.gs:250`): cria a aba com `garantirAba_` (`src/Code.gs:215`) e, para cada processo da semente ausente na aba, acrescenta a linha com o tipo atual, `Ativo=Sim`, `Ordem` 1 a 6, `Criado_Por=migração`. Nunca altera linha existente. Rodar duas vezes não muda nada. A migração não procura outros nomes em `Auditorias_Historico`: hoje a gravação só aceita os 6 da constante (`src/Auditoria.gs:128`) e `ultimas_` descarta o resto (`src/Relatorios.gs:97`). Registrar a execução em `Log_Atividade`.

Nome como chave e renomeação: o histórico grava o texto do processo em `Auditorias_Historico`, `Auditorias_Rascunho`, `Auditorias_Nao_Finalizadas`, `Metas.Processos`, `Metas_Ajustes`, `Metas_Lider`, `Cad_Regras_Lider`, escopo dos perfis em `Cad_Perfis`, chaves `MULTI_COLAB_<p>` e `JANELA_<p>` em `Configuracoes` e as perguntas. Renomear exigiria reescrever todas essas abas em todos os Hubs, sem transação. Decisão: renomear é proibido. Para corrigir grafia ou traduzir, usam-se `Nome_EN`/`Nome_ES`; para um nome realmente novo, cria-se outro processo e inativa-se o antigo. A troca por ID estável fica fora deste escopo (mesmo raciocínio de `docs/PLANO_ID_ESTAVEL.md`).

Hub (decisão do usuário): processos são globais, valem para todos os Hubs, como as perguntas (`src/Hubs.gs:7`). Não há ativação por Hub. Se um Hub não deve auditar um processo, o escopo de perfil e a janela `LIVRE`/exceção por Hub já cobrem casos pontuais.

## 5. Regras

- Quem (decisão do usuário): só o Admin global cria, edita, inativa e reativa processos. No servidor: permissão existente `cad_perguntas` mais `exigirGlobal_`. Sem permissão nova; o golden de acessos não muda. Com Hubs desligados vale só `cad_perguntas`, como nos demais cadastros globais.
- Nome: obrigatório; `trim`, espaços internos colapsados, Unicode NFC; até 40 caracteres; não pode começar com `=`, `+`, `-` ou `@`; não pode conter `|` (separador em `ultimas_` e em `relDetalhe_`, `src/Relatorios.gs:98` e `:484`) nem `@` (separador de Hub nas chaves `JANELA_`). Único comparando sem caixa e sem acento ("Inducao" colide com "Indução").
- Tipo: obrigatório entre os três. Pode mudar só enquanto não houver auditoria, rascunho ou não finalizada com aquele processo em nenhum Hub; depois disso o campo fica travado.
- Não é permitido inativar o último processo ativo.
- Processo ativo sem perguntas: pode ficar ativo, mas não aparece no formulário enquanto não tiver ao menos uma pergunta. A tela de processos mostra o aviso "sem perguntas, ainda não aparece no formulário". Isso permite criar o processo, cadastrar as perguntas e ele surgir sozinho.
- Inativar com rascunhos abertos: a confirmação informa quantos rascunhos existem. Depois de inativo, abrir e finalizar são recusados pelo servidor; os rascunhos seguem o fluxo normal de expiração e de não finalizadas.
- Log: `logAtiv_` (`src/Log.gs:45`) com ações "Processo criado", "Processo alterado", "Processo inativado", "Processo reativado", alvo `Cad_Processos`, detalhe com nome e tipo.

### 5.1 Encerramento de metas e programações ao inativar (decisão do usuário)

Ao inativar um processo, as metas de desempenho (`Metas`) e as programações (`Metas_Lider`) ativas que o incluem são tratadas na mesma operação, registrando quem inativou: canceladas quando ele é o único processo da lista; quando há outros, só perdem esse processo.

Como cada aba guarda isso hoje:
- `Metas` não tem status "Cancelada": tem a coluna `Ativa` (`Sim`/`Não`, gravada em `src/Metas.gs:126`, lida em `metaOut_`, `:22`, e respeitada nos filtros de `:59-61` e `:342-344`). Cancelar = gravar `Ativa=Não`. Não há colunas `Cancelada_Por`/`Cancelada_Em`: quem e quando ficam no log. Não acrescentar colunas.
- `Metas_Lider` tem `Status`, `Cancelada_Por`, `Cancelada_Em` (colunas 14 a 16). Cancelar = `['Cancelada', email do Admin, agora_()]`, igual a `cancelarMetaLider` (`src/MetasLider.gs:124-131`).
- "Ativa" quer dizer: em `Metas`, `Ativa` diferente de `Não` e sem `Fim` ou `Fim >= hoje`; em `Metas_Lider`, `Status='Ativa'` e `Fim >= hoje`. Metas já vencidas não são tocadas.

Metas com vários processos: os dois cadastros aceitam lista. `Metas.Processos` é lista separada por vírgula (`listaTxt_`, `src/Metas.gs:20`; `procs.join(',')`, `:126`) e `Metas_Lider.Processos` é lista separada por `|` (`src/MetasLider.gs:113`). Lista vazia significa "todos os processos" (`src/Metas.gs:31`, `:220`). Regras:
- Lista vazia: não é afetada (a meta continua valendo para os processos ativos).
- Lista em que o processo inativado é o único: a meta ou programação é cancelada (como acima).
- Lista com o processo inativado e outros (decisão do usuário): só se retira o processo da lista (`Metas.Processos`, coluna 5; `Metas_Lider.Processos`, coluna 7), mantendo a ordem dos demais, o separador de cada aba, a quantidade, o modo e as datas. A meta continua ativa para os outros processos. Nunca gravar lista vazia por este caminho, porque vazia significa "todos".
- Exceções por pessoa (`Metas_Ajustes.Processos`): decisão do usuário em 2026-12-18 ("Mesma regra"). Toda exceção Tipo Pessoa que cita o processo, de meta ativa que o plano não cancela (inclusive meta intocada), vigente (`Ate` vazio ou >= hoje), perde o processo; se o resto fica vazio, é apagada. Lista vazia da exceção, Dispensa, exceção vencida e exceção de meta cancelada, inativa, vencida ou inexistente ficam intocadas. Aparecem na confirmação e vão para o log. Apagar (como `apagarExcecoes_`, `src/Metas.gs:148`) em vez de deixar lista vazia, porque lista vazia na exceção herda os processos da meta (`:424`).
- A confirmação na tela, antes de inativar, mostra por Hub duas listas: metas e programações que serão canceladas, e as que só perdem o processo (com a lista antes e depois).

Onde e como acontece: na função pública de inativação (`definirProcessoAtivo(nome, false)` em `src/Cadastros.gs`), dentro de um único `comLock_` (`src/Code.gs:379`):
1. Ler `Cad_Processos`, `Metas` e `Metas_Lider` sem filtro de Hub (leitura bruta, como `lerBruto_` em `src/AvisosEmail.gs:113`), porque o Admin global atua em todos os Hubs. Conferir de novo, dentro do lock, que o processo está ativo e não é o último.
2. Guardar os valores anteriores de cada célula que será escrita.
3. Gravar `Ativa=Não` no processo, depois as metas (cancelar ou reescrever a lista), depois as programações, depois as exceções.
4. Registrar no log (quem fez e quando vêm de `logAtiv_`): uma entrada "Processo inativado" com os totais de canceladas e de alteradas; uma entrada por meta ou programação cancelada ("Meta cancelada por inativação de processo" / "Programação cancelada por inativação de processo"); e uma por meta ou programação alterada ("Processo retirado da meta" / "Processo retirado da programação") com o detalhe `antes: A, B, C; depois: A, C`. Cada entrada leva o Hub da meta em `hubLog`, para o Site Leader de cada Hub ver no próprio log.
5. Se qualquer gravação ou o log falhar, reverter na ordem inversa com `desfazer_` (`src/MetasLider.gs:141`), registrar a falha com `falhaLog_` e devolver erro ao usuário; o processo continua ativo. Mesmo padrão de compensação de `cancelarMetaLider` (`:131`).
6. Ao final: `limparCache_`, `bumpHv_` e invalidar o cache de lote de metas (`metasLote_`, `src/Metas.gs:365`).

Sem aviso por e-mail ao líder neste momento (os avisos só tratam programação `Ativa`, `src/AvisosEmail.gs:106-113`). Exceções por pessoa (`Metas_Ajustes`) da meta cancelada ficam como estão; deixam de contar porque a meta está inativa.

Reativar não desfaz: metas e programações canceladas continuam canceladas, e as que perderam o processo não o recebem de volta. A confirmação de reativação diz isso, e o log de reativação não toca metas. Meta cancelada com processo inativo não pode ser reativada pela edição de metas enquanto o processo estiver inativo.

## 6. Mudanças por área

Servidor. Regra geral: listas para criar ou auditar usam `procsAtivos_()`; validação de dado já gravado e relatórios usam `procsTodos_()`; tipo sempre por `tipoProc_(p)`.
- `src/Code.gs`: `ENUMS.Processo` (`:85`) é avaliado no carregamento e passa a ser checado dinamicamente em `validarCadastro_` (`src/Cadastros.gs:8`) contra `procsTodos_()` (permite manter perguntas de inativo para reativá-lo). `config_` (`:512-516`) monta `MULTI` com todos; processo novo nasce com `false`. `chaveRascunho_` (`:524`) usa `tipoProc_`. Escopo de perfil (`:550`) valida contra todos. Bootstrap (`:703-707`): manda `processos` = todos permitidos (como hoje, para relatórios) e acrescenta `procsInfo` com tipo, ativo, rótulos e se tem perguntas, e `procsForm` = ativos permitidos com perguntas; `tipos` passa a vir de `processos_()`.
- `src/Auditoria.gs:54`, `:85`, `:128-130`, `:269-271`: exigir processo ativo com perguntas para rascunho, finalização e abertura.
- `src/Metas.gs:108`, `:420`: processo da meta precisa estar ativo ao criar, editar ou reativar; `:330` (avisos) só ativos. `src/MetasLider.gs:75`, `:83`: listas e validação com ativos. Encerramento em cascata conforme 5.1.
- `src/Regras.gs:15`, `:112`, `:134` e `src/Acessos.gs:121`, `:246`: validar contra todos; a lista oferecida na tela marca inativos.
- `src/Janela.gs:43`, `:52`, `:91`: ler e validar contra todos; a tela de configuração mostra só ativos. `src/Cadastros.gs:245` (`MULTI_COLAB_`) idem.
- `src/Relatorios.gs`: `ultimas_` (`:97-98`) aceita todos; `:112` valida filtro contra todos; `unidade_`/`rotulo_` (`:204-205`) e `:213-215` usam `tipoProc_`; `relProc_` (`:386`), `relDoca_` (`:395-399`), `:305` e `:472` iteram processos permitidos que estejam ativos ou tenham ao menos uma auditoria no período filtrado, na ordem do cadastro; `relDetalhe_` (`:485-487`) aceita inativos.
- E-mail: `src/EmailRelatorio.gs:48`, `:68` e `src/EmailDetalhe.gs:116` seguem a mesma regra dos relatórios.
- `src/Cadastros.gs`: funções públicas `listarProcessos()`, `salvarProcesso(obj, orig)` e `definirProcessoAtivo(nome, ativo)`, com o mesmo controle de concorrência dos outros cadastros (`confere_`, `:41`), lock e `limparCache_`. Não reutilizar `excluirCadastro` nem `moverCadastro` para essa aba (não há exclusão; ordem por campo `Ordem` ou botões subir/descer próprios).

Cliente (`src/JS_Client.html`):
- Cadastros ganha a aba "Processos" antes de "Perguntas" (`ABA_NOME`, `ABA_NOVO`, `ABA_EDIT`, `ABA_PERM` em `:3097-3100`; esquema em `SCH`, `:3092`), visível com `cad_perguntas`. Lista com nome, tipo, situação (texto "Inativo", não só cor), quantidade de perguntas e ações Editar e Inativar/Reativar com confirmação. Nome e tipo ficam somente leitura na edição quando travados, com o motivo escrito.
- Os chips de processo em Perguntas (`:3178-3182`) mostram todos, com inativos marcados, para permitir preparar perguntas.
- Formulário de auditoria, "Nova meta" e programação usam `procsForm`/ativos. `tipoProc` (`:1793`) passa a ler `procsInfo`.
- Filtros de relatório e exportação usam `S.procs` (todos permitidos); inativos aparecem com o sufixo "(inativo)". O construtor deve revisar os 18 usos de `S.procs`/`S.tipos` e classificar cada um como "criar" ou "consultar".
- Nome exibido: função única `nomeProc(p)` que usa `Nome_EN`/`Nome_ES` conforme `LANG`, com o nome pt como reserva. Textos novos da tela em pt/en/es.

## 7. Testes

- Servidor (novo `tests/serverNN.test.js`): validação de nome (vazio, duplicado com caixa/acento diferente, `|`, `@`, prefixo `=`), tipo obrigatório, trava de tipo com histórico, último ativo, permissão e `exigirGlobal_` com Hubs ligados (Site Leader recusado), log de cada ação.
- Migração: em planilha sem a aba, cria 6 linhas com os tipos atuais; rodada duas vezes, continua com 6 linhas e sem alteração; aba com processo extra e um dos 6 inativado não é sobrescrita.
- Fallback: sem a aba, `processos_()` devolve a semente e o bootstrap funciona.
- Formulário: inativo e ativo sem perguntas não vêm em `procsForm`; finalizar auditoria de inativo é recusado no servidor mesmo com chamada direta.
- Metas e programação: recusam processo inativo ao criar, editar ou reativar.
- Cascata ao inativar (5.1): meta ativa só com o processo fica `Ativa=Não`; meta com o processo e outros continua `Ativa=Sim`, com a lista sem ele, mesma quantidade, modo e datas, e o log traz a lista antes e depois; o mesmo para programação com vários processos (separador `|` preservado); nenhuma lista fica vazia; exceção por pessoa segue a regra escolhida em 5.1; meta com lista vazia não muda; meta já vencida ou já inativa não muda; programação ativa fica `Cancelada` com `Cancelada_Por` do Admin e `Cancelada_Em`; programação vencida ou já cancelada não muda; metas de dois Hubs diferentes são canceladas e cada log sai com o Hub certo.
- Compensação: simular falha na gravação de `Metas_Lider` e depois no log; conferir que processo, metas canceladas e listas alteradas voltam ao estado anterior e que a função devolve erro.
- Concorrência: duas inativações seguidas do mesmo processo; a segunda não cancela nem altera nada e não duplica log.
- Reativação: processo volta a `Ativa=Sim`; metas e programações continuam canceladas e as listas alteradas não recebem o processo de volta; nenhum log de meta é gerado.
- Progresso: meta que perdeu o processo passa a contar só as auditorias dos processos restantes (conferir em `Metas.gs:31` e no cálculo de rotina, `:220`).
- Cliente: a confirmação mostra separadamente as que serão canceladas e as que só perdem o processo.
- Permissão: Site Leader com `cad_perguntas` e Hubs ligados é recusado antes de qualquer gravação.
- Relatórios: processo novo do tipo Doca aparece em `relDoca_` sob docas; do tipo Cluster, sob clusters; do tipo Colaborador/Líder, por time em `relProc_`/colaborador e fora de `relDoca_`. Inativo com auditorias no período aparece; inativo sem auditorias no período não aparece. `ultimas_` conta processo novo.
- Isolamento de Hub: auditoria de processo novo no Hub A não aparece para Site Leader do Hub B; o catálogo é o mesmo para os dois.
- Cliente (novo `tests/clientNN.test.js`): tela Processos, marcação "Inativo" em texto, foco devolvido ao fechar, travas de campo, filtro de relatório com sufixo.
- Golden: atualizar `esquema.json` (aba nova) e `menu.json` se mudar; `baseline.json` não deve mudar com a migração aplicada sobre o `tests/seed.js` atual. Rodar `tests/run-all.sh` inteiro, incluindo `tests/lotes`.

## 8. Riscos e ordem de entrega

Riscos: um uso esquecido da constante (mitigar com busca por `PROCESSOS` e `TIPO_PROC` ao fim, permitindo só as sementes); custo de leitura (a aba é pequena e fica no cache de script); relatório que passa a esconder inativo sem histórico (coberto por teste); colisão com as colunas de ajuda em `Cad_Processos_Perguntas` (não tocar nessa aba no esquema).

Risco extra da cascata: gravação parcial entre abas sem transação; mitigado pelo lock, pela ordem de gravação, pela reversão com `desfazer_` e pelos testes de falha.

Fases, cada uma com testes verdes antes da próxima:
1. Aba, migração idempotente, `processos_()` com fallback e funções auxiliares. Nenhuma tela muda.
2. Trocar todas as leituras do servidor por `procsTodos_`/`procsAtivos_`/`tipoProc_`, sem mudar comportamento (todos ativos). Golden inalterado exceto esquema.
3. Regras de inativo no servidor: formulário, metas, programação, relatórios ativos-ou-com-histórico, e-mail.
4. Funções de cadastro no servidor (criar, editar, inativar, reativar) com validação e log.
5. Cascata na inativação (5.1), em dois passos testáveis: 5a, função pura que, dado o processo e as linhas, devolve o plano (canceladas, alteradas com lista antes e depois, intocadas), também usada para a prévia da confirmação; 5b, aplicação do plano sob lock, com log, compensação e testes de falha.
6. Cliente: aba Processos, `procsForm`, marcação de inativos, rótulos traduzidos, confirmação com as duas listas por Hub (canceladas e que só perdem o processo).
7. Revisão de acessibilidade e i18n, busca final por constantes, atualização da documentação de versão em `docs/`.

## 9. Deixado ao construtor

- Número da migração e da versão: usar o próximo livre.
- Ordem: campo `Ordem` editável ou botões subir/descer. Sugestão: botões, como em Perguntas.
- Cor ou ícone de inativo além do texto. Sugestão: texto "Inativo" e opacidade reduzida.
- Onde guardar `Criado_Por` da migração. Sugestão: o literal `migração`.
- Se `procsInfo` substitui `tipos` no bootstrap ou convive. Sugestão: conviver por uma versão.
- Limite de processos ativos. Sugestão: 30, por desempenho do formulário e dos relatórios.
- Texto exato das entradas de log da cascata e se o total por Hub também vai no detalhe da entrada "Processo inativado". Sugestão: sim.

## 10. Decisões do usuário (antes perguntas)

1. Só o Admin global cria, edita, inativa e reativa processos, que valem para todos os Hubs (`cad_perguntas` mais `exigirGlobal_`). Ver seção 5.
2. Ao inativar um processo, as metas (`Metas`) e as programações (`Metas_Lider`) ativas dele são canceladas quando ele é o único processo da lista; com outros processos, só o retiram da lista, mantendo a quantidade. Lista vazia não muda. Tudo vai para o log com quem fez e as listas antes e depois. Reativar não desfaz. Ver 5.1.
3. `Nome_EN` e `Nome_ES` são opcionais; vazios, aparece o nome em português.

Perguntas pendentes: nenhuma.
