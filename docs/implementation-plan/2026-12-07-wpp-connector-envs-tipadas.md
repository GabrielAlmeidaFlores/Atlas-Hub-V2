# 2026-12-07 — WPP Connector — ENVs tipadas por endpoint

**Status:** plano concluído; pronto para revisão. Nenhum código de aplicação foi alterado por este plano.
**Feature:** variáveis dinâmicas tipadas por endpoint, armazenadas no próprio cadastro do endpoint.
**Repositório alvo:** `project/Atlas-Hub-Wpp-Connector` (caminhos abaixo são relativos a esse repositório).
**Changelog:** `CHANGELOG.md` do WPP Connector.
**Branch sugerida:** `feat/endpoint-typed-envs`.

## 1. Objetivo

Permitir que cada endpoint salve informações operacionais extras — string, número, booleano ou JSON — sem usar variáveis de ambiente do projeto.

As ENVs devem ser editáveis no admin, persistidas no endpoint e utilizáveis em:

- `mapping.to`
- `mapping.idempotencyKey`
- `mapping.text`
- variantes de mensagem
- `requiredPaths`
- condições

Exemplo:

```json
{
  "envs": {
    "NOTIFICATION_JID": "120363012345678901@g.us",
    "RETRY_LIMIT": 3,
    "NOTIFY_ENABLED": true,
    "NOTIFICATION": {
      "jid": "120363012345678901@g.us",
      "enabled": true
    }
  }
}
```

```json
{
  "to": "env.NOTIFICATION_JID",
  "text": "Notificação para {{env.NOTIFICATION.jid}}"
}
```

## 2. Comportamento atual verificado

Já existe uma base de ENVs por endpoint, mas apenas como string:

- `EndpointRecord.envs?: Readonly<Record<string, string>>` em `backend/src/shared/endpoints/types.ts`.
- `EndpointSource.env: Readonly<Record<string, string>>`.
- `ENDPOINT_PATH_ROOT_ENV = 'env'` e leitura via `readPath` em `backend/src/shared/endpoints/path.ts`.
- `ENDPOINT_PATH_PATTERN` ainda não inclui `env`; isso será corrigido neste plano para permitir `env.KEY` em `mapping.to`, `requiredPaths` e condições.
- Schema `endpointEnvsSchema` com valores `z.string().max(4096)` em `backend/src/shared/endpoints/validation.ts`.
- Constantes em `backend/src/shared/core/constants.ts`:
  - `ENDPOINT_ENV_MAX = 50`
  - `ENDPOINT_ENV_KEY_MAX_LENGTH = 64`
  - `ENDPOINT_ENV_VALUE_MAX_LENGTH = 4096`
  - `ENDPOINT_ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/`
- `EndpointService.create` grava `envs: input.envs ?? {}` e `update` substitui o mapa quando `envs` é enviado.
- `webhook-ingest` e o dry-run admin preenchem `source.env` com `endpoint.envs ?? {}`.
- O admin possui a seção “Variáveis do endpoint” com chave e valor string em `frontend/src/pages/EndpointsPage.tsx`.

Não há migração persistida: o DynamoDB armazena o objeto JSON do endpoint. Valores string existentes continuam válidos.

## 3. Requisitos funcionais

- RF1: aceitar ENVs dos tipos `string`, `number`, `boolean` e `json`.
- RF2: `json` pode ser objeto ou array JSON serializável.
- RF3: manter compatibilidade com ENVs string já existentes.
- RF4: permitir editar tipo e valor no admin.
- RF5: expor os valores em `env.KEY` e em caminhos aninhados, como `env.NOTIFICATION.jid`.
- RF6: permitir números e booleanos em templates como texto.
- RF7: rejeitar valores não JSON, excessivamente grandes ou com profundidade excessiva.
- RF8: manter as validações atuais de chave e limite de quantidade.
- RF9: não usar ENVs para segredos; a UI deve alertar sobre isso.

## 4. Requisitos não funcionais

- Compatibilidade retroativa com o contrato atual de `envs` string.
- Nenhuma migração de dados obrigatória.
- O payload do endpoint continua limitado pelo tamanho do item DynamoDB.
- Validação executada no backend, não apenas no admin.
- Erros de validação devem ser claros no painel.
- Nenhum log de valores de ENV.
- Testes unitários para validação, leitura de paths e templates.

## 5. Decisões de projeto

| Tema | Decisão |
|---|---|
| Armazenamento | Valores JSON crus, sem wrapper `{type, value}`; o tipo é implícito no valor |
| Tipos | `string`, `number`, `boolean`, objeto JSON e array JSON |
| Chave | Mantém `^[A-Z][A-Z0-9_]{0,63}$` |
| Limite de chaves | `50` |
| Tamanho | Valor serializado até `4096` caracteres |
| Profundidade JSON | Máximo `5` níveis |
| Paths | `env.KEY` e `env.KEY.campo`; arrays serão acessíveis por índice numérico |
| Padrão de path | Incluir `env` em `ENDPOINT_PATH_PATTERN` |
| Templates | `renderTemplate` continua convertendo apenas string, número e boolean |
| Segredos | Fora do escopo; ENVs são texto puro no DynamoDB |
| JID de grupo | O valor pode ser armazenado; o suporte a JID como destinatário é tratado no plano de webhooks |

## 6. Modelo de dados

### Tipo

Em `backend/src/shared/endpoints/types.ts`:

```ts
export type EndpointEnvValue =
  | string
  | number
  | boolean
  | null
  | { readonly [key: string]: EndpointEnvValue }
  | readonly EndpointEnvValue[];

export interface EndpointRecord {
  // ...
  readonly envs?: Readonly<Record<string, EndpointEnvValue>> | undefined;
}

export interface EndpointSource {
  // ...
  readonly env: Readonly<Record<string, EndpointEnvValue>>;
}
```

`EndpointInput` e `EndpointUpdateInput` usam o mesmo tipo.

### Exemplo persistido

```json
{
  "envs": {
    "NOTIFICATION_JID": "120363012345678901@g.us",
    "RETRY_LIMIT": 3,
    "NOTIFY_ENABLED": true,
    "NOTIFICATION": {
      "jid": "120363012345678901@g.us",
      "enabled": true
    }
  }
}
```

Não há alteração no schema DynamoDB; o atributo `envs` continua sendo um mapa JSON dentro do item do endpoint.

## 7. Validação

Substituir o schema atual por um schema que aceite JSON válido e valide limites.

Regras:

- Chave: `ENDPOINT_ENV_KEY_PATTERN`.
- Máximo de `ENDPOINT_ENV_MAX` chaves.
- Valor serializado com `JSON.stringify` até `ENDPOINT_ENV_VALUE_MAX_LENGTH`.
- Profundidade máxima `5`.
- Rejeitar `undefined`, funções e valores não serializáveis.
- `null` é permitido como valor JSON, mas não é renderizável em template.

Erros sugeridos:

- `ENV_KEY_INVALID`
- `ENV_VALUE_INVALID`
- `ENV_VALUE_TOO_LONG`
- `ENV_VALUE_TOO_DEEP`
- `ENV_LIMIT_EXCEEDED`

O schema deve continuar em `backend/src/shared/endpoints/validation.ts` e ser usado em `endpointCreateSchema` e `endpointUpdateSchema`.

## 8. Leitura de paths

`backend/src/shared/endpoints/path.ts` e `backend/src/shared/core/constants.ts`:

- atualizar `ENDPOINT_PATH_PATTERN` para aceitar `env` como root;
- manter o root `env`;
- permitir travessia em objetos;
- permitir travessia em arrays por índice numérico;
- retornar `undefined` para caminhos inexistentes;
- não expor nada fora de `env`.

Exemplos:

```text
env.NOTIFICATION_JID
env.NOTIFICATION.jid
env.ITEMS.0.jid
```

`renderTemplate` em `backend/src/shared/endpoints/template.ts` continua convertendo apenas escalares. Objetos/arrays não devem ser renderizados diretamente; o template deve apontar para o campo final.

## 9. API e compatibilidade

- `POST /admin/endpoints` e `PUT /admin/endpoints/{slug}` passam a aceitar `envs: Record<string, EndpointEnvValue>`.
- `GET /admin/endpoints` e `GET /admin/endpoints/{slug}` retornam os valores tipados.
- Nenhum campo existente é removido.
- Clientes que enviam apenas strings continuam funcionando.
- O dry-run `POST /admin/endpoints/{slug}/test` usa os mesmos `envs` do endpoint.
- O webhook público não retorna o endpoint; não há exposição adicional de ENVs por lá.

## 10. Admin

Arquivo: `frontend/src/pages/EndpointsPage.tsx`.

Estados do formulário:

```ts
interface EnvRow {
  readonly key: string;
  readonly type: 'string' | 'number' | 'boolean' | 'json';
  readonly value: string;
}
```

Comportamento:

- `Adicionar` cria uma linha com tipo `string`.
- O select de tipo alterna entre string, number, boolean e JSON.
- Para JSON, usar `Textarea` com validação de parse.
- Ao editar um endpoint:
  - string → tipo `string`, valor direto;
  - number/boolean → tipo correspondente, valor convertido para string;
  - objeto/array → tipo `json`, valor `JSON.stringify` formatado.
- Ao salvar:
  - `string` → valor string;
  - `number` → `Number(value)` com validação de finito;
  - `boolean` → `true`/`false`;
  - `json` → `JSON.parse(value)`.
- Validar no cliente:
  - chave vazia com valor preenchido;
  - chave duplicada;
  - número inválido;
  - JSON inválido.
- A seção deve manter o aviso: “Não armazene segredos nestas variáveis.”

Tipos do admin em `frontend/src/lib/api/types.ts`:

```ts
export type EndpointEnvValue =
  | string
  | number
  | boolean
  | null
  | { readonly [key: string]: EndpointEnvValue }
  | readonly EndpointEnvValue[];

export interface EndpointRecord {
  // ...
  readonly envs?: Readonly<Record<string, EndpointEnvValue>>;
}
```

## 11. Arquivos e símbolos previstos

Backend:

- `backend/src/shared/core/constants.ts`: incluir `env` em `ENDPOINT_PATH_PATTERN` e adicionar limites de profundidade/tipo, se necessário.
- `backend/src/shared/endpoints/types.ts`: `EndpointEnvValue`, `EndpointRecord.envs`, `EndpointInput.envs`, `EndpointUpdateInput.envs`, `EndpointSource.env`.
- `backend/src/shared/endpoints/validation.ts`: schema de ENVs tipadas e mensagens de erro.
- `backend/src/shared/endpoints/path.ts`: travessia de arrays e retorno tipado.
- `backend/src/shared/endpoints/service.ts`: revisar create/update; nenhuma mudança estrutural esperada.
- `backend/src/functions/webhook-ingest.ts`: apenas ajuste de tipo em `source.env`.
- `backend/src/functions/admin-endpoints.ts`: `sourceForTest` com tipo atualizado.
- `backend/src/shared/endpoints/endpoints.test.ts`: path, template e tipos.
- `backend/src/shared/endpoints/variant-selection.test.ts`: validação de ENVs.
- `backend/src/functions/admin-endpoints.test.ts`: create/update/test com ENVs tipadas.
- `backend/src/shared/state/*`: sem mudanças esperadas.

Frontend:

- `frontend/src/lib/api/types.ts`: `EndpointEnvValue` e `EndpointRecord.envs`.
- `frontend/src/pages/EndpointsPage.tsx`: `EnvRow`, tipo, parse/serialize, validação e UI.
- `frontend/DESIGN.md`: documentar ENVs tipadas, se a seção de padrões for mantida.
- `CHANGELOG.md`: registrar a evolução de ENVs string para tipadas.

Documentação:

- Este plano.
- `README.md` do WPP Connector ou documentação operacional, se necessário.

## 12. Tarefas de implementação

1. **Tipos, constantes e aceitação de `env` em paths**
   - Criar `EndpointEnvValue`.
   - Atualizar `EndpointRecord`, `EndpointInput`, `EndpointUpdateInput` e `EndpointSource`.
   - Incluir `env` em `ENDPOINT_PATH_PATTERN`.
   - Adicionar constantes de profundidade e mensagens, se necessário.
   - Critério: `mapping.to = "env.NOTIFICATION_JID"` e `requiredPaths` com `env` passam na validação.

2. **Schema de validação**
   - Implementar `endpointEnvsSchema` com JSON tipado, limites, profundidade e tamanho.
   - Atualizar create/update.
   - Adicionar testes de aceitação e rejeição.
   - Critério: strings antigas continuam válidas; objetos/arrays válidos passam; valores inválidos retornam 400.

3. **Leitura de paths**
   - Estender `readPath` para arrays e valores tipados.
   - Garantir que `env.KEY.campo` e `env.KEY.0.campo` funcionem.
   - Critério: testes de path passam; caminhos inexistentes retornam `undefined`.

4. **Templates e mapping**
   - Validar que `renderTemplate` renderiza string/number/boolean.
   - Validar que `mapping.to` e `idempotencyKey` aceitam `env.KEY`.
   - Critério: endpoint de teste renderiza texto com `env.NOME` e `env.CONFIG.nome`.

5. **Persistência e API**
   - Revisar `EndpointService.create/update` e `publicEndpoint`.
   - Critério: create/update/get preservam tipos; dry-run usa os valores; nenhum comportamento antigo quebra.

6. **Admin**
   - Adicionar tipo no formulário.
   - Implementar parse/serialize e validações.
   - Adicionar testes de build e validação manual.
   - Critério: enviar string, número, booleano e JSON; recarregar e editar mantendo os tipos.

7. **Documentação e gates**
   - Atualizar CHANGELOG e DESIGN.md.
   - Rodar `format`, `lint`, `build`, `test` no backend e no frontend.
   - Critério: todos os gates passam.

## 13. Testes

Backend:

- `endpointCreateSchema` aceita string, número, booleano, objeto e array.
- Rejeita chave inválida, valor grande, valor profundo e mais de 50 ENVs.
- `readPath` lê `env.NOME`, `env.CONFIG.jid` e `env.LISTA.0`.
- `renderTemplate` renderiza string, número e booleano.
- `mapEndpointPayload` usa `env` em `text`, `to` e `requiredPaths`.
- Create/update persistem e devolvem os tipos corretos.
- `ENDPOINT_PATH_PATTERN` aceita `env` em `mapping.to`, `requiredPaths` e condições.
- Dry-run admin usa as ENVs do endpoint.

Frontend:

- Build e lint.
- Teste manual:
  - criar endpoint com ENV string;
  - editar para número;
  - criar JSON `{ "jid": "..." }`;
  - reabrir o endpoint e ver tipo/valor preservados;
  - salvar JSON inválido e ver erro.

Comandos:

```bash
cd backend
npm run format:check
npm run lint
npm run build
npm test

cd ../frontend
npm run lint
npm run build
npm test
```

## 14. Riscos

| Risco | Severidade | Mitigação |
|---|---|---|
| Valores tipados quebrarem clientes antigos | Média | Tipos são aditivos; strings continuam válidas |
| Item DynamoDB grande | Média | Limite de 4096 caracteres por valor e 50 chaves |
| JSON com profundidade excessiva | Baixa | Limite de profundidade e teste negativo |
| Uso indevido para segredos | Média | Aviso explícito na UI; segredos ficam no mecanismo de webhook |
| Rollback após criação de JSON | Baixa | Valores JSON não eram usados antes; rollback mantém dados, mas a UI antiga não edita JSON |
| Regressão em templates | Média | Testes de path, template e mapping |

## 15. Fora do escopo

- Armazenar segredos criptografados em ENVs.
- Editar ENVs diretamente por API pública.
- Suporte a JID de grupo como destinatário (tratado no plano de webhooks).
- Interface de importação/exportação de ENVs.
- Versionamento de ENVs.

## 16. Critérios de aceite

- [ ] Endpoint aceita ENVs string, número, booleano e JSON.
- [ ] ENVs antigas continuam funcionando.
- [ ] `env.KEY` funciona em paths, templates, `mapping.to`, `requiredPaths` e condições.
- [ ] JSON aninhado é acessível por path.
- [ ] Admin permite criar/editar/remover ENVs tipadas.
- [ ] Backend rejeita valores inválidos com 400.
- [ ] Nenhum segredo é armazenado nas ENVs por orientação da UI.
- [ ] Todos os gates passam.
- [ ] CHANGELOG e DESIGN.md atualizados.

## 17. Rollout e rollback

- Deploy backend primeiro; o schema aceita string e tipos novos.
- Deploy frontend depois.
- Não há migração de dados.
- Rollback do frontend mantém os valores no DynamoDB; o admin antigo exibirá apenas campos string conhecidos.
- Evitar criar ENVs JSON em produção até que o frontend novo esteja publicado.

## 18. Matriz de rastreabilidade

| Requisito | Implementação | Teste |
|---|---|---|
| RF1/RF2 tipos | `types.ts`, `validation.ts` | schema create/update |
| RF3 compatibilidade | schema e service | teste com envs string |
| RF4 admin | `EndpointsPage.tsx` | build + teste manual |
| RF5 paths | `path.ts` | `readPath` |
| RF6 templates | `template.ts` | render string/number/boolean |
| RF7 limites | `validation.ts` | testes negativos |
| RF8 chaves/quantidade | `validation.ts` | testes existentes + novos |
| RF9 segurança | UI/design | revisão manual |

## 19. Readiness

**Status:** READY FOR REVIEW.

Dependência externa: o plano de webhooks assume que `env.NOTIFICATION_JID` pode ser usado como `mapping.to`; o suporte a JID como destinatário está previsto no plano de webhooks e deve ser implementado antes do teste ponta a ponta da notificação.
