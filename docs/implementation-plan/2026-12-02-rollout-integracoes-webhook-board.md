# Rollout — Integrações Webhook em Boards

**Status:** plano operacional; ainda não executado.
**Data:** 2026-12-02.
**Branch de desenvolvimento:** `develop`.
**Stack principal:** `atlas-hub-backend-${stage}`.
**Stack de notifications:** `atlas-hub-notifications-${stage}`.
**Região:** `sa-east-1`.
**Profile AWS local:** `atlas-hub`.

## Objetivo

Promover com segurança as integrações webhook por board e as mudanças de Kanban associadas, cobrindo commit, deploy em dev, configuração de alertas, validação end-to-end, observação e promoção para produção.

## Ordem de execução

A ordem correta é:

1. Commit e revisão.
2. Configurar `OPS_ALERT_EMAIL`.
3. Deploy em dev do stack de notifications.
4. Deploy em dev do stack principal.
5. Deploy em dev do frontend.
6. Teste end-to-end real.
7. Observação e rollback de dev.
8. Promoção para produção.

O passo 2 deve acontecer antes do deploy de notifications porque a inscrição SNS de e-mail é criada durante o deploy.

## Premissas e riscos

- O stack principal está no limite de **500 resources**. Nenhum recurso novo pode ser adicionado ao core.
- A tabela `AtlasBoardIntegrationDeliveries` é nova; não há migração de dados existentes.
- A tabela e a fila ficam no stack de notifications.
- O deploy de notifications em ambiente já existente pode ocorrer antes do core. Em ambiente totalmente novo, o core precisa existir antes por causa da referência ao stream `AtlasBoardItems`.
- Alterar ou reverter o stack de notifications pode remover a tabela de entregas se ela não tiver política de retenção. Antes do primeiro deploy de produção, adicionar `DeletionPolicy: Retain` e `UpdateReplacePolicy: Retain` à tabela.
- Nenhum commit, push ou deploy deve ser feito sem autorização explícita.

---

# Etapa 1 — Commit e revisão

## 1.1 Preflight local

Executar em `backend/`:

```bash
npm ci --legacy-peer-deps
npm run build
npm test
npx serverless@3 package --stage prod
npx serverless@3 package --config serverless-notifications.yml --stage prod
```

Executar em `frontend/`:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Validar:

- backend build e testes passam;
- frontend typecheck, testes e build passam;
- `serverless.yml` empacota com `(root): 500`;
- `serverless-notifications.yml` empacota;
- `git diff --check` não aponta problemas.

## 1.2 Proteção de rollback da tabela

Antes do primeiro deploy, adicionar ao recurso `AtlasBoardIntegrationDeliveriesTable` em `backend/serverless-notifications.yml`:

```yaml
DeletionPolicy: Retain
UpdateReplacePolicy: Retain
```

Isso evita perda do histórico de entregas caso o stack de notifications precise ser revertido.

## 1.3 Ajustar ordem dos workflows

Os workflows atuais fazem deploy do core antes de notifications. Para esta release, ajustar `.github/workflows/deploy-dev.yml` e `.github/workflows/deploy-prod.yml` para:

1. Deploy de `serverless-notifications.yml`;
2. Deploy de `serverless.yml`;
3. Deploy de `serverless-analytics.yml`;
4. Build/deploy do frontend.

Em ambiente existente, essa ordem garante que tabela, fila, DLQ, worker e alarmes existam antes da API que os utiliza.

Adicionar ao health check:

- tabela `AtlasBoardIntegrationDeliveries-${stage}` ACTIVE;
- fila `atlas-hub-board-integrations-${stage}.fifo`;
- DLQ `atlas-hub-board-integrations-dlq-${stage}.fifo`;
- worker `atlas-hub-notifications-${stage}-boardIntegrationWorker` Active.

## 1.4 Commit e PR

Sugestão de commits:

```bash
git add docs/implementation-plan/2026-12-02-rollout-integracoes-webhook-board.md deploy.md
git commit -m "docs: add integrations rollout plan"

git add backend frontend
git commit -m "feat: add board webhook integrations and kanban actions"
```

Se o diff estiver grande demais para um único commit, separar em:

- `feat(boards): column actions, pinned cards and integrated header`;
- `feat(integrations): webhook delivery pipeline`;
- `chore(ui): modal animation and integrations preview`.

Abrir PR para `develop` com:

- resumo das features;
- checklist de testes;
- riscos conhecidos;
- plano de rollback;
- evidências de build/test;
- confirmação de que o stack principal continua em 500 resources.

## Critério de aceite

- PR aprovado;
- CI verde;
- diff revisado;
- nenhum secret no diff;
- tabela com política de retenção;
- ordem dos workflows ajustada.

## Rollback

Reverter o merge ou os commits no branch de desenvolvimento. Nenhum recurso AWS foi alterado nesta etapa.

---

# Etapa 2 — Configurar OPS_ALERT_EMAIL

## 2.1 Definir o e-mail operacional

O valor será usado pelo stack de notifications para criar a inscrição SNS dos alarmes.

Exemplo de atualização do secret `atlas-hub/dev` sem imprimir o conteúdo:

```bash
export STAGE=dev
export OPS_ALERT_EMAIL="ops@atlascomp.com.br"

tmp_old="$(mktemp)"
tmp_new="$(mktemp)"

aws secretsmanager get-secret-value \
  --secret-id "atlas-hub/${STAGE}" \
  --query SecretString \
  --output text \
  --region sa-east-1 > "$tmp_old"

jq --arg email "$OPS_ALERT_EMAIL" '.OPS_ALERT_EMAIL = $email' \
  "$tmp_old" > "$tmp_new"

aws secretsmanager put-secret-value \
  --secret-id "atlas-hub/${STAGE}" \
  --secret-string "file://$tmp_new" \
  --region sa-east-1

rm -f "$tmp_old" "$tmp_new"
```

Repetir com `STAGE=prod` e o e-mail de produção quando essa etapa for aplicada em produção.

## 2.2 Confirmar a inscrição

Após o deploy de notifications:

```bash
TOPIC_ARN="$(aws sns list-topics \
  --region sa-east-1 \
  --query "Topics[?contains(TopicArn, 'atlas-hub-board-integrations-alerts-${STAGE}')].TopicArn" \
  --output text)"

aws sns list-subscriptions-by-topic \
  --topic-arn "$TOPIC_ARN" \
  --region sa-east-1
```

O status deve sair de `PendingConfirmation` para confirmado após o clique no e-mail enviado pela AWS.

## 2.3 Se o deploy ocorreu antes da configuração

Duas opções:

1. Reexecutar o deploy do stack de notifications para criar a inscrição condicional; ou
2. Criar a inscrição manualmente via `aws sns subscribe` e confirmar o e-mail.

## Critério de aceite

- `OPS_ALERT_EMAIL` presente no Secrets Manager do stage;
- tópico SNS criado;
- inscrição de e-mail confirmada;
- alarmes com `AlarmActions` apontando para o tópico.

## Rollback

Remover `OPS_ALERT_EMAIL` do secret e reexecutar o deploy de notifications, ou cancelar a inscrição no SNS.

---

# Etapa 3 — Deploy em dev do stack de notifications

## 3.1 Preflight

```bash
cd backend
export AWS_PROFILE=atlas-hub
export STAGE=dev

npx serverless@3 package \
  --config serverless-notifications.yml \
  --stage "$STAGE"
```

## 3.2 Deploy

Preferencialmente via workflow ajustado. Para execução manual, garantir que as variáveis de ambiente necessárias estejam exportadas (as mesmas carregadas do Secrets Manager no CI):

```bash
npx serverless@3 deploy \
  --config serverless-notifications.yml \
  --stage "$STAGE"
```

## 3.3 Validar recursos

```bash
aws dynamodb describe-table \
  --table-name "AtlasBoardIntegrationDeliveries-${STAGE}" \
  --query 'Table.TableStatus' \
  --region sa-east-1

aws sqs get-queue-url \
  --queue-name "atlas-hub-board-integrations-${STAGE}.fifo" \
  --region sa-east-1

aws sqs get-queue-url \
  --queue-name "atlas-hub-board-integrations-dlq-${STAGE}.fifo" \
  --region sa-east-1

aws lambda get-function \
  --function-name "atlas-hub-notifications-${STAGE}-boardIntegrationWorker" \
  --query 'Configuration.State' \
  --region sa-east-1

aws cloudwatch describe-alarms \
  --region sa-east-1 \
  --query "MetricAlarms[?contains(AlarmName, 'BoardIntegration')].[AlarmName,StateValue]" \
  --output table
```

Validar também:

- TTL habilitado em `expiresAt`;
- fila FIFO com redrive para a DLQ;
- DLQ FIFO;
- alarme de DLQ;
- alarme de erros do worker;
- permissões do worker para `AtlasBoardItems`, tabela de entregas e S3.

## Critério de aceite

- tabela ACTIVE;
- fila e DLQ existentes;
- worker Active;
- dois alarmes `OK`/`INSUFFICIENT_DATA`;
- inscrição SNS confirmada.

## Rollback

Se o deploy falhar antes de criar recursos: reverter arquivo e reexecutar. Se os recursos já existirem, não remover a tabela; corrigir e reaplicar.

---

# Etapa 4 — Deploy em dev do stack principal

## 4.1 Deploy

```bash
cd backend
export AWS_PROFILE=atlas-hub
export STAGE=dev

npx serverless@3 package --stage "$STAGE"
npx serverless@3 deploy --stage "$STAGE"
```

## 4.2 Validar

- stack principal continua em **500 resources** no log de split stacks;
- Lambda `adminBoards` Active;
- rota de integrações acessível;
- `/health` retorna 200;
- tabela/queue/worker do stack de notifications continuam existindo.

## Critério de aceite

- API sobe sem erro;
- health check 200;
- CRUD de integrações responde;
- teste síncrono de integração retorna `deliveryId` e status;
- logs sem `ResourceNotFound` da tabela de entregas.

## Rollback

Reverter o commit do core e reexecutar o deploy anterior. A tabela e a fila de notifications podem permanecer.

---

# Etapa 5 — Deploy em dev do frontend

## 5.1 Build e publicação

Preferencialmente via workflow/Amplify. Para validar o build:

```bash
cd frontend
VITE_API_URL="https://<api-dev>" \
VITE_COGNITO_USER_POOL_ID="<pool-dev>" \
VITE_COGNITO_CLIENT_ID="<client-dev>" \
VITE_AWS_REGION="sa-east-1" \
VITE_MODE="production" \
npm run build
```

## 5.2 Validar no navegador

- abrir Configurar quadro;
- aba Integrações;
- criar integração;
- editar, testar, histórico e excluir;
- abrir menu de coluna;
- ordenar, mover, editar nome/cor e arquivar;
- restaurar coluna em Configurar → Colunas;
- fixar/desafixar card;
- verificar ordem de cards fixados;
- conferir prévia de cURL.

## Critério de aceite

- nenhuma ação duplicada;
- botão `+` preservado;
- permissões de owner/admin/write/read respeitadas;
- sem erros no console;
- frontend build passa.

## Rollback

Reverter o deploy do Amplify para o build anterior.

---

# Etapa 6 — Teste end-to-end real em dev

## 6.1 Preparar receptor de teste

Usar um receptor HTTPS controlado, como um endpoint temporário de inspeção de requisições ou um pequeno serviço de teste. Usar somente dados fictícios; não enviar PII real.

Criar um board de teste `Rollout Integrações — <data>`.

## 6.2 Validar entrega básica e HMAC

1. Criar integração com:
   - URL do receptor;
   - todos os cinco eventos;
   - sem filtros inicialmente;
   - labels, responsáveis, descrição, campos alterados e campos do card habilitados.
2. Copiar o segredo exibido na criação.
3. Criar um card e confirmar o POST.
4. Verificar:
   - método `POST`;
   - headers `X-Atlas-Event`, `X-Atlas-Delivery`, `X-Atlas-Timestamp`, `X-Atlas-Signature`;
   - assinatura HMAC SHA-256 do corpo bruto com o segredo.
5. Repetir para:
   - atualização de card;
   - movimentação para outra coluna;
   - arquivamento;
   - remoção.

Comando auxiliar para conferir HMAC:

```bash
export WEBHOOK_SECRET="<segredo>"
node -e '
  const crypto = require("node:crypto");
  const fs = require("node:fs");
  const body = fs.readFileSync("body.json", "utf8");
  const signature = "sha256=" + crypto.createHmac("sha256", process.env.WEBHOOK_SECRET).update(body).digest("hex");
  console.log(signature);
'
```

Comparar com o header recebido.

## 6.3 Validar filtros

- filtro por coluna: evento de outra coluna não deve ser enviado;
- filtro por label: card sem a label não deve ser enviado;
- `CARD_MOVED_TO_COLUMN`: considerar a coluna de destino.

## 6.4 Validar links de arquivo

1. Fazer upload de um arquivo em um campo `file`/`files`.
2. Criar ou atualizar card com integração contendo `fileLinks`.
3. Confirmar que o payload recebido contém `url` e `expiresAt`.
4. Fazer GET na URL assinada e confirmar status 200.
5. Confirmar que a URL expira em aproximadamente 1 hora.
6. Confirmar que o payload não contém binário.

## 6.5 Validar histórico

```bash
curl -H "Authorization: Bearer <token>" \
  "https://<api-dev>/dev/admin/boards/<boardId>/integrations/<integrationId>/deliveries?limit=20"
```

Validar:

- `status`, `attempts`, `httpStatus`, `error`;
- ordem decrescente por data;
- `expiresAt` aproximadamente 30 dias no futuro;
- paginação com `nextCursor`.

## 6.6 Validar retry e DLQ

1. Alterar a URL da integração para um receptor que responde `503`.
2. Criar/atualizar um card para gerar entrega.
3. Aguardar as tentativas (visibility timeout + `maxReceiveCount: 5`).
4. Verificar no DynamoDB:
   - `status = dead_letter`;
   - `attempts = 5`;
   - último erro registrado.
5. Verificar a DLQ:

```bash
DLQ_URL="$(aws sqs get-queue-url \
  --queue-name "atlas-hub-board-integrations-dlq-dev.fifo" \
  --query QueueUrl --output text --region sa-east-1)"

aws sqs receive-message \
  --queue-url "$DLQ_URL" \
  --max-number-of-messages 1 \
  --region sa-east-1
```

6. Confirmar alarme `BoardIntegrationDlqAlarm` em `ALARM`.
7. Confirmar e-mail do SNS.
8. Purgar a DLQ e restaurar a URL válida.

## 6.7 Validar observabilidade

```bash
aws logs tail \
  "/aws/lambda/atlas-hub-notifications-dev-boardIntegrationWorker" \
  --follow \
  --since 1h
```

Verificar que os logs não expõem segredo, corpo sensível ou URLs assinadas completas.

## Critério de aceite

- todos os cinco eventos chegam com HMAC válido;
- filtros funcionam;
- links S3 funcionam e expiram em 1h;
- histórico está correto e paginado;
- DLQ recebe a mensagem após 5 tentativas;
- alarme de DLQ dispara;
- e-mail operacional é recebido;
- nenhum segredo aparece em logs.

## Rollback/limpeza

- excluir integração de teste;
- excluir board/cards de teste;
- purgar fila/DLQ de teste;
- restaurar endpoint válido;
- manter dados de evidência apenas fora de produção.

---

# Etapa 7 — Observação e rollback de dev

## 7.1 Janela de observação

Observar por pelo menos **24 horas** ou um ciclo completo de uso do time.

## 7.2 Métricas e logs

```bash
aws cloudwatch describe-alarms \
  --region sa-east-1 \
  --query "MetricAlarms[?contains(AlarmName, 'BoardIntegration')].[AlarmName,StateValue]" \
  --output table

aws sqs get-queue-attributes \
  --queue-url "<queue-url-dev>" \
  --attribute-names ApproximateNumberOfMessagesVisible ApproximateAgeOfOldestMessage \
  --region sa-east-1

aws logs tail \
  "/aws/lambda/atlas-hub-notifications-dev-boardIntegrationWorker" \
  --since 24h
```

Validar:

- zero mensagens na DLQ;
- idade da mensagem mais antiga baixa;
- sem erros recorrentes no worker;
- latência da API estável;
- nenhum alarme em `ALARM`;
- histórico sem crescimento anormal.

## 7.3 Rollback funcional

Se houver problema em uma integração específica:

- desativar a integração pela UI;
- ou excluir a integração de teste/homologação.

Se houver problema no worker:

```bash
aws lambda list-event-source-mappings \
  --function-name "atlas-hub-notifications-dev-boardIntegrationWorker" \
  --region sa-east-1
```

Desabilitar o event source mapping para parar o consumo sem apagar a fila ou a tabela:

```bash
aws lambda update-event-source-mapping \
  --uuid "<mapping-uuid>" \
  --enabled false \
  --region sa-east-1
```

Se houver problema no core/API:

- reverter o commit e reexecutar o deploy anterior do core;
- manter tabela, fila e DLQ (não remover recursos para não perder histórico).

Se houver problema no frontend:

- reverter o build no Amplify.

## Critério de aceite

- 24 horas sem incidentes;
- DLQ vazia;
- alarmes em `OK`;
- logs limpos;
- nenhum rollback necessário.

---

# Etapa 8 — Promoção para produção

## 8.1 Preflight de produção

- `OPS_ALERT_EMAIL` configurado no secret `atlas-hub/prod`;
- ordem dos workflows de produção ajustada;
- `DeletionPolicy: Retain` aplicado à tabela;
- PR aprovado e merge em `master`;
- janela de deploy definida;
- responsável por rollback definido.

## 8.2 Deploy

1. Deploy do stack de notifications.
2. Validar tabela, fila, DLQ, worker e alarmes.
3. Deploy do stack principal.
4. Deploy do frontend.
5. Executar smoke test controlado em um board de teste de produção.
6. Excluir dados de teste.

## 8.3 Smoke test de produção

Repetir um subconjunto seguro da Etapa 6:

- criar integração de teste;
- criar card fictício;
- verificar HMAC;
- verificar histórico;
- testar link de arquivo;
- excluir integração, card e board de teste.

Não usar dados reais de leads ou clientes.

## 8.4 Observação pós-deploy

Observar por pelo menos **24 a 48 horas**:

- alarmes;
- DLQ;
- erros do worker;
- latência e 5xx da API;
- logs;
- volume de entregas.

## Critério de aceite

- smoke test aprovado;
- nenhuma mensagem na DLQ;
- alarmes em `OK`;
- e-mail de alerta testado;
- nenhum erro crítico em 24–48h;
- frontend e API saudáveis.

## Rollback de produção

1. Frontend: reverter para o build anterior no Amplify.
2. API: reverter commit do core e reexecutar deploy anterior.
3. Worker: desabilitar o event source mapping e manter fila/tabela.
4. Integrações: desativar integrações afetadas pela UI.
5. Não remover a tabela de entregas durante rollback.
6. Comunicar o incidente e registrar a causa.

---

# Evidências obrigatórias por etapa

| Etapa | Evidência |
|---|---|
| 1 | Saída de build/test/package, diff revisado, PR aprovado |
| 2 | Secret atualizado, inscrição SNS confirmada |
| 3 | Tabela ACTIVE, fila/DLQ/worker/alarmes verificados |
| 4 | Stack core sem erros, health 200, 500 resources |
| 5 | Frontend build e smoke visual |
| 6 | Headers/HMAC, eventos, links S3, histórico, DLQ, alarme e e-mail |
| 7 | 24h de métricas/logs, DLQ vazia, sem incidentes |
| 8 | Smoke prod, monitoramento 24–48h, aceite final |

## Fora de escopo

- WhatsApp.
- Alterações no layout de colunas/cards além das já implementadas.
- Deploy automático sem autorização.
