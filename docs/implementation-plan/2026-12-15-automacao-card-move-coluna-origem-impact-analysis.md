# Impact analysis — filtro de coluna de origem em `card.move`

**Plano:** `docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem.md` (revisão 2, APPROVED)
**Repositório:** `project/Atlas-Hub-V2`, commit `bf152ca`
**Data:** 2026-12-15
**Status:** **CLEARED** — impacto mapeado e compatível com o plano aprovado.

## Escopo do impacto

- `backend/src/shared/board-automation/types.ts`: adiciona `'skipped'` à operação de execução; `actionConfig` continua record compatível.
- `backend/src/shared/board-automation/validation.ts`: validação opcional `actionConfig.fromColumnId` (UUID, apenas `card.move`).
- `backend/src/shared/board-automation/service.ts`: validação no create/update, skip de origem em preview/execute, conflito atômico.
- `backend/src/shared/board/repository.ts`, `dynamo-repository.ts`, `testing/memory-repository.ts`: `BoardCardMoveUpdate.expectedColumnId` opcional e condição no `transactMoveCards`.
- `backend/src/shared/board/service.ts`: `moveCard` aceita `expectedColumnId` opcional e usa transação condicional; chamadas existentes sem o parâmetro mantêm comportamento.
- `frontend/src/services/board-automations.ts`, `automation-panel.tsx`, `automation-panel.test.tsx`: campo de coluna de origem e exibição de `skipped`.
- `docs/board-automations-api.md`, `docs/runbooks/board-automations.md`, `CHANGELOG.md`.

## Consumidores e compatibilidade

- `admin-boards` continua aceitando `actionConfig` sem mudança de rota; automações existentes sem `fromColumnId` mantêm comportamento.
- `automation-execute`: sucesso inclui `operation: "skipped"` (HTTP 200); WPP Connector já trata 2xx como sucesso e 409 como retry.
- `moveCards` (batch) continua chamando `transactMoveCards` sem `expectedColumnId`; atualizações de posição existentes não mudam.
- `buildRequestHash` já inclui `actionConfig`; atualizar automação altera hash e replays antigos recebem `409 IDEMPOTENCY_KEY_REUSED` (documentado; sem perda de card).
- Sem alteração no WPP Connector.

## Dados e infraestrutura

- Sem migração de schema: `actionConfig` já é persistido no item da automação.
- Execuções novas podem gravar `operation: "skipped"` no mesmo documento; consultas/UI já exibem `operation` como string.
- `TransactWriteItems` continua dentro da tabela `AtlasBoardItems` existente; condição adicional usa atributos já existentes (`columnId`, `archivedAt`, `removedAt`, `itemKey`).
- Sem novas tabelas, IAM, env vars ou dependências.

## Riscos e mitigação

- Configuração antiga/sem filtro: fallback seguro (move qualquer origem).
- Coluna origem arquivada: `skipped SOURCE_COLUMN_UNAVAILABLE`, sem mover.
- Corrida com movimento manual: condição atômica impede movimento indevido; conflito traduzido para skipped/409.
- Atualização dev/prod: verificar ausência de idempotência pendente antes de alterar `actionConfig`; nova entrega usa novo `deliveryId`.
- Rollback: remover `fromColumnId` ou desativar automação; campo opcional/aditivo.

## Validação e liberação

- Testes backend (`npm run build`, `npm test`), frontend (`npm run lint`, `npm run build`, `npm test`) e roteiro dev/prod do plano §6/§7.
- Nenhum bloqueio de impacto remanescente; implementação liberada pelo gate de impacto.
