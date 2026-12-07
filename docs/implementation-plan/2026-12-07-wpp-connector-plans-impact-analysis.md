# 2026-12-07 — Análise de impacto — ENVs tipadas e webhooks de saída

**Planos analisados:**
- [`2026-12-07-wpp-connector-envs-tipadas.md`](./2026-12-07-wpp-connector-envs-tipadas.md)
- [`2026-12-07-wpp-connector-webhooks-saida.md`](./2026-12-07-wpp-connector-webhooks-saida.md)

**Revisão:** [`2026-12-07-wpp-connector-plans-rereview.md`](./2026-12-07-wpp-connector-plans-rereview.md) — APPROVED WITH CONDITIONS.
**Repositório alvo:** `project/Atlas-Hub-Wpp-Connector`
**Revisão de código:** `0dd6d76`
**Gate:** CLEARED WITH CONDITIONS.

## 1. Resumo executivo

As mudanças são majoritariamente aditivas:

- ENVs passam de string para valores JSON tipados, mantendo compatibilidade com strings existentes.
- Endpoints passam a aceitar webhooks de saída opcionais.
- O worker de WhatsApp ganha um hook pós-envio que enfileira webhooks.
- Uma fila e um worker separados processam os webhooks.
- O endpoint B usa a infraestrutura existente de endpoints, ENVs, fila e worker para enviar a notificação.

O impacto mais sensível está em:

1. validação de paths (`env` precisa entrar no `ENDPOINT_PATH_PATTERN`);
2. resolução de destinatário JID vs telefone;
3. propagação de `origin` para evitar loop;
4. armazenamento do secret;
5. comportamento de retry/DLQ e falha terminal;
6. compatibilidade de jobs antigos sem `origin`;
7. infraestrutura local da nova fila.

## 2. Grafo de impacto

```text
EndpointService / EndpointRecord
  ├── validation.ts (envs, webhooks)
  ├── path.ts / constants.ts (env)
  ├── mapping.ts (JID)
  ├── admin-endpoints.ts (CRUD, public view, teste)
  ├── webhook-ingest.ts (origem webhook, request/job)
  └── frontend EndpointsPage / api types

MessageJob / JobRepository
  ├── create-message.ts
  ├── schemas.ts
  ├── dynamo-job-repository.ts
  ├── memory-job-repository.ts
  └── worker/queue/processor.ts
        ├── markSent
        ├── markFailed / max attempts
        └── webhook dispatch

Webhook dispatch
  ├── shared/webhooks/payload.ts
  ├── shared/webhooks/service.ts
  ├── WebhookQueue
  └── webhookWorker
        ├── EndpointsTable (config/secret)
        └── HTTPS endpoint B

Endpoint B
  ├── envs tipadas (NOTIFICATION_JID)
  ├── mapping.to = env.NOTIFICATION_JID
  ├── webhook-ingest
  └── OutboundQueue → outboundWorker → WhatsApp
```

## 3. Impactos por área

### 3.1 Endpoints e validação

- `EndpointRecord` ganha `envs` tipadas e `webhooks`.
- `endpointCreateSchema`/`endpointUpdateSchema` mudam; requests existentes com `envs` string continuam válidos.
- `ENDPOINT_PATH_PATTERN` precisa aceitar `env`, senão `mapping.to`, `requiredPaths` e condições quebram.
- `publicEndpoint` deixa de ser um simples `Omit<EndpointRecord, 'authTokenHash'>`; precisa de `PublicEndpoint`/`EndpointWebhookView`.

### 3.2 Mapping e worker

- `mapping.ts` passa a resolver destinatário JID quando o valor contém `@`.
- Jobs de endpoint B usam JID de grupo/individual; `toWhatsAppJid` já aceita `@`, mas `normalizePhone` não.
- `worker/queue/processor.ts` ganha dependência de webhook dispatch; testes existentes do processor precisam ser atualizados.
- `origin` precisa ser persistido em `MessageJob`, schema, create-message e repositórios; jobs antigos sem `origin` devem ser tratados como normais.
- A política de falha terminal pode alterar o comportamento de retry atual: hoje o job fica `RETRYING` e vai para DLQ; o plano propõe `FAILED` após `OUTBOUND_MAX_ATTEMPTS`.

### 3.3 Webhook de saída

- Nova fila FIFO, DLQ e worker.
- O `outboundWorker` passa a publicar na fila de webhook; a role precisa de `sqs:SendMessage`.
- O `webhookWorker` precisa de `dynamodb:GetItem` na tabela de endpoints e permissões SQS.
- O payload inclui texto/destinatário opcionais; aumento de tamanho na fila, mas dentro do limite SQS.
- O secret é lido no worker; nunca deve ser enviado ao frontend nem logado.

### 3.4 Endpoint B e notificação

- Endpoint B usa `env.NOTIFICATION_JID`; exige ENVs tipadas e JID no mapping.
- `idempotencyKey: body.deliveryId` deduplica retries.
- `X-WPP-Webhook-Event` marca `origin=webhook` para evitar novo webhook.
- A notificação entra na `OutboundQueue` e passa por presence/typing/waiting/cooldown.

### 3.5 Frontend

- `EndpointRecord.envs` passa de string para união tipada.
- `EndpointsPage` ganha seletor de tipo e editor JSON.
- Adiciona seção de webhooks com secret write-only.
- Testes atuais de build/testes devem continuar passando.

### 3.6 Infraestrutura e ambiente

- `serverless.yml`: nova fila, DLQ, worker, envs, IAM, alarmes.
- `local/create-infra.ts`: criar filas locais.
- `.env.local.example`: `WEBHOOK_QUEUE_URL`.
- CI: backend/frontend gates já existentes; novos testes entram no `npm test`.

## 4. Compatibilidade e migração

- **DynamoDB:** sem migração. `envs` continua opcional; `webhooks` é novo e ausente em endpoints antigos; `origin` é opcional em jobs.
- **Jobs antigos:** sem `origin` = comportamento normal; sem webhook config no endpoint = nenhum disparo.
- **Frontend antigo:** pode não editar JSON, mas continua funcionando com ENVs string.
- **Backend antigo:** se rollback ocorrer após criação de webhooks, o campo é ignorado; endpoints continuam funcionando.
- **Deploy:** backend/infra primeiro, frontend depois. O endpoint B deve ser configurado depois do deploy.

## 5. Contratos afetados

- `EndpointRecord` / `EndpointInput` / `EndpointUpdateInput` (aditivo).
- `EndpointSource.env` (tipo).
- `ENDPOINT_PATH_PATTERN` (comportamento de validação).
- `PublicEndpoint`/`EndpointWebhookView` (novo).
- `MessageJob`/`CreateQueuedJobInput` (`origin`).
- `messageJobSchema` (`origin`).
- Novo payload de webhook e mensagem de fila.
- `webhook-ingest` aceita `X-WPP-Webhook-Event` para origem.
- `mapping.to` aceita JID.
- `processJob` pode emitir webhook.

## 6. Riscos

| Risco | Severidade | Mitigação | Verificação |
|---|---|---|---|
| `env` fora do path pattern | Alta | Atualizar pattern + testes | teste de validação e mapping |
| JID normalizado como telefone | Alta | resolver JID antes de `normalizePhone` | teste individual/grupo |
| Secret em texto puro | Alta | mascarar API, IAM restrita, sem logs; aceitar risco MVP | teste de contrato público + revisão de logs |
| Loop de webhook | Alta | `origin=webhook`, não disparar webhook para esses jobs | teste de processor |
| Webhook perdido em falha de enqueue | Média | best-effort aceito; log/alarme/DLQ | teste de falha de enqueue |
| 409 tratado errado | Alta | retry para `WHATSAPP_UNPAIRED` | teste HTTP |
| Idempotência quebrada | Alta | `deliveryId` no payload e no mapping | teste de retry |
| Fila local ausente | Média | criar no `local/create-infra.ts` | teste de integração local |
| Falha terminal não marca FAILED | Média | `OUTBOUND_MAX_ATTEMPTS` | teste de worker |
| `origin` não persiste | Média | schema e repositórios | teste Dynamo/memória |
| PII no payload | Média | destinatário mascarado/texto preview por padrão | revisão + testes |
| SSRF | Alta | HTTPS + bloqueio de IP privado | teste de validação |

## 7. Testes de regressão obrigatórios

- Endpoint antigo com ENVs string continua válido.
- `mapping.to`, `requiredPaths` e condições com `env.KEY` passam.
- Mapping de telefone continua funcionando.
- Mapping de JID individual e de grupo funciona.
- Endpoint sem webhooks não publica na fila.
- Webhook desativado não publica.
- Job sem `endpointId` não publica.
- Job `origin=webhook` não publica.
- Payload sent/failed tem os campos corretos.
- `includeText`/`includeRecipient` respeitados.
- 409 retry; 2xx sucesso.
- `deliveryId` estável e idempotência no endpoint B.
- Falha de enqueue não altera o resultado do WhatsApp.
- `OUTBOUND_MAX_ATTEMPTS` marca `FAILED` e emite `message.failed`.
- Fila local e worker local funcionam.
- Contrato público não retorna secret.
- Frontend build/lint/test.

## 8. Deploy e rollback

1. Backend/infra com fila e worker.
2. Frontend.
3. Configurar endpoint B.
4. Ativar webhook no endpoint A.

Rollback:

- desativar webhooks no endpoint A;
- a fila/worker podem ficar sem tráfego;
- `origin` e `envs` são campos opcionais;
- dados existentes não são migrados destrutivamente.

## 9. Conclusão

**CLEARED WITH CONDITIONS.**

Condições:

- implementar primeiro ENVs tipadas + `env` no path pattern;
- implementar JID no mapping antes da notificação;
- manter o secret write-only e IAM restrita;
- aceitar best-effort de webhook no MVP;
- validar 409, idempotência, loop e falha terminal em testes;
- incluir fila local e `origin` no schema.
