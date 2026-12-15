# Impact analysis — Padronização de UI/UX do frontend do Atlas-Hub-V2

**Plano analisado:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md` (revisão 2)
**Revisão do plano:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend-rereview.md` — APPROVED
**Repositório/base:** `project/Atlas-Hub-V2`, `master` em `ddf7927`; working tree contém apenas os documentos untracked do plano/revisões/re-revisão.
**Data:** 2026-12-15
**Escopo:** frontend React/Vite, CSS/Tailwind, primitivas em `frontend/src/components/ui`, dependência Radix Popover, testes de UI e pipeline de deploy frontend. Sem alteração de código nesta análise.
**Gate de impacto:** **CLEAR WITH CONDITIONS** — impacto mapeado e mitigável; condições obrigatórias abaixo devem ser aplicadas na implementação/PRs.

## 1. Sumário executivo

A mudança é restrita ao frontend e não altera backend, API, autenticação, persistência ou dados de board. O maior impacto não está em uma tela isolada, mas nos **tokens globais e primitivas compartilhadas**:

- alterar `tailwind.config.ts` e `globals.css` afeta todas as 54 páginas, incluindo telas fora da migração de controles;
- `Modal` tem 16 consumidores diretos, `Select` 15, `DatePicker` 5, `FilterBar` 4 e `ConfirmDialog` 14;
- o CI de deploy usa **Yarn com lockfile congelado** (`frontend/yarn.lock`), apesar de o repositório também manter `package-lock.json`; adicionar `@radix-ui/react-popover` exige atualizar o lockfile correto;
- testes existentes dependem de detalhes que mudam intencionalmente (`DatePicker` com nome acessível do dia, `CardModal` com classe `border-status-danger` no input);
- `DatePicker`/pickers passarão a usar `Popover` dentro de modais (`CardModal`, `CronogramaPainel`), exigindo validação de foco/escape/outside click em overlays aninhados.

Não há impacto em dados, segurança de autorização, concorrência ou backend. O risco principal é **regressão visual/layout e de foco/teclado em telas de produção**.

## 2. Grafo de impacto confirmado

| Origem (mudança) | Consumidores/direção | Evidência | Impacto |
| --- | --- | --- | --- |
| `frontend/tailwind.config.ts` (`borderRadius`, `boxShadow`, animações, alturas) + `frontend/src/styles/globals.css` | Todas as 54 páginas e componentes | `rounded-full` em 47 ocorrências/20 arquivos; `rounded` em 5 ocorrências em `api-docs`; `@apply rounded-full` em `globals.css:617,681,686`; `.btn-sm` em 156 ocorrências; `.btn` em 238 | Muda silenciosamente aparência global de spinners, pills, cards, botões, campos e animações; exige verificação visual ampla |
| `frontend/src/components/ui/modal/index.tsx` | 16 arquivos consumidores | `components/shared/cronograma-painel`, `confirm-dialog`, `api-tokens`, `boards/*` (automation-panel, board-members, board-settings, card-modal, column-actions-menu, lista, metrics/panel-builder, metrics/page), `financeiro/detalhe|lista`, `investidores`, `usuarios`, `landing/cvm-banner` | Scroll/flex/tamanhos novos alteram layout de todos os modais; 4 consumidores ainda passam overrides de `max-h`/`overflow`/`transition` |
| `frontend/src/components/ui/select/index.tsx` | 15 arquivos consumidores | `cronograma-painel`, `filter-bar`, `analytics`, `api-tokens`, `board-members`, `board-settings`, `card-modal`, `column-actions-menu`, `metrics/*`, `documentos`, `financeiro/lista`, `usuarios`, `incorporadora/perfil`, `projetos/novo` | Mudança de animação/`size`/`invalid`/`describedBy`; compatível se defaults preservados; FilterBar passa a usar `size="sm"` |
| `frontend/src/components/ui/date-picker/index.tsx` + novo `Popover` | 5 arquivos consumidores | `cronograma-painel`, `documentos-checklist`, `filter-bar`, `analytics`, `card-modal` | Troca de painel customizado por Radix Popover; nomes acessíveis dos dias mudam; DatePicker dentro de Modal (card-modal/cronograma) tem risco de foco/portal |
| `frontend/src/components/ui/filter-bar/index.tsx` | 4 páginas | `admin/curadoria/fila`, `admin/historico`, `admin/incorporadoras/lista`, `incorporadora/dashboard` | Migração de input cru para `Input`/`Select size="sm"` e DatePicker dentro do FilterBar; preservar debounce/blur/Enter e filtros |
| `frontend/src/components/shared/notificacoes-bell/index.tsx` | `incorporadora-layout` | Uso único em `incorporadora-layout.tsx:127` | Troca de portal/dialog custom por Popover/Modal; layout e store `notificacoes` não mudam |
| `LabelPicker`/`AssigneePicker` | `card-modal.tsx` | `card-modal.tsx:19-22,648,657` | Passam a Popover dentro do CardModal; risco de foco/overlay aninhado e seleção múltipla |
| `frontend/src/features/landing/page/index.tsx` + `index.html` | Página landing | `index.html:13` carrega Montserrat; `landing/page/index.tsx:222` usa `fontFamily: "Montserrat, sans-serif"` | Se F0 remover Montserrat do `index.html`, a landing perde a fonte decorativa; manter link ou tratar explicitamente |
| `frontend/package.json` + lockfiles | CI/deploy e build local | `deploy-dev.yml`/`deploy-prod.yml` usam `yarn install --frozen-lockfile` e `yarn build` (`frontend/yarn.lock` presente); `package-lock.json` também existe | Adicionar `@radix-ui/react-popover` sem atualizar `yarn.lock` quebra o deploy; manter ambos os lockfiles coerentes |
| Testes existentes de UI | 10 arquivos de teste | `date-picker/index.test.tsx` busca botões “15”, “1”, “Outubro”; `card-modal.test.tsx:117` espera `toHaveClass("border-status-danger")`; `automation-panel.test.tsx` testa listagem/dry-run | Alguns asserts precisam ser atualizados para o novo contrato acessível/visual; remover/afrouxar sem justificativa não é aceitável |
| `frontend/src/components/ui/*` novos (`Button`, `Field`, `Card`, etc.) | Páginas migradas nas F2–F5 | Inventário do plano §6.3 | Aditivo; sem consumidores existentes, mas qualquer import/export incorreto quebra `tsc --noEmit`/build |

Nenhum consumidor de backend, serviço de API ou store de negócio foi encontrado para essas mudanças além dos componentes React e tokens globais.

## 3. Comportamentos existentes em risco

### 3.1 Globais (F0)

- **Raios:** `rounded-full` hoje compila para 0 (config `borderRadius.full: "0"`) e passará a 9999px. Isso altera intencionalmente spinners, avatares, dots, badges e elementos da landing; verificar visualmente `spinner`, `Spinner` em botões, `legal/*`, `landing/*`, `investidor/*`, `boards/*`. O bare `rounded` em `api-docs` (5 usos) passa de 0 para 8px.
- **Alturas de botões:** `.btn` atual não tem `height` fixa (depende de padding da variante; `btn-sm` usa `py-1.5`, ~28px). A F0 propõe `h-9` (36px) para `sm`, `h-11` (44px) para `md`, alterando ~156 usos de `btn-sm` e ~238 usos de `btn` em telas densas (tabelas, toolbars de boards, financeiro, autenticação). É o maior risco de layout/overflow.
- **Sombras:** `shadow-sm` existe em 5 usos de TSX; novo valor é sutil (alpha 0.04 vs 0.05), baixo risco. `shadow-card`/`shadow-modal` são novos e não têm consumidores atuais.
- **Animações:** `.animate-in` muda de 320ms para 220ms em EmptyState/SkeletonPage/toast/páginas; classes mortas de `Select`/`Tooltip` deixam de existir e são substituídas por animações de popover; verificar `prefers-reduced-motion`.
- **Fonte:** manter Roboto; Montserrat precisa permanecer ou ser removida junto com o uso na landing.

### 3.2 Modais e overlays (F1/F3)

- Novo `Modal` com corpo rolável e header fixo pode criar **scroll duplicado** em consumidores que já passam `overflow-y-auto`/`max-h-[70vh]` internamente: `automation-panel.tsx:438`, `panel-builder.tsx:313-315`, `metrics/page:441`, `board-settings.tsx:472-476`; `cn` usa `tailwind-merge`, então classes conflitantes de `className` podem sobrescrever o base, mas o body interno desses arquivos continua com overflow próprio.
- `board-settings.tsx:472` tem `transition-[width,max-height,max-width]` incompatível com o novo layout flex; remover na F1/F3 e validar abas/rolagem.
- `DatePicker` dentro de `Modal` (`card-modal`, `cronograma-painel`) e `LabelPicker`/`AssigneePicker` dentro de `CardModal`: Popover portalizado + Dialog modal (Radix) pode disputar foco/outside click/Escape; validar abertura, seleção, retorno de foco e fechamento em camadas.
- `NotificacoesBell` troca de painel `role="dialog"` custom para Popover/Modal; validar clique fora, Escape, foco de retorno e navegação para `/notificacoes`.

### 3.3 Formulários e selectboxes (F2/F3)

- `automation-panel.tsx` (6 selects nativos): migrar para Radix mantém regra de `actionConfig.fromColumnId` e limpeza ao trocar ação; o teste atual não cobre o formulário de criação/edição. Adicionar cobertura para ação/coluna de origem/mapeamento/checkbox/idempotência.
- `admin/investidores/page/index.tsx` (2 selects nativos): migrar filtros de marketing/avisos; preservar `resetPaging()` e query params/estado atual; não há teste de filtro hoje.
- `landing/para-incorporadoras/qualificacao/page/index.tsx` (1 select nativo): formulário público de qualificação; preservar estado de respostas, validação, avanço/volta e cartões de opção locais (exceção do plano).
- `FilterBar` (4 páginas): input textual usa `defaultValue` com `key` por valor e dispara em blur/Enter; substituir por `Input` sem alterar semântica de debounce/blur/Enter.
- `card-modal.tsx` campo dinâmico: teste atual espera `border-status-danger` no input de Título; novo `Input invalid` provavelmente aplicará `field-error`/`aria-invalid`. Atualizar o teste para o novo contrato (ou preservar a classe, se decidido), sem enfraquecer a verificação de erro/`aria-invalid`.
- `date-picker/index.test.tsx`: novo `aria-label` completo nos dias quebra buscas por name exato `"15"`, `"1"`; atualizar testes para os novos nomes acessíveis e adicionar cobertura de teclado/Escape/foco.

### 3.4 WPP Connector (impacto cruzado)

- A F1 do WPP depende da F1 do Atlas (`Popover`, `Modal`, `Field`, `SkeletonPage`, `CodeBlock`/`DetailList`). Atualizar o Atlas primeiro e sincronizar por contrato/diff; não existe pacote compartilhado.

## 4. Compatibilidade, migração e rollback

- **Sem migração de dados/schema/API.** Não há alteração de persistência, contratos HTTP, webhooks ou autenticação.
- **Compatibilidade de props:** `Modal` mantém props atuais e adiciona `size`; `Select` mantém API e adiciona `size`/`invalid`/`describedBy`; `Card` adiciona `variant`; `DatePicker` mantém props. Consumidores existentes continuam compilando se defaults forem preservados.
- **Rollback:** mudanças são estáticas no frontend; reverter o commit/PR e redeployar restaura o bundle/CSS anterior. Não há dados a compensar. Evidências/screenshots podem permanecer em docs.
- **Rollout:** recomendável PRs por fase/portal; F0/F1 globalmente arriscados devem ir primeiro com validação visual antes de F2–F5. Como o pipeline de deploy do Atlas também executa jobs de backend a cada push, manter commits de UI isolados e sem mudanças pendentes de backend.

## 5. Segurança, privacidade, concorrência e performance

- **Segurança/privacidade:** nenhum novo fluxo de dados, permissão, token ou log; nenhuma mudança de tenant/ownership. Nova dependência `@radix-ui/react-popover` é da mesma família Radix já usada; verificar lockfile/integridade e `npm audit`/diff de dependências no PR.
- **Concorrência/async:** não há alteração de rede, filas, idempotência ou persistência. O único aspecto assíncrono é foco/overlay de UI e carregamento de testes; sem risco de duplicidade de dados.
- **Performance:** novo JS de Popover entra no bundle das telas que já importam `DatePicker`/`FilterBar`/`NotificacoesBell`; impacto pequeno e localizado. CSS/keyframes adicionais são pequenos. Medir tamanho do bundle no build se desejado; não há números medidos nesta análise.
- **CI/operação:** Atlas usa `yarn install --frozen-lockfile` no deploy; adicionar dependência exige `yarn install` e commit do `yarn.lock` (e `package-lock.json` coerente). Build local/CI deve rodar `format`, `lint`, `build`, `test`.

## 6. Registro de riscos

| ID | Severidade | Risco | Evidência | Mitigação/verificação | Residual |
| --- | --- | --- | --- | --- | --- |
| A-H1 | High | `@radix-ui/react-popover` sem atualizar `frontend/yarn.lock` quebra deploy (`yarn install --frozen-lockfile`) | `.github/workflows/deploy-dev.yml:179`, `deploy-prod.yml:175`; `frontend/yarn.lock` e `package-lock.json` presentes | Atualizar ambos os lockfiles no mesmo PR da F1; rodar `yarn install --frozen-lockfile` + `yarn build` localmente/CI | Baixo após condição |
| A-H2 | High | Alteração global de `.btn`/`.btn-sm` height e `rounded-full`/`rounded` gera regressão visual/layout em massa (156 usos de `btn-sm`, 238 de `btn`, 47 `rounded-full`, 5 `rounded`) | `globals.css`, `tailwind.config.ts`; contagens no repo | Fazer F0 com screenshots antes/depois de telas densas (boards, financeiro, tabelas, auth, landing); ou adiar mudança de altura de `.btn` para a F4, mantendo compatibilidade até migrar; checklist visual nos 4 breakpoints | Médio (muitas telas) |
| A-H3 | High | Testes existentes falham por mudanças intencionais de contrato acessível/classe CSS | `date-picker/index.test.tsx` (nomes "15"/"1"), `card-modal.test.tsx:117` (`border-status-danger`) | Atualizar asserts para o novo contrato (`aria-label` completo, `field-error`/`aria-invalid`) e adicionar testes de foco/teclado; não apenas remover asserts | Baixo |
| A-H4 | High | Overlays aninhados (`DatePicker`/pickers em `CardModal`/`Cronograma`) e novos modais com scroll causam foco preso/duplo scroll em fluxos críticos de board/projeto | `card-modal.tsx:14-22,174`, `cronograma-painel.tsx:409-460`, `board-settings.tsx:472`, `panel-builder.tsx:313` | Testes manuais/automatizados de teclado em CardModal, Cronograma, board-settings e panel-builder; remover overrides de scroll na mesma entrega do novo Modal; validar Esc/foco/scroll | Médio |
| A-M1 | Medium | Landing perde Montserrat se `index.html` remover o link | `index.html:13`; `landing/page/index.tsx:222` | Manter Montserrat no `index.html` ou migrar o uso de forma explícita; screenshot da landing | Baixo |
| A-M2 | Medium | Migração de selects/inputs em automação, investidores e qualificação altera comportamento de formulário público/interno | `automation-panel.tsx:443-509`, `investidores/page:158-182`, `qualificacao/page:129-135` | Preservar estado/regras; adicionar testes de interação para automação (incl. `fromColumnId`), filtros de investidores e fluxo de qualificação; validar manualmente | Médio |
| A-M3 | Medium | Troca de `.animate-in`/animações e remoção de classes mortas altera timing/visual de modais/selects/tooltips | `globals.css`, `select/index.tsx:75`, `tooltip/index.tsx:25` | Verificar abertura/fechamento e `prefers-reduced-motion`; screenshots; manter durações do plano | Baixo |
| A-L1 | Low | Novo Popover adiciona peso pequeno ao bundle e requer manutenção | `package.json`; uso por `DatePicker`/NotificacoesBell | Medir bundle no build; manter dependência restrita à F1 | Baixo |

## 7. Testes de regressão obrigatórios

- **Testes existentes (rodar e ajustar com intenção):** `components/ui/{checkbox,date-picker,select}/index.test.tsx`; `features/admin/boards/components/{automation-panel,card-modal}.test.tsx`; `features/admin/boards/{detalhe,lista,metrics}/page/index.test.tsx`; `features/admin/investidores/page/index.test.tsx`; `features/investidor/projetos/page/index.test.tsx`.
- **Novos testes de primitivas:** `Button` loading/disabled; `Field`/`Input`/`Textarea` aria/invalid/describedBy; `Select` size/teclado/empty/disabled; `Modal` scroll/Escape/foco/tamanhos; `DatePicker` teclado/Escape/retorno de foco + `aria-label` completo; `Popover`; `CodeBlock`/`DetailList`/`FilterBar`.
- **Testes de fluxo:** automação de board (criar/editar com selects Radix, `card.move`/`fromColumnId`), filtros de investidores, qualificação (select/inputs + cartões locais), CardModal (campos dinâmicos, DatePicker dentro do Modal, Label/Assignee pickers), cronograma (DatePicker em modal), board-settings (scroll/abas), FilterBar nas 4 páginas.
- **Validação visual/keyboard:** 54 páginas da matriz do plano em 4 breakpoints; foco/Escape em modais e pickers; `prefers-reduced-motion`; `format`, `lint`, `build`, `test`.
- **CI:** verificar `yarn install --frozen-lockfile` e `yarn build` após atualizar `yarn.lock`; manter `package-lock.json` coerente.

## 8. Condições para liberação (obrigatórias antes de codar/mesclar)

1. **Lockfile:** atualizar `frontend/yarn.lock` (usado no CI/deploy) e `frontend/package-lock.json` ao adicionar `@radix-ui/react-popover`; validar `yarn install --frozen-lockfile`.
2. **Montserrat:** manter o carregamento no `index.html` ou remover/substituir o uso em `landing/page/index.tsx:222` com aprovação e screenshot antes/depois.
3. **Testes existentes:** atualizar os asserts de `date-picker` e `card-modal` para o novo contrato (não enfraquecer), além de adicionar cobertura de automação/qualificação/filtros.
4. **Alturas globais de botões:** executar F0 com validação visual das telas densas ou adiar a mudança de altura de `.btn`/`.btn-sm` para a F4, evitando regressão em massa antes da migração.
5. **Overlays aninhados/modais:** remover overrides de scroll dos modais na mesma entrega do novo `Modal` (ou manter compatibilidade) e validar foco/Escape/scroll em CardModal, Cronograma, board-settings e panel-builder.
6. **Ordem cross-repo:** concluir F1 do Atlas (com contratos e lockfile) antes de iniciar a F1 do WPP.
7. **Evidências:** registrar screenshots/keyboard antes/depois em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.

## 9. Premissas e lacunas de evidência

- **Premissa:** o plano revisado será executado como escrito (F0→F6) e sem alterações de backend/API; qualquer mudança de escopo exige nova análise de impacto.
- **Lacuna:** não foi executado build/lint/test nem inspeção visual em navegador nesta análise (somente leitura); contagens de classes/consumidores vieram de busca estática e podem variar se o working tree mudar.
- **Lacuna:** comportamento exato de foco de Radix Popover dentro de Radix Dialog só será confirmado com testes de interação/manual.
- **Lacuna:** impacto de performance/bundle não foi medido; estimativa qualitativa apenas.

## 10. Próximo estágio

Impacto **liberado com condições**. O plano já está aprovado; antes de implementar, executar `implementation-standards-enforcement` conforme fluxo do repositório e cumprir as condições desta análise dentro dos PRs. Esta liberação de impacto não substitui aprovação do plano, standards enforcement nem execução dos testes.
