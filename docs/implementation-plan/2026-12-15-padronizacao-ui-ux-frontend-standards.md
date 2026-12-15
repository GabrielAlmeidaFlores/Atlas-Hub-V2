# Standards contract — Padronização de UI/UX do frontend do Atlas-Hub-V2

**Plano aprovado:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md` (revisão 2)
**Revisão:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend-rereview.md` — APPROVED
**Impacto:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend-impact-analysis.md` — CLEAR WITH CONDITIONS
**Repositório/base:** `project/Atlas-Hub-V2`, `master` em `ddf7927`; working tree contém apenas os documentos untracked de planejamento.
**Data:** 2026-12-15
**Readiness:** **READY WITH CONDITIONS** — padrões identificados e sem bloqueio crítico; condições obrigatórias de execução listadas na §9.

## 1. Escopo exato de implementação

- **Permitido:** `frontend/src/styles/globals.css`, `frontend/tailwind.config.ts`, `frontend/index.html`, `frontend/package.json` (apenas `@radix-ui/react-popover`), `frontend/yarn.lock`, `frontend/package-lock.json`, `frontend/src/components/ui/**`, `frontend/src/components/shared/**`, `frontend/src/app/layouts/**`, `frontend/src/features/**`, testes `frontend/src/**/*.test.tsx`, `frontend/src/test/setup.ts` (somente se necessário para novos mocks), `frontend/DESIGN.md`, `frontend/AGENTS.md`, `AGENTS.md` (linha de design do DoD), `CHANGELOG.md`, `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md` (status/evidências) e `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.
- **Proibido:** alterar `backend/**`, contratos de API/rotas/autenticação, regras de negócio, `serverless.yml`, IAM, env vars, secrets, mocks de produção e arquivos fora do escopo do plano.
- **Ordem:** F0 → F1 → F2 → F3 → F4 → F5 → F6 (PRs incrementais); a F1 do WPP só inicia após a F1 deste repositório.

## 2. Instruções e fontes aplicáveis

| Fonte | Escopo | Observação |
| --- | --- | --- |
| `AGENTS.md` (raiz) | todo o repositório | regras gerais de código, TypeScript, diff mínimo, sem commit/deploy sem pedido, DoD; contém referência desatualizada a radius 0/Poppins que MUST ser atualizada (ver §8) |
| `frontend/AGENTS.md` | `frontend/**` | stack, sem comentários, sem mocks fora de `src/mocks`, HTTP só via `src/services/api.ts`, design, features, `useMemo`/`useCallback` |
| `frontend/src/AGENTS.md` | `frontend/src/**` | estrutura `app/features/components/lib/services/types/mocks`, tipos de domínio, rotas, persistência, strings de formulário |
| `frontend/src/components/AGENTS.md` | `frontend/src/components/**` | `ui/` primitivos, `shared/` domínio, sem comentários, composição em vez de god props, sem lógica de API além de callbacks |
| `frontend/src/features/AGENTS.md` | `frontend/src/features/**` | página em `page/index.tsx` default export, sem comentários, não criar rota sem `src/router/index.tsx` |
| `frontend/src/lib/AGENTS.md` | `frontend/src/lib/**` | funções puras/clientes finos, sem hooks React, sem comentários |
| `frontend/DESIGN.md` | UI/frontend | regras de UI atuais (parte desatualizada; atualizada na F0) |
| `frontend/eslint.config.mjs`, `frontend/tsconfig.app.json`, `frontend/prettier.config.json`, `frontend/vitest.config.ts` | tooling | regras automatizadas |
| `docs/AGENTS.md` | `docs/**` | documentação de produto/fronteira; não criar backlog; atualizar `SCOPE/pending/README` só se mudar fronteira de produto |
| `CHANGELOG.md` | documentação de entrega | formato de entrada e link do plano |

## 3. Padrões obrigatórios (MUST)

### 3.1 Código, tipagem e estilo

- **Sem comentários** em código (`//`, `/* */`, JSDoc) em produção e testes, salvo pedido explícito. Evidência: `AGENTS.md` §Código 1; `frontend/AGENTS.md`; `frontend/src/AGENTS.md`; `frontend/src/components/AGENTS.md`; `frontend/src/lib/AGENTS.md`.
- **TypeScript estrito**: `strict`, `useUnknownInCatchVariables`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `isolatedModules`, `allowJs: false`, `noEmit`. Evidência: `frontend/tsconfig.app.json`.
- **Sem `any` desnecessário**; usar tipos/unions/`unknown` com narrowing. Evidência: `AGENTS.md` §Código 3.
- **Imports de tipo consistentes** (`@typescript-eslint/consistent-type-imports: error`), `no-console: error`, `prefer-const: error`; testes em `src/test`/`**/*.test.*` podem usar console. Evidência: `frontend/eslint.config.mjs`.
- **Sem `useMemo`/`useCallback` por padrão**; só usar quando necessário e seguindo padrão existente. Evidência: `frontend/AGENTS.md`.
- **Formatação:** Prettier com plugin Tailwind (`frontend/prettier.config.json`); executar `yarn format`/`npm run format` ou Prettier nos arquivos alterados, sem reformatar arquivos não relacionados (diff mínimo).
- **CSV/strings de formulário:** estados string no form; converter número só na chamada de API. Evidência: `frontend/src/AGENTS.md`.

### 3.2 Arquitetura e camadas

- Páginas em `frontend/src/features/<portal>/<domínio>/page/index.tsx` (default export); shared UI em `frontend/src/components/ui`; domínio compartilhado em `frontend/src/components/shared`; helpers puros em `frontend/src/lib`; HTTP somente via `frontend/src/services/api.ts`.
- Componentes de UI não podem conter lógica de API além de callbacks recebidos por props. Evidência: `frontend/src/components/AGENTS.md`.
- Não criar rotas novas sem registrar em `frontend/src/router/index.tsx`; esta entrega não deve criar rotas. Evidência: `frontend/src/features/AGENTS.md`.
- Não mover lógica de negócio para componentes/páginas; fluxos de negócio, rotas e contratos de API não mudam. Evidência: `frontend/DESIGN.md` “Não mudar” + `AGENTS.md` §Código 4.

### 3.3 Design system e UI (alvo aprovado)

- **Decisão 0 obrigatória:** Roboto; raios `sm=4px`, `md=6px`, `default=8px`, `full=9999px`; labels em caixa normal; cores semânticas `status-*`; navy `#1B2B5E`, gold `#C49020`; logos inalterados. Evidência: plano §2/§4.1; `frontend/DESIGN.md` após F0.
- **Contratos da §4.3 do plano:** `Button`/`IconButton`, `Field`/`Input`/`Textarea`/`Select`/`Checkbox`, `DatePicker`, `Modal` (`size` 1:1 max-w-sm…5xl, flex column, header fixo, corpo rolável, `IconButton`), `Popover` via `@radix-ui/react-popover`, `Card` (`variant`), `CodeBlock`/`CodeInline`/`CodeTextarea`, `DetailList`/`DetailRow`, `SkeletonPage`/`SkeletonFilterBar`/`SkeletonTable`, `EmptyState` (`size`/`variant`).
- **Proibido em páginas:** `<button>`, `<input>`, `<select>`, `<textarea>` crus (exceto exceções documentadas: drag estrutural do board, cartões de opção locais da landing/qualificação); classes `btn`/`field`/`form-group`/`card` soltas em novas migrações devem usar primitivas.
- **Cores:** proibido `emerald/orange/amber/blue/green/red/yellow/gray/slate/rose/sky` para status/UI; usar tokens `status-*`/`chart-*`/`Code*` documentados. Exceções: landing (`lp-*`/decisão de marca), gráficos e código.
- **Raios/tamanhos:** não criar `rounded-[...]` novo quando houver token/classe; alturas oficiais `sm` 36px/`md` 44px/`lg` 48px; tokens de sombra `shadow-sm`, `shadow-card`, `shadow-modal`.
- **Movimento:** usar utilitários do plano (`animate-in`, `animate-modal-in/out`, `animate-overlay-in/out`, `animate-popover-in/out`), sem `transition-all` novo, respeitando `prefers-reduced-motion`.
- **Acessibilidade:** label associado ou `aria-label`; `aria-invalid`/`aria-describedby` em erros; foco visível; Escape/retorno de foco/scroll lock em overlays; ícones decorativos `aria-hidden`; status não só por cor.
- **Landing:** preservar `lp-*`, animações e composição; manter Montserrat carregada se o uso em `landing/page/index.tsx:222` permanecer; cartões de opção da qualificação permanecem locais.

### 3.4 Dependências e lockfiles

- **Única dependência nova aprovada:** `@radix-ui/react-popover` em `frontend/package.json` (dependência de runtime, F1), com justificativa de acessibilidade/portal/foco.
- **Obrigatório atualizar `frontend/yarn.lock` e `frontend/package-lock.json`** no mesmo PR; o CI usa `yarn install --frozen-lockfile` (`deploy-dev.yml`/`deploy-prod.yml` linhas ~175–179). Evidência: workflows + impacto A-H1.
- **Proibido:** adicionar outras dependências, alterar `backend/package*.json`, `serverless.yml`, IAM, env vars; usar mocks/fakes em produção; importar MSW fora de `src/mocks` ou sem `DEV`/`VITE_MODE === "development"` (`frontend/AGENTS.md`, `AGENTS.md`).

### 3.5 Testes e validação

- **Stack:** Vitest + Testing Library + `@testing-library/jest-dom` (já em `frontend/devDependencies`), ambiente `jsdom`, setup `frontend/src/test/setup.ts` (manter mocks de `ResizeObserver`, `matchMedia`, pointer capture, `scrollIntoView`). Evidência: `frontend/vitest.config.ts`, `src/test/setup.ts`.
- **Convenção:** testes colocados junto ao componente (`index.test.tsx`/`*.test.tsx`), `describe`/`test` (ou `it`) e asserções comportamentais; preservar os 10 testes existentes e atualizar apenas asserts afetados pelo novo contrato acessível/visual (ex.: `date-picker` nomes completos dos dias; `card-modal` `field-error`/`aria-invalid`), sem enfraquecer.
- **Novos testes obrigatórios:** primitivas da F1, fluxos de automação/qualificação/investidores/card-modal/cronograma/FilterBar conforme plano §7 e impacto §7.
- **Comandos obrigatórios (em `frontend/`):**
  - `yarn format` (ou `npx prettier --write` nos arquivos alterados);
  - `yarn lint`;
  - `yarn build` (`tsc --noEmit && vite build`);
  - `yarn test`;
  - no CI/deploy, validar `yarn install --frozen-lockfile` + `yarn build`.
- **Proibido:** desabilitar lint/regras, remover testes ou afrouxar asserts para passar; não editar snapshots/ignorar falhas sem justificativa aprovada.
- **Validação visual:** screenshots/manual em 1440×900, 1024×768, 768×1024 e 390×844, salvos em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`, com checklist de foco/teclado/`prefers-reduced-motion`/contraste/overflow.

### 3.6 Segurança, privacidade e dados

- Não alterar autenticação/Cognito, autorização, tenant/ownership, contratos de API, webhooks, persistência ou logs.
- Não commitar secrets (`.env`, chaves, tokens); não logar PII/tokens; não adicionar chamadas de rede; MSW apenas em `src/mocks` e `DEV`/`VITE_MODE === "development"`.
- Revisar diff de dependências/lockfile; não expor dados de usuário em screenshots/evidências (mascarar e-mails/telefones/nomes reais).

### 3.7 Documentação

- F0/F6 MUST atualizar `frontend/DESIGN.md` com tokens/contratos/motion/exceções e **corrigir a contradição de instruções**: atualizar `AGENTS.md` (raiz, linha do DoD que cita “radius 0, Poppins”) e `frontend/AGENTS.md` (linha “Design: ... radius 0, Poppins”) para o padrão aprovado (Roboto + raios 4/6/8/9999 + status-*/navy/gold).
- Atualizar `CHANGELOG.md` seguindo convenções existentes (status, data, branch, commits pendentes, autor, plano completo, resumo; seção `[Não lançado]`). Evidência: `CHANGELOG.md` cabeçalho.
- Registrar status/evidências no plano `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md` e evidências em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.
- `docs/SCOPE.md`, `pending.md`, `README.md` só devem mudar se a fronteira de produto mudar (não previsto nesta entrega). Evidência: `docs/AGENTS.md`.

### 3.8 Guardrails de implementação

- Implementar somente o escopo do plano aprovado; não refatorar arquivos não relacionados; não renomear/reorganizar fora do plano.
- Não fazer commit, push ou deploy sem autorização explícita (`AGENTS.md` §Código 5; WPP equivalente).
- Se a realidade do repositório contradizer o plano ou surgir risco material novo, parar e reportar.
- Cada PR deve ser revisável (fase/portal) e incluir evidências de validação; não misturar mudanças de backend.

## 4. Convenções inferidas (SHOULD, não são instruções independentes)

- Testes colocalizados com `index.test.tsx`/`*.test.tsx`, usando `render`, `screen`, `fireEvent`/`userEvent` e `waitFor`/`findBy*`; manter padrão predominante.
- Componentes exportados como funções nomeadas (`export function X`) e `forwardRef` quando necessário (`Button`/`IconButton`), seguindo os primitivos atuais.
- `cn` (`clsx` + `tailwind-merge`) para composição de classes em primitivos, evitando conflitos de classes Tailwind.
- Prettier sem `singleQuote: true` em Atlas (config atual apenas plugin Tailwind); não impor manualmente aspas simples; deixar o Prettier decidir.
- Uso de `useState`/`useEffect` locais e ausência de `useMemo`/`useCallback` por padrão; exceções existentes (ex.: `ConfirmProvider` usa `useCallback`) podem permanecer, sem introduzir novos usos sem necessidade.

## 5. Padrões proibidos (MUST NOT)

- Comentários no código; `any` desnecessário; `console.*` em produção; imports de tipo sem `import type`; disable de lint/tests para passar.
- `<select>` nativo; novos `<button>`/`<input>`/`<textarea>` crus em páginas; `emerald/amber/sky/...` para status; novos `rounded-[...]` sem token; `transition-all` novo.
- Alterar backend/API/rotas/autenticação/persistência; adicionar dependências além de `@radix-ui/react-popover`; commitar lockfile só de um gerenciador; commitar secrets; usar mocks/fakes em produção.
- Remover Montserrat sem tratar `landing/page/index.tsx:222`; converter hex da landing para token de valor diferente sem aprovação/screenshot.

## 6. Matriz de verificação de conformidade

| Padrão | Escopo | Evidência | Tarefa | Verificação |
| --- | --- | --- | --- | --- |
| Sem comentários | `frontend/src/**` | `AGENTS.md`, `frontend/AGENTS.md`, `src/**/AGENTS.md` | F1–F5 | `grep`/revisão de diff |
| TS estrito/sem `any` | `frontend/src` | `tsconfig.app.json`, `AGENTS.md` | F1–F5 | `yarn build` (`tsc --noEmit`) |
| Lint/format | `frontend/**` | `eslint.config.mjs`, `prettier.config.json` | F0–F6 | `yarn lint`, Prettier nos arquivos alterados |
| `@/` e estrutura de features/components | `frontend/src` | `src/AGENTS.md`, `features/AGENTS.md`, `components/AGENTS.md` | F1–F5 | revisão + build |
| Sem lógica de API em UI | `components/ui|shared` | `components/AGENTS.md` | F1–F5 | revisão de imports/chamadas |
| Design system/Decisão 0 | UI global | `frontend/DESIGN.md` atualizado, plano §4 | F0–F5 | revisão + screenshots |
| Contratos de primitivas | `components/ui/**` | plano §4.3 | F1–F3 | testes unitários + revisão de props |
| Sem controles crus | `features/**` | plano §6.2/§6.3, `DESIGN.md` | F2/F4 | `grep` + revisão |
| Cores/tokens/raios/motion | UI global | plano §4.1/§4.2 | F0/F5 | `grep` cores proibidas/`rounded-[`/classes mortas + screenshots |
| Acessibilidade | primitivas/páginas | plano §4.3, testes | F1–F3 | testes Testing Library + checklist teclado |
| Lockfiles/dependência | `frontend/package*.json`, `yarn.lock` | impacto A-H1, workflows | F1 | `yarn install --frozen-lockfile`, `yarn build`, diff lockfiles |
| Testes existentes/novos | `frontend/src/**/*.test.tsx` | plano §7, impacto §7 | F1–F6 | `yarn test` |
| Documentação/AGENTS/DESIGN/CHANGELOG | docs listados | `AGENTS.md`, `docs/AGENTS.md`, `CHANGELOG.md` | F0/F6 | revisão de diff |
| Sem alteração de backend/API/segredos | repo | `AGENTS.md`, plano §Escopo | todas | `git diff --stat` restrito ao frontend/docs |
| Sem commit/push/deploy automático | repo | `AGENTS.md` #5 | todas | revisão de ações do agente |

## 7. Lacunas e limites de verificação

- A verificação visual/screenshot e os testes não foram executados nesta etapa de standards (somente leitura); serão evidências obrigatórias na implementação.
- O root `AGENTS.md` e `frontend/AGENTS.md` ainda contêm o texto legado radius 0/Poppins até a F0; a condição de atualização está registrada na §8/§9.
- Regras de acessibilidade de foco de `Popover` dentro de `Modal` dependem de teste de interação/manual (impacto A-H4).

## 8. Conflitos e resolução

- **Conflito documental (Atlas):** `AGENTS.md` (raiz) e `frontend/AGENTS.md` citam “radius 0, Poppins”; `frontend/DESIGN.md` idem; o plano aprovado (Decisão 0) define Roboto + raios 4/6/8/9999. **Resolução:** a decisão aprovada prevalece; F0/F6 MUST atualizar os três documentos no mesmo PR da mudança de tokens. Até a atualização, o texto legado não deve ser seguido para novos componentes.
- **Conflito de processo:** `AGENTS.md` exige `yarn build`; scripts locais também aceitam `npm run build`; CI usa `yarn install --frozen-lockfile` + `yarn build`. **Resolução:** usar `yarn` para paridade com CI e manter ambos os lockfiles atualizados.
- **Não há bloqueio crítico remanescente** além das condições de execução da §9.

## 9. Condições obrigatórias (impacto + standards)

1. Atualizar `AGENTS.md` (raiz), `frontend/AGENTS.md` e `frontend/DESIGN.md` na F0 para o padrão decidido (Roboto/raios 4/6/8/9999/labels caixa normal), sem deixar instruções contraditórias.
2. Atualizar `frontend/yarn.lock` e `frontend/package-lock.json` ao adicionar `@radix-ui/react-popover`; validar `yarn install --frozen-lockfile` e `yarn build`.
3. Manter Montserrat carregada no `index.html` enquanto `landing/page/index.tsx:222` usar a fonte, ou tratar a remoção explicitamente com aprovação/screenshot.
4. Atualizar testes existentes afetados (`date-picker`, `card-modal`) para o novo contrato e adicionar testes de fluxo/novos primitivos; não enfraquecer asserts.
5. Validar visualmente as telas densas antes de aplicar mudanças globais de altura/raio; alternativa: adiar altura de `.btn`/`.btn-sm` para F4.
6. Remover overrides de scroll/altura dos modais na mesma entrega do novo `Modal` (ou manter compatibilidade) e validar foco/Escape/scroll em CardModal, Cronograma, board-settings, panel-builder e overlays aninhados.
7. Concluir F1 do Atlas (contratos + lockfile) antes de iniciar F1 do WPP; registrar evidências em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.
8. Sem commit/push/deploy sem autorização explícita.

## 10. Autoridade para exceções

- Desvios de padrão MUST exigem registro no plano/PR com escopo, motivo, risco e aprovação explícita do responsável do projeto antes do merge.
- Exceções visuais intencionais já aprovadas no plano: `lp-*`/landing, cartões de opção locais da qualificação, gráficos e blocos de código; drag estrutural do board. Qualquer nova exceção exige aprovação.
