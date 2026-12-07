# 2026-12-07 — WPP Connector — Webhooks de saída por endpoint

**Status:** plano concluído; pronto para revisão. Nenhum código de aplicação foi alterado por este plano.
**Feature:** webhooks de saída configuráveis por endpoint, com múltiplos destinos, secret Bearer e eventos de envio.
**Repositório alvo:** `project/Atlas-Hub-Wpp-Connector` (caminhos abaixo são relativos a esse repositório).
**Changelog:** `CHANGELOG.md` do WPP Connector.
**Branch sugerida:** `feat/endpoint-outbound-webhooks`.
**Dependência:** [`2026-12-07-wpp-connector-envs-tipadas.md`](./2026-12-07-wpp-connector-envs-tipadas.md).

## 1. Objetivo

Permitir que cada endpoint dispare eventos HTTP para um ou mais destinos quando uma mensagem for enviada ou falhar.

O caso de uso principal é conectar o endpoint de leads a um segundo endpoint do próprio WPP Connector, que recebe o evento, monta uma mensagem amigável e a envia para um JID armazenado em `envs`.

O fluxo de notificação deve reutilizar a fila e o worker existentes:

```text
Endpoint A (leads)
  -> recebe request
  -> enfileira job principal
  -> outboundWorker envia via WhatsApp com typing/presence/waiting
  -> após SENT/FAILED, enfileira webhook
  -> webhookWorker faz POST no Endpoint B
  -> Endpoint B recebe o webhook normalmente
  -> Endpoint B enfileira job de notificação
  -> mesmo outboundWorker envia com typing/presence/waiting
```

O envio do webhook não pode bloquear nem alterar o resultado do envio da mensagem principal.

## 2. Comportamento atual verificado

- Endpoints possuem token Bearer, rate limit, mapping, variantes, conditions e `envs` em `backend/src/shared/endpoints/types.ts`.
- O endpoint público recebe requisições em `backend/src/functions/webhook-ingest.ts`.
- O endpoint B já pode receber webhook de qualquer cliente que use `Authorization: Bearer <token do endpoint>`.
- `backend/src/shared/endpoints/token.ts` valida o token do endpoint.
- O worker de saída está em `backend/src/worker/index.ts` e `backend/src/worker/queue/processor.ts`.
- `processJob` marca `PROCESSING`, `SENDING`, `SENT`, `RETRYING` ou `FAILED`; falhas de envio retornam `RETRY` e são reprocessadas pelo SQS.
- A fila `OutboundQueue` é FIFO, com `OutboundDlq` e `maxReceiveCount: 20`.
- O worker usa `HUMAN_*` para presença, leitura, digitação e cooldown; a notificação deve passar pelo mesmo worker.
- `MessageJob` já possui `endpointId`, `variantId`, `strategy`, `to`, `text`, `providerMessageId` e erros.
- O histórico de endpoint já persiste texto e metadados em `EndpointRequestRecord`/`EndpointRequestView`.
- Não existe webhook de saída, fila de webhook, worker de webhook ou configuração de destinos.
- `toWhatsAppJid` aceita strings com `@`, mas `mapEndpointPayload` normaliza `mapping.to` como telefone; JID de grupo ainda precisa de tratamento específico.

## 3. Requisitos funcionais

- RF1: permitir vários webhooks por endpoint.
- RF2: cada webhook pode ser ativado/desativado.
- RF3: cada webhook tem URL, secret, eventos e opções de conteúdo.
- RF4: o secret é enviado no request como `Authorization: Bearer <secret>`.
- RF5: para um endpoint do WPP Connector, o secret é o token do endpoint de destino.
- RF6: disparar `message.sent` após envio bem-sucedido.
- RF7: disparar `message.failed` em falha terminal.
- RF8: o payload contém dados do endpoint de origem, request, job e mensagem.
- RF9: texto completo e destinatário completo são opcionais; por padrão, usar preview e destinatário mascarado.
- RF10: o envio do webhook deve ocorrer fora do caminho crítico do worker de WhatsApp.
- RF11: falhas de webhook devem ter retry e DLQ.
- RF12: o endpoint B deve poder usar `envs` tipadas para definir o JID de destino.
- RF13: o endpoint B deve poder deduplicar por `deliveryId`.
- RF14: não deve existir loop de webhook entre endpoints.
- RF15: o secret nunca deve ser retornado nas APIs de listagem/edição.
- RF16: URLs devem ser HTTPS, exceto localhost em ambiente local.
- RF17: a UI deve permitir adicionar, editar, ativar, desativar e remover webhooks.
- RF18: a UI deve permitir testar um webhook com um payload de exemplo, sem enviar WhatsApp.

## 4. Requisitos não funcionais

- O envio da mensagem WhatsApp não pode aguardar o webhook.
- O envio do webhook é best-effort no MVP: falhas de entrega vão para retry/DLQ e geram alarme; a mensagem WhatsApp principal nunca é afetada.
- O worker de webhook deve ter timeout curto e não bloquear a fila de WhatsApp.
- O payload deve ter limite de tamanho compatível com SQS.
- O secret não deve aparecer em logs.
- Erros HTTP devem ser classificados entre permanentes e retentáveis.
- O sistema deve evitar SSRF: bloquear loopback, link-local e metadata em produção.
- O sistema deve evitar loops de webhook.
- O histórico de envio não faz parte desta primeira entrega; CloudWatch e DLQ são a observabilidade mínima.
- A configuração deve ser lida no momento do processamento, não congelada no frontend.

## 5. Decisões de projeto

| Tema | Decisão |
|---|---|
| Webhooks por endpoint | Até 5 |
| Eventos | `message.sent` e `message.failed` |
| Autenticação | `Authorization: Bearer <secret>` |
| Secret no endpoint B | Token do endpoint de destino |
| Disparo | Após `markSent`/`markFailed`, via fila |
| Fila | SQS FIFO `WebhookQueue` + DLQ |
| Worker | Lambda `webhookWorker` |
| Payload | Evento versionado, com texto/destinatário opcionais |
| Destinatário padrão | Mascarado |
| Texto padrão | `textPreview`; texto completo apenas com `includeText` |
| Retry | 10 tentativas no SQS, depois DLQ |
| Loop | Job com `origin: "webhook"` não dispara webhooks |
| Secret em repouso | MVP no item do endpoint, mascarado na API; evolução para KMS/SSM |
| Histórico de entregas | Fora do MVP; observar via CloudWatch/DLQ |
| Perda de evento | Best-effort: falha de enfileiramento gera log/alarme; sem outbox no MVP |
| FIFO | `MessageGroupId = endpointId#webhookId`; `MessageDeduplicationId = deliveryId` |
| Secret no MVP | DynamoDB no endpoint, mascarado na API; risco aceito e IAM restrita |

## 6. Arquitetura

```text
Endpoint A
  -> webhook-ingest
  -> OutboundQueue
  -> outboundWorker
       -> processJob
       -> markSent/markFailed
       -> webhookDispatch.enqueue
            -> WebhookQueue (FIFO)
                 -> webhookWorker
                      -> POST https://.../hooks/endpoint-b
                           Authorization: Bearer <secret>
                           X-WPP-Event: message.sent
                           X-WPP-Delivery: <deliveryId>
                           X-WPP-Webhook-Event: message.sent
                      -> endpoint B webhook-ingest
                      -> OutboundQueue
                      -> outboundWorker
                      -> WhatsApp JID de env.NOTIFICATION_JID
```

### 6.1 Por que uma fila separada

- O worker de WhatsApp não deve fazer HTTP externo no caminho crítico.
- Retry e DLQ de webhook ficam isolados do retry de envio.
- Um webhook lento não atrasa o próximo envio de WhatsApp.
- O worker de webhook pode ser escalado e observado separadamente.

### 6.2 Origem dos dados

- O evento é montado pelo `outboundWorker` imediatamente após a transição `SENT`/`FAILED`.
- O payload é colocado na mensagem da `WebhookQueue` para preservar o estado no momento do envio.
- O `webhookWorker` carrega apenas a configuração atual do endpoint/webhook para URL, secret, `enabled` e headers.
- Se o webhook foi desativado depois do enfileiramento, o worker não envia.
- Se o webhook foi removido, o worker descarta a entrega e registra warn.

## 7. Modelo de dados

### 7.1 Configuração no endpoint

```ts
export type EndpointWebhookEvent = 'message.sent' | 'message.failed';

export interface EndpointWebhook {
  readonly webhookId: string;
  readonly url: string;
  readonly secret: string;
  readonly enabled: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
}
```

`EndpointRecord.webhooks?: readonly EndpointWebhook[] | undefined`.

Regras:

- `webhookId`: UUID/ULID, único dentro do endpoint;
- `url`: HTTPS;
- `secret`: mínimo de 16 caracteres;
- `events`: 1 ou 2 eventos;
- máximo de 5 webhooks por endpoint;
- `secret` nunca retornado pela API.

### 7.2 API pública do endpoint

`publicEndpoint` em `backend/src/functions/admin-endpoints.ts` deve:

- remover `secret` de cada webhook;
- retornar `hasSecret: true` quando existir;
- manter `webhookId`, `url`, `enabled`, `events`, `includeText` e `includeRecipient`.

Exemplo de resposta:

```ts
export interface EndpointWebhookView {
  readonly webhookId: string;
  readonly url: string;
  readonly enabled: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
  readonly hasSecret: boolean;
}

export interface PublicEndpoint extends Omit<EndpointRecord, 'authTokenHash' | 'webhooks'> {
  readonly webhooks?: readonly EndpointWebhookView[] | undefined;
}
```

### 7.3 Atualização do secret

No `PUT`, se `secret` não for enviado, o secret existente é preservado. Se for enviado, substitui o anterior. O admin nunca recebe o valor atual.

### 7.4 Evento de webhook

```ts
export interface EndpointWebhookPayload {
  readonly event: EndpointWebhookEvent;
  readonly deliveryId: string;
  readonly version: 1;
  readonly occurredAt: string;
  readonly source: {
    readonly endpointId: string;
    readonly slug: string;
    readonly name: string;
  };
  readonly request: {
    readonly requestId: string;
    readonly receivedAt: string;
    readonly payloadBytes: number;
  };
  readonly message: {
    readonly messageId: string;
    readonly providerMessageId?: string;
    readonly status: string;
    readonly to?: string;
    readonly text?: string;
    readonly textPreview: string;
    readonly variantId?: string;
    readonly strategy?: string;
    readonly attempts: number;
    readonly sentAt?: string;
    readonly error?: {
      readonly code?: string;
      readonly message?: string;
    };
  };
}
```

- `deliveryId`: determinístico por `messageId + event + webhookId`; deve ser estável entre retries e é o identificador de idempotência do endpoint B.
- `to`: completo apenas com `includeRecipient: true`; caso contrário, mascarado.
- `text`: completo apenas com `includeText: true`; caso contrário, apenas `textPreview`.
- `providerMessageId` e `sentAt` existem em `message.sent`.
- `error` existe em `message.failed`.

### 7.5 Mensagem da fila de webhook

```ts
export interface WebhookQueueMessage {
  readonly deliveryId: string;
  readonly endpointId: string;
  readonly webhookId: string;
  readonly event: EndpointWebhookEvent;
  readonly payload: EndpointWebhookPayload;
}
```

A mensagem não contém o secret.

## 8. API de webhooks

Endpoints administrativos existentes passam a aceitar `webhooks` no create/update:

```http
POST /admin/endpoints
PUT /admin/endpoints/{slug}
GET /admin/endpoints
GET /admin/endpoints/{slug}
```

Validação:

- `url` HTTPS; `localhost` permitido apenas em `dev`/`LOCAL_MODE`;
- bloquear IP privado, loopback, link-local e metadata em produção;
- `secret` mínimo 16 caracteres;
- `events` não vazio e sem duplicatas;
- `webhookId` único;
- máximo 5 webhooks;
- URL não pode ser duplicada no mesmo endpoint.

Teste de webhook:

```http
POST /admin/endpoints/{slug}/webhooks/{webhookId}/test
```

Comportamento:

- carrega a configuração;
- monta um payload de exemplo com `message.sent` e dados fictícios;
- enfileira ou envia diretamente com timeout curto;
- retorna status HTTP do destino;
- não cria request, job ou mensagem de WhatsApp;
- registra auditoria da ação `AUDIT_ACTION_ENDPOINT_WEBHOOK_TEST`;
- timeout de 10 segundos;
- resposta `200` com `{ ok: true, httpStatus: number }` em sucesso;
- resposta `502` com `{ ok: false, error: string }` em falha de rede;
- resposta `400` com erro de validação de URL/secret.

Essa rota deve ser adicionada ao roteamento de `backend/src/functions/admin-endpoints.ts` e coberta por teste de handler.

## 9. Fluxo de disparo

### 9.1 Sucesso

Em `processJob`, depois de `markSent`:

1. criar evento `message.sent`;
2. chamar `webhookDispatch.enqueue(job, event, providerMessageId, sentAt)`;
3. se o enfileiramento falhar, registrar erro/alarme e continuar; o envio de WhatsApp não é afetado. O webhook é best-effort no MVP e essa perda residual é aceita explicitamente.

### 9.2 Falha terminal

É necessário definir uma falha terminal de envio. O worker atual retorna `RETRY` e deixa o job em `RETRYING`; o SQS vai para DLQ após 20 recebimentos.

Decisão recomendada:

- adicionar `OUTBOUND_MAX_ATTEMPTS` (ex.: 20);
- quando `job.attempts >= OUTBOUND_MAX_ATTEMPTS`, marcar `FAILED` com código `OUTBOUND_MAX_ATTEMPTS_EXCEEDED`;
- emitir `message.failed`;
- retornar `OUTCOME_FAILED` e deletar a mensagem SQS.

Alternativa:

- consumir a `OutboundDlq` em um `outboundDlqWorker`, marcar o job como `FAILED` e emitir o evento.

O plano adota a primeira opção por exigir menos infraestrutura. A segunda fica registrada como alternativa se o comportamento de DLQ for necessário.

### 9.3 Jobs sem endpoint

Jobs criados por `POST /messages` não possuem `endpointId`; não disparam webhooks.

### 9.4 Jobs de webhook

Jobs criados pelo endpoint B a partir de um webhook também não devem disparar webhooks.

Adicionar ao job:

```ts
readonly origin?: 'endpoint' | 'webhook' | undefined;
```

O `webhook-ingest` define `origin: 'webhook'` quando receber o header interno `X-WPP-Webhook-Event`. O `processJob` só dispara webhooks se `origin !== 'webhook'`.

## 10. Headers do webhook

```http
Content-Type: application/json
Authorization: Bearer <secret>
X-WPP-Event: message.sent
X-WPP-Delivery: <deliveryId>
X-WPP-Webhook-Id: <webhookId>
X-WPP-Timestamp: <iso>
X-WPP-Webhook-Event: message.sent
```

Observações:

- O `Authorization` autentica no endpoint B usando o token do endpoint.
- `X-WPP-Delivery` é usado para idempotência.
- `X-WPP-Webhook-Event` é usado apenas para marcar `origin: 'webhook'` no endpoint B e evitar loop.
- HMAC não faz parte do MVP; pode ser adicionado depois com `X-WPP-Signature`.

## 11. HTTP e retry

Classificação:

| Resposta | Resultado |
|---|---|
| 2xx | Sucesso |
| 409 | Retry; no WPP Connector significa `WHATSAPP_UNPAIRED`. Duplicatas reais retornam 2xx |
| 400–499, exceto 408, 425, 429 | Falha permanente |
| 408, 425, 429 | Retry |
| 5xx | Retry |
| Timeout, DNS, erro de rede | Retry |

- Timeout de 10 segundos.
- Não seguir redirects.
- `maxReceiveCount: 10`.
- DLQ `WebhookDlq`.
- `deliveryId` estável entre retries.
- Logar status HTTP e `deliveryId`, nunca o secret nem o corpo completo.

## 12. Idempotência no endpoint B

Configuração recomendada do endpoint B:

```json
{
  "to": "env.NOTIFICATION_JID",
  "text": "🔔 {{body.event}}\n\nLead: {{body.message.to}}\nStatus: {{body.message.status}}\nVariante: {{body.message.variantId}}\nMensagem: {{body.message.textPreview}}\nData: {{body.message.sentAt}}",
  "includeRecipient": true,
  "idempotencyKey": "body.deliveryId"
}
```

`envs` do endpoint B:

```json
{
  "NOTIFICATION_JID": "120363012345678901@g.us"
}
```

Pré-requisito: `mapping.to` deve aceitar JID (`@g.us`/`@s.whatsapp.net`) sem passar pelo `normalizePhone`. Essa alteração deve ser feita em `backend/src/shared/endpoints/mapping.ts` e coberta por testes.

## 13. UI no admin

Arquivo: `frontend/src/pages/EndpointsPage.tsx`.

### Webhooks

- Lista de webhooks do endpoint.
- Botão “Adicionar webhook”.
- Campos:
  - URL;
  - Secret;
  - Eventos (`SENT`, `FAILED`);
  - Incluir texto completo;
  - Incluir destinatário completo;
  - Ativo.
- Ações:
  - Salvar;
  - Remover;
  - Testar;
  - Ativar/desativar.
- O secret é write-only:
  - campo vazio ao editar;
  - placeholder “Substituir secret”;
  - nunca exibir valor atual.
- Aviso: “Para outro endpoint do WPP Connector, use o token do endpoint de destino.”

### ENVs

O endpoint B usa a seção de ENVs tipadas do plano de ENVs para guardar `NOTIFICATION_JID`.

## 14. Arquivos e símbolos previstos

Backend:

- `backend/src/shared/endpoints/types.ts`: `EndpointWebhook`, `EndpointWebhookEvent`, `webhooks`, `origin` no job.
- `backend/src/shared/endpoints/validation.ts`: schema de webhooks e validação de URL/secret.
- `backend/src/shared/endpoints/mapping.ts`: resolução de destinatário JID.
- `backend/src/shared/endpoints/service.ts`: defaults e persistência de webhooks.
- `backend/src/shared/audit/types.ts`/`backend/src/shared/core/constants.ts`: ação `AUDIT_ACTION_ENDPOINT_WEBHOOK_TEST`.
- `backend/src/functions/admin-endpoints.ts`: CRUD, mascaramento de secret, endpoint de teste.
- `backend/src/functions/webhook-ingest.ts`: `origin` a partir de `X-WPP-Webhook-Event`; envio para job.
- `backend/src/shared/webhooks/types.ts` (novo): tipos do payload e fila.
- `backend/src/shared/webhooks/payload.ts` (novo): montagem do payload.
- `backend/src/shared/webhooks/service.ts` (novo): enfileiramento e teste.
- `backend/src/shared/webhooks/worker.ts` (novo): envio HTTP, classificação e headers.
- `backend/src/functions/webhook-worker.ts` (novo): handler SQS.
- `backend/src/shared/endpoints/types.ts`: `EndpointWebhookView`/`PublicEndpoint` sem secret.
- `backend/src/worker/queue/processor.ts`: hook após `markSent`/`markFailed` e falha terminal.
- `backend/src/worker/index.ts`: injetar serviço de webhook.
- `backend/src/shared/core/constants.ts`: eventos, limites, headers, timeout.
- `backend/src/shared/core/env.ts`: `WEBHOOK_QUEUE_URL`.
- `backend/local/create-infra.ts`: criar `WebhookQueue`/`WebhookDlq`.
- `backend/.env.local.example`: `WEBHOOK_QUEUE_URL`.
- `backend/src/shared/messages/types.ts`: `origin`.
- `backend/src/shared/messages/schemas.ts`: `origin` opcional no `messageJobSchema`.
- `backend/src/shared/messages/create-message.ts`: persistir `origin`.
- `backend/src/shared/messages/dynamo-job-repository.ts`: persistir `origin`.
- `backend/src/shared/messages/memory-job-repository.ts`: persistir `origin`.
- `backend/serverless.yml`: `WebhookQueue`, `WebhookDlq`, `webhookWorker`, IAM, env, alarmes.
- Testes correspondentes.

Frontend:

- `frontend/src/lib/api/types.ts`: `EndpointWebhook`, `hasSecret`, `webhooks`.
- `frontend/src/pages/EndpointsPage.tsx`: editor de webhooks.
- `frontend/DESIGN.md`: documentar o padrão de webhooks/secrets.
- Testes de build e validação manual.

Documentação:

- Este plano.
- `CHANGELOG.md`.
- `README.md` do WPP Connector, se necessário.

## 15. Infraestrutura

Adicionar ao `backend/serverless.yml`:

- `WebhookQueue` FIFO.
- `WebhookDlq` FIFO.
- `webhookWorker` Lambda com evento SQS.
- variável `WEBHOOK_QUEUE_URL` no `outboundWorker` e `webhookWorker`.
- permissão `sqs:SendMessage` para a role do `outboundWorker`.
- permissão `sqs:ReceiveMessage`, `DeleteMessage`, `ChangeMessageVisibility`, `GetQueueAttributes` para `webhookWorker`.
- permissão `dynamodb:GetItem` na `EndpointsTable` para `webhookWorker`.
- alarme de DLQ e erros do worker.
- timeout do worker de webhook: 30s.
- `maxReceiveCount: 10`.

Ordem de deploy:

1. Backend/infra com fila e worker.
2. Frontend.
3. Configuração do endpoint B.
4. Teste ponta a ponta.

## 16. Tarefas de implementação

1. **Suporte a destinatário JID**
   - `mapping.ts`: se `to` contém `@`, validar `@g.us` ou `@s.whatsapp.net` e não passar por `normalizePhone`.
   - Testes para telefone, JID individual e JID de grupo.
   - Critério: `mapping.to = env.NOTIFICATION_JID` funciona para `@g.us`.

2. **Modelo, validação e contrato público de webhooks**
   - Tipos, schema, limites, URL HTTPS, secret e eventos.
   - Definir `EndpointWebhookView`/`PublicEndpoint`.
   - `publicEndpoint` mascara secret e retorna `hasSecret`.
   - Create/update com preservação de secret.
   - Testes de validação e mascaramento.
   - Critério: API nunca retorna secret; update sem secret preserva o anterior.

3. **Payload e fila**
   - Tipos do payload, `deliveryId` determinístico e mensagem da fila.
   - Builder com `includeText`/`includeRecipient`.
   - Testes de conteúdo e flags.
   - Critério: payload contém os campos esperados e não contém secret.

4. **Infraestrutura e ambiente local**
   - `WebhookQueue`, `WebhookDlq`, `webhookWorker`, envs, IAM e alarmes.
   - Criar filas no `local/create-infra.ts` e `WEBHOOK_QUEUE_URL` no `.env.local.example`.
   - Definir `MessageGroupId`/`MessageDeduplicationId`.
   - Critério: `serverless package` passa; fila/worker sobem em dev e local.

5. **Hook no worker e persistência de origem**
   - `outboundWorker` enfileira webhook após `SENT`/`FAILED`.
   - Adicionar `origin` em `messageJobSchema`, `CreateQueuedJobInput`, `enqueueMessage` e repositórios.
   - Falha terminal por `OUTBOUND_MAX_ATTEMPTS`.
   - Critério: job sem endpointId não enfileira; job com endpoint e webhook ativo enfileira; job `origin=webhook` não enfileira; `origin` sobrevive ao DynamoDB.

6. **Worker de webhook**
   - Recebe SQS, carrega endpoint/webhook, envia HTTP com Bearer, classifica resposta, retry/DLQ.
   - Critério: 2xx sucesso; 5xx/429/timeout retry; 4xx permanente; headers corretos.

7. **Admin**
   - Editor de webhooks com secret write-only, eventos e flags.
   - Botão de teste.
   - Critério: criar/editar/remover sem expor secret; testar retorna status.

8. **Endpoint B de notificação**
   - Configurar `envs.NOTIFICATION_JID`, mapping e idempotência.
   - Validar envio real em dev.
   - Critério: lead no endpoint A gera uma mensagem de notificação no JID do endpoint B, com texto e variante.

9. **Documentação e gates**
   - CHANGELOG, README/DESIGN e este plano.
   - `format`, `lint`, `build`, `test`, `test:integration`, `package:dev`/`prod`.
   - Critério: todos os gates passam.

## 17. Testes

Backend:

- Validação de webhooks: URL inválida, secret curto, eventos vazios, webhook duplicado, limite de 5.
- `publicEndpoint` remove secret e mantém `hasSecret`.
- Update sem secret preserva; update com secret substitui.
- Payload `sent` inclui providerMessageId/sentAt; `failed` inclui erro.
- `includeText`/`includeRecipient` funcionam.
- `deliveryId` é estável para retries.
- Dispatcher enfileira uma mensagem por webhook compatível.
- Webhook desativado não enfileira.
- Job sem endpointId não enfileira.
- Job `origin=webhook` não enfileira.
- Worker HTTP: 2xx sucesso; 409 (`WHATSAPP_UNPAIRED`) retry; 4xx permanente; 5xx/429/timeout retry.
- `MessageGroupId`/`MessageDeduplicationId` presentes no publish.
- `origin` persiste no schema e no DynamoDB.
- Contrato público de webhook não expõe secret e retorna `hasSecret`.
- Header `Authorization: Bearer` e headers X-WPP.
- Falha terminal marca `FAILED` e dispara `message.failed`.
- Mapping aceita JID de grupo e individual.

Frontend:

- Build/lint.
- Criar/editar/remover webhook.
- Secret não reaparece.
- Testar webhook.
- Endpoint B com `env.NOTIFICATION_JID`.

Integração local:

- Subir DynamoDB/ElasticMQ.
- Criar endpoint A e B.
- Configurar webhook A → B com token de B.
- Simular request no A.
- Confirmar job de notificação no B e envio no worker.
- Confirmar idempotência: retry do webhook não duplica mensagem.
- Confirmar que B não dispara novo webhook.

Comandos:

```bash
cd backend
npm run format:check
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev

cd ../frontend
npm run lint
npm run build
npm test
```

## 18. Riscos

| Risco | Severidade | Mitigação |
|---|---|---|
| Secret em texto puro no DynamoDB | Alta | Mascarar na API, não logar, evoluir para KMS/SSM |
| SSRF via URL configurada | Alta | HTTPS, bloquear IPs privados/metadata, allowlist de host se possível |
| Loop de webhook | Alta | `origin=webhook` e não disparar para jobs de webhook |
| Perda de evento se o enfileiramento do webhook falhar | Média | Best-effort aprovado para o MVP; log/alarme e outbox em fase futura |
| PII no payload | Média | Destinatário mascarado e texto preview por padrão |
| Webhook lento/instável | Média | Fila separada, timeout, retry e DLQ |
| Duplicidade de notificação | Média | `deliveryId` estável + idempotência no endpoint B |
| Falha terminal não notificada | Média | `OUTBOUND_MAX_ATTEMPTS` ou DLQ worker |
| Segredo do endpoint B exposto no admin | Alta | Write-only, mascaramento e auditoria |
| Configuração de webhook quebrar endpoint | Média | Validação no create/update e testes de regressão |

## 19. Fora do escopo

- HMAC SHA-256 no webhook.
- Histórico de entregas de webhook no admin.
- Webhook de `request.accepted`.
- Webhooks de múltiplos tipos além de WhatsApp message.
- Criptografia KMS/SSM do secret no MVP.
- Reordenação/prioridade de webhooks.
- Retry manual pelo admin.

## 20. Critérios de aceite

- [ ] Endpoint aceita múltiplos webhooks.
- [ ] Webhook pode ser ativado/desativado.
- [ ] Secret é enviado como Bearer e nunca retornado pela API.
- [ ] `message.sent` e `message.failed` são disparados nos momentos corretos.
- [ ] Falha de webhook não altera o resultado do envio WhatsApp.
- [ ] Webhook tem retry e DLQ.
- [ ] Endpoint B recebe o evento, usa `env.NOTIFICATION_JID` e envia via o mesmo worker.
- [ ] Notificação passa por typing/presence/waiting/cooldown.
- [ ] Retry do webhook não duplica mensagem no endpoint B.
- [ ] Endpoint B não dispara webhook de volta.
- [ ] JID de grupo funciona como destinatário.
- [ ] Gates passam.
- [ ] CHANGELOG e documentação atualizados.

## 21. Rollout e rollback

- Deploy único do backend/infra com fila e worker.
- Webhooks ficam desativados por padrão.
- Ativar apenas no endpoint A após configurar o endpoint B.
- Rollback: desativar webhooks no admin; a fila e o worker podem permanecer sem tráfego.
- O secret permanece no item do endpoint; rollback não altera dados.
- Se houver incidente, remover a configuração de webhook do endpoint A.

## 22. Matriz de rastreabilidade

| Requisito | Implementação | Teste |
|---|---|---|
| RF1/RF2/RF3 | tipos + admin + service | create/update/list |
| RF4/RF5 | worker HTTP + headers | teste de headers |
| RF6/RF7 | hook no worker | processJob sent/failed |
| RF8/RF9 | payload builder | testes de payload |
| RF10 | fila separada | teste de enqueue |
| RF11 | SQS + DLQ + classificação | testes de retry |
| RF12 | ENV tipada + JID | teste de mapping |
| RF13 | deliveryId + idempotency | teste de retry |
| RF14 | origin webhook | teste de loop |
| RF15 | publicEndpoint | teste de secret |
| RF16 | validação URL | testes de URL |
| RF17 | admin | build/test manual |
| RF18 | endpoint de teste | teste de handler |

## 23. Readiness

**Status:** READY FOR REVIEW.

Decisões fechadas para o MVP:

1. Secret no DynamoDB do endpoint, mascarado na API; KMS/SSM fica para evolução.
2. Falha terminal via `OUTBOUND_MAX_ATTEMPTS` no worker; consumidor de DLQ fica como alternativa.
3. Eventos iniciais: `message.sent` e `message.failed`.
4. HMAC fica para fase futura; o MVP usa Bearer secret.
5. Webhook é best-effort; a mensagem WhatsApp principal não é afetada por falha de webhook.
