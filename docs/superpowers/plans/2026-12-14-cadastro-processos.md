# Cadastro de processos - Plano de implementação

> Para agentes: use superpowers:subagent-driven-development para executar tarefa a tarefa. Passos com checkbox (- [ ]).

**Goal:** o Admin global cria, edita, inativa e reativa processos pela tela (Cadastros > Processos), e o servidor e o cliente passam a ler a lista de processos da aba nova `Cad_Processos` em vez das constantes `PROCESSOS`/`TIPO_PROC`. Inativar encerra ou ajusta, na mesma operação e com compensação, as metas (`Metas`) e programações (`Metas_Lider`) ativas que usam o processo. O histórico de processo inativo continua nos relatórios. Entrega como v11.5.

**Architecture:** aba global `Cad_Processos` (fora de `HUB_ABAS`), lida por `lerAba_` com cache de script; funções de leitura em `src/Code.gs` (`processos_`, `procsTodos_`, `procsAtivos_`, `tipoProc_`, `procExiste_`, `procAtivo_`); migração `migrarV12` idempotente que semeia os 6 processos atuais; funções públicas de cadastro em `src/Cadastros.gs`; cascada em dois passos (plano puro `planoInativacao_` e aplicação `aplicarInativacao_` dentro de `gravarComDesfazer_`); cliente com a aba Processos em `client/parts/p11.js`.

**Tech Stack:** Google Apps Script (V8), HTML/JS do cliente montado por `bash client/build.sh`, testes em Node (`tests/lib.js`, `tests/seed.js`/`tests/mock.js`, `tests/cli.js` com jsdom, `tests/lotes/harness.js`).

**Spec:** `docs/superpowers/specs/2026-12-10-cadastro-processos-design.md`

## Restrições globais

- PT-BR em código, comentários, mensagens e documentação; sem emojis.
- Mudança cirúrgica: só os pontos listados em cada tarefa; nada de refatoração oportunista.
- `src/JS_Client.html` é gerado por `bash client/build.sh`; nunca editar à mão. Editar `client/parts/*.js` e rodar o build antes dos testes de cliente.
- Textos de interface passam por `tr()`; as triplas `[pt, en, es]` vão em `client/parts/i18n_24.js` (novo; o último existente é `i18n_23.js`), no formato `DICT.push([...], ...)`.
- `esc()` em todo dado exibido (nome do processo, rótulos EN/ES, descrições de meta, Hub). Nomes vindos de dados ficam dentro de elemento com `data-nt` (não passam pelo tradutor automático).
- Sem pacotes novos, sem build novo (só o acréscimo de `p11.js` à lista de `client/build.sh`).
- Testes em node: `tests/run-all.sh`, `tests/seed.js`, `tests/cli.js`, `tests/lib.js`. Golden de relatórios: `GOLDEN_ATUALIZAR=1 node tests/server9.test.js`; golden de esquema: `GERAR_GOLDEN=1 node tests/lotes/lote20.test.js`. Depois de regenerar, conferir com `git diff tests/golden/` que a diferença é só a esperada na tarefa.
- NÃO há passo de commit: o usuário autoriza o commit no fim. Onde um plano teria "Commit", aqui há "Rodar a suíte da tarefa e registrar o resultado".
- Aba `Cad_Processos`, global, todas as colunas TEXTO: `Processo`, `Tipo_Alvo`, `Ativo`, `Nome_EN`, `Nome_ES`, `Ordem`, `Criado_Em`, `Criado_Por` (nesta ordem; colunas 1 a 8).
- `Tipo_Alvo` em `Doca`, `Cluster` ou vazio (vazio = Colaborador/Líder, exibido como "Colaborador e líder"). Não existe tipo "Time".
- `Ativo` em `Sim` ou `Não`.
- Semente (migração e fallback): Recebimento=Doca, Indução=vazio, Separação=Cluster, Sorting=Cluster, Compra=Cluster, Expedição=Doca; `Ordem` 1 a 6 nessa ordem; `Ativo=Sim`; `Criado_Por=migração`.
- Fallback: aba inexistente = semente com todos ativos; aba existente e vazia = zero processos.
- Nome do processo: obrigatório; `trim`, espaços internos colapsados, Unicode NFC; até 40 caracteres; não começa com `=`, `+`, `-` ou `@`; não contém `|` nem `@`; único sem caixa e sem acento ("Inducao" colide com "Indução"); imutável depois de criado (renomear é proibido).
- `Nome_EN` e `Nome_ES` opcionais; vazios, aparece o nome em português.
- Tipo obrigatório; só muda enquanto não houver auditoria, rascunho ou não finalizada do processo em nenhum Hub.
- Não é permitido inativar o último processo ativo. Não há exclusão de processo.
- Processo ativo sem perguntas fica fora do formulário; a tela mostra "sem perguntas, ainda não aparece no formulário".
- Permissão: `cad_perguntas` mais `exigirGlobal_` (com Hubs ligados, só o Admin global). Sem permissão nova.
- Log em `Log_Atividade`, alvo `Cad_Processos`: "Processo criado", "Processo alterado", "Processo inativado", "Processo reativado".
- Cascata ao inativar: meta ativa (`Ativa` diferente de `Não` e sem `Fim` ou `Fim >= hoje`) e programação ativa (`Status='Ativa'` e `Fim >= hoje`) que contêm o processo: só ele na lista = cancelada (`Metas.Ativa='Não'`; `Metas_Lider` colunas 14 a 16 = `['Cancelada', email do Admin, agora_()]`); com outros = só perde o processo (lista `Metas.Processos` coluna 5 com `,`; `Metas_Lider.Processos` coluna 7 com `|`), ordem e separador mantidos; lista vazia não é tocada; nunca gravar lista vazia.
- Logs da cascata: "Meta cancelada por inativação de processo", "Programação cancelada por inativação de processo", "Processo retirado da meta", "Processo retirado da programação" (detalhe `antes: A, B, C; depois: A, C`), cada um com o Hub da linha em `hubLog`.
- Reativar não desfaz cancelamentos nem devolve o processo às listas.
- Regra geral de listas: criar ou auditar usam `procsAtivos_()`; validação de dado gravado e relatórios usam `procsTodos_()`; tipo sempre por `tipoProc_(p)`.
- Limite de processos ativos: 30 (`PROC_MAX_ATIVOS`).

## Foco da revisão

Casos que o desenho implica, que nenhum teste listado no desenho cobre, e que devem afetar o usuário primeiro. Cada um vira teste na tarefa indicada.

- F1 (Tarefa 1): `setupPlanilha`, `migrarV6` ou `migrarV8` rodados numa planilha sem `Cad_Processos` (todos chamam `garantirAba_` para cada aba de `ABAS`) criam a aba já com os 6 processos da semente; nunca deixam a aba vazia (o que daria zero processos e esvaziaria formulário e relatórios).
- F2 (Tarefas 5 e 6): meta de rotina sem `Fim` (`Frequencia=Diario`, `Fim` vazio, `Ativa=Sim`) conta como ativa: com `Processos='Compra'` é cancelada; com `Processos='Compra,Sorting'` fica `Sorting`.
- F3 (Tarefa 3): depois de inativar Compra, a Visão Geral deixa de contar os clusters de Compra como pendentes (`relatorio('geral').A.pend` cai 2 no seed, clusters A-10 e B-20), e as auditorias antigas de Compra do período continuam no total.
- F4 (Tarefa 3): perfil com escopo `processos: ['Compra']` e Compra inativo: o escopo não vira `__nenhum__`, o relatório do período continua mostrando as auditorias de Compra, e `procsForm` do bootstrap vem vazio (o formulário mostra "Seu perfil não tem processos liberados para auditoria.").
- F5 (Tarefa 7): auditor com a Matriz aberta em Compra (`S.mp = 'Compra'`) clica Atualizar (`#refresh`, que chama `bootstrap(true)`) depois que o Admin inativou Compra: `aplicarBase` (`client/parts/p1.js:265`) hoje só troca `S.mp` se ele sair de `S.procs`, e Compra continua em `S.procs` (lista de consulta). Esperado: `S.mp` passa ao primeiro de `procsForm`, os chips não mostram Compra, nenhuma chamada `getMatriz('Compra')` depois do Atualizar e nenhum erro na tela.

## Decisões deste plano (pontos abertos no desenho)

Cada decisão está aplicada nas tarefas; o revisor pode contestá-las antes da execução.

1. A semeadura acontece também em `garantirAba_('Cad_Processos')` (F1) e o simulador `tests/lotes/harness.js` passa a semear a aba, porque ele cria todas as abas de `ABAS` só com cabeçalho.
2. Migração `migrarV12` (próximo número livre) em arquivo novo `src/MigracaoV12.gs`; a versão entregue é v11.5.
3. Compensação por `gravarComDesfazer_` (`src/Code.gs`), que já desfaz em ordem inversa e chama `falhaLog_`; é o mesmo padrão de `desfazer_` citado no desenho, generalizado.
4. Os logs da cascata são gravados com `anexarDesfazivel_` dentro da compensação (não por `logAtiv_`, que engole falhas). Isso permite cumprir "se o log falhar, reverter". Para isso, `src/Log.gs` ganha `linhaLog_`.
5. Exceções por pessoa (`Metas_Ajustes`) de meta que só perdeu o processo: adota a sugestão do desenho (retira o processo; se era o único, apaga a exceção com log "Exceção apagada por inativação de processo"; retirada parcial com log "Processo retirado da exceção").
6. Ordem por botões subir/descer: função pública `moverProcesso(nome, dir)`, log "Processo movido".
7. `procsInfo` convive com `tipos` no bootstrap.
8. `esperadas_` (pendentes da Visão Geral) itera só processos ativos (F3).
9. Matriz e formulário usam `procsForm` (ativo, permitido, com perguntas); "Nova meta", exceções, programação e configuração de janela/multi usam ativos permitidos, mesmo sem perguntas.
10. Tipo obrigatório: o campo `Tipo_Alvo` precisa vir no objeto e estar em `['Doca', 'Cluster', '']`; o cliente usa o valor `__` como "Escolha" e o servidor trata `__` como não escolhido.
11. `Nome_EN`/`Nome_ES`: até 40 caracteres, com `limpar_` (anti-fórmula); sem unicidade.
12. Trava de tipo e contagem de rascunhos leem as abas sem filtro de Hub (todos os Hubs).
13. `baseline.json` muda só pelas chaves novas `procsInfo` e `procsForm` do bootstrap dos 4 perfis (a migração aplicada ao seed não muda nada além disso).
14. Código novo do cliente em `client/parts/p11.js` (o `p3.js` já passa de 800 linhas), com uma linha acrescentada em `client/build.sh`.

---

## Tarefa 1: aba `Cad_Processos`, migração idempotente, leitura com fallback (Fase 1)

**Files**
- Modify: `src/Code.gs` (constantes no topo, `ABAS`, `TEXTO_COLS`, `CACHE_ABAS`, `OBRIG`, `ENUMS`, `garantirAba_`, funções novas perto de `lerAba_`)
- Create: `src/MigracaoV12.gs`
- Modify: `tests/lotes/harness.js` (semear `Cad_Processos` em `criarAmbiente`)
- Modify: `tests/server9.test.js` (acrescentar `migrarV12` ao `INVENTARIO`)
- Modify: `tests/run-all.sh` (acrescentar `server21.test.js`)
- Modify: `tests/golden/esquema.json` (regenerado)
- Test: `tests/server21.test.js` (novo)

**Interfaces**
- Consumes: `lerAba_`, `lerBruto_`, `anexar_`, `agora_`, `garantirAba_`, `formatarTexto_`, `soEditor_`, `manutencao_`, `comLock_`, `logAtiv_`, `limparCache_` (todos existentes).
- Produces (em `src/Code.gs`):
  - `const PROCESSOS_SEMENTE = ['Recebimento', 'Indução', 'Separação', 'Sorting', 'Compra', 'Expedição'];` (substitui `PROCESSOS`)
  - `const TIPO_PROC_SEMENTE = { 'Recebimento': 'Doca', 'Indução': '', 'Separação': 'Cluster', 'Sorting': 'Cluster', 'Compra': 'Cluster', 'Expedição': 'Doca' };` (substitui `TIPO_PROC`)
  - `const PROC_MAX_ATIVOS = 30;` e `const PROC_NOME_MAX = 40;`
  - `ABAS.Cad_Processos = ['Processo', 'Tipo_Alvo', 'Ativo', 'Nome_EN', 'Nome_ES', 'Ordem', 'Criado_Em', 'Criado_Por']`
  - `TEXTO_COLS.Cad_Processos = [1, 2, 3, 4, 5, 6, 7, 8]`; `'Cad_Processos'` em `CACHE_ABAS`; `OBRIG.Cad_Processos = ['Processo', 'Ativo']`; `ENUMS.Tipo_Alvo = ['Doca', 'Cluster', '']`; `ENUMS.Ativo = ['Sim', 'Não']`. Não entra em `COLS_NOVAS` nem em `HUB_ABAS`.
  - `function semearProcessos_()` -> `number` (linhas acrescentadas). Para cada nome de `PROCESSOS_SEMENTE` ausente na aba (comparação exata da coluna `Processo`), anexa `[nome, TIPO_PROC_SEMENTE[nome], 'Sim', '', '', String(indice + 1), agora_(), 'migração']`. Nunca altera linha existente.
  - `garantirAba_(n)`: ao final, `if (n === 'Cad_Processos') semearProcessos_();`
  - `function processos_()` -> `Array<{ nome: string, tipo: 'Doca'|'Cluster'|'', ativo: boolean, en: string, es: string, ordem: number }>` em ordem de `Ordem` numérica (empate: ordem da planilha). Cópias novas a cada chamada.
  - `function procsMapa_()` -> `{ [nome]: { nome, tipo, ativo, en, es, ordem } }`, memorizado em `ABA_LIDA_['procs:memo']` (zerado por `limparCache_` e pelo simulador a cada chamada).
  - `function procsTodos_()` -> `string[]`; `function procsAtivos_()` -> `string[]`; `function tipoProc_(p)` -> `'Doca'|'Cluster'|''` (`''` também para nome desconhecido); `function procExiste_(p)` -> `boolean` (nome exato); `function procAtivo_(p)` -> `boolean`; `function tiposProc_()` -> `{ [nome]: tipo }`.
- Produces (em `src/MigracaoV12.gs`): `function migrarV12()` -> `{ ok: true, criada: boolean, inseridos: number, ms: number }`.

**Passos**

- [ ] 1. Escrever o teste que falha em `tests/server21.test.js` (padrão de `tests/server20.test.js`: `const { T, eq, ok, nega, fim } = require('./lib.js'); const { novo } = require('./seed.js');`). Auxiliares no topo do arquivo:
  ```js
  const SEM = [['Recebimento','Doca'],['Indução',''],['Separação','Cluster'],['Sorting','Cluster'],['Compra','Cluster'],['Expedição','Doca']];
  const linhas = (A) => A.sheets.Cad_Processos.d.slice(1).map((l) => [l[0], l[1], l[2], l[3], l[4], l[5], l[7]]);
  const esperado = SEM.map((s, i) => [s[0], s[1], 'Sim', '', '', String(i + 1), 'migração']);
  const semAba = () => { const B = novo(); delete B.sheets.Cad_Processos; B.run('ABA_MEMO_ = {}; limparCache_()'); B.as('owner@x.com'); return B; };
  ```
  Testes:
  - `T('esquema: Cad_Processos tem as 8 colunas, todas texto, global e em cache')`: `eq(A.run('ABAS.Cad_Processos'), ['Processo','Tipo_Alvo','Ativo','Nome_EN','Nome_ES','Ordem','Criado_Em','Criado_Por'])`; `eq(A.run('TEXTO_COLS.Cad_Processos'), [1,2,3,4,5,6,7,8])`; `ok(A.run("CACHE_ABAS.indexOf('Cad_Processos') > -1"))`; `ok(!A.run("'Cad_Processos' in HUB_ABAS"))`; `ok(!A.run("'Cad_Processos' in COLS_NOVAS"))`.
  - `T('migrarV12 em planilha sem a aba cria 6 linhas com os tipos atuais')`: `const B = semAba(); const r = B.call('migrarV12'); eq([r.ok, r.criada, r.inseridos], [true, true, 6]); eq(linhas(B), esperado);`
  - `T('migrarV12 rodada duas vezes não muda nada')`: depois da primeira, `const antes = JSON.stringify(B.sheets.Cad_Processos.d); eq(B.call('migrarV12').inseridos, 0); eq(JSON.stringify(B.sheets.Cad_Processos.d), antes);`
  - `T('aba com processo extra e um dos 6 inativado não é sobrescrita')`: em `novo()`, gravar `Não` na coluna 3 da linha de Compra e acrescentar `['Conferência','Doca','Sim','','','7','2026-12-01 10:00:00','owner@x.com']` direto em `A.sheets.Cad_Processos.d`; `A.run('limparCache_()')`; `migrarV12` devolve `inseridos: 0` e o JSON da aba fica igual.
  - `T('semente ausente volta com a Ordem da semente')`: remover a linha de Sorting de `d`; `migrarV12` devolve `inseridos: 1` e a última linha é `['Sorting','Cluster','Sim','','','4', <data>, 'migração']`.
  - `T('migrarV12 registra a execução no log')`: `ok(B.call('lerBruto_','Log_Atividade').some((l) => l.Acao === 'Migração v12' && l.Alvo === 'Cad_Processos' && /inseridos: 6/.test(l.Detalhe)))`.
  - `T('fallback: sem a aba, processos_() devolve a semente ativa e o bootstrap funciona sem criar a aba')`: `const B = semAba(); eq(B.run('procsTodos_()'), SEM.map((s) => s[0])); eq(B.run('procsAtivos_().length'), 6); B.as('ana@x.com'); eq(B.call('bootstrap', false).processos.length, 6); ok(!B.sheets.Cad_Processos, 'a leitura não pode criar a aba');`
  - `T('aba existente e vazia significa zero processos')`: `A.sheets.Cad_Processos.d = [A.sheets.Cad_Processos.d[0]]; A.run('limparCache_()'); eq(A.run('procsTodos_()'), []);`
  - `T('auxiliares: tipo, existência e situação')`: `eq(A.run("tipoProc_('Indução')"), ''); eq(A.run("tipoProc_('Compra')"), 'Cluster'); eq(A.run("tipoProc_('Inexistente')"), ''); eq(A.run("procExiste_('compra')"), false); eq(A.run("procExiste_('Compra')"), true);` depois de gravar `Não` em Compra e `limparCache_()`: `eq(A.run("procAtivo_('Compra')"), false); eq(A.run('procsAtivos_()').indexOf('Compra'), -1); ok(A.run('procsTodos_()').indexOf('Compra') > -1);`
  - `T('ordem segue a coluna Ordem numérica, não a ordem da planilha')`: trocar `Ordem` de Recebimento para `'10'`; `eq(A.run('procsTodos_()').slice(-1), ['Recebimento'])`.
  - Foco F1: `T('F1: setupPlanilha, migrarV6 e migrarV8 em planilha sem a aba criam a aba já semeada')`: para cada uma das três funções, `const B = semAba(); B.call(fn); eq(linhas(B), esperado);`.
- [ ] 2. Rodar e ver falhar: `node tests/server21.test.js`. Falha esperada: os testes de esquema com "esperado [...], veio null" e os demais com "migrarV12 is not a function" / "procsTodos_ is not defined"; saída termina com "N passaram, M falharam" e código 1.
- [ ] 3. Implementar em `src/Code.gs` as constantes e registros listados em Produces. Renomear `PROCESSOS` para `PROCESSOS_SEMENTE` e `TIPO_PROC` para `TIPO_PROC_SEMENTE` **só na declaração**; os usos antigos continuam compilando nesta tarefa por meio de dois aliases temporários `const PROCESSOS = PROCESSOS_SEMENTE; const TIPO_PROC = TIPO_PROC_SEMENTE;` logo abaixo, que a Tarefa 2 remove. `ENUMS.Processo` continua por enquanto.
- [ ] 4. Implementar `semearProcessos_`, o gancho em `garantirAba_`, `processos_`, `procsMapa_`, `procsTodos_`, `procsAtivos_`, `tipoProc_`, `procExiste_`, `procAtivo_`, `tiposProc_` (assinaturas acima). Algoritmo de `processos_()` (não determinado pelo desenho):
  ```js
  // 1. sem a aba (SpreadsheetApp.getActive().getSheetByName('Cad_Processos') === null): semente, todos ativos. NÃO usar aba_(), que cria a aba.
  // 2. com a aba: lerAba_('Cad_Processos') -> { nome: String(Processo).trim(), tipo: String(Tipo_Alvo).trim(), ativo: String(Ativo).trim() !== 'Não',
  //    en: String(Nome_EN||'').trim(), es: String(Nome_ES||'').trim(), ordem: Number(Ordem) || 9999, pos: índice }
  //    descarta nome vazio; tipo fora de ['Doca','Cluster'] vira ''; ordena por (ordem, pos).
  ```
- [ ] 5. Criar `src/MigracaoV12.gs` com `migrarV12()`: `soEditor_()`, `manutencao_()`, `comLock_`; `criada = !getSheetByName('Cad_Processos')`; `antes = criada ? 0 : lerBruto_('Cad_Processos').length`; `garantirAba_('Cad_Processos')` (que semeia), `semearProcessos_()` (caso a aba já existisse), `formatarTexto_(aba, 'Cad_Processos')`; `inseridos = lerBruto_(...).length - antes`; `logAtiv_({ nome: 'Editor do projeto', email: efetivo, perfil: 'Editor', hub: '*' }, 'Migração v12', 'Cad_Processos', 'aba criada: ' + (criada ? 'sim' : 'não') + '; inseridos: ' + inseridos, '*')`; `limparCache_()` no `finally`.
- [ ] 6. Em `tests/lotes/harness.js`, logo depois de criar as abas em `criarAmbiente`, semear: `const sem = run('PROCESSOS_SEMENTE'), tp = run('TIPO_PROC_SEMENTE'); sem.forEach((p, i) => abas.Cad_Processos.linhas.push([p, tp[p], 'Sim', '', '', String(i + 1), '', 'migração']));`
- [ ] 7. Acrescentar `'migrarV12'` ao `INVENTARIO` de `tests/server9.test.js` e `server21.test.js` à lista de `tests/run-all.sh` (depois de `server20.test.js`).
- [ ] 8. Regenerar o golden de esquema: `GERAR_GOLDEN=1 node tests/lotes/lote20.test.js`; conferir com `git diff tests/golden/esquema.json` que só entraram `abas.Cad_Processos` (8 colunas) e `textoCols.Cad_Processos` ([1..8]).
- [ ] 9. Rodar e ver passar: `node tests/server21.test.js` (0 falharam) e `node tests/lotes/lote20.test.js`.
- [ ] 10. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh`. `baseline.json` não pode mudar nesta tarefa.

---

## Tarefa 2: trocar as leituras do servidor, sem mudar comportamento (Fase 2)

**Files**
- Modify: `src/Code.gs`, `src/Acessos.gs`, `src/Auditoria.gs`, `src/Cadastros.gs`, `src/EmailDetalhe.gs`, `src/EmailRelatorio.gs`, `src/Janela.gs`, `src/Metas.gs`, `src/MetasLider.gs`, `src/Regras.gs`, `src/Relatorios.gs`
- Modify: `tests/run-all.sh` (acrescentar `server22.test.js`)
- Test: `tests/server22.test.js` (novo)

**Interfaces**
- Consumes (Tarefa 1): `procsTodos_()`, `procsAtivos_()`, `tipoProc_(p)`, `procExiste_(p)`, `tiposProc_()`.
- Produces: nenhuma função nova; remove os aliases `PROCESSOS`/`TIPO_PROC` e `ENUMS.Processo`. Contrato: com todos os processos ativos, toda saída é idêntica à de antes (golden `baseline.json` inalterado).

Troca, ponto a ponto (linhas do código atual; nesta tarefa tudo contra `procsTodos_`, a Tarefa 3 restringe os pontos de criação):

| Local | Hoje | Passa a |
|---|---|---|
| `Code.gs` `ENUMS` (`Processo: PROCESSOS`) | enum fixo | remover a chave; em `validarCadastro_` (`Cadastros.gs:8`), para `aba === 'Cad_Processos_Perguntas'`, `if (!e.Processo && !procExiste_(String(o.Processo).trim())) e.Processo = 'Valor inválido.';` |
| `Code.gs` `config_` (`:512`, `:516`) | `PROCESSOS.forEach` / `indexOf` | `procsTodos_().forEach(...)` com `MULTI[p] = p === 'Expedição'`; chave `MULTI_COLAB_` aceita se `procExiste_(p)` |
| `Code.gs` `chaveRascunho_` (`:524`) | `TIPO_PROC[processo]` | `tipoProc_(processo)` |
| `Code.gs` `escopo_` (`:550`) | `arr(o.processos, PROCESSOS)` | `arr(o.processos, procsTodos_())` |
| `Code.gs` `bootstrapCore_` (`:703`, `:707`) | `PROCESSOS.filter`, `tipos: TIPO_PROC` | `procsTodos_().filter(...)`, `tipos: tiposProc_()` |
| `Acessos.gs:121`, `:246` | `PROCESSOS` | `procsTodos_()` / `procExiste_(x)` |
| `Auditoria.gs:54`, `:128`, `:269` | `PROCESSOS.indexOf(...) < 0` | `!procExiste_(...)` |
| `Auditoria.gs:85`, `:130`, `:271` | `TIPO_PROC[...]` | `tipoProc_(...)` |
| `Cadastros.gs:245` | `PROCESSOS.forEach` | `procsTodos_().forEach` |
| `EmailDetalhe.gs:116` | `TIPO_PROC[r.proc]` | `tipoProc_(r.proc)` |
| `EmailRelatorio.gs:48`, `:68` | `PROCESSOS` | `procExiste_(p)` / `procsTodos_().filter(...)` |
| `Janela.gs:43`, `:52`, `:91` | `PROCESSOS` | `procExiste_(proc)` / `procsTodos_().forEach` |
| `Metas.gs:108`, `:330`, `:420` | `PROCESSOS.indexOf` | `procExiste_` |
| `MetasLider.gs:75`, `:83` | `PROCESSOS`, `PROCESSOS.length` | `procsTodos_()`, `procsTodos_().length` |
| `Regras.gs:15`, `:112`, `:134` | `PROCESSOS` | `procsTodos_()` / `procExiste_` |
| `Relatorios.gs:97-98` (`ultimas_`) | `PROCESSOS`, `TIPO_PROC` | `procExiste_(p)`, `tipoProc_(p)` |
| `Relatorios.gs:112` (`filtros_`) | `PROCESSOS` | `procExiste_` |
| `Relatorios.gs:204-205` (`unidade_`, `rotulo_`), `:213-215` (`esperadas_`) | `PROCESSOS`, `TIPO_PROC` | `procsTodos_()`, `tipoProc_` |
| `Relatorios.gs:305`, `:386`, `:397-398`, `:472` | `PROCESSOS`, `TIPO_PROC` | `procsTodos_()`, `tipoProc_` |
| `Relatorios.gs:485-487` (`relDetalhe_`) | `PROCESSOS`, `TIPO_PROC` | `procExiste_`, `tipoProc_` |

**Passos**

- [ ] 1. Escrever o teste que falha em `tests/server22.test.js` (base `cenario()` de `tests/seed.js`). Auxiliar: `const procDireto = (A, nome, tipo, ordem) => { A.sheets.Cad_Processos.d.push([nome, tipo, 'Sim', '', '', String(ordem), '2026-12-01 10:00:00', 'owner@x.com']); for (let i = 1; i <= 3; i++) A.ctx.anexar_('Cad_Processos_Perguntas', [nome, 'Sub1', nome + ' item ' + i, i === 1 ? 'Sim' : 'Não']); A.run('limparCache_()'); };`
  - `T('nenhum uso de PROCESSOS ou TIPO_PROC fora das sementes')`: ler todos os `src/*.gs` e `client/parts/*.js`; `eq((codigo.match(/\bPROCESSOS\b|\bTIPO_PROC\b/g) || []).length, 0)`.
  - `T('processo novo do tipo Cluster entra em todas as listas e validações')`, com `procDireto(A, 'Conferência', 'Cluster', 7)`: `ok(A.run('procsTodos_()').indexOf('Conferência') > -1); eq(A.run("tipoProc_('Conferência')"), 'Cluster'); eq(A.run('config_().MULTI')['Conferência'], false); eq(A.run("escopo_({ modo: 'todos', processos: ['Conferência'], turnos: [] }).processos"), ['Conferência']);` e, como owner, `A.call('relatorio', 'proc', A.F({ processo: 'Conferência' }), {})` não lança.
  - `T('pergunta para processo novo é aceita; processo inexistente é recusado')`: `salvarCadastro('Cad_Processos_Perguntas', { Processo: 'Conferência', ID_Subprocesso: 'S', Descricao_Item: 'nova', Requisito_Critico: 'Não' }, null).ok === true`; com `Processo: 'Inexistente'`, `erros.Processo === 'Valor inválido.'`.
  - `T('auditoria de processo novo grava e ultimas_ conta')`: `A.audit('aud1@x.com', 'Conferência', { conf: 3, nc: 0, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } }).ok === true`; `ok(Object.keys(A.run('ultimas_()')).some((k) => k.indexOf('|Conferência|A-10') > -1))`.
  - `T('chave do rascunho usa o tipo do cadastro')`: `eq(A.run("chaveRascunho_('Conferência', 'A-10', 'Ana Souza')"), 'A-10'); eq(A.run("chaveRascunho_('Indução', 'A-10', 'Ana Souza')"), 'Ana Souza');`
- [ ] 2. Rodar e ver falhar: `node tests/server22.test.js`. Falha esperada: o teste de varredura acusa as ocorrências restantes (contagem maior que 0); os de processo novo falham com "Valor inválido." ou "Processo inválido.".
- [ ] 3. Implementar a tabela acima, arquivo por arquivo; ao final remover os aliases `PROCESSOS`/`TIPO_PROC` de `src/Code.gs`.
- [ ] 4. Rodar e ver passar: `node tests/server22.test.js` e `node tests/server9.test.js` **sem** `GOLDEN_ATUALIZAR` (o golden não pode mudar).
- [ ] 5. Acrescentar `server22.test.js` a `tests/run-all.sh`.
- [ ] 6. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh` (inclui `tests/lotes`).

---

## Tarefa 3: regras de processo inativo no servidor (Fase 3)

**Files**
- Modify: `src/Code.gs` (`bootstrapCore_`, funções novas `contarPerguntas_`, `procAuditavel_`, `procsBoot_`, constante `MSG_PROC_INATIVO`)
- Modify: `src/Auditoria.gs` (`salvarRascunho`, `getRascunho`, `salvarAuditoriaCore_`, `getMatrizCore_`)
- Modify: `src/Metas.gs` (`salvarMeta`, `validarAjuste_`, `avisoRotina`)
- Modify: `src/MetasLider.gs` (`listarMetasLider`, `salvarMetaLider`)
- Modify: `src/Relatorios.gs` (função nova `procsRelatorio_`; `relAuditorias_`, `relProc_`, `relDoca_`, `relTend_`, `esperadas_`)
- Modify: `tests/golden/baseline.json` (regenerado), `tests/run-all.sh`
- Test: `tests/server23.test.js` (novo)

**Interfaces**
- Consumes: Tarefas 1 e 2.
- Produces:
  - `const MSG_PROC_INATIVO = 'Este processo está inativo ou ainda não tem perguntas. Atualize a tela.';`
  - `function contarPerguntas_()` -> `{ [processo]: number }` (de `lerAba_('Cad_Processos_Perguntas')`).
  - `function procAuditavel_(p)` -> `boolean` = `procAtivo_(p) && (contarPerguntas_()[p] || 0) > 0`.
  - `function procsBoot_(a)` -> `{ processos: string[], tipos: { [nome]: tipo }, procsInfo: Array<{ nome, tipo, ativo, en, es, perguntas }>, procsForm: string[] }`. `processos` = todos permitidos (`procPermitido_`), na ordem; `procsInfo` = os mesmos, com detalhes; `procsForm` = permitidos com `procAuditavel_`. `bootstrapCore_` usa `Object.assign(r, procsBoot_(a))` e `janelasDoUsuario_(boot.processos)`.
  - `function procsRelatorio_(a, f, rows)` -> `string[]`: `procsTodos_()` filtrado por `procPermitido_(a, p)`, `!f.processo || f.processo === p` e `(procAtivo_(p) || rows.some((r) => r.proc === p))`, na ordem do cadastro.
  - Recusas: `salvarRascunho`, `getRascunho` e `getMatrizCore_` lançam `MSG_PROC_INATIVO` quando `!procAuditavel_(processo)`; `salvarAuditoriaCore_` devolve `{ ok: false, erros: { processo: MSG_PROC_INATIVO } }`.
  - `salvarMeta`: `erros.processos = 'Processo inativo: ' + inativos.join(', ') + '.'` quando algum processo da lista existe mas não está ativo (vale para criar, editar e reativar); inexistente continua 'Processo inválido.'. `validarAjuste_`: mesma regra e mensagem. `avisoRotina`: `procAtivo_` (inativo devolve `{ avisos: [] }`).
  - `listarMetasLider().processos` = `procsAtivos_()`; `salvarMetaLider` valida com `listaTexto_(o.processos, procsAtivos_(), procsAtivos_().length)` (inativo -> `erros.processos === 'Processo inválido.'`).
  - `relAuditorias_`, `relProc_`, `relDoca_` (com `tipoProc_(p)` não vazio), `relTend_`: iteram `procsRelatorio_(a, f, rows)`. `esperadas_`: itera `procsAtivos_()` (decisão 8). `relDetalhe_` aceita inativo.

**Passos**

- [ ] 1. Escrever o teste que falha em `tests/server23.test.js` (base `cenario()`). Auxiliares: `procDireto` (o mesmo da Tarefa 2) e `const inativar = (A, nome) => { const d = A.sheets.Cad_Processos.d, i = d.findIndex((l) => l[0] === nome); d[i][2] = 'Não'; A.run('limparCache_()'); };`
  - `T('bootstrap: procsInfo traz tipo, situação, rótulos e perguntas; procsForm só ativos com perguntas')`: `procDireto(A, 'Conferência', 'Doca', 7)`; acrescentar `['Vazio', 'Doca', 'Sim', '', '', '8', '', 'x']` sem perguntas; `inativar(A, 'Compra')`; como ana: `const b = A.call('bootstrap', false); eq(b.procsInfo.find((x) => x.nome === 'Compra'), { nome: 'Compra', tipo: 'Cluster', ativo: false, en: '', es: '', perguntas: 10 }); ok(b.processos.indexOf('Compra') > -1); eq(b.procsForm.indexOf('Compra'), -1); eq(b.procsForm.indexOf('Vazio'), -1); ok(b.procsForm.indexOf('Conferência') > -1); eq(b.tipos['Conferência'], 'Doca');`
  - `T('formulário: finalizar auditoria de inativo é recusado no servidor mesmo com chamada direta')`: `inativar(A, 'Compra'); const r = A.audit('aud1@x.com', 'Compra', { conf: 10, f: { doca: 'A-10', lider: 'Dora Lider', turno: 'T2' } }); eq(r, { ok: false, erros: { processo: 'Este processo está inativo ou ainda não tem perguntas. Atualize a tela.' } });`
  - `T('ativo sem perguntas também é recusado')`: com 'Vazio', `salvarAuditoria` devolve o mesmo erro.
  - `T('rascunho, abertura do rascunho e Matriz de inativo são recusados')`: como aud1, `nega(() => A.call('salvarRascunho', { processo: 'Compra', chave: 'A-10', estado: {} }), 'inativo')`; `nega(() => A.call('getRascunho', 'Compra', 'A-10'), 'inativo')`; `nega(() => A.call('getMatriz', 'Compra'), 'inativo')`.
  - `T('metas: recusam processo inativo ao criar, editar e reativar')`: criar meta com `processos: ['Compra']` -> `erros.processos === 'Processo inativo: Compra.'`; meta já gravada com `Ativa='Não'` e `Processos='Compra'` (linha direta em `A.sheets.Metas.d`), `salvarMeta({ id, ..., ativa: true, processos: ['Compra'] })` -> mesmo erro; `salvarAjusteMeta` com `processos: ['Compra']` -> `erros.processos === 'Processo inativo: Compra.'`.
  - `T('programação: lista só ativos e recusa inativo')`: como sl, `listarMetasLider().processos.indexOf('Compra') === -1`; `salvarMetaLider({ ..., processos: ['Compra'] }).erros.processos === 'Processo inválido.'`.
  - `T('relatórios: inativo com auditorias no período aparece; sem auditorias não aparece')`: `inativar(A, 'Separação')` (tem auditoria a4 no seed) e `inativar(A, 'Compra')` (sem auditoria); como owner, `const l = A.call('relatorio', 'proc', A.F(), {}).linhas.map((x) => x.proc); ok(l.indexOf('Separação') > -1); eq(l.indexOf('Compra'), -1);` o mesmo para `relatorio('auditorias')` (chaves da matriz por processo) e `relatorio('tend').porProc`.
  - `T('relatórios por tipo: Doca sob docas, Cluster sob clusters, Colaborador/Líder fora de relDoca_')`: `procDireto` para `'Conf Doca'` (Doca), `'Conf Cluster'` (Cluster) e `'Conf Time'` (''), uma auditoria em cada (`doca: '36'`, `doca: 'A-10'`, `colaboradores: ['Ana Souza']`); `relatorio('doca').linhas` contém chaves `'Conf Doca|36'` e `'Conf Cluster|A-10'` e nenhuma de `'Conf Time'`; `relatorio('proc')` lista os três.
  - `T('isolamento de Hub: auditoria de processo novo no H1 não aparece para o Site Leader do H2; catálogo é o mesmo')`: usar `doisHubs()` copiado de `tests/lotes/lote21.test.js:20-31` (sl@x.com e aud1@x.com no H1 pela `migrarV8`; sl2@x.com e aud3@x.com no H2); `procDireto` para `'Conferência'`; auditoria de aud1 em Conferência; como sl2, `relatorio('proc', ...)` não traz linha com `n > 0` para Conferência; `bootstrap` de sl e de sl2 trazem o mesmo `procsInfo`.
  - `T('e-mail: período com auditoria de processo inativo mantém o processo no corpo')`: `inativar(A, 'Separação')`; `A.run("montarEmailRel_(...)")` no padrão de `tests/server*.test.js` que já testam `montarEmailRel_`, e conferir que o HTML contém `Separação`.
  - Foco F3: `T('F3: inativar Compra tira seus clusters dos pendentes da Visão Geral')`: como owner, `const p0 = A.call('relatorio', 'geral', A.F(), {}).A.pend; inativar(A, 'Compra'); eq(A.call('relatorio', 'geral', A.F(), {}).A.pend, p0 - 2);` e o `total` não muda.
  - Foco F4: `T('F4: perfil com escopo só Compra continua vendo o histórico de Compra, sem processos no formulário')`: como owner, `salvarPerfil({ nome: 'So Compra', desc: 'x', perms: ['auditar'], telas: ['matriz', 'form', 'auditorias'], escopo: { modo: 'todos', processos: ['Compra'], turnos: [] } }, true)`; usuário `soc@x.com` com esse perfil (`anexar_('Cad_Usuarios', ['soc@x.com', 'So Compra', 'So Compra', 'Sim'])`); auditoria de Compra feita por owner antes; `inativar(A, 'Compra')`; como soc: `eq(A.call('bootstrap', false).user.escopo.processos, ['Compra']); eq(A.call('bootstrap', false).procsForm, []); ok(A.call('relatorio', 'auditorias', A.F(), {}).total >= 1)`.
- [ ] 2. Rodar e ver falhar: `node tests/server23.test.js`. Falha esperada: `procsInfo` indefinido, auditoria de inativo gravada com `ok: true`, relatórios ainda listando Compra, `pend` igual.
- [ ] 3. Implementar em `src/Code.gs` `MSG_PROC_INATIVO`, `contarPerguntas_`, `procAuditavel_`, `procsBoot_` e o uso em `bootstrapCore_`.
- [ ] 4. Implementar as recusas em `src/Auditoria.gs` (depois da checagem de existência e antes de `procPermitido_`), em `src/Metas.gs` e `src/MetasLider.gs`, conforme Produces.
- [ ] 5. Implementar `procsRelatorio_` em `src/Relatorios.gs` e trocar os quatro laços e `esperadas_`.
- [ ] 6. Rodar e ver passar: `node tests/server23.test.js`.
- [ ] 7. Regenerar o golden de relatórios: `GOLDEN_ATUALIZAR=1 node tests/server9.test.js`; conferir com `git diff tests/golden/baseline.json` que a única diferença é a entrada das chaves `procsForm` e `procsInfo` em `owner|bootstrap`, `ana|bootstrap`, `sl|bootstrap` e `aud1|bootstrap`.
- [ ] 8. Acrescentar `server23.test.js` a `tests/run-all.sh`. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh`.

---

## Tarefa 4: cadastro de processos no servidor (Fase 4)

**Files**
- Modify: `src/Cadastros.gs` (funções novas no fim)
- Modify: `tests/server9.test.js` (`INVENTARIO`), `tests/run-all.sh`
- Test: `tests/server24.test.js` (novo)

**Interfaces**
- Consumes: Tarefas 1 a 3 (`processos_`, `procsAtivos_`, `contarPerguntas_`, `procsBoot_`), `exigirPerm_`, `exigirGlobal_`, `confere_`, `comLock_`, `gravarComDesfazer_`, `anexarDesfazivel_`, `linhaAtual_`, `restaurarLinha_`, `limpar_`, `semAcento_`, `logAtiv_`, `limparCache_`.
- Produces (em `src/Cadastros.gs`):
  - `function normNomeProc_(s)` -> `string`: `String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim()`.
  - `function chaveNomeProc_(s)` -> `string`: `semAcento_(normNomeProc_(s))`.
  - `function rotuloTipo_(t)` -> `'Doca' | 'Cluster' | 'Colaborador e líder'`.
  - `function usosProc_()` -> `{ [nome]: { hist: number, rasc: number, naoFin: number } }`, lendo só a coluna Processo, sem filtro de Hub, de `Auditorias_Historico` (col. 3), `Auditorias_Rascunho` (col. 4) e `Auditorias_Nao_Finalizadas` (col. 3).
  - `function linhasProcessos_()` -> `Array<{ _row, Processo, Tipo_Alvo, Ativo, Nome_EN, Nome_ES, Ordem, Criado_Em, Criado_Por, perguntas: number, rascunhos: number, tipoTravado: boolean }>` na ordem de `processos_()`.
  - `function validarProcesso_(o, todos, ehNovo)` -> `{ [campo]: mensagem }`. Mensagens exatas:
    - `Processo` vazio: `'Campo obrigatório.'`; mais de 40: `'Máximo de 40 caracteres.'`; começa com `= + - @`: `'O nome não pode começar com =, +, - ou @.'`; contém `|` ou `@`: `'O nome não pode conter | nem @.'`; `__proto__|constructor|prototype`: `'Nome reservado pelo sistema.'`; repetido por `chaveNomeProc_`: `'Já existe um processo com este nome.'`. A ordem de checagem é esta.
    - `Tipo_Alvo` ausente, `null`, `'__'` ou fora de `['Doca', 'Cluster', '']`: `'Escolha o que o processo audita.'`
    - `Nome_EN`/`Nome_ES` com mais de 40: `'Máximo de 40 caracteres.'`
  - `function listarProcessos()` -> `Array` de `linhasProcessos_()`. Exige `cad_perguntas`.
  - `function salvarProcesso(obj, orig)` -> `{ ok: true, linhas, boot }` | `{ ok: false, erros }` | `{ ok: false, msg }`. `obj = { _row?, Processo, Tipo_Alvo, Nome_EN, Nome_ES }`; `orig` = a linha de `listarProcessos()` na edição, `null` na criação. `boot = procsBoot_(a)`.
    - Criação: `Ativo='Sim'`, `Ordem = String(maior Ordem + 1)`, `Criado_Em = agora_()`, `Criado_Por = a.email`; recusa com `{ ok: false, msg: 'Limite de 30 processos ativos atingido. Inative um processo antes.' }` se `procsAtivos_().length >= 30`. Log "Processo criado", detalhe `nome + ' (' + rotuloTipo_(tipo) + ')'`.
    - Edição: `confere_('Cad_Processos', _row, orig)` senão `{ ok: false, msg: 'Este registro foi alterado ou removido por outra pessoa. Clique em Atualizar e tente de novo.' }`; nome diferente de `orig.Processo` -> `erros.Processo = 'O nome não pode ser alterado. Crie outro processo e inative este.'`; tipo diferente com `tipoTravado` -> `erros.Tipo_Alvo = 'O tipo não pode mudar: já há auditorias, rascunhos ou não finalizadas deste processo.'`; `Ativo`, `Ordem`, `Criado_*` mantêm o valor da planilha. Log "Processo alterado", mesmo formato de detalhe.
  - `function definirProcessoAtivo(nome, ativo)` -> `{ ok: true, linhas, boot }` | `{ ok: false, msg }`. `ativo` não booleano: lança `'Pedido inválido.'`. Mensagens: inexistente `'Processo não encontrado. Atualize a tela.'`; já no estado pedido `'Este processo já está inativo. Atualize a tela.'` / `'Este processo já está ativo. Atualize a tela.'`; último ativo `'Não é possível inativar o último processo ativo.'`; reativar acima do limite `'Limite de 30 processos ativos atingido. Inative um processo antes.'`. Grava só a coluna 3. Logs "Processo inativado" e "Processo reativado", detalhe começando por `nome + ' (' + rotuloTipo_(tipo) + ')'`. Nesta tarefa, sem cascata (Tarefa 6).
  - `function moverProcesso(nome, dir)` -> `{ ok: true, linhas, boot }` | `{ ok: false, msg }`. `dir` -1 sobe, +1 desce; reescreve a coluna `Ordem` de todas as linhas como 1..n na ordem atual com a troca aplicada (uma gravação da coluna, com desfazer). Log "Processo movido", detalhe `nome + (dir < 0 ? ' para cima' : ' para baixo')`. No topo/fundo: `{ ok: true }` sem gravar.
  - Todas: `exigirPerm_('cad_perguntas')`, depois `exigirGlobal_(a)` antes de qualquer leitura de dados ou gravação; gravação dentro de `comLock_`; `limparCache_()` ao final.

**Passos**

- [ ] 1. Escrever o teste que falha em `tests/server24.test.js` (base `cenario()`, como owner salvo indicação). Auxiliares: `const lista = () => { A.as('owner@x.com'); return A.call('listarProcessos'); }; const linha = (n) => lista().find((x) => x.Processo === n); const cria = (o) => A.call('salvarProcesso', Object.assign({ Processo: 'Conferência', Tipo_Alvo: 'Doca', Nome_EN: '', Nome_ES: '' }, o), null); const logs = (acao) => A.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === acao);`
  - `T('cria processo com Ativo=Sim, Ordem seguinte e carimbo de criação')`: `const r = cria(); eq(r.ok, true); const l = linha('Conferência'); eq([l.Tipo_Alvo, l.Ativo, l.Ordem, l.Criado_Por], ['Doca', 'Sim', '7', 'owner@x.com']); ok(r.boot.procsInfo.some((x) => x.nome === 'Conferência'));`
  - `T('nome: normaliza espaços e NFC antes de gravar')`: `cria({ Processo: '  Conf   Nova ' })` grava `'Conf Nova'`; `cria({ Processo: 'Conferéncia X' })` grava a forma NFC (`'Conferência X'`).
  - `T('nome: vazio, longo, prefixo, separadores, reservado e duplicado')`: `eq(cria({ Processo: '' }).erros.Processo, 'Campo obrigatório.'); eq(cria({ Processo: 'x'.repeat(41) }).erros.Processo, 'Máximo de 40 caracteres.'); eq(cria({ Processo: '=SOMA' }).erros.Processo, 'O nome não pode começar com =, +, - ou @.'); eq(cria({ Processo: '@x' }).erros.Processo, 'O nome não pode começar com =, +, - ou @.'); eq(cria({ Processo: 'A|B' }).erros.Processo, 'O nome não pode conter | nem @.'); eq(cria({ Processo: 'A@B' }).erros.Processo, 'O nome não pode conter | nem @.'); eq(cria({ Processo: 'constructor' }).erros.Processo, 'Nome reservado pelo sistema.'); eq(cria({ Processo: 'inducao' }).erros.Processo, 'Já existe um processo com este nome.'); eq(cria({ Processo: 'COMPRA' }).erros.Processo, 'Já existe um processo com este nome.'); ok(cria({ Processo: 'x'.repeat(40) }).ok);`
  - `T('tipo obrigatório entre os três; vazio é Colaborador e líder')`: `eq(cria({ Tipo_Alvo: undefined }).erros.Tipo_Alvo, 'Escolha o que o processo audita.'); eq(cria({ Tipo_Alvo: '__' }).erros.Tipo_Alvo, 'Escolha o que o processo audita.'); eq(cria({ Tipo_Alvo: 'Time' }).erros.Tipo_Alvo, 'Escolha o que o processo audita.'); ok(cria({ Processo: 'Por Time', Tipo_Alvo: '' }).ok); eq(logs('Processo criado').pop().Detalhe, 'Por Time (Colaborador e líder)');`
  - `T('edição: renomear é recusado; EN e ES são gravados')`: `const o = linha('Compra'); eq(A.call('salvarProcesso', Object.assign({}, o, { Processo: 'Compras' }), o).erros.Processo, 'O nome não pode ser alterado. Crie outro processo e inative este.'); ok(A.call('salvarProcesso', Object.assign({}, o, { Nome_EN: 'Purchase', Nome_ES: 'Compra' }), o).ok); eq(linha('Compra').Nome_EN, 'Purchase'); eq(logs('Processo alterado').pop().Detalhe, 'Compra (Cluster)');`
  - `T('trava de tipo: com histórico, rascunho ou não finalizada em qualquer Hub o tipo não muda')`: Recebimento tem auditoria no seed -> `linha('Recebimento').tipoTravado === true` e salvar com `Tipo_Alvo: 'Cluster'` dá o erro exato; processo novo sem uso troca de `Doca` para `Cluster` com `ok: true`; depois de uma linha direta em `Auditorias_Rascunho` com esse processo (o processo novo não tem perguntas, então `salvarRascunho` seria recusado pela Tarefa 3), `tipoTravado === true`; linha direta em `Auditorias_Nao_Finalizadas` de outro processo novo, com Hub `H2`, também trava.
  - `T('conferência de versão: orig desatualizado é recusado')`: editar duas vezes com o mesmo `orig`; a segunda devolve a `msg` de alteração por outra pessoa.
  - `T('inativar e reativar gravam só a coluna Ativo e registram no log')`: `ok(A.call('definirProcessoAtivo', 'Compra', false).ok); eq(linha('Compra').Ativo, 'Não'); ok(logs('Processo inativado').pop().Detalhe.indexOf('Compra (Cluster)') === 0); ok(A.call('definirProcessoAtivo', 'Compra', true).ok); eq(logs('Processo reativado').pop().Detalhe.indexOf('Compra (Cluster)'), 0);`
  - `T('não inativa o último processo ativo')`: inativar os 5 primeiros; o sexto devolve `{ ok: false, msg: 'Não é possível inativar o último processo ativo.' }`.
  - `T('estado repetido e nome inexistente')`: segunda inativação de Compra -> `msg 'Este processo já está inativo. Atualize a tela.'`; `definirProcessoAtivo('Nada', false).msg === 'Processo não encontrado. Atualize a tela.'`; `nega(() => A.call('definirProcessoAtivo', 'Compra', 'não'), 'Pedido inválido.')`.
  - `T('limite de 30 ativos na criação e na reativação')`: criar até 30 ativos; o 31º devolve a `msg` de limite; com 30 ativos e um inativo, reativar devolve a mesma `msg`.
  - `T('mover: troca a ordem com o vizinho e registra')`: `ok(A.call('moverProcesso', 'Indução', -1).ok); eq(A.run('procsTodos_()').slice(0, 2), ['Indução', 'Recebimento']); eq(logs('Processo movido').pop().Detalhe, 'Indução para cima');` mover o primeiro para cima não grava nada.
  - `T('listar traz perguntas e rascunhos')`: `eq(linha('Compra').perguntas, 10)`; processo novo `perguntas === 0`.
  - `T('permissão: sem cad_perguntas é recusado')`: como aud1, `nega(() => A.call('listarProcessos'), 'permissão')` e o mesmo para as quatro funções de escrita.
  - `T('Hubs ligados: Site Leader com cad_perguntas é recusado antes de qualquer gravação; Admin global grava')`: em `doisHubs()`, `const antes = JSON.stringify(A.sheets.Cad_Processos.d), nLog = A.sheets.Log_Atividade.d.length;` como sl@x.com, `nega(() => A.call('salvarProcesso', {...}, null), 'só o Admin global')` e o mesmo para `definirProcessoAtivo`, `moverProcesso`; `eq(JSON.stringify(A.sheets.Cad_Processos.d), antes); eq(A.sheets.Log_Atividade.d.length, nLog);` como owner (global), `cria().ok === true`.
  - `T('Hubs desligados: vale só cad_perguntas')`: como ana (Analista), `cria({ Processo: 'Pela Ana' }).ok === true`.
- [ ] 2. Rodar e ver falhar: `node tests/server24.test.js`. Falha esperada: "listarProcessos is not a function" em todos os testes.
- [ ] 3. Implementar as funções de Produces em `src/Cadastros.gs`. Edição e criação dentro de `gravarComDesfazer_(a, 'salvar processo', ...)` com `anexarDesfazivel_` na criação e `linhaAtual_`/`restaurarLinha_` na edição, como `salvarCadastro`. Não reutilizar `excluirCadastro` nem `moverCadastro`.
- [ ] 4. Acrescentar `'listarProcessos'`, `'salvarProcesso'`, `'definirProcessoAtivo'`, `'moverProcesso'` ao `INVENTARIO` de `tests/server9.test.js`.
- [ ] 5. Rodar e ver passar: `node tests/server24.test.js` e `node tests/server9.test.js`.
- [ ] 6. Acrescentar `server24.test.js` a `tests/run-all.sh`. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh`.

---

## Tarefa 5: plano da cascata e prévia da confirmação (Fase 5a)

**Files**
- Modify: `src/Cadastros.gs` (funções novas)
- Modify: `tests/server9.test.js` (`INVENTARIO`), `tests/run-all.sh`
- Test: `tests/server25.test.js` (novo)

**Interfaces**
- Consumes: `listaTxt_` (`src/Metas.gs:20`), `listaRegra_` (`src/Regras.gs:10`), `dia10_` (`src/Metas.gs:180`), `hoje_`, `lerBruto_`, `usosProc_` (Tarefa 4).
- Produces:
  - `function planoInativacao_(proc, linhas, hoje)` -> `Plano`, função pura (não lê nem grava planilha). `linhas = { metas: Array<linha de Metas>, lider: Array<linha de Metas_Lider>, ajustes: Array<linha de Metas_Ajustes> }`, cada linha como devolvida por `lerBruto_` (com `_row` e `Hub`). `hoje` em `AAAA-MM-DD`.
    ```
    Plano = {
      metas:   { canceladas: Item[], alteradas: Item[] },
      lider:   { canceladas: Item[], alteradas: Item[] },
      ajustes: { apagadas: ItemAj[], alteradas: ItemAj[] }
    }
    Item   = { row, id, hub, rotulo, antes, depois }   // canceladas: depois = ''
    ItemAj = { row, id, idMeta, hub, antes, depois }   // apagadas: depois = ''
    ```
    `rotulo`: em `Metas`, `String(Alvo) + (Descricao ? ' - ' + Descricao : '')`; em `Metas_Lider`, `String(Lider_Nome) + (Descricao ? ' - ' + Descricao : '')`. `antes`/`depois` são o texto da coluna como gravado (com o separador da aba).
  - `function previaInativacao(nome)` -> `{ ok: true, nome, tipo, rascunhos: number, totais: { canceladas: number, alteradas: number }, porHub: Array<{ hub, hubNome, canceladas: Array<{ tipo: 'meta'|'programacao', id, rotulo, antes }>, alteradas: Array<{ tipo, id, rotulo, antes, depois }> }> }` | `{ ok: false, msg }` (mesmas mensagens de `definirProcessoAtivo` para inexistente, já inativo e último ativo). Permissão igual à de `definirProcessoAtivo`. Não grava nada. `hubNome` vem de `Cad_Hubs` (`''` sem Hubs); `porHub` ordenado por `hub`, só Hubs com itens. `rascunhos = usosProc_()[nome].rasc`.

  Algoritmo de `planoInativacao_` (regras do desenho, seção 5.1):
  ```
  Metas, linha m:  ativa = String(m.Ativa).trim() !== 'Não' && (dia10_(m.Fim) === '' || dia10_(m.Fim) >= hoje)
                   lista = listaTxt_(m.Processos); se !ativa ou lista vazia ou proc fora da lista: intocada
                   lista === [proc] -> canceladas; senão alteradas com depois = lista sem proc, join(',') (ordem mantida)
  Metas_Lider, l:  ativa = String(l.Status).trim() === 'Ativa' && dia10_(l.Fim) >= hoje
                   lista = listaRegra_(l.Processos); mesmas regras; depois = join('|')
  Metas_Ajustes:   só Tipo === 'Pessoa' com ID_Meta em metas.alteradas[].id; lista = listaTxt_(Processos)
                   lista vazia ou sem proc: intocada; [proc] -> apagadas; senão alteradas (join(','))
  Comparação do nome: exata. Nenhum item de "alteradas" pode ter depois vazio.
  ```

**Passos**

- [ ] 1. Escrever o teste que falha em `tests/server25.test.js`. Para a função pura, montar linhas à mão e chamar `A.ctx.planoInativacao_('Compra', { metas, lider, ajustes }, '2026-12-14')`. Construtores no topo:
  ```js
  const M = (id, procs, o) => Object.assign({ _row: 0, ID_Meta: id, Tipo_Alvo: 'Pessoa', Alvo: 'aud1@x.com', Processos: procs, Inicio: '2026-12-01', Fim: '2026-12-31', Descricao: '', Ativa: 'Sim', Hub: 'H1', Frequencia: '' }, o);
  const L = (id, procs, o) => Object.assign({ _row: 0, ID_Meta: id, Lider_Nome: 'Carlos Lider', Processos: procs, Fim: '2026-12-31', Descricao: '', Status: 'Ativa', Hub: 'H1' }, o);
  const J = (id, idMeta, procs, o) => Object.assign({ _row: 0, ID_Ajuste: id, ID_Meta: idMeta, Tipo: 'Pessoa', Processos: procs, Hub: 'H1' }, o);
  ```
  - `T('meta ativa só com o processo vai para canceladas')`: `M('m1', 'Compra')` -> `plano.metas.canceladas.map((x) => x.id)` = `['m1']`, `alteradas` vazio.
  - `T('meta com o processo e outros só perde o processo, ordem mantida')`: `M('m2', 'Sorting,Compra,Expedição')` -> `eq(plano.metas.alteradas[0], { row: 0, id: 'm2', hub: 'H1', rotulo: 'aud1@x.com', antes: 'Sorting,Compra,Expedição', depois: 'Sorting,Expedição' })`; `M('m3', 'Sorting, Compra')` -> `depois === 'Sorting'`.
  - `T('lista vazia, meta vencida e meta inativa ficam intocadas')`: `M('m4', '')`, `M('m5', 'Compra', { Fim: '2026-12-13' })`, `M('m6', 'Compra', { Ativa: 'Não' })` -> nenhum id em nenhuma lista.
  - `T('meta que termina hoje ainda é ativa')`: `M('m7', 'Compra', { Fim: '2026-12-14' })` -> canceladas.
  - Foco F2: `T('F2: meta de rotina sem Fim conta como ativa')`: `M('r1', 'Compra', { Fim: '', Frequencia: 'Diario' })` -> canceladas; `M('r2', 'Compra,Sorting', { Fim: '', Frequencia: 'Diario' })` -> alteradas com `depois === 'Sorting'`.
  - `T('programação: só o processo cancela; com outros perde o processo e mantém o separador |')`: `L('p1', 'Compra')` -> `lider.canceladas`; `L('p2', 'Compra|Sorting|Indução')` -> `depois === 'Sorting|Indução'`.
  - `T('programação vencida ou cancelada fica intocada')`: `L('p3', 'Compra', { Fim: '2026-12-13' })`, `L('p4', 'Compra', { Status: 'Cancelada' })` -> intocadas.
  - `T('exceção de meta que só perdeu o processo segue a regra; demais intocadas')`: com `M('m2', 'Sorting,Compra')` e `M('m1', 'Compra')`: `J('j1', 'm2', 'Compra,Sorting')` -> `ajustes.alteradas` com `depois === 'Sorting'`; `J('j2', 'm2', 'Compra')` -> `ajustes.apagadas`; `J('j3', 'm2', '')` intocada; `J('j4', 'm1', 'Compra')` (meta cancelada) intocada; `J('j5', '*', 'Compra', { Tipo: 'Dispensa' })` intocada.
  - `T('nenhuma alterada fica com lista vazia')`: sobre todas as linhas acima, `ok([].concat(p.metas.alteradas, p.lider.alteradas, p.ajustes.alteradas).every((x) => x.depois !== ''))`.
  - `T('cada item carrega o Hub da linha')`: `M('h2', 'Compra', { Hub: 'H2' })` -> `canceladas[0].hub === 'H2'`.
  - `T('função pura: não lê nem grava planilha')`: envolver `A.sheets.Metas.getRange` e `getDataRange` com contador; depois da chamada, contador 0.
  - `T('previaInativacao agrupa por Hub e não grava nada')`: em `doisHubs()`, linhas diretas em `A.sheets.Metas.d` (uma só com Compra no H1, uma com `Compra,Sorting` no H2) e em `A.sheets.Metas_Lider.d` (uma `Compra|Sorting` no H1); rascunho de Compra de aud1; `const antes = JSON.stringify(A.sheets);` como owner, `const r = A.call('previaInativacao', 'Compra')`; `eq(r.totais, { canceladas: 1, alteradas: 2 }); eq(r.rascunhos, 1); eq(r.porHub.map((h) => h.hub), ['H1', 'H2']); eq(r.porHub[1].alteradas[0], { tipo: 'meta', id: <id>, rotulo: 'aud1@x.com', antes: 'Compra,Sorting', depois: 'Sorting' }); eq(JSON.stringify(A.sheets), antes);` como sl@x.com, `nega(..., 'só o Admin global')`.
- [ ] 2. Rodar e ver falhar: `node tests/server25.test.js`. Falha esperada: "planoInativacao_ is not a function" / "previaInativacao is not a function".
- [ ] 3. Implementar `planoInativacao_` (algoritmo acima) e `previaInativacao` em `src/Cadastros.gs`. A prévia lê `lerBruto_('Metas')`, `lerBruto_('Metas_Lider')`, `lerBruto_('Metas_Ajustes')` e passa `hoje_()`.
- [ ] 4. Acrescentar `'previaInativacao'` ao `INVENTARIO` de `tests/server9.test.js`.
- [ ] 5. Rodar e ver passar: `node tests/server25.test.js`.
- [ ] 6. Acrescentar `server25.test.js` a `tests/run-all.sh`. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh`.

---

## Tarefa 6: aplicação da cascata sob lock, com log e compensação (Fase 5b)

**Files**
- Modify: `src/Log.gs` (`linhaLog_`; `logAtiv_` passa a usá-la sem mudar comportamento)
- Modify: `src/Cadastros.gs` (`definirProcessoAtivo` no ramo de inativação; funções novas)
- Modify: `tests/run-all.sh`
- Test: `tests/server26.test.js` (novo)

**Interfaces**
- Consumes: `planoInativacao_` (Tarefa 5), `definirProcessoAtivo` (Tarefa 4), `gravarComDesfazer_`, `anexarDesfazivel_`, `reinserirLinha_`, `linhaAtual_`, `aba_`, `limpar_`, `agora_`, `limparCache_`, `HIST_LOTE_` (`src/Relatorios.gs:66`).
- Produces:
  - `src/Log.gs`: `function linhaLog_(a, acao, alvo, detalhe, hubLog)` -> `Array` de 8 valores na ordem de `ABAS.Log_Atividade` (mesmo conteúdo que `logAtiv_` grava hoje).
  - `src/Cadastros.gs`:
    - `function gravarFaixaDesfazivel_(desfaz, aba, row, col, valores)` -> `void`: lê `getRange(row, col, 1, valores.length).getValues()`, registra o desfazer com esses valores, formata como texto e grava `valores`.
    - `function aplicarInativacao_(a, proc, linhaProc, plano, desfaz)` -> `{ metasCanceladas, metasAlteradas, progCanceladas, progAlteradas, excAlteradas, excApagadas }`. Ordem: (1) `Cad_Processos` coluna 3 = `'Não'`; (2) `Metas` canceladas: coluna 11 = `'Não'`; alteradas: coluna 5 = `depois`; (3) `Metas_Lider` canceladas: colunas 14 a 16 = `['Cancelada', limpar_(a.email), agora_()]`; alteradas: coluna 7 = `depois`; (4) `Metas_Ajustes` alteradas: coluna 7 = `depois`; apagadas: `deleteRow` de baixo para cima, cada uma com desfazer `reinserirLinha_('Metas_Ajustes', row, valoresAntes)`; (5) logs, cada um por `anexarDesfazivel_(desfaz, 'Log_Atividade', linhaLog_(...))`.
    - `function detalheInativacao_(proc, tipo, totais, plano)` -> `string`, formato: `'Compra (Cluster). Canceladas: 3 (H1: 2, H2: 1). Só perderam o processo: 1 (H1: 1). Exceções: 0 alteradas, 0 apagadas.'` (Hub vazio aparece como `sem Hub`; seção sem itens mostra só `0`).
  - Logs gravados (alvo / detalhe / hubLog):
    - "Processo inativado" / `Cad_Processos` / `detalheInativacao_(...)` / Hub do ator.
    - "Meta cancelada por inativação de processo" / ID da meta / `proc` / Hub da linha.
    - "Programação cancelada por inativação de processo" / ID / `proc` / Hub da linha.
    - "Processo retirado da meta" e "Processo retirado da programação" / ID / `'antes: ' + antesLista.join(', ') + '; depois: ' + depoisLista.join(', ')` / Hub da linha.
    - "Processo retirado da exceção" / ID_Ajuste / mesmo formato antes/depois / Hub; "Exceção apagada por inativação de processo" / ID_Ajuste / `proc` / Hub.
  - `definirProcessoAtivo(nome, false)`: dentro de `comLock_`, lê `Cad_Processos`, `Metas`, `Metas_Lider` e `Metas_Ajustes` por `lerBruto_` (todos os Hubs), confere de novo que o processo existe, está ativo e não é o último, monta `planoInativacao_(nome, linhas, hoje_())` e chama `gravarComDesfazer_(a, 'inativar processo', (desfaz) => aplicarInativacao_(a, nome, linha, plano, desfaz))`. Falha: a mensagem de `gravarComDesfazer_` sobe como exceção (`'Não foi possível concluir a gravação; nada foi alterado. Tente de novo.'`) e o processo continua ativo. Sucesso: `limparCache_()`, `bumpHv_()`, `if (HIST_LOTE_) HIST_LOTE_ = {};` e devolve `{ ok: true, linhas, boot, totais }`.
  - Reativação não muda (Tarefa 4): só a coluna 3 e um log; nenhuma meta é tocada.
  - Sem aviso por e-mail.

**Passos**

- [ ] 1. Escrever o teste que falha em `tests/server26.test.js` (base `cenario()`; Hubs desligados salvo indicação). Auxiliares:
  ```js
  const hoje = A.hojeStr;
  const meta = (id, procs, o) => { o = o || {}; A.sheets.Metas.d.push([id, 'Pessoa', 'aud1@x.com', 5, procs, A.dia(-5), o.fim !== undefined ? o.fim : A.dia(20), 'd', 'Owner', '2026-12-01 10:00:00', o.ativa || 'Sim', o.hub || '', o.freq || '', o.modo || '', o.dias || '']); A.run('limparCache_()'); };
  const prog = (id, procs, o) => { o = o || {}; A.sheets.Metas_Lider.d.push([id, 'carlos@x.com', 'Carlos Lider', '', '', '', procs, 3, A.dia(-5), o.fim || A.dia(20), 'd', 'sl@x.com', '2026-12-01 10:00:00', o.status || 'Ativa', '', '', '', '', o.hub || '']); A.run('limparCache_()'); };
  const exc = (id, idMeta, procs) => { A.sheets.Metas_Ajustes.d.push([id, idMeta, 'Pessoa', 'aud1@x.com', '', '', procs, '', '', '', 'm', 'sl@x.com', '2026-12-01 10:00:00', '']); A.run('limparCache_()'); };
  const col = (aba, id, c) => A.sheets[aba].d.find((l) => l[0] === id)[c - 1];
  const logs = (acao) => A.call('lerBruto_', 'Log_Atividade').filter((l) => l.Acao === acao);
  const inativa = () => { A.as('owner@x.com'); return A.call('definirProcessoAtivo', 'Compra', false); };
  // só a PRIMEIRA escrita de valores na aba falha; as seguintes (inclusive o desfazer) funcionam
  const quebrar = (aba) => { const s = A.sheets[aba], g = s.getRange; let resta = 1; const talvez = (fn) => (...v) => { if (resta-- > 0) throw new Error('falha simulada em ' + aba); return fn(...v); }; s.getRange = (...x) => { const f = g.apply(s, x); return Object.assign({}, f, { setValues: talvez(f.setValues), setValue: talvez(f.setValue) }); }; return () => { s.getRange = g; }; };
  ```
  (Se o simulador de `tests/mock.js` não devolver objetos com `setValues` próprios em `getRange`, adaptar o envoltório ao formato dele; o requisito é: a primeira escrita falha, o desfazer grava normalmente.)
  - `T('meta ativa só com o processo fica Ativa=Não; programação fica Cancelada com quem e quando')`: `meta('M1', 'Compra'); prog('P1', 'Compra'); ok(inativa().ok); eq(col('Metas', 'M1', 11), 'Não'); eq([col('Metas_Lider', 'P1', 14), col('Metas_Lider', 'P1', 15)], ['Cancelada', 'owner@x.com']); ok(col('Metas_Lider', 'P1', 16) !== '');`
  - `T('meta com o processo e outros continua ativa, sem ele, com quantidade, modo e datas iguais')`: `meta('M2', 'Sorting,Compra,Expedição', { freq: 'Diario', modo: 'Rodizio', dias: '1,2,3' }); const antes = A.sheets.Metas.d.find((l) => l[0] === 'M2').slice(); inativa(); const dep = A.sheets.Metas.d.find((l) => l[0] === 'M2'); eq(dep[4], 'Sorting,Expedição'); eq(dep[10], 'Sim'); [3, 5, 6, 12, 13, 14].forEach((i) => eq(dep[i], antes[i]));` e `eq(logs('Processo retirado da meta').pop().Detalhe, 'antes: Sorting, Compra, Expedição; depois: Sorting, Expedição');`
  - `T('programação com vários processos perde o processo e mantém o separador |')`: `prog('P2', 'Compra|Sorting'); inativa(); eq(col('Metas_Lider', 'P2', 7), 'Sorting'); eq(col('Metas_Lider', 'P2', 14), 'Ativa'); eq(logs('Processo retirado da programação').pop().Detalhe, 'antes: Compra, Sorting; depois: Sorting');`
  - `T('lista vazia, meta vencida, meta inativa, programação vencida ou cancelada não mudam')`: `meta('M3', ''); meta('M4', 'Compra', { fim: A.dia(-1) }); meta('M5', 'Compra', { ativa: 'Não' }); prog('P3', 'Compra', { fim: A.dia(-1) }); prog('P4', 'Compra', { status: 'Cancelada' });` JSON das cinco linhas igual antes e depois.
  - Foco F2: `T('F2: meta de rotina sem Fim é cancelada ou perde o processo')`: `meta('R1', 'Compra', { fim: '', freq: 'Diario', modo: 'Livre', dias: '1,2,3,4,5' }); meta('R2', 'Compra,Sorting', { fim: '', freq: 'Diario', modo: 'Livre', dias: '1,2,3,4,5' }); inativa(); eq(col('Metas', 'R1', 11), 'Não'); eq(col('Metas', 'R2', 5), 'Sorting');`
  - `T('exceções por pessoa seguem a regra de 5.1')`: `meta('M6', 'Compra,Sorting'); exc('J1', 'M6', 'Compra,Sorting'); exc('J2', 'M6', 'Compra'); exc('J3', 'M6', ''); inativa(); eq(col('Metas_Ajustes', 'J1', 7), 'Sorting'); ok(!A.sheets.Metas_Ajustes.d.some((l) => l[0] === 'J2')); eq(col('Metas_Ajustes', 'J3', 7), ''); ok(logs('Exceção apagada por inativação de processo').some((l) => l.Alvo === 'J2'));`
  - `T('log: uma entrada "Processo inativado" com os totais e uma por meta/programação')`: com M1, M2, P1, P2: `eq(logs('Processo inativado').length, 1); ok(/Canceladas: 2/.test(logs('Processo inativado')[0].Detalhe)); ok(/Só perderam o processo: 2/.test(logs('Processo inativado')[0].Detalhe)); eq(logs('Meta cancelada por inativação de processo').map((l) => l.Alvo), ['M1']); eq(logs('Programação cancelada por inativação de processo').map((l) => l.Alvo), ['P1']);`
  - `T('dois Hubs: metas canceladas nos dois e cada log com o Hub certo')`: em `doisHubs()`, `meta('H1M', 'Compra', { hub: 'H1' }); meta('H2M', 'Compra', { hub: 'H2' });` inativa como owner; `eq(logs('Meta cancelada por inativação de processo').map((l) => [l.Alvo, l.Hub]).sort(), [['H1M', 'H1'], ['H2M', 'H2']]);` e `ok(/H1: 1, H2: 1/.test(logs('Processo inativado')[0].Detalhe))`.
  - `T('compensação: falha ao gravar Metas_Lider desfaz processo e metas e devolve erro')`: `meta('M1', 'Compra'); meta('M2', 'Compra,Sorting'); prog('P1', 'Compra'); exc('J2', 'M2', 'Compra'); const fotos = ['Cad_Processos', 'Metas', 'Metas_Lider', 'Metas_Ajustes'].map((n) => JSON.stringify(A.sheets[n].d)); const volta = quebrar('Metas_Lider'); try { nega(inativa, 'nada foi alterado'); } finally { volta(); }` depois, as quatro fotos iguais e `A.run("procAtivo_('Compra')") === true`.
  - `T('compensação: falha no log desfaz tudo, inclusive exceção apagada e entradas de log já gravadas')`: mesmo cenário com `quebrar('Log_Atividade')`; fotos de `Cad_Processos`, `Metas`, `Metas_Lider`, `Metas_Ajustes` iguais; nenhuma entrada "Meta cancelada por inativação de processo" em `Log_Atividade`.
  - `T('concorrência: segunda inativação não cancela, não altera e não duplica log')`: `meta('M1', 'Compra'); inativa(); const f = JSON.stringify(A.sheets.Metas.d), n = A.sheets.Log_Atividade.d.length; eq(inativa(), { ok: false, msg: 'Este processo já está inativo. Atualize a tela.' }); eq(JSON.stringify(A.sheets.Metas.d), f); eq(A.sheets.Log_Atividade.d.length, n);`
  - `T('reativação: processo volta, metas continuam canceladas, listas não recebem o processo e nenhum log de meta')`: `meta('M1', 'Compra'); meta('M2', 'Compra,Sorting'); prog('P1', 'Compra'); inativa(); const nMeta = logs('Meta cancelada por inativação de processo').length; ok(A.call('definirProcessoAtivo', 'Compra', true).ok); eq(col('Metas', 'M1', 11), 'Não'); eq(col('Metas', 'M2', 5), 'Sorting'); eq(col('Metas_Lider', 'P1', 14), 'Cancelada'); eq(logs('Meta cancelada por inativação de processo').length, nMeta); eq(logs('Processo retirado da meta').length, 1);`
  - `T('progresso: meta que perdeu o processo conta só os processos restantes')`: `meta('MP', 'Compra,Sorting')` com `Inicio = A.dia(-1)`; aud1 audita Compra (`doca: 'A-10', lider: 'Dora Lider', turno: 'T2'`) e Sorting (`doca: 'B-20', lider: 'Carlos Lider', turno: 'T1'`); como aud1, `eq(A.call('minhasMetas').find((m) => m.id === 'MP').feito, 2)`; `inativa()`; como aud1, `feito === 1`.
- [ ] 2. Rodar e ver falhar: `node tests/server26.test.js`. Falha esperada: metas e programações continuam iguais depois de `inativa()` (a Tarefa 4 só grava a coluna Ativo); testes de compensação falham porque `definirProcessoAtivo` não lança.
- [ ] 3. Implementar `linhaLog_` em `src/Log.gs` e reescrever `logAtiv_` para anexar `linhaLog_(...)` (mesmo resultado; os testes existentes de log continuam verdes).
- [ ] 4. Implementar `gravarFaixaDesfazivel_`, `aplicarInativacao_`, `detalheInativacao_` e o novo ramo de inativação de `definirProcessoAtivo` em `src/Cadastros.gs`, conforme Produces.
- [ ] 5. Rodar e ver passar: `node tests/server26.test.js`, `node tests/server24.test.js` e `node tests/server25.test.js`.
- [ ] 6. Acrescentar `server26.test.js` a `tests/run-all.sh`. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh`.

---

## Tarefa 7: cliente - aba Processos, listas por finalidade, rótulos e confirmação (Fase 6)

**Files**
- Create: `client/parts/p11.js`
- Create: `client/parts/i18n_24.js`
- Modify: `client/build.sh` (acrescentar `p11.js` depois de `p10.js` na lista do `cat`)
- Modify: `client/parts/p1.js` (`tipoProc` em `:171`, carga do bootstrap em `:263-265`, filtro de relatório em `:394`)
- Modify: `client/parts/p2.js` (`:235`, `:287`)
- Modify: `client/parts/p3.js` (`:30-31`, `:147`, `:238`, `:262`, `:486`, `:554-558`, `:817`, `:829-831`, `:896`; `SCH`, `ABA_NOME`, `ABA_NOVO`, `ABA_EDIT`, `ABA_PERM` em `:462-475`; desvio em `renderCad`)
- Modify: `client/parts/p4.js` (`:194`), `client/parts/p5.js` (`:125`), `client/parts/p8.js` (`:55`), `client/parts/p9.js` (`:52`)
- Modify: `tests/client.test.js` (`:298`, lista de abas ganha "Processos")
- Modify: `tests/run-all.sh`
- Generated: `src/JS_Client.html` (por `bash client/build.sh`)
- Test: `tests/client22.test.js` (novo)

**Interfaces**
- Consumes: bootstrap `{ processos, tipos, procsInfo, procsForm }` (Tarefa 3); `listarProcessos()`, `salvarProcesso(obj, orig)`, `definirProcessoAtivo(nome, ativo)`, `moverProcesso(nome, dir)` com `boot` no retorno (Tarefa 4); `previaInativacao(nome)` (Tarefa 5); `rpc`, `esc`, `tr`, `tpl`, `abrirDialogo`, `fecharDialogo`, `mostrarErrosCad`, `toast` (existentes).
- Produces (em `client/parts/p11.js`):
  - Estado: `S.procs` (todos permitidos, para consultar), `S.procsInfo`, `S.procsForm` (auditar), `S.tipos`.
  - `function aplicarBootProcs(b)` -> `void`: copia `processos`, `tipos`, `procsInfo` (padrão `[]`) e `procsForm` (padrão `b.processos`) para `S`; garante `S.mp` em `S.procsForm` (senão `S.procsForm[0] || ''`). Usada em `p1.js:263` e depois de cada gravação da tela Processos.
  - `function procInfo(p)` -> objeto de `S.procsInfo` ou `null`.
  - `function nomeProc(p)` -> `Nome_EN`/`Nome_ES` conforme `LANG`, com `p` como reserva.
  - `function rotuloProc(p)` -> `nomeProc(p)` + `' ' + tr('(inativo)')` quando `procInfo(p)` existe e não está ativo.
  - `function rotuloTipoProc(t)` -> `tr('Doca')`, `tr('Cluster')` ou `tr('Colaborador e líder')`.
  - `function procsAtivosCli()` -> nomes de `S.procsInfo` ativos (para metas, exceções, programação, janela e multi).
  - `function opcoesProc(lista, sel)` -> HTML de `<option value="nome">rótulo</option>` com `esc` em valor e texto e `rotuloProc` no texto.
  - `function renderCadProcessos()`, `async function carregarProcessos()`, `function abrirProcesso(linha)`, `async function salvarProcessoUI()`, `async function pedirInativacao(nome)`, `async function pedirReativacao(nome)`, `async function moverProcessoUI(nome, dir)`.
  - `p1.js:171`: `const tipoProc = function (p) { const i = procInfo(p); return i ? i.tipo : ((S.tipos || {})[p] || ''); };`

Classificação dos usos de `S.procs`/`S.tipos` (o desenho pede revisar cada um):

| Local | Uso | Lista |
|---|---|---|
| `p1.js:171` `tipoProc` | tipo | `procInfo` |
| `p1.js:263` carga | estado | `aplicarBootProcs(b)` |
| `p1.js:265` `S.mp` | Matriz (criar) | `S.procsForm` (dentro de `aplicarBootProcs`) |
| `p1.js:394` filtro `#f-processo` | consultar | `opcoesProc(S.procs, ...)` (inativo com sufixo) |
| `p2.js:103` gráfico Visão Geral | consultar (já filtra por dados) | `S.procs`, rótulo `rotuloProc` |
| `p2.js:235` exceções por pessoa | criar | `procsAtivosCli()` |
| `p2.js:287` Nova meta | criar | `procsAtivosCli()` |
| `p3.js:30-31` chips da Matriz | criar | `S.procsForm`, rótulo `nomeProc` |
| `p3.js:147` processo inicial do formulário | criar | `S.procsForm[0]` |
| `p3.js:238` aviso sem processos | criar | `S.procsForm.length` |
| `p3.js:262` select do formulário | criar | `opcoesProc(S.procsForm, F.processo)` |
| `p3.js:486` campo `PROC` do cadastro de perguntas | consultar/preparar | `S.procs`, texto `rotuloProc` |
| `p3.js:554-558` chips de Perguntas | preparar | `S.procs` com inativos marcados por `rotuloProc` |
| `p3.js:817` aviso de janela fechada | criar | `S.procsForm` |
| `p3.js:829-831` tela de janelas | configurar | chaves de `r.efetivo` filtradas por `procsAtivosCli()` |
| `p3.js:896` multi colaborador | configurar | `procsAtivosCli()` |
| `p4.js:194` escopo de perfil | consultar | `S.ac.processos` (todos), texto `rotuloProc` |
| `p5.js:125` paleta de comandos da Matriz | criar | `S.procsForm` |
| `p8.js:55` regra do líder | consultar | `R.processos` (todos), texto `rotuloProc` |
| `p9.js:52` programação | criar | `R.processos` (o servidor já manda só ativos), texto `nomeProc` |

Tela Processos (aba de Cadastros, visível com `cad_perguntas`):
- `SCH.Cad_Processos` declarado antes de `Cad_Processos_Perguntas` (a ordem das chaves define a ordem das abas): `[['Processo', 'text', 1, 'Nome do processo', 40], ['Tipo_Alvo', 'TIPOPROC', 1, 'O que o processo audita'], ['Nome_EN', 'text', 0, 'Nome em inglês (opcional)', 40], ['Nome_ES', 'text', 0, 'Nome em espanhol (opcional)', 40]]`; `ABA_NOME.Cad_Processos = 'Processos'`, `ABA_NOVO = 'Novo processo'`, `ABA_EDIT = 'Editar processo'`, `ABA_PERM = 'cad_perguntas'`. Em `renderCad`, `if (aba === 'Cad_Processos') return renderCadProcessos();` logo depois da escolha de `S.cad`.
- Lista (tabela): Nome (`data-nt`), Tipo (`rotuloTipoProc`), Situação em texto ("Ativo" ou "Inativo"; linha inativa com classe `inativo` e opacidade reduzida, além do texto), Perguntas (número; ativo com 0 mostra "sem perguntas, ainda não aparece no formulário"), ações: Editar (`data-pe="nome"`), Inativar/Reativar (`data-pi="nome"`/`data-pr="nome"`), Subir/Descer (`data-pm="nome" data-dir="-1|1"`, com `aria-label` "Subir {0}"/"Descer {0}").
- Drawer de edição com as mesmas classes e ids do drawer de Cadastros (`.drawer`, `#drT`, `#cSalvar`, `[data-c]`, `[data-err]`), aberto por `abrirDialogo` e fechado por `fecharDialogo` (foco volta ao botão que abriu). Na edição, `[data-c="Processo"]` fica `readonly` com o texto "O nome não pode ser alterado depois de criado." ligado por `aria-describedby`; com `tipoTravado`, `[data-c="Tipo_Alvo"]` fica `disabled` com o texto "O tipo não pode mudar: já há auditorias, rascunhos ou não finalizadas deste processo.". Na criação, o select de tipo começa em `__` ("Escolha..."). Erros do servidor por `mostrarErrosCad(r.erros)`.
- Confirmação de inativação: diálogo `#dlgProc` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="dlgProcT"`), conteúdo de `previaInativacao(nome)`: título "Inativar o processo {0}?", linha de rascunhos ("Rascunhos abertos deste processo: {0}. Depois de inativar, eles não poderão ser abertos nem finalizados."), e por Hub (`hubNome` ou `hub`) duas seções `[data-sec="canceladas"]` "Serão canceladas" e `[data-sec="alteradas"]` "Só perdem o processo", cada item com tipo ("Meta" ou "Programação"), rótulo e, nas alteradas, `antes` e `depois` ("{0} passa a {1}"). Sem itens: "Nenhuma meta ou programação ativa usa este processo.". Botões "Cancelar" e "Inativar" (`#dlgProcOk`), que chama `definirProcessoAtivo(nome, false)`.
- Confirmação de reativação no mesmo diálogo: "Reativar o processo {0}?" e "Reativar não desfaz: metas e programações canceladas continuam canceladas, e as que perderam o processo não o recebem de volta."; `#dlgProcOk` chama `definirProcessoAtivo(nome, true)`.
- Depois de qualquer gravação: `aplicarBootProcs(r.boot)`, redesenha a lista e mostra toast "Processo salvo.", "Processo inativado." ou "Processo reativado.".

Triplas de `client/parts/i18n_24.js` (todas as strings novas desta tarefa e as mensagens do servidor que a tela exibe):
```
['Processos', 'Processes', 'Procesos'], ['Novo processo', 'New process', 'Nuevo proceso'], ['Editar processo', 'Edit process', 'Editar proceso'],
['Nome do processo', 'Process name', 'Nombre del proceso'], ['O que o processo audita', 'What the process audits', 'Qué audita el proceso'],
['Colaborador e líder', 'Associate and leader', 'Colaborador y líder'], ['Escolha...', 'Choose...', 'Elija...'],
['Nome em inglês (opcional)', 'Name in English (optional)', 'Nombre en inglés (opcional)'], ['Nome em espanhol (opcional)', 'Name in Spanish (optional)', 'Nombre en español (opcional)'],
['Situação', 'Status', 'Situación'], ['Ativo', 'Active', 'Activo'], ['Inativo', 'Inactive', 'Inactivo'], ['(inativo)', '(inactive)', '(inactivo)'],
['sem perguntas, ainda não aparece no formulário', 'no questions yet, not shown in the form', 'sin preguntas, aún no aparece en el formulario'],
['Inativar', 'Deactivate', 'Desactivar'], ['Reativar', 'Reactivate', 'Reactivar'], ['Subir {0}', 'Move {0} up', 'Subir {0}'], ['Descer {0}', 'Move {0} down', 'Bajar {0}'],
['O nome não pode ser alterado depois de criado.', 'The name cannot be changed after creation.', 'El nombre no se puede cambiar después de creado.'],
['O tipo não pode mudar: já há auditorias, rascunhos ou não finalizadas deste processo.', 'The type cannot change: this process already has audits, drafts or unfinished audits.', 'El tipo no puede cambiar: ya hay auditorías, borradores o no finalizadas de este proceso.'],
['Inativar o processo {0}?', 'Deactivate the process {0}?', '¿Desactivar el proceso {0}?'],
['Rascunhos abertos deste processo: {0}. Depois de inativar, eles não poderão ser abertos nem finalizados.', 'Open drafts of this process: {0}. After deactivating, they cannot be opened or finished.', 'Borradores abiertos de este proceso: {0}. Después de desactivar, no podrán abrirse ni finalizarse.'],
['Serão canceladas', 'Will be cancelled', 'Serán canceladas'], ['Só perdem o processo', 'Only lose the process', 'Solo pierden el proceso'],
['Meta', 'Goal', 'Meta'], ['Programação', 'Schedule', 'Programación'], ['{0} passa a {1}', '{0} becomes {1}', '{0} pasa a {1}'],
['Nenhuma meta ou programação ativa usa este processo.', 'No active goal or schedule uses this process.', 'Ninguna meta o programación activa usa este proceso.'],
['Reativar o processo {0}?', 'Reactivate the process {0}?', '¿Reactivar el proceso {0}?'],
['Reativar não desfaz: metas e programações canceladas continuam canceladas, e as que perderam o processo não o recebem de volta.', 'Reactivating does not undo: cancelled goals and schedules stay cancelled, and those that lost the process do not get it back.', 'Reactivar no deshace: las metas y programaciones canceladas siguen canceladas, y las que perdieron el proceso no lo recuperan.'],
['Processo salvo.', 'Process saved.', 'Proceso guardado.'], ['Processo inativado.', 'Process deactivated.', 'Proceso desactivado.'], ['Processo reativado.', 'Process reactivated.', 'Proceso reactivado.'],
['Escolha o que o processo audita.', 'Choose what the process audits.', 'Elija qué audita el proceso.'], ['Já existe um processo com este nome.', 'A process with this name already exists.', 'Ya existe un proceso con este nombre.'],
['O nome não pode começar com =, +, - ou @.', 'The name cannot start with =, +, - or @.', 'El nombre no puede empezar con =, +, - o @.'], ['O nome não pode conter | nem @.', 'The name cannot contain | or @.', 'El nombre no puede contener | ni @.'],
['Máximo de 40 caracteres.', 'Maximum of 40 characters.', 'Máximo de 40 caracteres.'],
['O nome não pode ser alterado. Crie outro processo e inative este.', 'The name cannot be changed. Create another process and deactivate this one.', 'El nombre no se puede cambiar. Cree otro proceso y desactive este.'],
['Não é possível inativar o último processo ativo.', 'The last active process cannot be deactivated.', 'No es posible desactivar el último proceso activo.'],
['Este processo já está inativo. Atualize a tela.', 'This process is already inactive. Refresh the screen.', 'Este proceso ya está inactivo. Actualice la pantalla.'],
['Este processo já está ativo. Atualize a tela.', 'This process is already active. Refresh the screen.', 'Este proceso ya está activo. Actualice la pantalla.'],
['Limite de 30 processos ativos atingido. Inative um processo antes.', 'Limit of 30 active processes reached. Deactivate a process first.', 'Límite de 30 procesos activos alcanzado. Desactive un proceso antes.'],
['Este processo está inativo ou ainda não tem perguntas. Atualize a tela.', 'This process is inactive or has no questions yet. Refresh the screen.', 'Este proceso está inactivo o aún no tiene preguntas. Actualice la pantalla.']
```
Antes de acrescentar, conferir com `grep -n "\['Ativo'\|\['Meta'\|\['Inativo'\|\['Situação'\|\['Doca'\|\['Cluster'" client/parts/i18n_*.js` e não repetir tripla que já exista.

**Passos**

- [ ] 1. Escrever o teste que falha em `tests/client22.test.js` (padrão de `tests/client21.test.js`: `abrir` de `./cli.js`, `novo` de `./seed.js`, `TA` assíncrono). Cenário: `novo()`, como owner criar `Conferência` (Doca, sem perguntas) por `salvarProcesso`, gravar `Nome_EN: 'Purchase'` em Compra e inativar Separação por `definirProcessoAtivo`.
  - `TA('Cadastros mostra a aba Processos antes de Perguntas')`: como ana, `await t.nav('cad'); eq(t.$$('#v-cad .tabs button').map((b) => b.textContent), ['Docas e clusters', 'Pessoas', 'Processos', 'Perguntas']);`
  - `TA('lista: situação em texto, tipo legível, contagem e aviso de sem perguntas')`: na aba Processos, linha de Separação contém o texto "Inativo" (não só classe); linha de Indução mostra "Colaborador e líder"; linha de Conferência mostra "sem perguntas, ainda não aparece no formulário"; nomes dentro de elementos com `data-nt`; `eq(t.erros, [])`.
  - `TA('edição: nome somente leitura com motivo; tipo travado com motivo')`: clicar `[data-pe="Recebimento"]`; `ok(t.$('#v-cad [data-c="Processo"]').readOnly); ok(t.$('#v-cad [data-c="Tipo_Alvo"]').disabled);` os dois textos de motivo presentes e ligados por `aria-describedby`; em Conferência, `Tipo_Alvo` habilitado.
  - `TA('foco volta ao botão Editar ao fechar o drawer')`: abrir por `[data-pe="Compra"]`, fechar por `[data-dr-close]`; `ok(t.doc.activeElement === t.$('#v-cad [data-pe="Compra"]'))`.
  - `TA('criação: tipo começa em Escolha e o servidor recebe o objeto exato')`: Novo processo, preencher nome `Conf B`, tipo `Cluster`; salvar; a chamada registrada é `['salvarProcesso', [{ Processo: 'Conf B', Tipo_Alvo: 'Cluster', Nome_EN: '', Nome_ES: '' }, null]]`.
  - `TA('confirmação de inativação mostra por Hub as que serão canceladas e as que só perdem o processo')`: antes de abrir, linhas diretas em `Metas` (uma só com Compra, uma com `Compra,Sorting`); clicar `[data-pi="Compra"]`; `ok(t.$('#dlgProc[role="dialog"]'))`; `[data-sec="canceladas"]` contém o rótulo da primeira; `[data-sec="alteradas"]` contém "Compra,Sorting passa a Sorting"; clicar `#dlgProcOk` registra `['definirProcessoAtivo', ['Compra', false]]` e mostra toast "Processo inativado.".
  - `TA('confirmação de reativação avisa que não desfaz')`: `[data-pr="Separação"]` abre o diálogo com o texto "Reativar não desfaz: ..."; Cancelar fecha e devolve o foco ao botão.
  - `TA('formulário, Nova meta e paleta usam só ativos; filtro de relatório marca inativo')`: como owner, `#v-form select[data-f="processo"]` sem Separação e sem Conferência (sem perguntas); checkboxes de Nova meta (`#mt-procs`) sem Separação e com Conferência; `#f-processo` tem a opção com texto "Separação (inativo)" e `value="Separação"`.
  - `TA('chips de Perguntas mostram todos, com inativo marcado')`: na aba Perguntas, o chip `[data-cp="Separação"]` tem texto "Separação (inativo)".
  - `TA('nome traduzido em inglês com reserva em português')`: `abrir(A, 'aud1@x.com', { lang: 'en' })`; chip da Matriz de Compra com texto "Purchase"; Recebimento continua "Recebimento".
  - Foco F5: `TA('F5: Matriz em processo que ficou inativo volta ao primeiro de procsForm depois do Atualizar, sem erro')`: `const t = await abrir(A, 'aud1@x.com'); await t.nav('matriz'); await t.click('#v-matriz [data-p="Compra"]'); eq(t.win.__S.mp, 'Compra');` como owner no servidor, `A.call('definirProcessoAtivo', 'Compra', false)`; `const n = t.chamadas.length; await t.click('#refresh');` então `eq(t.win.__S.mp, t.win.__S.procsForm[0]); ok(!t.$('#v-matriz [data-p="Compra"]')); ok(!t.chamadas.slice(n).some((c) => c[0] === 'getMatriz' && c[1][0] === 'Compra')); eq(t.erros, []);`
- [ ] 2. Rodar e ver falhar: `bash client/build.sh && node tests/client22.test.js`. Falha esperada: a lista de abas não tem "Processos" e os seletores `[data-pe]`, `#dlgProc` não existem.
- [ ] 3. Criar `client/parts/p11.js` com as funções de Produces e a tela; acrescentar `p11.js` em `client/build.sh` depois de `p10.js`; criar `client/parts/i18n_24.js` com as triplas.
- [ ] 4. Aplicar a tabela de classificação em `p1.js`, `p2.js`, `p3.js`, `p4.js`, `p5.js`, `p8.js`, `p9.js` e o desvio em `renderCad`.
- [ ] 5. Atualizar `tests/client.test.js:298` para `['Docas e clusters', 'Pessoas', 'Processos', 'Perguntas']` (mudança intencional).
- [ ] 6. Rodar e ver passar: `bash client/build.sh && node tests/client22.test.js && node tests/client.test.js && node tests/client17.test.js` (`menu.json` não muda: Processos é aba dentro de Cadastros).
- [ ] 7. Acrescentar `client22.test.js` a `tests/run-all.sh`. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh`.

---

## Tarefa 8: revisão final, golden, documentação e passo a passo do usuário (Fase 7)

**Files**
- Modify: `docs/ATUALIZACAO_v11.md` (seção nova no fim)
- Check: `tests/golden/esquema.json`, `tests/golden/baseline.json`, `tests/golden/menu.json`, `tests/golden/acessos.json`

**Interfaces**
- Consumes: tudo das Tarefas 1 a 7. Produces: nada de código.

**Passos**

- [ ] 1. Busca final por constantes: `grep -nE "\bPROCESSOS\b|\bTIPO_PROC\b" src/*.gs client/parts/*.js` deve vir vazio; `grep -n "PROCESSOS_SEMENTE\|TIPO_PROC_SEMENTE" src/*.gs` só pode mostrar a declaração, `semearProcessos_`, `processos_` (fallback) e nenhum outro uso. O teste de varredura da Tarefa 2 já garante a primeira parte.
- [ ] 2. Revisão de acessibilidade na tela Processos e no `#dlgProc`: rótulo visível em todo campo; `aria-label` nos botões de ícone (Subir/Descer); "Inativo" em texto; erro ligado ao campo (`aria-describedby`); foco preso no diálogo e devolvido ao fechar; Esc fecha. Revisão de i18n: abrir o app com `lang: 'en'` e `lang: 'es'` e conferir que nenhuma string nova aparece em português (fora dos nomes de processo, que são dados).
- [ ] 3. Golden: rodar `node tests/server9.test.js` e `node tests/lotes/lote20.test.js` sem variáveis de ambiente; os dois passam. `git diff --stat tests/golden/` mostra só `esquema.json` (Tarefa 1) e `baseline.json` (Tarefa 3); `menu.json` e `acessos.json` sem mudança.
- [ ] 4. Suíte completa: `bash client/build.sh && bash tests/run-all.sh` (inclui `tests/lotes`); registrar o resultado (todas as suítes com 0 falhas).
- [ ] 5. Escrever em `docs/ATUALIZACAO_v11.md` a seção `## v11.5: cadastro de processos`, no estilo da seção v11.4, com: a aba nova e suas colunas; o que é global (vale para todos os Hubs) e quem pode alterar (Admin global, permissão `cad_perguntas`); regras de nome (40 caracteres, sem `|` e `@`, sem renomear) e de tipo (trava com histórico); processo sem perguntas fora do formulário; inativação com a cascata de metas e programações (canceladas e que só perdem o processo), exceções por pessoa, logs e reversão em caso de falha; reativação não desfaz; relatórios mostram inativo com auditoria no período e o filtro marca "(inativo)"; pendentes da Visão Geral só de ativos; `migrarV12` (idempotente, semente dos 6 processos) e o que acontece se não for rodada (fallback com os 6 ativos); testes novos (`server21` a `server26`, `client22`) e a diferença esperada nos golden (`esquema.json` com a aba nova; `baseline.json` com `procsInfo` e `procsForm` no bootstrap).
- [ ] 6. Na mesma seção, o passo a passo para o usuário inativar Compra e Separação pela tela:
  1. Publicar a versão nova (implantação nova do Apps Script).
  2. No editor do Apps Script, como dono, rodar `migrarV12` uma vez; o resultado deve trazer `ok: true` e `inseridos: 6` (ou `0`, se a aba já existir). Rodar de novo não muda nada.
  3. Abrir o sistema como Admin global (com Hubs ligados, o Admin de Hub `*`).
  4. Ir em Cadastros, aba Processos.
  5. Na linha de Compra, clicar Inativar. Conferir na confirmação: quantos rascunhos abertos existem, e por Hub as metas e programações que serão canceladas e as que só perdem o processo (com a lista antes e depois). Clicar Inativar.
  6. Repetir para Separação.
  7. Conferir: Compra e Separação aparecem como "Inativo" na lista; não aparecem no Formulário, na Matriz, em Nova meta nem na Programação; os relatórios de períodos com auditorias delas continuam mostrando os dados, e o filtro de processo mostra "Compra (inativo)" e "Separação (inativo)"; o Log de atividade traz "Processo inativado" e as entradas de cada meta ou programação cancelada ou alterada, no Hub de cada uma.
  8. Para voltar atrás: Reativar na mesma tela. Metas e programações canceladas continuam canceladas e as listas alteradas não recebem o processo de volta; recrie as metas se precisar.
- [ ] 7. Rodar a suíte da tarefa e registrar o resultado: `bash tests/run-all.sh`. Informar ao usuário que o trabalho está pronto para a revisão e para o commit, que ele autoriza.

---

## Autorrevisão

1. Cada requisito do desenho tem tarefa: aba, registros e semente (T1); fallback (T1); migração idempotente com log (T1); troca de todas as leituras (T2); formulário/rascunho/Matriz/metas/programação/relatórios/e-mail com inativo (T3); `procsInfo`/`procsForm` (T3); criar/editar/inativar/reativar, nome, tipo, trava, último ativo, permissão e `exigirGlobal_`, log (T4); ordem (T4); plano puro e prévia (T5); cascata com lock, logs por Hub, compensação, concorrência, reativação, progresso (T6); aba Processos, chips, rótulos traduzidos, sufixo "(inativo)", confirmação com duas listas por Hub, travas e foco (T7); busca final, a11y/i18n, golden, documentação e passo a passo (T8). Não objetivos respeitados: sem exclusão, sem tocar no esquema de `Cad_Processos_Perguntas`, sem colunas novas em `Metas`.
2. Nenhum passo vago: cada passo diz arquivo, função ou comando; mensagens e formatos de log estão escritos por extenso.
3. Nomes e assinaturas conferidos entre tarefas: `processos_`, `procsMapa_`, `procsTodos_`, `procsAtivos_`, `tipoProc_`, `procExiste_`, `procAtivo_`, `tiposProc_`, `contarPerguntas_`, `procAuditavel_`, `procsBoot_`, `procsRelatorio_`, `usosProc_`, `linhasProcessos_`, `validarProcesso_`, `listarProcessos`, `salvarProcesso(obj, orig)`, `definirProcessoAtivo(nome, ativo)`, `moverProcesso(nome, dir)`, `planoInativacao_(proc, linhas, hoje)`, `previaInativacao(nome)`, `aplicarInativacao_(a, proc, linhaProc, plano, desfaz)`, `gravarFaixaDesfazivel_`, `detalheInativacao_`, `linhaLog_`, `migrarV12`; no cliente `aplicarBootProcs`, `procInfo`, `nomeProc`, `rotuloProc`, `rotuloTipoProc`, `procsAtivosCli`, `opcoesProc`.
4. Foco da revisão coberto: F1 na T1, F2 nas T5 e T6, F3 e F4 na T3, F5 na T7.
5. Proporção: corpos só para `processos_`, `planoInativacao_` e os auxiliares de teste; o resto é assinatura, mensagem e asserção.
