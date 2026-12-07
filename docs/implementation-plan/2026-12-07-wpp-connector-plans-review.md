# 2026-12-07 — Revisão dos planos WPP Connector: ENVs tipadas e webhooks de saída

**Planos revisados:**
- [`2026-12-07-wpp-connector-envs-tipadas.md`](./2026-12-07-wpp-connector-envs-tipadas.md)
- [`2026-12-07-wpp-connector-webhooks-saida.md`](./2026-12-07-wpp-connector-webhooks-saida.md)

**Repositório alvo:** `project/Atlas-Hub-Wpp-Connector`
**Revisão de código observada:** `0dd6d76` (`feat: adiciona variáveis dinâmicas por endpoint`)
**Estado dos planos:** documentos ainda não versionados no working tree do Atlas Hub V2.
**Resultado:** REJECTED.

## Escopo e método

Revisei os dois planos contra o código atual do WPP Connector, incluindo:

- tipos e validação de endpoints;
- resolução de paths e templates;
- `webhook-ingest`;
- worker e processador de fila;
- filas SQS e infraestrutura local;
- `publicEndpoint` e contrato administrativo;
- schema de jobs e persistência;
- scripts e comandos do projeto.

Não alterei os planos nem o código de aplicação.

## Resultado geral

Os planos são detalhados e, em grande parte, executáveis. Porém, há inconsistências que podem causar falha funcional direta no fluxo de notificação e na configuração de ENVs. Os pontos abaixo precisam ser corrigidos antes da implementação.

## Findings

### H1 — O root `env` não é aceito pelo schema de paths

**Severidade:** High
**Bloqueia implementação:** Sim
**Requisitos afetados:** RF5/RF6/RF7 do plano de ENVs; configuração do endpoint B no plano de webhooks.

**Evidência:**

- `backend/src/shared/core/constants.ts:433` define:

```ts
ENDPOINT_PATH_PATTERN = /^(body|headers|query|endpoint|now)(\.[A-Za-z0-9_-]+)*$/
```

- O plano adiciona `ENDPOINT_PATH_ROOT_ENV = 'env'`, mas não inclui `env` no padrão acima.
- `endpointPathSchema` usa esse padrão para `mapping.to`, `mapping.idempotencyKey`, `requiredPaths` e condições.

**Impacto:** configurações como `to: "env.NOTIFICATION_JID"` e `requiredPaths: ["env.X"]` retornam `400` na validação, mesmo com o root `env` existindo em `path.ts`.

**Remediação:**

- incluir `env` no `ENDPOINT_PATH_PATTERN`;
- adicionar testes para `env` em `mapping.to`, `requiredPaths` e condições;
- incluir explicitamente `backend/src/shared/core/constants.ts` na tarefa de paths do plano de ENVs.

### H2 — O exemplo de idempotência usa `body.deliveryId`, mas o payload define `eventId`

**Severidade:** High
**Bloqueia implementação:** Sim
**Requisitos afetados:** RF13 do plano de webhooks; configuração recomendada do endpoint B.

**Evidência:**

- O payload em §7.4 define `eventId`, mas não define `deliveryId`.
- A configuração recomendada em §12 usa `idempotencyKey: "body.deliveryId"`.

**Impacto:** o endpoint B não encontra o caminho de idempotência; a deduplicação falha e retries podem gerar mensagens duplicadas.

**Remediação:**

- escolher um único campo: `eventId` ou `deliveryId`;
- se `deliveryId` for o identificador de transporte, incluí-lo no payload além de `eventId`;
- atualizar exemplo, headers, fila e testes de deduplicação.

### H3 — 409 não pode ser tratado como sucesso idempotente

**Severidade:** High
**Bloqueia implementação:** Sim
**Requisitos afetados:** RF11 e RF14 do plano de webhooks.

**Evidência:**

- `backend/src/functions/webhook-ingest.ts` retorna `409` com `WHATSAPP_UNPAIRED` quando o WhatsApp não está pareado.
- O plano §11 classifica `409` como “Sucesso idempotente (duplicata)”.
- Duplicatas do endpoint B são retornadas como `202` com `duplicate: true`, não como 409.

**Impacto:** uma notificação disparada enquanto o WhatsApp está desconectado seria descartada como sucesso e nunca entregue.

**Remediação:**

- classificar `409` como retentável ou inspecionar o corpo para distinguir conflito real de duplicata;
- manter `2xx` como sucesso;
- adicionar teste com `WHATSAPP_UNPAIRED` e teste de duplicata.

### H4 — Requisito “webhook não pode ser perdido” não é atendido pelo desenho

**Severidade:** High
**Bloqueia implementação:** Sim
**Requisitos afetados:** requisito não funcional do plano de webhooks.

**Evidência:**

- §4 exige que o webhook não seja perdido.
- §9.1 recomenda: se o enfileiramento na `WebhookQueue` falhar, registrar erro e continuar.
- Não há outbox, tabela de entregas ou retry local para falha de enfileiramento.

**Impacto:** uma falha de SQS no momento do `markSent` perde o evento silenciosamente; a mensagem principal é enviada, mas a notificação nunca acontece.

**Remediação:**

- adicionar outbox/delivery table com reenvio, ou
- mudar explicitamente o requisito para best-effort e registrar a aprovação;
- definir alerta e procedimento de recuperação para falha de enfileiramento.

### H5 — Armazenamento do secret está indefinido e classificado como risco alto

**Severidade:** High
**Bloqueia implementação:** Sim
**Requisitos afetados:** RF3, RF4, RF5 e RF15 do plano de webhooks.

**Evidência:**

- §5 recomenda DynamoDB com mascaramento no MVP e evolução para KMS/SSM.
- §23 lista “DynamoDB mascarado no MVP ou SSM/KMS desde o início” como decisão pendente.
- O secret é o token do endpoint B e permite envio de mensagens.

**Impacto:** sem decisão aprovada, a implementação pode armazenar credenciais de envio em texto puro no item do endpoint.

**Remediação:**

- aprovar explicitamente o modelo MVP com mascaramento, incluindo aceitação de risco e restrição de acesso à tabela; ou
- definir KMS/SSM desde o início com permissões e rotação.

### M1 — Fila FIFO sem definição de `MessageGroupId` e `MessageDeduplicationId`

**Severidade:** Medium
**Bloqueia implementação:** Sim para a tarefa de fila, não para o desenho geral.

**Evidência:**

- O plano define `WebhookQueue` FIFO, mas não especifica os identificadores obrigatórios.
- `backend/src/shared/queue/outbound-queue.ts:101-111` já usa `MessageGroupId` e `MessageDeduplicationId` para a fila existente.

**Impacto:** a implementação da fila pode falhar ou não garantir idempotência/ordenação por webhook.

**Remediação:**

- definir `MessageGroupId` por `webhookId` (ou `endpointId#webhookId`);
- definir `MessageDeduplicationId` por `deliveryId`;
- testar deduplicação e ordem.

### M2 — Infraestrutura local não foi incluída no plano

**Severidade:** Medium
**Bloqueia implementação:** Sim para validação local/integração.

**Evidência:**

- `backend/local/create-infra.ts` cria apenas `OutboundQueue`/`OutboundDlq`.
- `.env.local.example` só possui `OUTBOUND_QUEUE_URL`.
- O plano adiciona `WEBHOOK_QUEUE_URL`, mas não menciona nem `local/create-infra.ts` nem `.env.local.example`.

**Impacto:** o fluxo não pode ser testado localmente; `npm run test:integration` e o worker local não encontram a fila.

**Remediação:**

- criar `WebhookQueue`/`WebhookDlq` no `local/create-infra.ts`;
- adicionar `WEBHOOK_QUEUE_URL` ao `.env.local.example`;
- incluir validação local na tarefa de infraestrutura.

### M3 — Propagação de `origin` não inclui o schema de mensagens

**Severidade:** Medium
**Bloqueia implementação:** Sim para loop prevention.

**Evidência:**

- O plano lista `types.ts`, `create-message.ts`, `dynamo-job-repository.ts` e `memory-job-repository.ts`, mas não `backend/src/shared/messages/schemas.ts`.
- `backend/src/shared/messages/dynamo-job-repository.ts:97-99` usa `messageJobSchema.parse(item)` para reconstruir o job.

**Impacto:** se `origin` não for adicionado ao schema, a leitura do job pode não expor o campo de forma tipada e o teste de loop pode passar apenas em memória.

**Remediação:**

- adicionar `origin` ao `messageJobSchema` e aos testes de schema;
- incluir `schemas.ts` no inventário e na tarefa de persistência.

### M4 — Contrato público de webhooks sem tipo de view

**Severidade:** Medium
**Bloqueia implementação:** Não, mas deixa a implementação ambígua.

**Evidência:**

- O plano exige que `publicEndpoint` remova `secret` e adicione `hasSecret`.
- `EndpointWebhook` define `secret` obrigatório; `publicEndpoint` retorna `Omit<EndpointRecord, 'authTokenHash'>`.
- Não há `EndpointWebhookView`/`PublicEndpoint` definido no plano.

**Impacto:** a implementação precisa inventar o contrato público e pode divergir entre backend e frontend.

**Remediação:**

- definir `EndpointWebhookView` com `hasSecret` e sem `secret`;
- definir `PublicEndpoint` com `webhooks: EndpointWebhookView[]`;
- atualizar os tipos do admin.

### L1 — Exemplo do endpoint B usa destinatário completo sem habilitar `includeRecipient`

**Severidade:** Low
**Bloqueia implementação:** Não.

**Evidência:** §12 usa `{{body.message.to}}`, mas o padrão de `includeRecipient` é `false`.

**Impacto:** o texto pode renderizar vazio/mascarado de forma diferente do esperado.

**Remediação:** habilitar `includeRecipient: true` no exemplo ou usar explicitamente o valor mascarado.

### L2 — Falta detalhar a rota de teste de webhook

**Severidade:** Low
**Bloqueia implementação:** Não.

**Evidência:** o plano propõe `POST /admin/endpoints/{slug}/webhooks/{webhookId}/test`, mas não lista a rota no inventário de `admin-endpoints.ts` nem o formato de resposta/erros.

**Impacto:** a implementação pode variar no contrato do teste.

**Remediação:** especificar request, response, timeout, auditoria e comportamento em falha.

## Verificação de requisitos

| Requisito | Cobertura | Status |
|---|---|---|
| ENVs string/number/boolean/json | Plano de ENVs | Coberto, mas H1 bloqueia paths |
| Compatibilidade com ENVs string | Plano de ENVs | Coberto |
| Webhooks múltiplos por endpoint | Plano de webhooks | Coberto |
| Secret Bearer | Plano de webhooks | Depende de H5 |
| Eventos sent/failed | Plano de webhooks | Coberto, depende de H4/H3 |
| Fila/worker separados | Plano de webhooks | Coberto, M1/M2 pendentes |
| Idempotência | Plano de webhooks | Não coberto corretamente (H2) |
| Loop prevention | Plano de webhooks | Coberto, M3 pendente |
| JID no endpoint B | Planos 1/2 | Dependência cruzada, coberta por tarefa |
| UI | Ambos | Coberta em nível de campos, sem detalhes de contrato |

## Verificação de arquitetura e padrões

- Os planos preservam a separação `backend/`/`frontend/` do WPP Connector.
- O webhook é desacoplado do envio principal por fila, coerente com o worker existente.
- O uso de token do endpoint B como secret reutiliza o authorizer atual.
- O uso de `origin` para evitar loop é coerente com o fluxo de jobs.
- O plano de webhooks introduz uma fila/worker adicionais; a justificativa é adequada.

## Verificação de testes

- Planos incluem testes unitários e integração; a matriz de testes é razoável.
- Faltam testes explícitos para H1, H2, H3, M1, M2 e M3.
- O plano de webhooks não define teste para falha de enfileiramento (H4).
- O plano de ENVs não define teste de compatibilidade com payload antigo além da menção geral.

## Riscos adicionais não cobertos pelo plano

- **Perda de evento por falha de SQS** (H4).
- **409 descartado** (H3).
- **Duplicidade por idempotência inconsistente** (H2).
- **Fila local ausente** (M2).
- **Loop de webhook se `origin` não for persistido** (M3).
- **Segredo em texto puro** (H5).

## Correções obrigatórias antes da implementação

1. Adicionar `env` ao `ENDPOINT_PATH_PATTERN` e testar paths.
2. Unificar `eventId`/`deliveryId` no payload e idempotência.
3. Reclassificar `409` e testar `WHATSAPP_UNPAIRED`.
4. Resolver o requisito de perda de webhook (outbox ou requisito best-effort aprovado).
5. Aprovar o modelo de armazenamento do secret.
6. Definir `MessageGroupId`/`MessageDeduplicationId`.
7. Incluir fila local e `WEBHOOK_QUEUE_URL` no ambiente local.
8. Incluir `origin` no schema de mensagens.
9. Definir os tipos públicos de webhook (`hasSecret`, sem `secret`).
10. Detalhar a rota de teste.

## Recomendações não bloqueantes

- Adicionar histórico de entregas de webhook no admin.
- Adicionar HMAC como evolução do Bearer.
- Documentar exemplos de payload para sent/failed.
- Adicionar uma métrica/alarme para falha de enfileiramento de webhook.

## Readiness

**Resultado:** REJECTED.

Os planos precisam de uma revisão corrigida antes de implementação. A re-revisão deve verificar explicitamente cada finding acima contra o código e os planos atualizados.
