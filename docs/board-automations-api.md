# API de Automação de Boards

## Autenticação

Cada automação possui um token próprio no formato `autm_...`, exibido apenas na criação e na rotação. O token é vinculado ao `automationId` da rota.

```http
POST /automations/{automationId}
Authorization: Bearer autm_...
Content-Type: application/json
Idempotency-Key: chave-unica
```

O endpoint aceita somente `POST` em `/automations/{automationId}` para o token correspondente. Tokens `atl_` e Cognito são negados nessa rota.

## Ações

| Ação | Campos aceitos no mapeamento |
|---|---|
| `card.create` | `columnId`, `title`, `description`, `templateId`, `fieldValues.<fieldId>`, `labelIds`, `assigneeEmails` |
| `card.update` | `cardId`, `title`, `description`, `templateId`, `fieldValues.<fieldId>`, `labelIds`, `assigneeEmails`, `pinned` |
| `card.move` | `cardId`, `columnId`, `position` |
| `card.archive` | `cardId` |
| `card.upsert` | `cardId`, `columnId`, `title`, `description`, `templateId`, `fieldValues.<fieldId>`, `labelIds`, `assigneeEmails` |

O `card.upsert` usa `cardId` opcional: se o card existir, atualiza; se não existir ou não for informado, cria. `columnId` e `title` são obrigatórios no mapeamento para permitir a criação.

## Mapeamento do payload

Cada regra de mapeamento tem `target` e `source`:

- `source: "body"` — lê `body.<path>` do JSON da requisição; `required` e `defaultValue` são opcionais;
- `source: "fixed"` — usa `value` definido na automação;
- `source: "now"` — usa o timestamp ISO do processamento.

Caminhos usam notação por ponto, por exemplo `lead.name` ou `body.lead.name`. Campos extras no payload são ignorados.

## Idempotência

A `Idempotency-Key` é obrigatória em todas as ações de escrita. Ela pode ser configurada na automação para vir do header `Idempotency-Key` (padrão) ou de um campo do body (`idempotencyConfig.bodyPath`).

A chave é normalizada e identificada por `SHA-256`. O hash do payload/configuração é comparado separadamente.

Comportamento:

- mesma chave + mesmo payload: execução concluída retorna a resposta armazenada sem consumir rate limit;
- mesma chave + payload diferente: `409 IDEMPOTENCY_KEY_REUSED`, sem executar;
- mesma chave com execução em andamento: `409 IDEMPOTENCY_IN_PROGRESS` com `Retry-After`;
- lease expirado: a execução pode ser retomada de forma segura usando o `operationCardId` persistido para ações de criação/upsert;
- falha após a reserva fica registrada na chave e é devolvida em retries;
- erro de validação antes da reserva não consome a chave;
- TTL de execuções e idempotência: 30 dias.

## Rate limit

Padrão de 60 requisições por minuto por automação, configurável entre 1 e 300. Ao exceder: `429 RATE_LIMITED` com `Retry-After`.

## Resposta de sucesso

HTTP `200 OK`.

```json
{
  "executionId": "uuid",
  "status": "success",
  "action": "card.move",
  "operation": "moved",
  "cardId": "uuid",
  "result": {
    "columnId": "uuid",
    "position": 0
  }
}
```

## Resposta de erro

```json
{
  "error": "VALIDATION_ERROR",
  "message": "Payload inválido",
  "fields": [
    { "field": "title", "message": "Campo obrigatório ausente" }
  ],
  "requestId": "request-id"
}
```

## Códigos de erro

| HTTP | Código | Quando |
|---|---|---|
| 400 | `VALIDATION_ERROR` | payload/mapeamento inválido, `Idempotency-Key` ausente, coluna inválida (`field: columnId`), campo de template inválido |
| 401 | `UNAUTHORIZED` | handler chamado sem contexto de autenticação de automação |
| 403 | API Gateway deny | token ausente, inválido, expirado ou fora do escopo da automação (custom authorizer nega antes do handler) |
| 403 | `AUTOMATION_DISABLED` | automação desativada |
| 403 | `BOARD_ARCHIVED` | board inexistente ou arquivado |
| 404 | `AUTOMATION_NOT_FOUND` | automação inexistente |
| 404 | `CARD_NOT_FOUND` | card inexistente/arquivado/removido para ação que exige card |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | mesma chave em execução |
| 409 | `IDEMPOTENCY_KEY_REUSED` | mesma chave com payload diferente |
| 409 | `CONFLICT` | conflito de estado do board |
| 429 | `RATE_LIMITED` | limite de requisições excedido |
| 500 | `INTERNAL_ERROR` | erro inesperado |
| 503 | `AUTOMATIONS_DISABLED` | kill switch global `BOARD_AUTOMATION_EXECUTION_ENABLED=false` |

Coluna inexistente/arquivada em `card.create`, `card.move` e `card.upsert` retorna `400 VALIDATION_ERROR` com `fields` apontando `columnId` (não `404 COLUMN_NOT_FOUND`).
