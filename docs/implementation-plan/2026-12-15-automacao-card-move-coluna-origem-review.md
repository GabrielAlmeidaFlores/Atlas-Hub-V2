# Revisão independente — filtro de coluna de origem em `card.move`

**Plano revisado:** `docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem.md`
**Repositório:** `project/Atlas-Hub-V2`
**Revisão do repositório:** branch `master`, commit `bf152ca` (plano ainda não rastreado)
**Data:** 2026-12-15
**Resultado:** **REJECTED** — o desenho está alinhado ao requisito e ao código atual, mas há um achado High de ordenação/semântica da validação de destino e dois pontos Medium que precisam de decisão explícita antes de implementar.

## Escopo e limitações

Revisão somente leitura do plano contra os arquivos atuais de `backend/src/shared/board-automation/*`, `backend/src/shared/board/service.ts`, `backend/src/functions/admin-boards.ts`, `backend/src/functions/automation-execute.ts`, frontend de automações e documentação. Não foram executados testes/deploy. Nenhum arquivo de aplicação foi alterado.

## Achados

### F1 — High — Ordem entre validação da coluna destino e retorno `skipped` está ambígua

**Evidência:**

- Plan §4.2: "Se o card não existir, estiver arquivado/removido ou a coluna destino for inválida, preservar os erros atuais (`404 CARD_NOT_FOUND`, `400 VALIDATION_ERROR` de `columnId` etc.). A checagem de origem só se aplica a card ativo existente; não mascarar erros existentes."
- Plan §5.2: "se skipped, retornar preview ... sem chamar `previewCardMove` que falharia/alteraria semântica? validar destino conforme aplicável" — o próprio plano deixa a decisão em aberto.
- Hoje `BoardAutomationService.previewAction`/`executeAction` chamam `resolveMovePosition`, `boards.previewCardMove` e `boards.moveCard`; `BoardService.previewCardMove`/`resolveCardMove` são quem validam a coluna destino e o card.
- O comportamento afeta aceite e contrato HTTP: um `card.move` com `fromColumnId` configurado e `columnId` destino inválido precisa retornar `400 VALIDATION_ERROR` sempre, mesmo quando o card está fora da origem; ou poderia retornar `200 skipped`, mudando o contrato.

**Impacto:** implementadores podem escolher caminhos diferentes; se `previewCardMove` for pulado no ramo `skipped`, uma coluna destino inválida fica sem validação em dry-run/execução; se for chamado antes, o plano não define a precedência entre `400` e `skipped`. Também há risco de duplicar a leitura do board.

**Remediação obrigatória:**

1. Fixar explicitamente a ordem única no plano:
   - validar schema/mapeamento (`cardId`, `columnId`, `position`);
   - validar card/coluna destino usando o caminho existente (`previewCardMove`/`resolveMovePosition`) **antes** de decidir skip;
   - somente depois avaliar `fromColumnId` e retornar `skipped` se a origem divergir.
2. Remover a expressão interrogativa/ambígua da §5.2 e especificar que `skipped` só ocorre após validação de destino e de card existente; card inexistente/arquivado continua `404 CARD_NOT_FOUND` e destino inválido continua `400 VALIDATION_ERROR`.
3. Definir se `resolveMoveSourceState` faz uma ou duas leituras de `getBoard` e qual helper compartilhado evita divergência entre `previewAction` e `executeAction`.
4. Adicionar testes: card fora da origem + destino inválido → `400`; card fora da origem + destino válido → `200 skipped`; dry-run equivalente.

### F2 — Medium — Troca de `actionType` com `fromColumnId` existente ficou com alternativas ("ou")

**Evidência:**

- Plan §5.1: "ao trocar `actionType` para não `card.move`, exigir `actionConfig` sem `fromColumnId` ou rejeitar explicitamente se o atual contiver `fromColumnId`."
- `BoardAutomationService.update` usa `nextAction = input.actionType ?? current.actionType` e `validateAutomationMapping(nextAction, nextMapping)`; `actionConfig` atual é preservado quando `input.actionConfig` é omitido.
- O frontend `automation-panel.tsx` envia `actionConfig` novo apenas se adicionarmos o campo; uma edição antiga de ação pode manter `fromColumnId` inconsciente.

**Impacto:** uma automação que era `card.move` com `fromColumnId` pode ser alterada para `card.create` sem `actionConfig`, carregando configuração inválida; dependendo da implementação pode retornar erro inesperado ou persistir campo sem efeito.

**Remediação:** escolher e documentar uma regra única (recomendado: rejeitar com `400 VALIDATION_ERROR` em `actionConfig.fromColumnId` quando o `actionType` final não for `card.move`, exigindo que o cliente envie `actionConfig: {}` numa mudança de ação; o formulário deve enviar `actionConfig: {}` ao mudar para ação não-move). Adicionar teste de `update` com troca de ação.

### F3 — Medium — Checagem da coluna de origem não é atômica em relação ao movimento do card

**Evidência:**

- Plano §5.2 propõe `resolveMoveSourceState` lendo `boards.getBoard` e, em seguida, chamar `boards.moveCard` (que faz outra leitura e um `UpdateItem` sem condição de coluna atual em `BoardService.resolveCardMove`/`moveCard`, `backend/src/shared/board/service.ts`).
- Não há transação/condição DynamoDB no plano para garantir `card.columnId == fromColumnId` no momento da escrita.

**Impacto:** em concorrência com um movimento manual/outra automação, o card pode sair de “Qualificação pendente” entre a leitura e o `moveCard`; a automação ainda pode movê-lo, violando a regra estrita “somente de Qualificação pendente”. Probabilidade baixa, mas o requisito é de regra de negócio.

**Remediação:** decidir e registrar uma das opções:
- **Recomendado:** passar `expectedColumnId` opcional para `BoardService.moveCard`/repositório e aplicar condição `columnId = :expected` no `UpdateItem` (retornar conflito/skip se falhar); ou
- aceitar explicitamente o risco residual documentado, com teste de corrida e mitigação operacional (o evento `message.delivered` é sequencial por card; movimentos manuais concorrentes são raros).

Sem essa decisão, o plano não fecha o invariante de negócio sob concorrência.

### F4 — Low — Razão de `skipped` quando a coluna de origem está arquivada/removida e o card está em outra coluna não é determinística

**Evidência:** Plan §4.3 admite `SOURCE_COLUMN_UNAVAILABLE` ou `SOURCE_COLUMN_MISMATCH` dependendo do estado do card, mas §5.2 não fixa a precedência entre:
- coluna de origem inexistente/arquivada;
- card em coluna diferente;
- card inexistente/arquivado/removido.

**Remediação:** especificar precedência exata e casos de teste (`SOURCE_COLUMN_UNAVAILABLE` apenas quando `fromColumnId` não existe/está arquivada; `SOURCE_COLUMN_MISMATCH` quando a coluna existe/ativa e o card está em outra; card inativo mantém `CARD_NOT_FOUND`).

## Matriz de rastreabilidade

| Requisito | Tarefa no plano | Teste/verificação | Status |
|---|---|---|---|
| Só mover de “Qualificação pendente” para “Contato feito” | §3, §4, §5.2 | §6 backend + dev | Coberto em desenho; F1/F3 pendentes |
| Manter comportamento atual sem filtro | §3, §5.2 | regressão `card.move` | Coberto |
| Validação de `fromColumnId` (UUID, coluna ativa, ação) | §5.1 | §6 validações | Parcial; F2 decisão pendente |
| Retorno skipped sem retry/erro permanente | §4.2/§4.4, §5.2/5.3 | §6 API/execução | Coberto após F1 |
| Dry-run e UI configurável/exibindo skipped | §5.4 | §6 frontend | Coberto, desde que F1 fixe preview |
| Idempotência/replay/lease | §4.4 | §6 testes | Parcial; F3+F4 definir retry |
| Deploy/atualização dev/prod e rollback | §7 | §6/dev | Coberto |
| Documentação API/runbook/CHANGELOG | §5.5 | inspeção | Coberto |
| WPP Connector inalterado | §1/§8 | revisão de escopo | Coberto |

## Verificação de repositório

**Confirmado:** `BoardAutomation`/`BoardAutomationCreateInput`/`UpdateInput` possuem `actionConfig`; `actionConfigSchema` é `z.record`; `BoardAutomationService.create/update` não validam `actionConfig`; `previewAction`/`executeAction` de `card.move` chamam `resolveMovePosition`/`previewCardMove`/`moveCard`; `BoardCard` tem `columnId`/`archivedAt`/`removedAt`; `BoardService.getBoard` retorna `columns` e `archivedColumns`; `buildRequestHash` inclui `actionConfig`; `AutomationExecution.operation` é união tipada; `admin-boards.ts` já aceita `actionConfig` nas rotas; frontend `automation-panel.tsx` não possui campo de coluna de origem e `BoardAutomation`/`AutomationTestResult` precisam do campo.

**Contradição/ambiguidade:** a frase da §5.2 sobre chamar ou não `previewCardMove` em `skipped` e a alternativa "ou" da §5.1 impedem execução sem decisão do implementador.

## Arquitetura e padrões

A proposta preserva a fronteira do board automation (Connector não conhece board), usa `actionConfig` já existente sem migração de schema e mantém compatibilidade de automações antigas. A validação de configuração no serviço é compatível com o padrão atual de `validateAutomationMapping`; o uso de `skipped` como sucesso HTTP 200 é adequado para evitar DLQ/retry do WPP Connector. Precisa alinhar a regra de concorrência (F3) e a precedência de validação (F1/F4).

## Testes e riscos

Os testes propostos cobrem os fluxos principais, mas precisam incluir os casos de precedência F1/F4, update de `actionType` F2 e concorrência/decisão F3. O plano já antecipa o impacto do `requestHash` em replays antigos; isso deve ser confirmado no deploy antes de atualizar as automações existentes.

## Correções obrigatórias antes de implementar

1. F1: fixar a ordem de validação (destino antes do skip), remover a ambiguidade da §5.2 e testar `400` vs `200 skipped`.
2. F2: escolher uma única regra para troca de ação com `fromColumnId` e refletir no formulário/testes.
3. F3: decidir entre condição atômica no `moveCard` ou aceitar/documentar o risco residual com teste.
4. F4: definir precedência de `SOURCE_COLUMN_MISMATCH` vs `SOURCE_COLUMN_UNAVAILABLE` e casos de teste.

## Observações não bloqueantes

- Exibir na lista de automações a origem configurada (`Qualificação pendente → Contato feito`) além do label da ação.
- Registrar execução `skipped` com `operation` tipado no histórico e considerar filtro/métrica para quantidade de skipped.

## Próximo estágio

**Re-review obrigatório** após corrigir o plano. Não iniciar implementação antes de fechar F1–F4.
