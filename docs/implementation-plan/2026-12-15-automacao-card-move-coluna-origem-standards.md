# Standards contract — filtro de coluna de origem em `card.move`

**Plano aprovado:** `docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem.md` (revisão 2)
**Revisão:** `docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem-rereview.md` — APPROVED
**Impacto:** `docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem-impact-analysis.md` — CLEARED
**Repositório:** `project/Atlas-Hub-V2`, commit `bf152ca`
**Readiness:** **READY WITH CONDITIONS** — impacto e plano aprovados; implementação somente no escopo abaixo.

## Escopo autorizado

- `backend/src/shared/board-automation/{types.ts,validation.ts,service.ts,board-automation.test.ts}`;
- `backend/src/shared/board/{repository.ts,dynamo-repository.ts,testing/memory-repository.ts,service.ts}` para `expectedColumnId`/transação condicional;
- `backend/src/functions/admin-boards.ts`, `backend/src/functions/automation-execute.ts` apenas se necessário para tipos/erros; não mudar rotas;
- `frontend/src/services/board-automations.ts`, `frontend/src/features/admin/boards/components/{automation-panel.tsx,automation-panel.test.tsx}`;
- `docs/board-automations-api.md`, `docs/runbooks/board-automations.md`, `CHANGELOG.md`;
- atualização das automações dev/prod via API após deploy (`fromColumnId` = colunas “Qualificação pendente”).

Não alterar WPP Connector, não adicionar dependências, não mudar comportamento de `card.move` sem `fromColumnId`.

## Standards obrigatórios e evidência

- **Sem comentários** em código: `AGENTS.md` raiz/backend/frontend.
- **TypeScript estrito** (`strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `noUnusedLocals`): `backend/tsconfig.json`; frontend `tsconfig.app.json`.
- **Zod na borda/validação**: `backend/AGENTS.md` e `shared/board-automation/validation.ts`.
- **Sem `any` desnecessário; sem mocks/fake em produção**: `AGENTS.md` raiz.
- **Backend**: handlers em `functions/`, shared em `shared/`, respostas via helpers de `shared/http/response.ts`, auth via `shared/http/auth.ts`, IAM existente na `serverless.yml`.
- **Erros**: `ValidationError` para 400, `AutomationError`/`BoardConflictError` para 409/404 já usados em `board-automation/service.ts`; não criar taxonomia paralela.
- **Frontend**: API somente via `src/services/board-automations.ts`/`src/services/api.ts`; UI segue `DESIGN.md`; sem `useMemo`/`useCallback` por padrão.
- **Logs**: sem payload sensível/token/PII; usar `createLogger` quando logar.
- **Testes obrigatórios**: `cd backend && npm run build && npm test`; `cd frontend && npm run lint && npm run build && npm test`.
- **Documentação**: atualizar API/runbook/CHANGELOG ao alterar contrato.

## Regras de implementação específicas

- `actionConfig.fromColumnId` é opcional; ausente = comportamento atual.
- Validar no create/update: UUID válido, apenas `card.move`, coluna ativa do board; troca de ação com `fromColumnId` residual → `400 VALIDATION_ERROR` campo `actionConfig.fromColumnId`.
- Ordem de execução/dry-run: validar card/destino primeiro (`previewCardMove`/`resolveMoveColumn`), depois origem; card fora da origem retorna HTTP 200 `operation: "skipped"` (`SOURCE_COLUMN_MISMATCH`), coluna origem arquivada/ausente retorna `SOURCE_COLUMN_UNAVAILABLE`; card inexistente/destino inválido preservam 404/400 atuais.
- `BoardService.moveCard` recebe `expectedColumnId?: string`; `BoardCardMoveUpdate`/`transactMoveCards` aplicam condição no card movido (`columnId = :expectedColumnId AND attribute_not_exists(archivedAt) AND attribute_not_exists(removedAt)`), transação única para posições + card; falha lança `BoardConflictError` sem efeitos; automação relê e retorna skipped se origem divergiu ou 409 se origem ainda confere.
- `AutomationExecution.operation` inclui `'skipped'`; `AutomationResult`/resposta preservam `result` com `skipped/reason/currentColumnId/expectedSourceColumnId`.
- Testes de regressão: `card.move` sem `fromColumnId` deve continuar idêntico; `moveCards` batch inalterado; UI testa campo apenas em `card.move`.

## Verificação e liberação

Executar todos os comandos de teste/build/lint, validar em dev com cards em “Qualificação pendente” (move) e “Novo lead” (skip), depois prod com atualização das automações e dry-run. Implementação liberada após o gate de impacto e com as condições acima.
