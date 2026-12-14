# 2026-12-14 — Automação: endpoints dinâmicos em boards

- **Status:** implementado no working tree; sem commit/deploy.
- **Data:** 2026-12-14.
- **Revisão base:** `master` HEAD `4297c78` (plano ainda não commitado).
- **Branch de implementação:** `develop`, criada a partir da revisão base aprovada.
- **Autor:** Gabriel Almeida Flores.
- **Escopo:** permitir que aplicações externas criem endpoints por board no Atlas Hub para executar ações em cards.

## 1. Objetivo

Adicionar uma área **Automação** dentro de cada board para configurar endpoints HTTP que executam ações no board.

Fluxo principal:

```text
Aplicação externa
→ POST /automations/{automationId}
→ token da automação
→ validação de payload
→ idempotência e rate limit
→ ação no board via BoardService
→ histórico + log de execução
→ resposta síncrona
```

## 2. Decisões fechadas

| # | Decisão |
|---|---|
| 1 | Escopo v1 somente endpoints inbound; sem motor de regras por evento |
| 2 | Ações P0: `card.create`, `card.update`, `card.move`, `card.archive`, `card.upsert` |
| 3 | Sem exclusão permanente de cards na v1 |
| 4 | Localizar card somente por `cardId` |
| 5 | Token exclusivo por automação, formato `autm_...` |
| 6 | Aba “Automação” dentro do board |
| 7 | Ações disparam notificações e integrações existentes normalmente |
| 8 | Mapeamento por caminhos (`body.x.path`) com validação |
| 9 | Idempotência obrigatória para todas as ações de escrita |
| 10 | Owner/admin do board configura; membros do board visualizam |

### 2.1 Semântica do `card.upsert`

`cardId` é opcional no `card.upsert`:

```text
veio cardId e existe card ativo → update
não veio cardId ou card não existe → create
```

Para o caminho de criação é obrigatório configurar a coluna (`columnId`). O `cardId` inexistente não é reaproveitado: o Hub gera um novo `cardId` e devolve na resposta.

## 3. Comportamento atual verificado

- `BoardService` já implementa criação, atualização, movimento, arquivamento e exclusão permanente de cards em `backend/src/shared/board/service.ts`.
- Os métodos existentes recebem `userId` e `userEmail` e registram histórico no próprio card em `history`.
- O histórico do card usa `BoardCardHistoryEntry` com `historyId`, `action`, `description`, `userId`, `userEmail` e `createdAt`.
- `admin-boards.ts` centraliza as rotas `/admin/boards/{proxy+}` e já aplica permissões `view`, `write`, `manage` e `owner`.
- As integrações de saída e notificações são disparadas por eventos de alteração da tabela `AtlasBoardItems` via DynamoDB Streams, processados por `board-integration-worker` e `board-notification-dispatcher`.
- Tokens de API atuais `atl_...` são vinculados a um usuário/admin e servem a várias rotas, portanto não são adequados como credencial de automação externa.
- Não existe hoje tabela, rota ou UI de automação inbound.

## 4. Escopo da v1

### Incluído

- Aba “Automação” por board.
- Criar/editar/ativar/desativar/excluir automação.
- Token exclusivo com criação, rotação e revogação.
- Ações: `card.create`, `card.update`, `card.move`, `card.archive`, `card.upsert`.
- Mapeamento visual do payload para os parâmetros da ação.
- Validação de payload conforme ação, board, template e colunas.
- Idempotência obrigatória.
- Rate limit por automação.
- Execução síncrona.
- Log de execuções com retenção de 30 dias.
- Histórico do card identificando a automação como ator.
- Teste em modo dry-run.
- Disparo normal de notificações e integrações de saída existentes.

### Fora do escopo

- `card.delete` permanente.
- Automações por evento, cron ou SLA.
- Múltiplas ações por endpoint.
- Condições/branches.
- Busca de card por telefone/e-mail/campo externo.
- Deletar board, coluna, template ou permissões.
- Retry assíncrono de execuções.
- Edição de payload por script/template livre.

## 5. Arquitetura

```text
API Gateway
  POST /automations/{automationId}
        │
        ▼
  apiAuthorizer (matriz autm_/atl_/Cognito)
        │ autm_: só POST /automations/{automationId}
        │ valida hash do token + vínculo com automationId
        ▼
  automationExecute Lambda (exige context.authType = automation)
        │
        ├─ carrega automação e board
        ├─ verifica enabled / board não arquivado
        ├─ lê payload bruto + chave de idempotência
        ├─ consulta idempotência:
        │    completed + mesmo hash → replay da resposta
        │    hash diferente → 409
        │    in_progress com lease válido → 409
        │    lease expirado → retomada segura
        ├─ aplica rate limit (somente nova execução/retomada)
        ├─ resolve mapeamento
        ├─ valida parâmetros com preview/dry-run do BoardService
        ├─ reserva/renova idempotência com lease de 60 s
        ├─ executa BoardService
        ├─ conclui idempotência + registra execução
        └─ responde resultado
```

### 5.1 Validação sem mutação

`BoardService` hoje valida e escreve no mesmo método. Para permitir dry-run e validação antes da reserva, extrair validadores/resolvedores compartilhados:

- `previewCardCreate(boardId, input)`;
- `previewCardUpdate(boardId, cardId, input)`;
- `previewCardMove(boardId, cardId, input)`;
- `previewCardArchive(boardId, cardId)`;
- `previewCardUpsert(...)`.

Cada preview:

- executa as mesmas validações de coluna, template, campos, labels e responsáveis;
- calcula mudanças/posição sem chamar `putItem`, `updateItem`, `touchBoard` nem gerar evento de stream;
- retorna `{ valid, resolved, changesPreview, position? }`;
- é usado pelo `POST /test` (dry-run) e pelo fluxo de execução antes da reserva de idempotência.

Os métodos de escrita passam a chamar os mesmos validadores internos, evitando duplicação de regra.

### 5.2 Ator da automação e consumidores de stream

As ações registram ator diferente de usuário:

```text
userId: automation:<automationId>
actorType: automation
automationId
automationName
```

Proposta de extensão:

- adicionar campos opcionais `actorType`, `automationId` e `automationName` em `BoardCardHistoryEntry`;
- estender `historyEntry` e os métodos de card do `BoardService` com um contexto opcional de automação, mantendo compatibilidade das assinaturas atuais;
- atualizar `actorFromImage` em `backend/src/shared/board/notification-event.ts` para reconhecer `actorType === 'automation'` e usar `automationName`;
- garantir que notificações e integrações de saída recebam `actorLabel: Automação "<nome>"`.

Exibição no histórico:

```text
Automação "Mover card pelo CRM" moveu o card de "Novo lead" para "Qualificado"
```

### 5.1 Por que usar `BoardService`

A execução não deve escrever cards diretamente no DynamoDB. Usar `BoardService` garante:

- validação de coluna, template, labels, responsáveis e campos;
- cálculo de posição;
- histórico do card;
- atualização de `updatedAt` do board;
- eventos de stream que disparam notificações e integrações de saída existentes.

### 5.2 Ator da automação

As ações devem registrar ator diferente de usuário:

```text
userId: automation:<automationId>
actorType: automation
automationId
automationName
```

Proposta de extensão mínima:

- adicionar campos opcionais `actorType`, `automationId` e `automationName` em `BoardCardHistoryEntry`;
- estender `historyEntry` e os métodos de card do `BoardService` com contexto opcional de automação;
- manter as assinaturas atuais compatíveis com as chamadas existentes.

Exibição no histórico:

```text
Automação "Mover card pelo CRM" moveu o card de "Novo lead" para "Qualificado"
```

## 6. Catálogo de ações

### `card.create`

| Parâmetro | Obrigatório | Origem |
|---|---|---|
| `columnId` | sim | payload ou valor fixo |
| `title` | sim | payload ou valor fixo |
| `description` | não | payload ou valor fixo |
| `templateId` | não | valor fixo |
| `fieldValues` | não | mapeamento campo a campo |
| `labelIds` | não | fixo ou payload |
| `assigneeEmails` | não | fixo ou payload |

Validação:

- coluna ativa do board;
- template existente;
- campos do template válidos e opções de `select` válidas;
- labels do board;
- responsáveis membros/usuários válidos conforme regra atual do `BoardService`.

### `card.update`

| Parâmetro | Obrigatório | Origem |
|---|---|---|
| `cardId` | sim | payload ou valor fixo |
| `title` | não | payload ou valor fixo |
| `description` | não | payload ou valor fixo |
| `fieldValues` | não | mapeamento campo a campo |
| `labelIds` | não | fixo ou payload |
| `assigneeEmails` | não | fixo ou payload |
| `pinned` | não | payload ou fixo |

Regra: card precisa existir e estar ativo no board.

### `card.move`

| Parâmetro | Obrigatório | Origem |
|---|---|---|
| `cardId` | sim | payload ou valor fixo |
| `columnId` | sim | payload ou valor fixo |
| `position` | não | payload ou fixo; padrão fim da coluna |

Regra: coluna destino precisa existir e estar ativa. Se `position` for omitida, calcular o fim da coluna antes de chamar `moveCard`.

### `card.archive`

| Parâmetro | Obrigatório | Origem |
|---|---|---|
| `cardId` | sim | payload ou valor fixo |

Arquiva o card mantendo histórico e possibilidade de restauração conforme fluxo atual.

### `card.upsert`

| Parâmetro | Obrigatório | Origem |
|---|---|---|
| `cardId` | não | payload ou fixo |
| `columnId` | sim para criação | payload ou valor fixo |
| `title` | sim para criação | payload ou valor fixo |
| `description` | não | payload ou valor fixo |
| `fieldValues` | não | mapeamento campo a campo |
| `labelIds` | não | fixo ou payload |
| `assigneeEmails` | não | fixo ou payload |

Comportamento:

1. Se `cardId` foi informado e existe card ativo → executar `updateCard` com os campos mapeados.
2. Se `cardId` não foi informado ou não existe card ativo → criar novo card com os campos de criação.
3. Devolver `operation: "updated" | "created"` e o `cardId` final.

## 7. Modelo de configuração

```ts
interface BoardAutomation {
  automationId: string;
  boardId: string;
  name: string;
  description?: string;
  enabled: boolean;
  actionType: 'card.create' | 'card.update' | 'card.move' | 'card.archive' | 'card.upsert';
  actionConfig: Record<string, unknown>;
  mapping: readonly AutomationMappingRule[];
  idempotencyConfig: {
    source: 'header' | 'body';
    bodyPath?: string;
  };
  rateLimitPerMinute: number;
  tokenHash: string;
  tokenPrefix: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}
```

### 7.1 Mapeamento

```ts
interface AutomationMappingRule {
  target: string;
  source: 'body' | 'fixed' | 'now';
  path?: string;
  value?: string | number | boolean | null;
  required?: boolean;
  defaultValue?: string | number | boolean | null;
}
```

Exemplos de `target`:

```text
cardId
columnId
title
description
pinned
fieldValues.<fieldId>
labelIds
assigneeEmails
```

### 7.2 Regras de mapeamento

- `body.<path>` resolve caminho por ponto no JSON.
- Caminho ausente com `required=true` gera `400`.
- Caminho ausente com `defaultValue` usa o padrão.
- `fixed` usa o valor salvo na configuração.
- `now` gera timestamp ISO atual e é resolvido uma única vez após a reserva de idempotência, nunca no cálculo do hash de requisição.
- Campos extras no payload externo são ignorados.
- Não há execução de JavaScript/template.
- O payload final precisa respeitar os mesmos schemas Zod já usados pelos cards.

### 7.3 Tipos

- `string`: string;
- `number`: número JSON;
- `boolean`: booleano JSON;
- `fieldValues`: conversão conforme tipo do campo do template;
- telefone/e-mail: validação conforme campo;
- `select`: valor precisa estar nas opções do campo;
- listas (`labelIds`, `assigneeEmails`): array de strings.

Na v1, não fazer coerção silenciosa de tipo. Valor incompatível gera `400 VALIDATION_ERROR`.

## 8. Idempotência

### 8.1 Configuração

Cada automação define a origem da chave:

- header `Idempotency-Key` (padrão);
- ou campo do body indicado em `idempotencyConfig.bodyPath`.

A chave é obrigatória para todas as ações de escrita. Normalizar a chave com `trim` e gerar:

```text
idempotencyKeyHash = SHA-256(chave de idempotência normalizada)
```

O item de idempotência é endereçado por `IDEMP#<idempotencyKeyHash>` e tem:

```text
idempotencyKeyHash
requestHash
status: in_progress | completed | failed
attemptId
leaseExpiresAt
operationCardId (quando create/upsert precisar criar card)
executionId?
response?
```

### 8.2 Comportamento e recuperação de falha

Fluxo:

```text
chave nova
→ reserva IDEMP#<idempotencyKeyHash> com in_progress, lease 60 s, attemptId e operationCardId
→ valida/executa ação
→ conclui idempotência com resposta/status
→ grava execução

mesma Idempotency-Key (mesmo idempotencyKeyHash) + mesmo requestHash
→ completed: retorna a resposta armazenada antes de consumir rate limit
→ failed: retorna o erro armazenado
→ in_progress com lease válido: 409 IDEMPOTENCY_IN_PROGRESS + Retry-After
→ in_progress com lease expirado: retomada segura

mesma Idempotency-Key (mesmo idempotencyKeyHash) + requestHash diferente
→ 409 IDEMPOTENCY_KEY_REUSED sem executar ação
```

A chave de localização no DynamoDB é sempre `idempotencyKeyHash`. O `requestHash` é apenas atributo de comparação de payload/configuração.

### 8.3 Retomada após crash/timeout

Para evitar duplicidade quando a Lambda cai entre executar e concluir a idempotência:

- `create`/`upsert` que forem criar geram `operationCardId` (UUID) antes da reserva e o `BoardService.createCard` aceita um `cardId` interno opcional;
- na retomada, se existir card com `operationCardId`, o handler conclui a idempotência como sucesso e devolve o card existente, sem criar outro;
- se o card não existir, a tentativa pode ser reexecutada com o mesmo `operationCardId`;
- `update`, `move` e `archive` são reexecutados de forma idempotente sobre o mesmo `cardId`;
- cada retomada usa `ConditionExpression` no `attemptId`/lease para impedir duas Lambdas concorrentes de assumirem a mesma chave;
- auditoria registra `attemptId` e `recovered: true`.

### 8.4 Hash da requisição

Calcular SHA-256 de JSON canônico (ordenação estável de chaves) contendo:

```text
automationId
actionType
actionConfig
mapping
payload bruto da requisição (sem resolver now/valores fixos)
```

Não usar o payload já resolvido, pois `now` e valores dinâmicos mudariam entre tentativas iguais. O `requestHash` detecta mudança de payload ou de configuração da automação durante a validade da chave e nunca é usado como chave de partição/SK; a localização é sempre por `IDEMP#<idempotencyKeyHash>`.

### 8.5 Validade e erros

- TTL de execuções e idempotência: 30 dias.
- Erros de validação de entrada antes da reserva não consomem a chave.
- Falhas após a reserva (card inexistente, coluna inválida, erro inesperado) são armazenadas na chave; retry com a mesma chave devolve o mesmo erro.
- Após `completed`, a chave nunca é reexecutada até o TTL.

## 9. Rate limit

- Padrão: 60 requisições por minuto por automação.
- Configurável entre 1 e 300 por minuto.
- Contador atômico no DynamoDB por automação/minuto com condição `count < limite`.
- A consulta de replay de idempotência concluída acontece antes do rate limit; retries idempotentes não consomem nova cota.
- Requisições novas, retomadas e inválidas consomem cota ao entrar no processamento.
- Ao exceder: `429 RATE_LIMITED` com header `Retry-After`.

## 10. Autenticação

### 10.1 Token

- Gerado com `autm_` + bytes aleatórios.
- Armazenado apenas como hash SHA-256 e prefixo.
- Retornado em texto puro somente na criação e na rotação.
- Pode ser revogado/rotacionado sem alterar usuários.

### 10.2 Authorizer e matriz de isolamento

Estender `api-authorizer.ts` mantendo isolamento total entre credenciais:

| Credencial | Rota | Resultado |
|---|---|---|
| `autm_` | `POST /automations/{automationId}` da própria automação | permite |
| `autm_` | qualquer outra rota, método ou automationId diferente | nega |
| `atl_` | qualquer rota iniciada por `automations/` | nega |
| Cognito | qualquer rota iniciada por `automations/` | nega |
| `atl_` | rotas existentes | mantém regra atual |
| Cognito | rotas existentes | mantém regra atual |

Fluxo para `autm_`:

1. confirmar método `POST` e path `/automations/{automationId}`;
2. carregar a automação por `automationId` (`GetItem` em `AtlasBoardAutomations-${stage}`);
3. calcular SHA-256 do token recebido e comparar com `tokenHash` usando comparação em tempo constante;
4. negar se não existir, hash divergir ou path não bater com o item;
5. devolver no contexto:

```text
authType: automation
automationId
boardId
```

O handler de execução deve:

- exigir `authType === 'automation'`;
- rejeitar se `automationId` do contexto divergir do path;
- validar `enabled` e board não arquivado (authorizer permanece simples e sem leitura da tabela de boards).

A regra atual do authorizer para `atl_` deve passar a negar explicitamente `request.path.startsWith('automations/')`. Adicionar testes negativos com `atl_` write, Cognito e `autm_` de outra automação.

## 11. API

### 11.1 Rotas administrativas

**Decisão de roteamento:** não criar uma nova Lambda administrativa sob `/admin/boards/*`. O `serverless.yml` já possui `adminBoards` com `admin/boards/{proxy+}` e `method: any`. As rotas de automação serão adicionadas ao handler existente `backend/src/functions/admin-boards.ts`:

- incluir casos em `routeKey`;
- incluir `/automations` no cálculo de `boardRequirement`;
- adicionar extração de `automationId` em `pathParam`;
- injetar `BoardAutomationService` em `createAdminBoardsHandler`;
- ampliar a role `AdminBoardsLambdaRole` para as novas tabelas.

Rotas:

```text
GET    /admin/boards/{boardId}/automations
POST   /admin/boards/{boardId}/automations
GET    /admin/boards/{boardId}/automations/{automationId}
PUT    /admin/boards/{boardId}/automations/{automationId}
DELETE /admin/boards/{boardId}/automations/{automationId}
POST   /admin/boards/{boardId}/automations/{automationId}/rotate-token
POST   /admin/boards/{boardId}/automations/{automationId}/test
GET    /admin/boards/{boardId}/automations/{automationId}/executions
```

Regras:

- `GET` (listar/ver/execuções): `view` — membros do board;
- `POST`/`PUT`/`DELETE`/`rotate-token`/`test`: `manage` — owner/admin do board;
- `DELETE` desativa/revoga o token e remove a configuração; execuções históricas permanecem até o TTL;
- respostas nunca incluem `tokenHash`;
- `POST /test` executa em modo dry-run usando os previews do `BoardService` (§5.1): valida mapeamento, card/coluna, template e payload sem alterar o board; retorna `{ valid, resolved, changesPreview }` ou erros de validação;
- automação pertence a um único `boardId`; tentar acessar `automationId` de outro board retorna `404` ou `403` conforme o padrão de acesso do `admin-boards`.

### 11.2 Rota pública

```text
POST /automations/{automationId}
Authorization: Bearer autm_...
Content-Type: application/json
Idempotency-Key: <chave>
```

Resposta de sucesso: `200 OK`.

```json
{
  "executionId": "01J...",
  "status": "success",
  "action": "card.move",
  "operation": "moved",
  "cardId": "01J...",
  "result": {
    "fromColumnId": "01J...",
    "toColumnId": "01J..."
  }
}
```

### 11.3 Erros

| HTTP | Código | Quando |
|---|---|---|
| 400 | `VALIDATION_ERROR` | payload/mapeamento inválido, idempotência ausente |
| 401 | `UNAUTHORIZED` | handler chamado sem contexto `authType=automation` |
| 403 | API Gateway deny | token ausente/inválido/expirado ou de outra automação; o custom authorizer nega antes do handler |
| 403 | `AUTOMATION_DISABLED` | automação desativada |
| 403 | `BOARD_ARCHIVED` | board arquivado |
| 404 | `CARD_NOT_FOUND` | card inexistente para ação que exige card |
| 404 | `COLUMN_NOT_FOUND` | coluna inexistente/arquivada |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | mesma chave em execução |
| 409 | `IDEMPOTENCY_KEY_REUSED` | mesma chave com payload diferente |
| 429 | `RATE_LIMITED` | limite excedido |
| 500 | `INTERNAL_ERROR` | erro inesperado |
| 503 | `AUTOMATIONS_DISABLED` | kill switch global `BOARD_AUTOMATION_EXECUTION_ENABLED=false` |

Formato de erro:

```json
{
  "error": "VALIDATION_ERROR",
  "message": "Payload inválido",
  "fields": [
    { "field": "cardId", "message": "obrigatório" }
  ],
  "requestId": "..."
}
```

## 12. Modelo de dados

### 12.1 Tabela `AtlasBoardAutomations-${stage}`

Chave:

```text
PK: automationId
```

GSI:

```text
boardId-createdAt-index: PK boardId, SK createdAt
```

Atributos principais: `automationId`, `boardId`, `name`, `description`, `enabled`, `actionType`, `actionConfig`, `mapping`, `idempotencyConfig`, `rateLimitPerMinute`, `tokenHash`, `tokenPrefix`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`.

### 12.2 Tabela `AtlasBoardAutomationExecutions-${stage}`

Chave:

```text
PK: automationId
SK: EXEC#<createdAt>#<executionId> | IDEMP#<idempotencyKeyHash> | RATE#<epochMinute>
```

Atributos:

- execução: `executionId`, `boardId`, `actionType`, `status`, `httpStatus`, `cardId`, `operation`, `requestId`, `idempotencyKeyHash`, `requestPreview` sanitizado, `response`, `errorCode`, `errorMessage`, `durationMs`, `attemptId`, `recovered`, `createdAt`, `updatedAt`, `expiresAt`;
- idempotência: `idempotencyKeyHash`, `requestHash`, `status` (`in_progress`/`completed`/`failed`), `attemptId`, `leaseExpiresAt`, `operationCardId`, `executionId`, `response`, `expiresAt`;
- rate limit: `count`, `expiresAt` (120 s).

TTL: 30 dias para execuções e idempotência.

### 12.3 Sanitização do `requestPreview`

- Armazenar no preview apenas os valores efetivamente mapeados na requisição, nunca headers, `Authorization` ou token.
- Redigir campos sensíveis conhecidos por tipo de campo (`phone`, `email`, `file`, `files`) e qualquer campo cujo nome contenha `token`, `secret` ou `password`.
- Limitar o preview a 4 KB; se exceder, truncar e registrar `previewTruncated: true`.
- Em caso de dúvida, armazenar apenas `requestHash` e o resultado da execução, sem preview.
- Aplicar o mesmo limite ao erro de validação e evitar ecoar valores sensíveis na resposta HTTP.

## 13. Fluxo detalhado de execução

1. Authorizer valida `autm_`, matriz de isolamento e `automationId`; contexto `authType=automation`.
2. Handler confirma `authType === automation` e `automationId` do contexto igual ao path.
3. Carrega automação.
4. Verifica `enabled`.
5. Carrega board e verifica que não está arquivado.
6. Lê JSON bruto do body e extrai chave de idempotência (header ou body configurado).
7. Valida presença/formato da chave e JSON; calcula `idempotencyKeyHash = SHA-256(chave normalizada)`.
8. Calcula `requestHash` determinístico do payload/configuração (§8.4).
9. Consulta item `IDEMP#<idempotencyKeyHash>`:
   - item inexistente: segue como execução nova;
   - `completed` com mesmo `requestHash`: devolve resposta armazenada sem consumir rate limit;
   - `failed` com mesmo `requestHash`: devolve erro armazenado;
   - `requestHash` diferente: `409 IDEMPOTENCY_KEY_REUSED` sem executar;
   - `in_progress` com lease válido: `409 IDEMPOTENCY_IN_PROGRESS` + `Retry-After`;
   - `in_progress` com lease expirado: prepara retomada usando o mesmo `operationCardId` armazenado.
10. Aplica rate limit atômico para execução nova/retomada.
11. Resolve mapeamento e valida com preview/dry-run do `BoardService` (sem mutação).
12. Gera `operationCardId` se a ação for criar card; reserva ou renova idempotência com `leaseExpiresAt = now + 60s` e condição de `attemptId`.
13. Executa a ação via `BoardService` com contexto de automação e `operationCardId` quando aplicável.
14. Conclui idempotência com `status`/`response`/`executionId`.
15. Grava log de execução com `attemptId` e `recovered`.
16. Devolve resposta.

Em caso de falha:

- erro de validação antes da reserva: não grava idempotência;
- erro depois da reserva: atualiza idempotência para `failed` com resposta, grava execução e devolve erro;
- crash/timeout após a ação: a próxima tentativa com a mesma `Idempotency-Key` (mesmo `idempotencyKeyHash`) e mesmo `requestHash` encontra lease expirado e executa a retomada segura (§8.3), sem duplicar criação de card;
- erro inesperado: registrar log, devolver 500 sem vazar stack.

## 14. UI

### Aba “Automação” no board

Lista:

- nome;
- ação;
- ativo/inativo;
- última execução;
- total de execuções;
- taxa de sucesso;
- menções de token configurado.

Ações:

- nova automação;
- editar;
- testar (dry-run);
- rotacionar token;
- ativar/desativar;
- excluir;
- ver execuções.

### Wizard

1. Dados básicos: nome, descrição.
2. Ação: selecionar tipo.
3. Configuração: coluna, template, labels, responsáveis fixos.
4. Mapeamento: tabela de origem → destino com obrigatório/padrão.
5. Idempotência: header ou campo do body.
6. Limite por minuto.
7. Revisão e teste dry-run.
8. Publicação: mostrar URL, token uma única vez e exemplo de chamada.

### Execuções

- filtros: status, período, cardId;
- paginação;
- detalhe com payload sanitizado, resposta e erro;
- nunca exibir token nem hash.

### Permissões

- owner/admin: gerenciar automações, rotacionar token, testar, excluir;
- write/read membros: visualizar automações e execuções;
- não membro: sem acesso.

## 15. Arquivos previstos

Backend:

```text
backend/src/shared/board-automation/types.ts
backend/src/shared/board-automation/validation.ts
backend/src/shared/board-automation/errors.ts
backend/src/shared/board-automation/repository.ts
backend/src/shared/board-automation/dynamo-repository.ts
backend/src/shared/board-automation/service.ts
backend/src/shared/board-automation/mapping.ts
backend/src/shared/board-automation/testing/memory-repository.ts
backend/src/functions/admin-boards.ts
backend/src/functions/automation-execute.ts
backend/src/functions/api-authorizer.ts
backend/src/shared/core/tables.ts
backend/src/shared/core/env.ts
backend/src/shared/board/types.ts
backend/src/shared/board/service.ts
backend/src/shared/board/notification-event.ts
backend/serverless.yml
```

Frontend:

```text
frontend/src/features/admin/boards/components/board-settings.tsx (aba Automação em Configurar quadro)
frontend/src/features/admin/boards/components/automation-panel.tsx
frontend/src/services/board-automations.ts (usa api.ts)
```

Testes backend:

```text
backend/src/shared/board-automation/board-automation.test.ts
backend/src/functions/automation-handler.test.ts
backend/src/functions/automation-execute.test.ts
backend/src/functions/api-authorizer.test.ts
```

Testes frontend: a UI atual não possui teste automatizado próprio; a cobertura existente é dos componentes compartilhados do portal admin. A adição de testes dedicados de `automation-panel.tsx` permanece pendente.

## 16. Infraestrutura e configuração

### 16.1 Variáveis de ambiente

Adicionar em `backend/src/shared/core/env.ts`:

```text
BOARD_AUTOMATIONS_TABLE          → AtlasBoardAutomations-${stage}
BOARD_AUTOMATION_EXECUTIONS_TABLE → AtlasBoardAutomationExecutions-${stage}
BOARD_AUTOMATION_EXECUTION_ENABLED → true/false (kill switch global)
```

Expor no `provider.environment` do `serverless.yml` e registrar em `backend/src/shared/core/tables.ts` (`Tables.BOARD_AUTOMATIONS`, `Tables.BOARD_AUTOMATION_EXECUTIONS`).

### 16.2 Tabelas

- `AtlasBoardAutomations-${stage}`: PK `automationId`; GSI `boardId-createdAt-index`.
- `AtlasBoardAutomationExecutions-${stage}`: PK `automationId`, SK composta (`EXEC#`, `IDEMP#`, `RATE#`), TTL habilitado.

### 16.3 Funções e IAM

- **Não criar função admin nova.** Ampliar `AdminBoardsLambdaRole` para:
  - `AtlasBoardAutomations-${stage}`: `GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query`;
  - `AtlasBoardAutomationExecutions-${stage}`: `GetItem`, `PutItem`, `UpdateItem`, `Query`.
- **Nova função `automationExecute`** (`POST /automations/{automationId}`) com role própria:
  - `AtlasBoardAutomations-${stage}`: `GetItem`;
  - `AtlasBoardAutomationExecutions-${stage}`: `GetItem`, `PutItem`, `UpdateItem`, `Query`;
  - `AtlasBoards-${stage}` e `AtlasBoardItems-${stage}`: leitura/escrita necessária ao `BoardService`;
  - logs básicos.
- **Estender `ApiAuthorizerLambdaRole`** com `dynamodb:GetItem` em `AtlasBoardAutomations-${stage}`.
- Rota pública com `authorizer: CUSTOM ApiGatewayAuthorizer`; `cors: false` (server-to-server).
- Throttling de API Gateway compatível com limite máximo de 300/min; rate limit por automação é aplicado no DynamoDB.
- Logs sem token, hash ou payload não sanitizado.
- `serverless-notifications.yml` não precisa de alteração; o stream existente de `AtlasBoardItems` continua disparando notificações e integrações.

## 17. Testes

### Cobertura automatizada atual

- `board-automation.test.ts`: criação, dry-run sem mutação, `card.create`, replay de idempotência, rejeição de payload diferente, chave obrigatória, validação que não consome chave, `card.upsert`, `card.move` e ator de notificação.
- `automation-handler.test.ts`: rotas administrativas de criar/listar/dry-run.
- `automation-execute.test.ts`: handler público converte `ValidationError` em `400 VALIDATION_ERROR` com `fields`.
- `api-authorizer.test.ts`: parsing e restrição de método/path para `autm_` (`POST /automations/{id}` apenas), política de hash permitindo/negando e negação de `atl_` em `automations/*`.
- Testes existentes de `BoardService` continuam cobrindo criação, atualização, movimento e arquivamento de cards.

Validação de integração executada diretamente no ambiente AWS de dev: tabelas/GSI/TTL, rate limit (2 permitidas, terceira 429), concorrência com lease expirado (duas execuções simultâneas, mesmo resultado e um único card), permissões de membro (GET permitido, POST negado com 403) e rotação de token (token antigo negado, novo aceito). Os dados de teste foram removidos ao final.

Ainda não há esses cenários como testes automatizados de integração no repositório; a validação acima foi operacional em dev. Testes unitários de UI cobrem listagem, dry-run, rotação de token e erro de permissão.

### Autorização e rotas

- `admin-boards.ts` roteia corretamente todas as rotas `/admin/boards/{boardId}/automations...` sem conflito com o catch-all.
- Owner/admin gerencia; membros `write`/`read` apenas visualizam; não membros recebem negação.
- `autm_` só funciona em `POST /automations/{automationId}` da própria automação.
- `atl_` write e Cognito são negados em `automations/*`.
- `autm_` é negado em rotas administrativas e em automationId de outra automação.
- Handler rejeita `authType` diferente de `automation`.
- Token criado uma vez, hash armazenado, rotação invalida token antigo.

### Ações e validação

- Cada ação P0 com payload fixo e payload mapeado.
- `card.upsert`: cardId existente atualiza; cardId ausente cria; cardId inexistente cria; retorno informa operação.
- `card.update/move/archive` com card inexistente retorna 404.
- Coluna arquivada/inexistente retorna erro.
- Campos de template inválidos/opções inválidas retornam 400.
- Preview/dry-run de cada ação não chama `putItem`, `updateItem` nem `touchBoard` e retorna as mesmas validações da escrita.

### Idempotência, rate limit e falhas

- Repetição com mesma `Idempotency-Key` (mesmo `idempotencyKeyHash`) e mesmo `requestHash` retorna resposta armazenada sem consumir rate limit.
- Payload diferente com mesma `Idempotency-Key` encontra o mesmo item `IDEMP#<idempotencyKeyHash>`, retorna `409 IDEMPOTENCY_KEY_REUSED` e não executa ação nem cria novo item.
- `requestPreview` remove headers/token e campos sensíveis, respeita limite de 4 KB e marca `previewTruncated` quando aplicável.
- Chave em andamento com lease válido retorna 409 + `Retry-After`.
- Lease expirado: retomada recupera `operationCardId` existente sem duplicar card.
- Crash entre execução e conclusão é simulado e testado.
- `now` não altera o hash da mesma requisição.
- Duas execuções concorrentes com a mesma chave: apenas uma assume a reserva.
- Rate limit retorna 429 com `Retry-After`.
- Validação de entrada antes da reserva não consome a chave.

### Integrações e UI

- Histórico do card registra automação com `actorType/automationId/automationName`.
- `notification-event.ts` resolve `actorLabel` como `Automação "<nome>"`.
- Notificação e webhook de saída recebem o ator correto.
- Ação gera evento de stream e dispara integração/notificação conforme regras existentes.
- Board arquivado, automação desativada e kill switch global bloqueiam execução; kill switch retorna `503 AUTOMATIONS_DISABLED`.
- Sem rota ou ação de exclusão permanente.
- Testes de UI implementados em `automation-panel.test.tsx`: listagem de automações e execução de dry-run pela interface.
- Comandos de verificação: `tsc --noEmit` e `npm test` no backend (`72` testes na última execução local); `npx tsc --noEmit` e `npx vitest run` no frontend (`28` testes na última execução local).

## 18. Riscos

- Loop entre integração de saída e automação externa: mitigar com idempotência obrigatória, rate limit, logs claros e possibilidade de desativar automação/kill switch; avaliar flag de silenciar integrações em fase futura.
- Execuções síncronas podem sofrer timeout de API Gateway: ações de card são rápidas, mas manter limite de payload e monitorar duração.
- Concorrência em movimento de cards: usar validações atuais do BoardService e aceitar a última escrita; documentar.
- PII em logs: sanitizar payload, limitar tamanho e reter por 30 dias.
- Vazamento de token: armazenar só hash, exibir uma vez, permitir rotação/revogação e negar `atl_` na rota pública.
- Idempotência presa após crash: mitigada por lease de 60 s, `operationCardId` e retomada condicional; monitorar `in_progress` expirado.
- Eventos de automação disparando notificações inesperadas: comportamento aprovado; documentar e testar ator.

## 19. Critérios de aceite

1. Owner/admin cria automação em um board existente pela aba do board.
2. Token é exibido uma única vez e autentica somente a própria automação; `atl_`/Cognito não acessam a rota pública.
3. Aplicação externa executa `card.create`, `card.update`, `card.move`, `card.archive` e `card.upsert`.
4. `card.upsert` respeita a semântica de `cardId` opcional.
5. Retry com mesma chave não duplica criação nem repete efeito, inclusive após crash/timeout.
6. Rate limit funciona e não bloqueia replay de idempotência concluída.
7. Logs de execução e histórico do card mostram a automação; notificações e webhooks exibem `Automação "<nome>"`.
8. Notificações e integrações de saída existentes continuam funcionando.
9. Dry-run valida sem alterar o board.
10. Não existe endpoint de exclusão permanente na v1.
11. Testes automatizados passam no backend e frontend.
12. Alarmes de erros/throttles e documentação operacional estão publicados; as demais métricas estão documentadas como inspeção manual/logs.

## 20. Operação, documentação e rollback

### 20.1 Observabilidade

Implementado no `serverless.yml`:

- `AutomationExecuteErrorsAlarm`: erros da Lambda `automationExecute`;
- `AutomationExecuteThrottlesAlarm`: throttles da Lambda `automationExecute`;
- tópico SNS `BoardAutomationAlarmTopic` com assinatura de e-mail configurável por `BOARD_AUTOMATION_ALARM_EMAIL`.

Não implementado como alarme automático (inspeção por logs/métricas/execuções):

- taxa de respostas 5xx e 429;
- duração p95/p99;
- contagem de execuções `failed`;
- itens `IDEMP#` em `in_progress` com lease expirado;
- falhas de autorização/negações inesperadas.

Logs da função pública registram erro inesperado; execuções ficam disponíveis no histórico da automação. Logs não devem incluir token, hash ou payload sensível.

### 20.2 Kill switch e rollback

- `BOARD_AUTOMATION_EXECUTION_ENABLED=false` faz a rota pública responder `503 AUTOMATIONS_DISABLED` sem executar ações.
- Cada automação também pode ser desativada individualmente pelo admin.
- Em emergência, remover/desabilitar a rota pública no deploy mantém os dados e configurações preservados.
- Ordem de deploy: tabelas/roles → handler admin/rotas admin → authorizer + função pública → UI.
- Rollback não exige migração destrutiva; tabelas novas podem permanecer.

### 20.3 Documentação

- Atualizar `README.md` com a funcionalidade e permissões.
- Criar contrato de API e exemplos `curl` em `docs/board-automations-api.md`.
- Criar runbook operacional em `docs/runbooks/board-automations.md` (rotacionar token, desativar automação, kill switch, investigar falhas, idempotência presa, alarmes).
- Atualizar `CHANGELOG.md` e este plano ao concluir.

## 21. Fases de entrega

1. Modelos, validação, repositório DynamoDB, preview/dry-run no `BoardService` e testes de domínio.
2. Rotas administrativas dentro de `admin-boards.ts`, tokens, auditoria, permissões e testes.
3. Matriz de autorização + função pública `automationExecute` com ações P0.
4. Idempotência com lease/retomada, rate limit, logs de execução, kill switch e testes de concorrência.
5. Ator de automação no histórico e nos consumidores de stream; testes de notificação/webhook.
6. UI da aba Automação e tela de execuções.
7. Documentação, alarmes, teste integrado em dev e rollout em PRD.
