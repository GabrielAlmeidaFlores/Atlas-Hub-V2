# Automação de boards — filtro de coluna de origem em `card.move`

**Data:** 2026-12-15
**Repositório:** `project/Atlas-Hub-V2`
**Status:** revisão 2 (corrige achados da revisão independente); planejado; nenhum código alterado.
**Escopo:** permitir que uma automação `card.move` só mova um card quando ele estiver em uma coluna de origem específica — caso de uso: `Qualificação pendente` → `Contato feito` após o WPP Connector confirmar `DELIVERED`/`READ` e emitir `message.delivered`.

## 1. Objetivo e regra de negócio

```text
Card em “Qualificação pendente”
  → mensagem enviada pelo WPP Connector
  → worker de ACK confirma entrega (DELIVERED/READ)
  → webhook message.delivered
  → automação do board executa card.move
  → card vai para “Contato feito”
```

Se o card estiver em outra coluna (ex.: “Novo lead”), a automação **não deve mover**. O WPP Connector não precisa de alteração: ele já emite o evento genérico `message.delivered`, com `body.message.metadata.cardId`, e o board automation já recebe o payload/idempotência.

## 2. Comportamento atual verificado

- `backend/src/shared/board-automation/types.ts`:
  - `BoardAutomation` já possui `actionConfig: Readonly<Record<string, unknown>>`;
  - `AutomationExecution.operation` aceita `created | updated | moved | archived | failed`;
  - `BoardAutomationCreateInput`/`UpdateInput` já aceitam `actionConfig` opcional.
- `backend/src/shared/board-automation/validation.ts`:
  - `actionConfigSchema` é `z.record(z.string(), z.unknown())`, sem validação específica por ação;
  - `validateAutomationMapping` valida apenas `mapping` (campos permitidos/obrigatórios).
- `backend/src/shared/board-automation/service.ts`:
  - `previewAction` e `executeAction` para `card.move` chamam `resolveMovePosition`, `boards.previewCardMove` e `boards.moveCard`;
  - `BoardService.previewCardMove`/`moveCard` validam card existente/ativo, coluna destino e posição, mas **não comparam a coluna atual do card**;
  - a execução usa idempotência por `Idempotency-Key` + `requestHash` (`mapping.ts: buildRequestHash` inclui `actionConfig`);
  - `execute` valida tudo em `previewAction` antes de reservar idempotência e registrar execução;
  - `AutomationResult.operation` é string; `AutomationExecution.operation` é união tipada.
- `backend/src/shared/board-automation/dynamo-repository.ts` armazena o documento completo da automação (`PutCommand`), então `actionConfig` novo é compatível sem migração de schema.
- `BoardCard` expõe `columnId`, `archivedAt` e `removedAt`; `BoardView` expõe `columns` com `columnId`, `name` e `archivedAt`.
- Estado atual das automações (verificado em 2026-12-15):
  - Dev: automação `84d2d487-b6d9-4949-b2aa-dc34ab689e86`, board `Leads — Incorporadores` (`034b17e5-2389-496c-8bb1-f497597ab49e`), coluna destino `Contato feito` (`d38ab833-faad-45e0-b911-70095a162704`), origem `Qualificação pendente` (`7aa991a1-a639-4df8-99b2-fedc42ba7d01`);
  - Prod: automação `855f1330-5ff8-4915-82b1-cb23e5f3281c`, board `Leads - Incorporadores` (`ed0ddd27-086e-4c09-8efa-4da53bad2c25`), coluna destino `Contato feito` (`0c82736d-d41e-4322-874e-822d5ffb37a4`), origem `Qualificação pendente` (`5e3961c1-b0ba-407f-867e-e0e873ab91e2`);
  - hoje ambas movem de qualquer coluna; teste real de PRD moveu “Novo lead” → “Contato feito”.
- WPP Connector (`project/Atlas-Hub-Wpp-Connector`): `message.delivered` é emitido somente em `DELIVERED`/`READ`, com outbox durável; o payload do board integration já inclui `metadata.cardId` e o endpoint está configurado com `metadataPath = body.metadata`. Nenhuma mudança é necessária neste repositório.

## 3. Decisão de configuração

Usar o campo já existente `actionConfig` com uma chave opcional:

```json
{
  "actionType": "card.move",
  "actionConfig": {
    "fromColumnId": "<uuid-da-coluna-de-origem>"
  }
}
```

- `actionConfig.fromColumnId` é opcional; **ausente** mantém o comportamento atual (move de qualquer coluna) para retrocompatibilidade.
- Permitido apenas para `card.move`; para outras ações, presença de `fromColumnId` retorna `400 VALIDATION_ERROR`.
- Deve ser UUID de coluna ativa existente no board da automação; caso contrário, `create`/`update` retornam `400 VALIDATION_ERROR` em `actionConfig.fromColumnId`.
- Não usar campo no `mapping`: a coluna de origem é uma condição sobre o estado atual do card, não um valor do payload. O `mapping` continua responsável por `cardId`, `columnId` e `position`.

## 4. Semântica de execução

### 4.1 Coluna de origem compatível

Se `fromColumnId` não estiver definido: comportamento atual (`card.move` normal).

Se `fromColumnId` estiver definido e o card ativo estiver em `fromColumnId`:

- `previewAction` retorna preview normal de `move`;
- `executeAction` executa `boards.moveCard` como hoje;
- resposta e execução permanecem `operation: "moved"`.

### 4.2 Coluna de origem incompatível

**Ordem obrigatória de validação (sem ambiguidade):**

1. validar schema/mapeamento (`cardId`, `columnId`, `position` e campos obrigatórios);
2. validar card existente/ativo e coluna destino/posição usando o caminho atual (`boards.previewCardMove`/`BoardService.resolveCardMove`); card inexistente/arquivado/removido → `404 CARD_NOT_FOUND`; coluna destino inválida → `400 VALIDATION_ERROR` com campo `columnId`;
3. somente depois avaliar o filtro de origem (`fromColumnId`) e retornar `skipped` quando aplicável;
4. no ramo `skipped`, **não chamar `boards.moveCard`**.

Portanto, destino inválido continua retornando `400 VALIDATION_ERROR` e card inexistente continua `404 CARD_NOT_FOUND`, mesmo que o card também esteja fora da origem.

Se o card ativo existir, o destino for válido, mas `card.columnId !== fromColumnId`:

- **não chamar `moveCard`**;
- retornar sucesso HTTP `200` com operação `skipped` (não é erro permanente):
  ```json
  {
    "executionId": "uuid",
    "status": "success",
    "action": "card.move",
    "operation": "skipped",
    "cardId": "uuid",
    "result": {
      "skipped": true,
      "reason": "SOURCE_COLUMN_MISMATCH",
      "currentColumnId": "uuid",
      "expectedSourceColumnId": "uuid"
    }
  }
  ```
- registrar `AutomationExecution` com `status: "success"`, `httpStatus: 200`, `operation: "skipped"` e `response` contendo o resultado acima; finalizar a idempotência como `completed` com essa resposta;
- no dry-run (`testDryRun`), seguir a mesma ordem (validar destino/card primeiro) e retornar `valid: true`, `action: "card.move"`, `skipped: true`, `cardId`, `currentColumnId`, `expectedSourceColumnId`, `columnId` (destino) e `changesPreview` explicando que o card está em outra coluna e não será movido;
- usar `skipped` em vez de `400/409/422` para evitar retry inútil no WPP Connector e DLQ por um cenário de negócio esperado;
- a chave de idempotência fica concluída com o resultado `skipped`: replay do mesmo `deliveryId` retorna o mesmo resultado; uma nova mensagem/evento terá novo `deliveryId` e poderá mover quando o card estiver na origem correta.

Se o card não existir, estiver arquivado/removido ou a coluna destino for inválida, preservar os erros atuais (`404 CARD_NOT_FOUND`, `400 VALIDATION_ERROR` de `columnId` etc.). A checagem de origem só se aplica a card ativo existente; não mascarar erros existentes.

### 4.3 Coluna de origem ausente/arquivada em runtime — precedência

A coluna de origem configurada (`fromColumnId`) é procurada entre as colunas ativas do board (`columnId` e `archivedAt === undefined`). A precedência é determinística:

1. card inexistente/arquivado/removido → erro atual (`404 CARD_NOT_FOUND` ou erro de estado atual);
2. destino inválido/arquivado/inexistente → `400 VALIDATION_ERROR` (`field: columnId`);
3. `fromColumnId` não existe ou está arquivado no board → `skipped` com `reason: "SOURCE_COLUMN_UNAVAILABLE"` (independentemente da coluna atual do card);
4. `fromColumnId` existe/ativo, mas `card.columnId !== fromColumnId` → `skipped` com `reason: "SOURCE_COLUMN_MISMATCH"`;
5. caso contrário, executar `card.move`.

Em todos os casos de skip, nunca mover o card. Registrar no preview a mesma razão.

### 4.4 Recuperação de lease/idempotência e atomicidade

- `operationCardId` continua sendo usado apenas para ações de criação/upsert; para `card.move` não alterar essa regra.
- Se uma execução `card.move` cair após mover o card e antes de completar a idempotência, o retry com a mesma chave encontrará o card já na coluna destino. Com `fromColumnId`, o retry retorna `skipped`/sucesso e não move novamente (card permanece no destino). Documentar esse comportamento e cobrir com teste de lease expirado/simulação.
- Alterar `actionConfig` de uma automação existente muda `requestHash` (já inclui `actionConfig`); replays de uma `Idempotency-Key` antiga com o payload antigo passam a retornar `409 IDEMPOTENCY_KEY_REUSED` conforme contrato atual. Na atualização das automações, confirmar que não há outbox/idempotência pendente antiga antes de mudar a configuração; novas entregas usam novas chaves (`deliveryId`).
- **Atomicidade obrigatória (corrige F3):** a checagem de origem não pode ser apenas uma leitura seguida de outra escrita. Ao executar `card.move` com `fromColumnId`, usar operação condicional/transacional no `BoardService`/repositório para garantir que o card ainda pertence à coluna esperada no momento do movimento:
  - estender `BoardService.moveCard` com um parâmetro opcional final `expectedColumnId?: string` (chamadas atuais sem o parâmetro preservam o comportamento existente);
  - estender `BoardCardMoveUpdate`/`BoardRepository.transactMoveCards` com `expectedColumnId?: string` aplicado ao update do card movido: condição DynamoDB `attribute_exists(itemKey) AND columnId = :expectedColumnId AND attribute_not_exists(archivedAt) AND attribute_not_exists(removedAt)`; no `MemoryBoardRepository.transactMoveCards`, validar os mesmos campos em memória e lançar `BoardConflictError` equivalente;
  - em `BoardService.moveCard`, montar a lista de posições dos cards da coluna destino + update do card movido e executar em um único `transactMoveCards`/`TransactWriteItems`, incluindo `expectedColumnId` no card movido; traduzir `ConditionalCheckFailedException`/`TransactionCanceledException` para `BoardConflictError`, garantindo que **nada é aplicado** em caso de conflito;
  - em `BoardAutomationService.executeAction`, ao receber `BoardConflictError` de um `card.move` com `fromColumnId`, reler o card: se a origem divergiu/ficou indisponível, retornar `skipped` com `SOURCE_COLUMN_MISMATCH`/`SOURCE_COLUMN_UNAVAILABLE`; se a origem ainda confere (conflito por posição/estado concorrente), propagar `409 CONFLICT`. Não há retry/DLQ para origem divergente;
  - adicionar teste de concorrência em memória: após a leitura/preview, alterar a coluna do card antes do movimento e confirmar que o `transactMoveCards` não aplica nenhuma alteração de posição/coluna e que a automação retorna `skipped` quando a origem divergiu.

## 5. Implementação proposta

### 5.1 Tipos e validação

**Arquivos:** `backend/src/shared/board-automation/types.ts`, `backend/src/shared/board-automation/validation.ts`

- Adicionar `'skipped'` à união `AutomationExecution['operation']`.
- Adicionar `skipped?: boolean`, `currentColumnId?: string`, `expectedSourceColumnId?: string` em `AutomationExecution`/`AutomationResult` se necessário para respostas tipadas; `AutomationResult.operation` já é `string`.
- Implementar `validateAutomationActionConfig(actionType, actionConfig)`:
  - se `fromColumnId` existir e não for string UUID → `ValidationError` campo `actionConfig.fromColumnId` ("Coluna de origem inválida");
  - se `fromColumnId` existir para ação diferente de `card.move` → `ValidationError` campo `actionConfig.fromColumnId`;
  - permitir `actionConfig` vazio/ausente.
- Chamar a validação em `BoardAutomationService.create` e `update`, usando `nextAction` e `nextConfig` (`input.actionConfig ?? current.actionConfig`).
- No `create`/`update`, quando houver `fromColumnId`, consultar `boards.getBoard(boardId)` e validar que a coluna existe e está ativa (`archivedAt === undefined`); erro `400 VALIDATION_ERROR` em `actionConfig.fromColumnId` caso contrário.
- Garantir que `update` sem `actionConfig` em automação existente continue preservando o `actionConfig` atual (comportamento atual).
- **Regra única para troca de ação (corrige F2):** se o `actionType` resultante não for `card.move` e o `actionConfig` resultante ainda contiver `fromColumnId`, retornar `400 VALIDATION_ERROR` com campo `actionConfig.fromColumnId` ("fromColumnId só é permitido para card.move"). O cliente/UI deve enviar explicitamente `actionConfig: {}` ao trocar para outra ação; não limpar silenciosamente no servidor. Adicionar teste de `update` para `card.create`/`card.archive` com `fromColumnId` residual rejeitado e com `actionConfig: {}` aceito.

### 5.2 Serviço de execução

**Arquivo:** `backend/src/shared/board-automation/service.ts`

- Adicionar helper privado para ler `fromColumnId` de `automation.actionConfig` e um helper `resolveMoveSourceState(automation, cardId)` que siga exatamente a precedência da §4.3:
  - retorna `{ skipped: false }` quando não há `fromColumnId`;
  - lê `boards.getBoard(automation.boardId)` e localiza o card ativo (`!removedAt && !archivedAt`);
  - se o card não existir/estiver inativo, retorna `{ skipped: false }` para que os métodos atuais de `BoardService` produzam o erro existente (`CARD_NOT_FOUND`/conflito);
  - se a coluna `fromColumnId` não existir/estiver arquivada no board (`view.columns` ativas), retorna `{ skipped: true, reason: 'SOURCE_COLUMN_UNAVAILABLE', currentColumnId: card.columnId, expectedSourceColumnId: fromColumnId }`;
  - somente depois, se `card.columnId !== fromColumnId`, retorna `{ skipped: true, reason: 'SOURCE_COLUMN_MISMATCH', currentColumnId: card.columnId, expectedSourceColumnId: fromColumnId }`.
- Em `previewAction` para `card.move` (ordem fechada):
  1. validar `cardId` e chamar `boards.previewCardMove`/`resolveMovePosition` para validar card e destino (`404`/`400` antes de qualquer skip);
  2. chamar `resolveMoveSourceState` (com a precedência da §4.3);
  3. se skipped, retornar preview `valid: true`, `action: 'move'`, `cardId`, `columnId` destino, `skipped: true`, `reason`, `currentColumnId`, `expectedSourceColumnId` e `changesPreview` explicando o motivo, sem chamar `moveCard`;
  4. caso contrário, retornar o preview normal de `move`.
- Em `executeAction` para `card.move`:
  1. validar `cardId`;
  2. chamar `resolveMoveSourceState` (o destino já foi validado em `previewAction` executado antes da reserva de idempotência; manter a ordem §4.2);
  3. se skipped, retornar `{ operation: 'skipped', cardId, result: { skipped: true, reason, currentColumnId, expectedSourceColumnId } }` sem chamar `moveCard`;
  4. caso contrário, chamar `moveCard` com o `expectedColumnId` atômico descrito na §4.4; se a condição atômica falhar, reler o card e retornar skipped quando a origem divergir ou `409 CONFLICT` se a origem ainda conferir.
- Em `testDryRun`, incluir os campos de skip no retorno para UI/API (`skipped`, `reason`, `currentColumnId`, `expectedSourceColumnId`) após a mesma sequência de validação.
- Manter `operation: 'moved'` e resposta atuais quando a origem confere.
- `BoardService.previewCardMove` não precisa mudar; `BoardService.moveCard`/repositórios recebem suporte opcional à condição `expectedColumnId` descrita na §4.4, preservando o comportamento atual para chamadas sem `expectedColumnId` (movimentos manuais continuam permitidos de qualquer coluna).

### 5.3 API administrativa/handler

**Arquivos:** `backend/src/functions/admin-boards.ts` (rotas já existentes), `backend/src/shared/board-automation/validation.ts`, `backend/src/functions/automation-execute.ts`

- Rotas existentes `POST/PUT /admin/boards/{boardId}/automations` já aceitam `actionConfig`; nenhuma rota nova é necessária.
- Garantir que o handler público `automationExecute` devolva normalmente `operation: "skipped"` (já retorna `result` de `service.execute`; só atualizar `AutomationResult`/docs/testes).
- Atualizar `publicAutomation`/resposta admin para incluir `actionConfig.fromColumnId` (já retorna `actionConfig` integral; validar com teste de resposta).
- Considerar log estruturado da execução `skipped` com `automationId`, `executionId`, `cardId`, `reason`, sem payload sensível.

### 5.4 Frontend

**Arquivos:** `frontend/src/services/board-automations.ts`, `frontend/src/features/admin/boards/components/automation-panel.tsx`, `frontend/src/features/admin/boards/components/automation-panel.test.tsx`

- Adicionar `fromColumnId: string` ao `AutomationForm` e `AutomationTestResult` (`skipped?`, `reason?`, `currentColumnId?`, `expectedSourceColumnId?`).
- `defaultForm`/`changeAction`: limpar `fromColumnId`.
- `toDraft`: ler `automation.actionConfig?.['fromColumnId']` quando string.
- No formulário de automação, exibir campo **“Coluna de origem (opcional)”** somente quando `actionType === 'card.move'`:
  - `<select>` com opção vazia “Qualquer coluna” + `board.columns` (excluindo colunas arquivadas quando aplicável);
  - enviar `actionConfig: form.fromColumnId.length > 0 ? { fromColumnId: form.fromColumnId } : {}` no create/update;
  - manter o valor no edit e limpar ao mudar para outra ação.
- Na lista, opcionalmente exibir a origem configurada (ex.: `Qualificação pendente → Contato feito`) para tornar a regra visível.
- Na tela de teste/dry-run e histórico, exibir claramente quando o resultado for `skipped`/“Movimento ignorado” e o motivo.
- Adicionar testes de UI: campo aparece só para `card.move`; salvar inclui `actionConfig.fromColumnId`; edição carrega o valor; teste exibe `skipped`.

### 5.5 Documentação

- Atualizar `docs/board-automations-api.md`:
  - `card.move`: `actionConfig.fromColumnId` opcional, UUID de coluna de origem;
  - resposta de sucesso com `operation: "skipped"` e `result.reason/SOURCE_COLUMN_MISMATCH` (ou `SOURCE_COLUMN_UNAVAILABLE`);
  - explicar que `skipped` é HTTP 200 e não entra em retry;
  - atualizar tabela de erros para `actionConfig.fromColumnId` inválido;
  - documentar impacto no `requestHash`/idempotência ao alterar `actionConfig`.
- Atualizar `docs/runbooks/board-automations.md` com diagnóstico de `skipped` (card fora da coluna de origem, coluna origem arquivada, replay).
- Atualizar `docs/implementation-plan/2026-12-14-automacao-endpoints-dinamicos-boards.md` ou referenciar este novo plano.
- Atualizar `CHANGELOG.md` do `Atlas-Hub-V2` ao implementar.

## 6. Testes necessários

### Backend unitário (`backend/src/shared/board-automation/board-automation.test.ts`)

- `create` com `card.move` + `actionConfig.fromColumnId` válido persiste `fromColumnId` e retorna na leitura pública.
- `create`/`update` rejeitam `fromColumnId` com UUID inválido, coluna inexistente, coluna arquivada e ação diferente de `card.move`; `update` trocando ação com `fromColumnId` residual retorna `400`, e `actionConfig: {}` limpa corretamente.
- Precedência F4: card fora da origem + destino inválido → `400 VALIDATION_ERROR`; card fora da origem + destino válido → `200 skipped SOURCE_COLUMN_MISMATCH`; `fromColumnId` inexistente/arquivado + destino válido → `200 skipped SOURCE_COLUMN_UNAVAILABLE`; card inexistente/arquivado/removido → erro atual `404`.
- `card.move` com `fromColumnId`:
  - card na coluna de origem → `operation: 'moved'`, card na coluna destino;
  - card em outra coluna → `operation: 'skipped'`, `result.reason: 'SOURCE_COLUMN_MISMATCH'`, card permanece na coluna original;
  - replay com mesma `Idempotency-Key`/payload retorna o mesmo resultado (`moved` ou `skipped`) sem mover duas vezes;
  - `testDryRun` na origem → preview normal; fora da origem → `skipped: true` e `changesPreview` sem mutação;
  - card removido/arquivado/inexistente → continua retornando `CARD_NOT_FOUND`/erro atual;
  - coluna de origem arquivada após criação → `skipped`/`SOURCE_COLUMN_UNAVAILABLE` sem mover.
- `card.move` sem `fromColumnId` mantém o comportamento atual (regressão do teste existente).
- Lease expirado: simular execução presa + card já movido e confirmar que retry não duplica/erra o estado do card.
- Concorrência (F3): simular mudança de coluna do card entre a leitura/preview e o movimento; confirmar que o `TransactWriteItems` condicional não aplica o movimento, que posições dos outros cards não são alteradas e que a automação retorna `skipped` (após releitura) ou `409 CONFLICT` somente se a origem ainda conferir.
- Atualização de automação existente adicionando `fromColumnId` altera `requestHash`; documentar/testar `409 IDEMPOTENCY_KEY_REUSED` com chave antiga.

### API/handler (`backend/src/functions/admin-boards.test.ts`, `automation-execute.test.ts`)

- POST/PUT administrativo aceita `actionConfig.fromColumnId` e devolve no JSON.
- `automationExecute` devolve `200` com `operation: 'skipped'` e resultado tipado quando fora da origem.
- Erros de validação de `actionConfig` retornam `400 VALIDATION_ERROR` com campo `actionConfig.fromColumnId`.

### Frontend (`automation-panel.test.tsx`)

- Campo “Coluna de origem (opcional)” não aparece para `card.create` e aparece para `card.move`.
- Seleção de “Qualificação pendente” e salvamento enviando `actionConfig.fromColumnId`.
- Edição de automação existente carrega a coluna selecionada.
- Resultado de teste com `skipped` é exibido.

### Integração/regressão

- Backend: `npm run build` e `npm test` no `Atlas-Hub-V2/backend`.
- Frontend: `npm run lint`, `npm run build` e `npm test` no `Atlas-Hub-V2/frontend`.
- WPP Connector: nenhum teste necessário além dos já existentes (`message.delivered` e outbox).
- Dev AWS:
  1. Deploy dev do backend/frontend;
  2. atualizar automação dev `84d2d487-b6d9-4949-b2aa-dc34ab689e86` com `actionConfig.fromColumnId = 7aa991a1-a639-4df8-99b2-fedc42ba7d01` (“Qualificação pendente”);
  3. criar card de teste em “Qualificação pendente”, executar payload sintético `message.delivered`/`cardId` e confirmar movimento para “Contato feito”;
  4. criar card de teste em “Novo lead”, executar o mesmo tipo de payload e confirmar card **não** movido (`operation: skipped`);
  5. testar replay com mesmo `deliveryId` e dry-run; limpar cards de teste.

## 7. Deploy, atualização das automações e rollback

### Pré-deploy

- Confirmar estado limpo e rodar testes/lint/build.
- Confirmar que não há itens `IDEMP#`/outbox pendentes relevantes da automação que será atualizada.

### Deploy e configuração

1. Commit/PR no `Atlas-Hub-V2`, deploy `develop` → dev.
2. Atualizar automação dev via API/Lambda admin (sem rotacionar token):
   ```json
   {
     "actionConfig": {
       "fromColumnId": "7aa991a1-a639-4df8-99b2-fedc42ba7d01"
     }
   }
   ```
3. Validar em dev os cenários de origem correta/incorreta/dry-run/replay.
4. Promover `master` → prod.
5. Atualizar automação prod `855f1330-5ff8-4915-82b1-cb23e5f3281c`:
   ```json
   {
     "actionConfig": {
       "fromColumnId": "5e3961c1-b0ba-407f-867e-e0e873ab91e2"
     }
   }
   ```
6. Verificar `GET` da automação com `actionConfig.fromColumnId`, executar dry-run/consulta e, se necessário, teste real controlado com card em “Qualificação pendente” e número de teste; não mover cards reais indevidamente.
7. Verificar que `Qualificação pendente` é exatamente o nome da coluna origem (IDs acima); se o board mudar IDs, atualizar a configuração.

### Rollback

- Remover `fromColumnId` do `actionConfig` da automação via PUT (volta ao comportamento antigo de mover de qualquer coluna) ou desativar a automação.
- Reverter código se necessário; o campo é opcional e não há migração destrutiva de dados.
- Execuções/idempotências antigas continuam válidas; ao alterar `actionConfig` novamente, novas chaves de entrega são usadas.

## 8. Riscos e pontos de atenção

- **Mudança de hash de idempotência:** `buildRequestHash` inclui `actionConfig`; alterar a automação invalida replay da mesma `Idempotency-Key` antiga com `409 IDEMPOTENCY_KEY_REUSED` (comportamento existente e desejado para detectar mudança de configuração). Não há perda de card; novas entregas têm novo `deliveryId`.
- **Card fora da origem:** fica parado; não há retry infinito nem erro 4xx. O histórico deve mostrar `skipped` para diagnóstico.
- **Coluna arquivada/renomeada:** ID permanece estável em rename; se arquivada, retorna skipped `SOURCE_COLUMN_UNAVAILABLE` e não move.
- **Outras automações:** campo é opcional; automações sem `fromColumnId` preservam exatamente o comportamento atual e não usam o caminho condicional/transacional novo (ou usam o mesmo `moveCard` sem `expectedColumnId`).
- **Concorrência:** movimento manual/outra automação concorrente não pode violar a origem porque a condição `columnId = :expectedColumnId` é aplicada no `TransactWriteItems`; em falha nada é aplicado.
- **Sem alteração no WPP Connector:** a abstração permanece no board automation; payload/ACK/outbox não mudam.
- **Segurança:** `actionConfig` continua sem segredos; validação de UUID/coluna evita configuração arbitrária; logs não incluem payload sensível.

## 9. Critérios de aceite

1. Automação `card.move` aceita `actionConfig.fromColumnId` opcional e rejeita valores inválidos/ação incompatível com `400 VALIDATION_ERROR`, incluindo troca de ação com `fromColumnId` residual.
2. Card na coluna de origem configurada é movido para a coluna destino e retorna `operation: "moved"`.
3. Card em outra coluna não é movido e retorna HTTP 200 com `operation: "skipped"`, `result.reason: "SOURCE_COLUMN_MISMATCH"` e coluna atual/esperada, somente depois de validar destino e card.
4. Movimento é protegido por condição atômica no repositório; concorrência com mudança de coluna não aplica movimento indevido.
4. Replay com mesma `Idempotency-Key` retorna o resultado armazenado sem duplicar movimento.
5. `testDryRun` diferencia origem válida de movimento ignorado sem alterar o board.
6. Automações sem `fromColumnId` mantêm comportamento anterior.
7. UI permite configurar/editar a coluna de origem para `card.move` e exibe resultado skipped.
8. Documentação/API/runbook/CHANGELOG e testes atualizados; backend/frontend passam em build/lint/test.
9. Automações dev/prod atualizadas com a coluna `Qualificação pendente` e validadas com cards em “Qualificação pendente” (move) e “Novo lead” (skip), sem alterar o WPP Connector.
