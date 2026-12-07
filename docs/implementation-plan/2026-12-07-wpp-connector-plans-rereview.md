# 2026-12-07 — Re-revisão dos planos WPP Connector: ENVs tipadas e webhooks de saída

**Planos revisados:**
- [`2026-12-07-wpp-connector-envs-tipadas.md`](./2026-12-07-wpp-connector-envs-tipadas.md)
- [`2026-12-07-wpp-connector-webhooks-saida.md`](./2026-12-07-wpp-connector-webhooks-saida.md)

**Revisão anterior:** [`2026-12-07-wpp-connector-plans-review.md`](./2026-12-07-wpp-connector-plans-review.md)
**Repositório alvo:** `project/Atlas-Hub-Wpp-Connector`
**Revisão de código observada:** `0dd6d76`
**Resultado:** APPROVED WITH CONDITIONS.

## 1. Findings anteriores

| Finding | Status | Evidência da correção |
|---|---|---|
| H1 — `env` fora do `ENDPOINT_PATH_PATTERN` | Fechado | Plano de ENVs agora inclui `ENDPOINT_PATH_PATTERN`, tarefa, arquivo e testes |
| H2 — `eventId` vs `deliveryId` | Fechado | Payload e configuração do endpoint B usam `deliveryId` |
| H3 — 409 tratado como sucesso | Fechado | 409 agora é retry; duplicatas reais são 2xx |
| H4 — requisito “webhook não pode ser perdido” | Fechado com decisão | Plano assume best-effort no MVP, com log/alarme e risco residual explícito |
| H5 — armazenamento do secret | Fechado com decisão | MVP em DynamoDB no endpoint, mascarado na API, IAM restrita |
| M1 — FIFO sem IDs | Fechado | `MessageGroupId` e `MessageDeduplicationId` definidos |
| M2 — infra local ausente | Fechado | `local/create-infra.ts` e `.env.local.example` incluídos |
| M3 — `origin` fora do schema | Fechado | `messages/schemas.ts` incluído no inventário e tarefa |
| M4 — contrato público sem tipo | Fechado | `EndpointWebhookView`/`PublicEndpoint` definidos |
| L1 — exemplo sem `includeRecipient` | Fechado | Exemplo do endpoint B habilita `includeRecipient` |
| L2 — rota de teste pouco detalhada | Fechado | Rota, respostas, timeout e auditoria especificados |

## 2. Verificação de consistência após correção

- O plano de ENVs agora trata o padrão de path como parte da entrega, não como pressuposto.
- O plano de webhooks usa `deliveryId` de forma consistente no payload, headers e idempotência.
- O comportamento de `409` está alinhado ao `webhook-ingest` real.
- O requisito não funcional de webhook foi ajustado para best-effort, coerente com a implementação proposta.
- A fila FIFO possui identificadores de grupo e deduplicação.
- O ambiente local passa a contemplar a fila de webhook.
- O loop prevention tem um caminho de persistência definido para `origin`.
- O contrato público de webhook está tipado e não expõe o secret.

## 3. Riscos residuais aceitos

1. **Webhook best-effort:** falha de enfileiramento pode perder um evento de notificação. A mensagem WhatsApp principal não é afetada. Mitigação: log, alarme e DLQ.
2. **Secret em repouso:** o secret fica no item do endpoint, mascarado na API. Mitigação: IAM restrita, ausência de logs e evolução futura para KMS/SSM.
3. **Sem histórico de entregas:** observabilidade limitada a CloudWatch/DLQ no MVP.
4. **Falha terminal:** a política de `OUTBOUND_MAX_ATTEMPTS` precisa ser validada em teste de worker.

## 4. Condições para implementação

- Implementar primeiro o plano de ENVs, incluindo `env` no `ENDPOINT_PATH_PATTERN`.
- Implementar o suporte a JID no mapping antes do teste ponta a ponta da notificação.
- Manter o secret fora de respostas administrativas e logs.
- Não iniciar deploy sem gates locais e teste de integração.
- Validar 409 como retry e duplicata como 2xx.
- Usar `deliveryId` como chave de idempotência no endpoint B.

## 5. Resultado

**APPROVED WITH CONDITIONS.**

As condições acima são constraints de implementação e não reabrem decisões de arquitetura. O próximo passo é a análise de impacto.
