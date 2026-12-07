# 2026-12-07 — Contrato de standards para implementação — WPP Connector

**Planos aprovados:**
- [`2026-12-07-wpp-connector-envs-tipadas.md`](./2026-12-07-wpp-connector-envs-tipadas.md)
- [`2026-12-07-wpp-connector-webhooks-saida.md`](./2026-12-07-wpp-connector-webhooks-saida.md)

**Revisão:** [`2026-12-07-wpp-connector-plans-rereview.md`](./2026-12-07-wpp-connector-plans-rereview.md) — APPROVED WITH CONDITIONS.
**Impacto:** [`2026-12-07-wpp-connector-plans-impact-analysis.md`](./2026-12-07-wpp-connector-plans-impact-analysis.md) — CLEARED WITH CONDITIONS.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`
**Revisão de código:** `0dd6d76`
**Readiness:** READY WITH CONDITIONS.

## 1. Escopo autorizado

Implementar apenas:

1. ENVs tipadas por endpoint.
2. Webhooks de saída por endpoint.
3. Suporte a JID individual/grupo no `mapping.to`.
4. Fila/worker de webhook.
5. Hook pós-envio e evento `message.sent`/`message.failed`.
6. Prevenção de loop via `origin`.
7. Editor administrativo de ENVs e webhooks.
8. Testes, documentação e infraestrutura necessários.

Não implementar:

- HMAC no webhook;
- histórico de entregas no admin;
- outbox ou entrega garantida de webhook;
- criptografia KMS/SSM do secret no MVP;
- outros canais além de WhatsApp;
- refatorações não listadas nos planos.

## 2. Instruções do repositório

Aplicáveis:

- `AGENTS.md` da raiz do WPP Connector.
- `frontend/DESIGN.md` para o painel.
- `backend/eslint.config.mjs`.
- `frontend/eslint.config.mjs`.
- `.prettierrc.json`, `.prettierignore`, `backend/.prettierignore`, `frontend/.prettierignore`.
- `backend/package.json` e `frontend/package.json`.
- `backend/vitest.config.ts` e `frontend/vitest.config.ts`.
- `.github/workflows/quality.yml`.

Não existem `AGENTS.md` aninhados em `backend/` ou `frontend/` no WPP Connector.

## 3. Standards obrigatórios

### 3.1 TypeScript e validação

- **MUST** manter TypeScript estrito; não usar `any` sem justificativa aprovada.
- **MUST** validar toda entrada externa com Zod.
- **MUST** manter `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` e `verbatimModuleSyntax`.
- **MUST NOT** enfraquecer `tsconfig` para fazer a feature passar.

Evidência: `AGENTS.md` regras 3 e 4; `backend/tsconfig.json`, `frontend/tsconfig.json`.

### 3.2 Estrutura de backend

- **MUST** colocar handlers em `backend/src/functions/`.
- **MUST** colocar código compartilhado em `backend/src/shared/`.
- **MUST** usar helpers de `backend/src/shared/http/response.ts` para respostas HTTP.
- **MUST** usar `createLogger`; **MUST NOT** usar `console` fora do logger.
- **MUST** retornar `Promise` em handlers Lambda.
- **MUST** manter IAM por função e menor privilégio.
- **MUST** usar tags via plugin existente.

Evidência: `AGENTS.md` regras 6–12, 22.

### 3.3 Constantes e condições

- **MUST** transformar números/strings literais em constantes nomeadas.
- **MUST** atribuir comparações e validações a booleanos nomeados antes de `if`, ternários ou expressões lógicas.
- **MUST** atribuir funções passadas como argumento a variáveis nomeadas antes da chamada.
- **MUST NOT** usar imports relativos; usar o alias `@/`.
- As cinco regras `atlas/*` **MUST NOT** ser desabilitadas em código de produção.

Evidência: `AGENTS.md` regras 17–20, 23; `backend/eslint.config.mjs`.

### 3.4 Webhooks e segurança

- **MUST** enviar secret apenas como `Authorization: Bearer <secret>`.
- **MUST** mascarar o secret nas respostas administrativas.
- **MUST** manter o secret fora de logs, erros e payloads de fila.
- **MUST** exigir HTTPS fora do ambiente local.
- **MUST** bloquear loopback, link-local, metadata e IP privado em produção.
- **MUST** deduplicar retries por `deliveryId`.
- **MUST** tratar `409` do endpoint B como retry (`WHATSAPP_UNPAIRED`), não como sucesso.
- **MUST** usar `MessageGroupId = endpointId#webhookId` e `MessageDeduplicationId = deliveryId` na fila FIFO.
- **MUST** marcar jobs criados por webhook com `origin = 'webhook'`.
- **MUST NOT** disparar webhooks para jobs com `origin = 'webhook'`.

### 3.5 Dados e persistência

- **MUST** manter compatibilidade com `envs` string existentes.
- **MUST** aceitar `env` no `ENDPOINT_PATH_PATTERN`.
- **MUST** persistir `origin` no schema de jobs e nos repositórios.
- **MUST NOT** fazer migração destrutiva.
- **MUST** manter `envs` e `webhooks` opcionais para registros antigos.
- **MUST** manter `secret` obrigatório no endpoint, mas write-only na API.

Evidência: planos de ENVs e webhooks; `backend/src/shared/messages/schemas.ts`; `backend/src/shared/endpoints/types.ts`.

### 3.6 Testes

- **MUST** usar Vitest conforme configuração existente.
- **MUST** cobrir:
  - ENVs string/number/boolean/json;
  - `env` em paths, templates, `mapping.to`, `requiredPaths` e condições;
  - JID individual e de grupo;
  - webhooks sent/failed;
  - secret ausente da API;
  - loop prevention;
  - 409 retry e 2xx sucesso;
  - `deliveryId` e deduplicação;
  - falha terminal;
  - fila local.
- **MUST** manter testes existentes passando.
- **MUST NOT** usar `skip` para esconder regressão.

Evidência: `backend/vitest.config.ts`, `frontend/vitest.config.ts`, `AGENTS.md` regra 21.

### 3.7 Frontend

- **MUST** usar os componentes de `frontend/src/components/ui`.
- **MUST** seguir `frontend/DESIGN.md`.
- **MUST NOT** usar `<button>`, `<input>`, `<select>` ou `<textarea>` crus em páginas.
- **MUST** manter o secret write-only no editor de webhooks.
- **MUST** exibir validação de JSON inválido e número inválido em ENVs.

### 3.8 Operação e documentação

- **MUST** atualizar `CHANGELOG.md`.
- **MUST** atualizar os planos ou docs operacionais se o contrato mudar.
- **MUST NOT** fazer commit, push ou deploy sem autorização explícita.
- **MUST** rodar os gates antes de qualquer deploy.

## 4. Convenções inferidas

Estas são inferidas do código, não regras explícitas:

- Novos módulos compartilhados seguem `backend/src/shared/<domínio>/`.
- Serviços usam classes com dependências injetadas quando há estado/integração.
- Testes de handlers usam `Memory*Repository` e dependências injetadas.
- Erros de domínio são classes em `errors.ts`; validação externa usa `ValidationError`.
- Logs são JSON via `createLogger`, com campos como `endpointId`, `messageId`, `requestId`.
- A fila FIFO usa `MessageGroupId`/`MessageDeduplicationId` no client SQS.

## 5. Padrões proibidos

- **MUST NOT** armazenar secrets em `envs`.
- **MUST NOT** retornar `secret` em `GET`/`PUT` de endpoint.
- **MUST NOT** colocar lógica de webhook dentro do handler de endpoint público de forma síncrona.
- **MUST NOT** fazer HTTP de webhook diretamente no `outboundWorker` no caminho crítico.
- **MUST NOT** aceitar `409` como sucesso.
- **MUST NOT** ignorar `origin` em jobs de webhook.
- **MUST NOT** desabilitar `atlas/*`, `no-console` ou `max-warnings`.
- **MUST NOT** alterar contratos públicos além do previsto nos planos.

## 6. Comandos de verificação

Backend:

```bash
cd backend
npm run format:check
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev
```

Frontend:

```bash
cd frontend
npm run lint
npm run build
npm test
```

Local:

```bash
cd backend
npm run local:infra
npm run local:tables
npm run local:seed
npm run dev
```

## 7. Restrições de segurança e dados

- O secret é o token do endpoint B; não deve ser logado nem retornado.
- O payload de webhook deve usar destinatário mascarado e `textPreview` por padrão.
- `includeText`/`includeRecipient` são opt-in.
- Webhook é best-effort no MVP; a mensagem WhatsApp não pode ser afetada por falha de webhook.
- A fila de webhook deve ter DLQ e alarme.
- URLs privadas/metadata devem ser bloqueadas em produção.
- Nenhum dado pessoal adicional deve ser persistido sem necessidade.

## 8. Documentação a atualizar

- `CHANGELOG.md` do WPP Connector.
- `README.md` do WPP Connector, se os comandos/configuração mudarem.
- `frontend/DESIGN.md`, se novos padrões de webhook/secret forem documentados.
- Os dois planos e esta revisão, se o contrato mudar.

## 9. Desvios permitidos

Nenhum desvio é permitido sem aprovação explícita.

Desvios devem registrar:

- escopo;
- motivo;
- risco;
- mitigação;
- aprovador.

Os riscos residuais aceitos no plano são:

1. webhook best-effort;
2. secret no DynamoDB com mascaramento;
3. ausência de histórico de entregas;
4. HMAC fora do MVP.

## 10. Matriz de conformidade

| Standard | Evidência | Verificação |
|---|---|---|
| TypeScript estrito | `tsconfig` | `npm run build` |
| Zod | `validation.ts` | testes de schema |
| Handlers/shared | `AGENTS.md` | revisão de paths |
| HTTP helpers | `response.ts` | testes de handler |
| Logger | `createLogger` | lint `no-console` |
| IAM mínimo | `serverless.yml` | revisão de roles |
| Constantes/condições | `AGENTS.md` | `npm run lint` |
| Alias `@/` | tsconfig/eslint | lint/build |
| ENVs tipadas | plano de ENVs | testes de validação/path |
| `env` no path pattern | `constants.ts` | teste de schema |
| JID | `mapping.ts` | testes de mapping |
| Webhook sent/failed | worker/processor | testes de processor |
| Secret write-only | `admin-endpoints.ts` | teste de contrato |
| FIFO IDs | publish SQS | teste de fila |
| Loop prevention | `origin` | teste de processor |
| 409 retry | webhook worker | teste HTTP |
| Idempotência | `deliveryId` | teste de retry |
| Fila local | `create-infra.ts` | teste local |
| Testes | Vitest | `npm test` |
| Documentação | CHANGELOG/DESIGN | revisão |

## 11. Readiness

**READY WITH CONDITIONS.**

Condições obrigatórias antes do código:

1. Implementar ENVs tipadas + `env` no path pattern primeiro.
2. Implementar JID no mapping antes da notificação.
3. Não expor secret na API nem em logs.
4. Implementar 409 como retry e `deliveryId` como idempotência.
5. Adicionar fila local e `origin` no schema.
6. Rodar todos os gates e teste ponta a ponta em dev.

Após essas condições, a implementação pode começar.
