# Re-revisão — filtro de coluna de origem em `card.move` (revisão 2)

**Plano revisado:** `docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem.md` (revisão 2)
**Revisão anterior:** `docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem-review.md`
**Repositório:** `project/Atlas-Hub-V2`, branch `master`, commit `bf152ca` com documentos no working tree.
**Data:** 2026-12-15
**Resultado:** **APPROVED** — os quatro achados da revisão anterior foram endereçados no plano.

## Verificação dos achados

| ID | Severidade | Status | Evidência |
|---|---|---|---|
| F1 | High | Resolvido | §4.2 fixa ordem obrigatória: validar schema → card/destino via `previewCardMove`/`resolveCardMove` → checar origem → `skipped`; §5.2 remove a frase ambígua e exige a mesma ordem em `previewAction`/`testDryRun`, sem chamar `moveCard` no skip. Testes `400` destino inválido vs `200 skipped` adicionados na §6. |
| F2 | Medium | Resolvido | §5.1 escolhe regra única: rejeitar `400 VALIDATION_ERROR` se `actionType` final não for `card.move` e `actionConfig.fromColumnId` permanecer; UI envia `actionConfig: {}` ao trocar de ação; teste de `update` incluído. |
| F3 | Medium | Resolvido | §4.4 substitui a checagem não atômica: `expectedColumnId` opcional em `BoardService.moveCard`, extensão de `BoardCardMoveUpdate`/`transactMoveCards` com condição DynamoDB e validação em memória, transação única para posições + card, `BoardConflictError` e tradução para `skipped` após releitura; teste de concorrência incluído. |
| F4 | Low | Resolvido | §4.3 e §5.2 definem precedência determinística: card inexistente → erro atual; destino inválido → `400`; `fromColumnId` ausente/arquivado → `SOURCE_COLUMN_UNAVAILABLE`; coluna ativa mas card em outra → `SOURCE_COLUMN_MISMATCH`; helper segue a mesma ordem; testes de precedência adicionados. |

## Consistência

- Sem contradições remanescentes entre §4.2, §4.3, §4.4 e §5.2.
- Requisito de negócio (`Qualificação pendente → Contato feito` somente após entrega confirmada) está rastreado para configuração, execução, UI, testes, deploy e rollback.
- WPP Connector permanece sem alteração.
- O plano está executável: define arquivos/símbolos, validações, contrato HTTP (`moved`/`skipped`/erros), impacto em idempotência (`requestHash`) e atualização das automações dev/prod.

## Próximo estágio

Plano aprovado para implementação. Recomenda-se executar `implementation-impact-analysis` e `implementation-standards-enforcement` antes de alterar código. Nenhum código foi alterado nesta revisão.
