# Runbook — Automação de boards

## Desativar uma automação

No painel do board, abra **Configurar quadro → Automação** e clique em **Desativar**. O token continua existindo, mas a rota responde `403 AUTOMATION_DISABLED`.

## Revogar/rotacionar token

Na lista de automações, clique em **Token** e confirme. O token anterior deixa de funcionar imediatamente; o novo é exibido uma única vez.

## Kill switch global

Defina `BOARD_AUTOMATION_EXECUTION_ENABLED=false` na função/ambiente e faça deploy. A rota pública responde `503 AUTOMATIONS_DISABLED` sem executar ações.

## Idempotência presa ou falha

Itens `IDEMP#` com status `in_progress` e `leaseExpiresAt` expirado podem ser retomados por uma nova tentativa com a mesma `Idempotency-Key` e o mesmo payload. Para `card.create`/`card.upsert` que criam card, a retomada usa o `operationCardId` persistido para evitar duplicidade. Falhas após a reserva ficam registradas na chave e são devolvidas em retries com a mesma chave; para executar novamente com outro payload, use uma nova `Idempotency-Key`.

## Diagnóstico

- Logs da função `automationExecute` com `automationId`, `executionId`, `actionType`, `status`, `durationMs`, sem token nem payload sensível.
- Execuções disponíveis em **Configurar quadro → Automação → Execuções**.
- Respostas `400 VALIDATION_ERROR` incluem `fields` para localizar o mapeamento/campo inválido.
- `operation: "skipped"` em `card.move` com `result.reason`:
  - `SOURCE_COLUMN_MISMATCH`: o card não está na coluna configurada em `actionConfig.fromColumnId`; o card não foi movido (comportamento esperado, não é erro);
  - `SOURCE_COLUMN_UNAVAILABLE`: a coluna de origem configurada foi arquivada/removida; reconfigure `actionConfig.fromColumnId`.
- Ao alterar `actionConfig.fromColumnId`, confirme que não há execução/outbox pendente e valide com um card na coluna de origem e outro fora dela; replays de chaves antigas podem retornar `409 IDEMPOTENCY_KEY_REUSED`.

## Alarmes e monitoramento

Implementados em `serverless.yml`:

- `AutomationExecuteErrorsAlarm`: erros da Lambda `automationExecute`;
- `AutomationExecuteThrottlesAlarm`: throttles da Lambda `automationExecute`;
- tópico SNS `BoardAutomationAlarmTopic`, com e-mail configurável por `BOARD_AUTOMATION_ALARM_EMAIL`.

Não há alarme automático para taxa de `429`, 5xx, duração p95/p99, execuções `failed` ou idempotência presa. Esses itens devem ser acompanhados por logs, métricas do CloudWatch e pela tela de execuções.

## Deploy e rollback

Ordem recomendada: tabelas/roles → handler administrativo/rotas → authorizer + função pública → UI.

Em emergência:

1. desative automações individuais ou o kill switch global;
2. se necessário, remova/desabilite a rota pública no deploy;
3. os dados de configuração e execuções permanecem preservados nas tabelas novas, com TTL de 30 dias para execuções/idempotência.

Rollback não exige migração destrutiva nesta versão.
