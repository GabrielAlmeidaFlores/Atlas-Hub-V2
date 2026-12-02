# 2026-12-02 — Integrações dinâmicas por webhook em boards

**Status:** implementado no working tree; pendente de validação integrada, commit e deploy. Revisão manual concluída em 2026-12-02.
**Feature:** integrações configuráveis por board para envio de eventos de cards via webhook.
**Changelog:** [`CHANGELOG.md`](../../CHANGELOG.md).
**Branch de implementação:** `develop`.
**Escopo:** webhooks apenas; WhatsApp e outros conectores ficam fora desta entrega.

## 1. Objetivo

Permitir que owner ou admin de um board crie integrações independentes para receber eventos de cards em um endpoint HTTPS externo.

A integração deve ser configurável sem deploy: eventos, filtros, campos do card, links de arquivo, URL de destino e segredo são definidos pela interface.

O fluxo de criação, alteração, movimentação, arquivamento ou remoção de cards não pode ficar dependente da disponibilidade do serviço externo.

## 2. Comportamento atual verificado

O board já possui:

- Cards armazenados na tabela `AtlasBoardItems`.
- Streams habilitados na tabela.
- Extração de eventos de card em `backend/src/shared/board/notification-event.ts`.
- Dispatcher em `backend/src/functions/board-notification-dispatcher.ts`.
- Fila FIFO, DLQ e worker de e-mail no stack `atlas-hub-notifications`.
- Configuração de e-mail em `notificationRules`, embutida no board.
- Regras de permissão por papel do board: `owner`, `admin`, `write` e `read`.

O fluxo atual de e-mail é:

`AtlasBoardItems Stream → boardNotificationDispatcher → SQS FIFO → boardNotificationWorker → Resend`

A integração por webhook será um caminho paralelo, com fila e worker próprios, para não misturar falha de webhook com falha de e-mail.

## 3. Requisitos funcionais

- Owner e admin do board podem criar, editar, testar e excluir integrações.
- O papel `write`, incluindo o perfil Marketing, não pode gerenciar integrações.
- A integração pode ser ativada e desativada.
- A integração recebe um nome e uma URL HTTPS.
- O usuário escolhe os eventos que disparam a integração.
- O usuário pode filtrar por uma ou mais colunas.
- O usuário pode filtrar por uma ou mais labels.
- O usuário pode escolher individualmente quais campos do card serão enviados.
- Campos de arquivo podem ser incluídos como links assinados com validade de uma hora.
- O payload inclui metadados do board, card, evento, ator, horário e alterações.
- O envio é autenticado por HMAC SHA-256.
- O envio tem retry e DLQ.
- Cada tentativa fica registrada no DynamoDB.
- O histórico de entregas fica disponível por 30 dias.
- A tela mostra a última entrega e o histórico paginado por integração.
- O botão de teste envia um payload de exemplo sem alterar cards.

## 4. Requisitos não funcionais

- O evento não pode ser perdido se o serviço externo estiver indisponível.
- A criação e edição de card não podem aguardar o webhook.
- A configuração deve ser lida no processamento, não congelada no frontend.
- O segredo HMAC nunca deve ser retornado em listagens ou logs.
- URLs privadas, locais ou não HTTPS não podem ser usadas em produção.
- O payload deve respeitar limite de tamanho da fila SQS.
- O histórico deve ter TTL de 30 dias.
- O consumidor deve conseguir deduplicar por `deliveryId`.
- Toda a nova infraestrutura (tabela de entregas, fila, DLQ e worker) fica no stack de notifications, sem aumentar o stack principal.

## 5. Decisões fechadas

| Tema | Decisão |
|---|---|
| Escopo | Webhook; WhatsApp fora |
| Gestão | Owner e admin do board |
| Marketing `write` | Não gerencia integrações |
| Eventos | CARD_CREATED, CARD_UPDATED, CARD_MOVED_TO_COLUMN, CARD_ARCHIVED, CARD_REMOVED |
| Filtros | Coluna e label na primeira versão |
| Campos do card | Seleção individual por integração |
| Arquivos | Link assinado de 1 hora, sem binário |
| Histórico | DynamoDB, 30 dias, exibido na interface |
| Segredo | HMAC SHA-256, exibido uma única vez na criação |
| Fila | FIFO separada no stack de notifications |
| Retry | Até 5 tentativas, DLQ |
| URL | HTTPS obrigatória em produção |
| Payload | Versionado, com campos selecionados |

## 6. Arquitetura

```text
DynamoDB Stream AtlasBoardItems
        |
        v
boardNotificationDispatcher
        |-- e-mail: BoardNotificationQueue -> boardNotificationWorker -> Resend
        |
        `-- webhook: BoardIntegrationQueue -> boardIntegrationWorker -> HTTPS
                                                        |
                                                        v
                                             AtlasBoardIntegrationDeliveries
```

O dispatcher continua sendo o único consumidor do stream.

O dispatcher:
- extrai o evento do card;
- carrega as integrações ativas do board;
- aplica evento, coluna e label;
- enfileira uma mensagem por integração compatível.

O worker:
- carrega a configuração atual da integração;
- monta o payload com os campos escolhidos;
- gera links assinados para os arquivos selecionados;
- assina o corpo com o segredo;
- faz POST com timeout;
- registra o resultado;
- relança o erro para retry quando aplicável.

### 6.1 Extração de dados do evento

O `CardStreamEvent` atual não contém todos os dados necessários para selecionar campos e labels. Ele deve ser estendido em `backend/src/shared/board/notification-event.ts` para incluir, a partir da imagem correta do stream:

- `fieldValues`
- `labelIds`
- `assigneeEmails`
- `templateId`
- `createdAt`
- `updatedAt`

Regras da imagem:

- `CARD_CREATED` e `CARD_UPDATED`: usar `NewImage`.
- `CARD_MOVED_TO_COLUMN`: usar `NewImage` e manter `fromColumnId` da imagem anterior.
- `CARD_ARCHIVED`: usar `NewImage`, que contém `archivedAt`.
- `CARD_REMOVED` por remoção física (`REMOVE`): usar `OldImage`.
- `CARD_REMOVED` por remoção lógica (`MODIFY` com `removedAt`): usar `NewImage` para os dados atuais e `OldImage` apenas para a coluna anterior.

O dispatcher deve aplicar filtros de coluna e label usando esses dados. O worker deve conseguir montar o payload de campos selecionados também para remoção. Em remoção física, o snapshot antigo é a fonte; em remoção lógica, o snapshot novo contém o estado atual.

### 6.2 Semântica de resposta e retry

O worker deve classificar a resposta HTTP assim:

| Resposta | Resultado |
|---|---|
| 2xx | Sucesso; registra `success` |
| 3xx | Falha permanente; não segue redirecionamento |
| 400–499, exceto 408, 425 e 429 | Falha permanente; registra `failed` e não retenta |
| 408, 425, 429 | Falha retentável |
| 5xx | Falha retentável |
| Timeout, erro DNS ou erro de rede | Falha retentável |

O worker deve usar timeout de 10 segundos e não seguir redirecionamentos automaticamente.

A fila deve permitir até 5 tentativas. Depois disso, a mensagem vai para a DLQ, a entrega recebe status `dead_letter` e o erro fica registrado no DynamoDB.

Retries podem gerar novos links assinados para arquivos e devem preservar o mesmo `deliveryId` para idempotência.

## 7. Modelo de dados

### Integração

Armazenar como item na `AtlasBoardItems`:

```text
boardId: <board-id>
itemKey: INTEGRATION#<integration-id>
```

Atributos:

```ts
interface BoardIntegrationRecord {
  readonly boardId: string;
  readonly integrationId: string;
  readonly name: string;
  readonly type: 'webhook';
  readonly enabled: boolean;
  readonly url: string;
  readonly secret: string;
  readonly events: readonly BoardNotificationEvent[];
  readonly filters: {
    readonly columnIds: readonly string[];
    readonly labelIds: readonly string[];
  };
  readonly include: {
    readonly cardFields: boolean;
    readonly fieldIds: readonly string[];
    readonly labels: boolean;
    readonly assignees: boolean;
    readonly description: boolean;
    readonly changedFields: boolean;
    readonly fileLinks: boolean;
  };
  readonly createdAt: string;
  readonly createdBy: string;
  readonly updatedAt: string;
  readonly lastDelivery?: {
    readonly deliveryId: string;
    readonly status: 'success' | 'failed' | 'dead_letter';
    readonly httpStatus?: number;
    readonly attemptedAt: string;
    readonly error?: string;
  };
}
```

A listagem da API deve omitir `secret`.

### Evento estendido do stream

```ts
interface CardStreamEvent {
  readonly eventId: string;
  readonly event: BoardNotificationEvent;
  readonly boardId: string;
  readonly cardId: string;
  readonly cardTitle: string;
  readonly cardDescription?: string;
  readonly columnId: string;
  readonly fromColumnId?: string;
  readonly templateId?: string;
  readonly fieldValues?: Readonly<Record<string, unknown>>;
  readonly labelIds?: readonly string[];
  readonly assigneeEmails?: readonly string[];
  readonly changedFieldKeys?: readonly string[];
  readonly actorLabel?: string;
  readonly occurredAt?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}
```

O evento deve ser suficiente para montar o payload sem consultar novamente um card removido. Para cards ativos, a leitura atual do board pode complementar dados, mas o stream continua sendo a fonte do evento.

### Histórico de entregas

Criar a tabela `AtlasBoardIntegrationDeliveries` no stack de notifications.

Chave:

```text
integrationId (HASH)
deliveryId (RANGE)
```

Atributos:

```ts
interface IntegrationDeliveryRecord {
  readonly integrationId: string;
  readonly deliveryId: string;
  readonly boardId: string;
  readonly cardId: string;
  readonly event: BoardNotificationEvent;
  readonly status: 'pending' | 'success' | 'failed' | 'dead_letter';
  readonly httpStatus?: number;
  readonly attempts: number;
  readonly error?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: number;
}
```

`expiresAt` deve ser TTL de 30 dias.

A tabela deve ter TTL habilitado em `expiresAt`.

## 8. API

Adicionar rotas no handler `admin-boards`, com requisito de acesso `manage` no board:

- `GET /admin/boards/{boardId}/integrations`
- `POST /admin/boards/{boardId}/integrations`
- `PUT /admin/boards/{boardId}/integrations/{integrationId}`
- `DELETE /admin/boards/{boardId}/integrations/{integrationId}`
- `POST /admin/boards/{boardId}/integrations/{integrationId}/test`
- `GET /admin/boards/{boardId}/integrations/{integrationId}/deliveries`

Regras:

- Marketing `write` recebe 403.
- Owner/admin do board pode executar todas.
- A criação gera um segredo aleatório e o retorna apenas nessa resposta.
- A edição nunca retorna o segredo.
- O teste executa o envio pelo mesmo caminho de payload e registra uma entrega de teste.
- O teste retorna `deliveryId` e o status final da tentativa síncrona.
- O payload de teste usa `test: true`, dados fictícios de card e os campos configurados.
- O teste usa o mesmo payload helper do worker, mas é executado de forma síncrona para mostrar o resultado imediato.
- A interface mostra o resultado do teste e atualiza a lista de integrações.
- O histórico retorna no máximo 50 registros por página.

## 9. Validação

Adicionar schemas em `backend/src/shared/board/validation.ts`:

- nome: 2 a 80 caracteres;
- URL: HTTPS, sem host local ou privado em produção;
- pelo menos um evento;
- colunas existentes no board;
- labels existentes no board;
- fieldIds existentes no template;
- no máximo 20 colunas, 20 labels e 50 campos;
- `fileLinks` exige ao menos um campo do tipo `file` ou `files`;
- campos do card limitados a 180 KB.

O backend deve validar novamente tudo que vem da interface.

## 10. Filtros

- Evento precisa estar na lista de eventos da integração.
- Se `columnIds` estiver preenchido, o card precisa estar em uma das colunas.
- Em `CARD_MOVED_TO_COLUMN`, a coluna considerada é a de destino.
- Em `CARD_ARCHIVED` e `CARD_REMOVED`, a coluna considerada é a anterior.
- Se `labelIds` estiver preenchido, o card precisa ter pelo menos uma das labels.
- Filtros de campo ficam fora desta entrega.

## 11. Payload

```json
{
  "schemaVersion": 1,
  "event": "CARD_UPDATED",
  "deliveryId": "2026-12-02T12:00:00.000Z-sha256-event-integration",
  "integrationId": "integration-id",
  "occurredAt": "2026-12-02T12:00:00.000Z",
  "board": {
    "id": "board-id",
    "name": "Leads Incorporadores"
  },
  "card": {
    "id": "card-id",
    "title": "Nome do lead",
    "description": "Descrição opcional",
    "columnId": "column-id",
    "columnName": "Reunião agendada",
    "changedFields": ["title", "field:phone"],
    "labels": [{ "id": "label-id", "name": "Quente" }],
    "assignees": ["email@empresa.com"],
    "fields": {
      "field-id": {
        "label": "Telefone",
        "type": "phone",
        "value": "+5511999999999"
      },
      "file-field-id": {
        "label": "Documento",
        "type": "file",
        "value": {
          "name": "documento.pdf",
          "size": 12345,
          "contentType": "application/pdf",
          "url": "https://...",
          "expiresAt": "2026-12-02T13:00:00.000Z"
        }
      }
    }
  },
  "actor": {
    "label": "email@empresa.com"
  }
}
```

`description`, `labels`, `assignees`, `fields` e `changedFields` só aparecem conforme configuração.

## 12. Headers e assinatura

Enviar:

- `Content-Type: application/json`
- `X-Atlas-Event: CARD_UPDATED`
- `X-Atlas-Delivery: <deliveryId>`
- `X-Atlas-Timestamp: <iso>`
- `X-Atlas-Signature: sha256=<hmac>`

A assinatura deve ser HMAC SHA-256 do corpo bruto, usando o segredo da integração.

O consumidor deve validar assinatura, timestamp e deduplicar por `X-Atlas-Delivery`.

## 13. Arquivos

Os links devem ser gerados no worker, imediatamente antes do envio.

- URL assinada com validade de 3600 segundos.
- Campo de arquivo individual: objeto com metadados e URL.
- Campo de múltiplos arquivos: array.
- O worker valida que a chave começa com `boards/`.
- O bucket usado é `atlas-hub-documents-${stage}`.
- A role do worker precisa de `s3:GetObject` apenas em `boards/*`.
- Retry após expiração deve gerar uma nova URL.
- Arquivo inexistente deve resultar em `value: null` e registro no erro da entrega, sem impedir os demais campos.

## 14. UI

Adicionar a aba `Integrações` em `frontend/src/features/admin/boards/components/board-settings.tsx`.

A aba deve ser exibida apenas quando o usuário pode gerenciar o board.

Lista:

- nome;
- URL;
- status ativo/inativo;
- eventos;
- última tentativa;
- último status;
- botões testar, editar, excluir e ver histórico.

Modal de criação/edição:

- nome;
- URL;
- ativo;
- checkboxes dos cinco eventos;
- seleção de colunas;
- seleção de labels;
- checkbox para labels no payload;
- checkbox para responsáveis;
- checkbox para descrição;
- checkbox para campos alterados;
- checkbox para incluir campos do card;
- seleção individual dos campos;
- checkbox para links de arquivos;
- aviso sobre dados sensíveis;
- botão testar;
- botão salvar.

Após criar, mostrar o segredo uma única vez e permitir copiar.

Histórico:

- modal paginado;
- data, status, HTTP, tentativas e erro;
- não exibir payload completo nem segredo.

## 15. Arquivos previstos

Backend:

- `backend/src/shared/board/types.ts`
- `backend/src/shared/board/validation.ts`
- `backend/src/shared/board/service.ts`
- `backend/src/shared/board/repository.ts`
- `backend/src/functions/admin-boards.ts`
- `backend/src/shared/board/notification-event.ts`
- `backend/src/shared/board/integration-payload.ts` (novo)
- `backend/src/shared/board/integration-delivery.ts` (novo)
- `backend/src/functions/board-notification-dispatcher.ts`
- `backend/src/functions/board-integration-worker.ts` (novo)
- `backend/src/shared/core/env.ts`
- `backend/src/shared/core/tables.ts`
- `backend/serverless.yml`
- `backend/serverless-notifications.yml`

Frontend:

- `frontend/src/types/domain.ts`
- `frontend/src/services/boards.ts`
- `frontend/src/features/admin/boards/components/board-settings.tsx`
- `frontend/src/features/admin/boards/components/board-integrations.tsx` (novo)
- `frontend/src/features/admin/boards/components/board-integration-modal.tsx` (novo)
- `frontend/src/features/admin/boards/components/board-integration-deliveries.tsx` (novo)
- testes correspondentes em `frontend/src/features/admin/boards/components/*.test.tsx`

Documentação:

- `CHANGELOG.md`
- este plano
- `README.md` ou documentação operacional, se a configuração exigir instrução de uso.

## 16. Infraestrutura

Stack principal:

- variável `BOARD_INTEGRATION_DELIVERIES_TABLE`;
- permissões de leitura/escrita para `admin-boards` via ARN da tabela;
- sem recursos de fila ou worker.

Stack de notifications:

- tabela `AtlasBoardIntegrationDeliveries` com TTL em `expiresAt`;
- fila FIFO `BoardIntegrationQueue`;
- DLQ;
- worker `boardIntegrationWorker`;
- tópico SNS `BoardIntegrationAlarmTopic`;
- alarmes `BoardIntegrationDlqAlarm` e `BoardIntegrationWorkerErrorsAlarm`;
- inscrição opcional por e-mail via `OPS_ALERT_EMAIL`;
- permissões SQS e S3;
- variáveis `BOARD_INTEGRATION_DELIVERIES_TABLE`, `BOARD_INTEGRATION_QUEUE_URL`, `BOARD_ITEMS_TABLE`, `BOARDS_TABLE`, `DOCUMENTS_BUCKET`;
- leitura da tabela de entregas;
- leitura da fila;
- escrita e atualização na tabela de entregas;
- `s3:GetObject` em `boards/*`;
- `dynamodb:GetItem`, `Query` em `AtlasBoardItems` para carregar a integração;
- `dynamodb:UpdateItem` em `AtlasBoardItems` para atualizar `lastDelivery`.

A tabela fica no stack de notifications para não estourar o limite do stack principal. O `admin-boards` usa o nome da tabela por ambiente e o ARN para IAM. A ordem de deploy garante que a tabela exista antes do uso da API de histórico e do worker.

Ordem de deploy:

1. Stack de notifications com tabela, fila e worker.
2. Stack principal com a API CRUD.
3. Frontend.
4. Teste de integração em dev.

## 17. Tarefas de implementação

1. Estender `CardStreamEvent` e a extração do stream para carregar campos, labels, responsáveis, template e imagem correta por evento. Completar quando todos os cinco eventos gerarem snapshots corretos.
2. Adicionar tipos, schemas e métodos de CRUD das integrações na camada de board. Completar quando owner/admin puderem criar, listar, editar e excluir; marketing `write` receber 403.
3. Adicionar as rotas e validações em `admin-boards`. Completar quando todos os contratos de API estiverem cobertos por testes.
4. Adicionar a tabela, TTL, fila, worker e permissões no stack de notifications. Completar quando a tabela estiver ACTIVE e acessível pelo `admin-boards` e pelo worker.
5. Adicionar fila, DLQ, worker, HMAC, S3 e integração com a tabela no stack de notifications. Completar quando um POST de teste chegar ao destino e for registrado.
6. Adicionar a aba de integrações, modal, seleção de campos, histórico e teste no frontend. Completar quando owner/admin conseguirem operar tudo pela interface.
7. Adicionar testes de backend, frontend e integração descritos na seção 18. Completar quando os casos de sucesso, falha, autorização e retry passarem.
8. Atualizar `CHANGELOG.md`, este plano e documentação operacional. Completar quando a criação, assinatura e DLQ estiverem documentadas.

## 18. Testes

Backend:

- criação com URL inválida;
- criação sem evento;
- filtro por coluna inexistente;
- filtro por label inexistente;
- campo inexistente;
- gestão por owner/admin permitida;
- gestão por marketing `write` negada;
- sinal HMAC gerado corretamente;
- filtro por coluna de destino em movimentação;
- filtro por labels;
- payload sem campos quando desativado;
- payload com campos selecionados;
- arquivo convertido em URL assinada;
- expiração de URL em retry;
- registro de sucesso, falha permanente e dead letter no DynamoDB;
- TTL de 30 dias;
- retry e DLQ;
- classificação de 2xx, 3xx, 4xx permanente, 408/425/429, 5xx e timeout;
- payload de CARD_REMOVED em remoção física usando OldImage;
- filtro por label usando o snapshot do evento.

Frontend:

- aba Integrações visível apenas para owner/admin;
- criação e edição;
- segredo exibido uma vez;
- seleção de eventos, colunas, labels e campos;
- erro de URL inválida;
- histórico paginado;
- teste de integração.

Integração:

- criar webhook temporário;
- criar card e confirmar POST;
- atualizar card e confirmar `CARD_UPDATED`;
- mover card e confirmar coluna de destino;
- arquivar e remover;
- confirmar assinatura;
- confirmar entrega registrada no DynamoDB;
- confirmar histórico na interface.

## 19. Riscos

| Risco | Severidade | Mitigação |
|---|---|---|
| Vazamento de PII em payload | Alto | Campos opt-in; padrão sem dados do card; sem binário |
| SSRF em URL de webhook | Alto | HTTPS, bloqueio de IP privado/local, timeout |
| Segredo exposto | Alto | Retorno único; listagem redigida; sem logs |
| URL de arquivo expirada | Médio | Gerar no worker; renovar a cada tentativa |
| Payload acima do limite SQS | Médio | Campos do card limitados a 180 KB; validação na criação/edição |
| Webhook lento derrubar worker | Médio | Timeout 10s; SQS visibility; retry |
| Duplicidade de entregas | Médio | deliveryId idempotente e header |
| Integração excluída durante retry | Baixo | Worker trata configuração ausente como falha permanente |
| Aumento do stack principal | Baixo | Nenhum resource novo; tabela, fila e worker no stack separado |

## 20. Fora do escopo

- WhatsApp.
- Slack, CRM, ERP ou conectores nativos.
- Filtros por valor de campo.
- Transformação customizada de payload.
- Headers customizados.
- Autenticação OAuth no destino.
- Disparo em massa.
- Histórico maior que 30 dias.
- CloudWatch como fonte de histórico de entregas.

## 21. Critérios de aceite

- Owner/admin consegue criar uma integração ativa por webhook.
- Marketing `write` recebe negação ao tentar gerenciar.
- Eventos de criação, alteração, movimentação, arquivamento e remoção geram entregas.
- Filtros por coluna e label funcionam.
- Campos escolhidos aparecem no payload; os não escolhidos não aparecem.
- Arquivos selecionados geram URLs assinadas válidas por uma hora.
- Assinatura HMAC é aceita pelo consumidor de teste.
- Falhas geram retry, DLQ e registro no DynamoDB.
- Respostas 4xx permanentes não são retentadas; 408, 425, 429, 5xx e rede são retentáveis.
- Histórico aparece na interface e expira em 30 dias.
- O botão de teste retorna um deliveryId e aparece no histórico.
- Nenhum payload contém segredo.
- O fluxo de cards não depende do serviço externo.

## 22. Rollback e operação

Como a mudança é aditiva, o rollback não exige migração destrutiva:

- desativar a integração pela interface ou remover a fila do dispatcher;
- manter a tabela de entregas e as configurações antigas;
- reverter o frontend para esconder a aba;
- reverter as rotas da API;
- deixar a fila e a DLQ sem novos consumidores;
- preservar os registros de entrega até o TTL.

O deploy deve ser feito primeiro no stack de notifications (tabela, fila e worker), depois no stack principal (API) e depois no frontend. Se o worker falhar, a criação/edição de cards continua funcionando e as entregas ficam na fila para retry.

Documentação operacional deve incluir:

- como criar uma integração;
- como validar a assinatura HMAC;
- como consultar a DLQ;
- como reprocessar uma entrega;
- como desativar uma integração com falha;
- como interpretar `lastDelivery`.

## 23. Estado

Plano pronto para revisão técnica antes da implementação. Nenhum arquivo de aplicação foi alterado por este plano.
