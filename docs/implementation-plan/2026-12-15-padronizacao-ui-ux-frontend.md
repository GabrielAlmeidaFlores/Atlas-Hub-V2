# Padronização de UI/UX — frontend do Atlas-Hub-V2

**Data:** 2026-12-15
**Revisão:** 2 (corrige achados da revisão independente: decisão visual registrada, contratos fechados, matriz de páginas/requisitos, estratégia de testes executável e escopo da qualificação resolvido)
**Repositório:** `project/Atlas-Hub-V2`
**Base analisada:** `master` em `ddf7927` (working tree limpo antes deste plano)
**Status:** implementação parcial no working tree (2026-12-15); sem commit/push/deploy. Concluídos: F0 (tokens/Tailwind/CSS/docs/AGENTS), F1 (primitivas, Popover, DatePicker, Modal, CodeBlock/DetailList, FilterBar), parte de F2/F3/F5 (selects nativos zerados, automação/investidores/qualificação/card-modal, notificações/pickers, modais com `size`, tokens de raio). Pendentes: migração dos demais inputs/textareas/buttons crus (36/59 arquivos), skeletons fiéis nas páginas indicadas, validação visual/keyboard e screenshots em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.
**Escopo:** `frontend/src`, `frontend/src/styles/globals.css`, `frontend/tailwind.config.ts`, `frontend/index.html`, `frontend/package.json` (dependência Radix Popover), `frontend/DESIGN.md`, testes de UI e evidências visuais em `docs/implementation-plan/evidence/`. Não altera backend, contratos de API, rotas, autenticação nem regras de negócio.

## 1. Objetivo

Deixar todas as telas do frontend do Atlas-Hub-V2 visual e comportamentalmente consistentes, preservando a identidade Atlas (navy `#1B2B5E`, gold `#C49020`, logos) e as diferenças intencionais entre produto, autenticação e landing. A padronização cobre:

- selectboxes (um único componente acessível, sem `<select>` nativo);
- inputs, textareas, checkboxes, date pickers e validação de formulário;
- botões, botões de ícone, links de ação e estados de carregamento;
- modais, confirmações, popovers, dropdowns e painéis flutuantes;
- tabelas, cards, badges, alertas, abas, segmented controls, empty states e skeletons;
- transições, animações, foco, hover, disabled e reduced motion;
- tipografia, raios, cores semânticas, superfícies e espaçamentos.

## 2. Decisão 0 — fundação visual (DECIDIDA em 2026-12-15)

A divergência entre `frontend/DESIGN.md` e o código foi analisada:

| Tema | Documento legado | Código atual | Decisão |
| --- | --- | --- | --- |
| Fonte | Poppins como fonte única (`frontend/DESIGN.md:14`) | Roboto em `index.html`, `tailwind.config.ts` e `globals.css`; Montserrat só decorativo na landing | **Adotar Roboto** e atualizar `DESIGN.md` |
| Raio | Radius 0 em chrome de produto (`DESIGN.md:13`) | `--radius: 8px`; `rounded-[8px]` em cards/inputs/modais; `[6px]` em badges/select; `[4px]` em checkbox/opções; escala Tailwind mapeada para 0, fazendo `rounded-full` virar 0 | **Adotar raios 4px (`sm`), 6px (`md`), 8px (`default`), 9999px (`full`)** e corrigir `tailwind.config.ts` |
| Labels | uppercase + tracking-widest (`DESIGN.md:15`) | `.form-label` em caixa normal, `text-[12px] font-medium text-muted-foreground` | **Adotar caixa normal** e atualizar `DESIGN.md` |

**Justificativa:** o padrão já implementado nos componentes compartilhados dos dois projetos é Roboto + raios 8/6/4/9999; manter Poppins/0 exigiria redesign visual amplo e conflita com a maior parte do código atual. A decisão deve ser espelhada no plano do WPP Connector.

**Consequência documental:** a F0 atualiza `frontend/DESIGN.md` para remover as regras de Poppins/radius 0/labels uppercase e registrar os tokens, contratos e exceções aprovados. Não há mais decisão pendente antes de codar.

## 3. Evidências da auditoria

### 3.1 Fundação e tokens

- `frontend/src/styles/globals.css` define `--radius: 8px` e aliases iguais (`--radius-sm/lg/xl`), mas `frontend/tailwind.config.ts:79` sobrescreve `borderRadius` para 0 em `sm/default/md/lg/xl/2xl/3xl/full`.
- `frontend/index.html` carrega Roboto e Montserrat; `globals.css` e `tailwind.config.ts` usam Roboto.
- `globals.css` tem `prefers-reduced-motion` global, mas transições ad hoc em `.btn`, `.card-lift`, `.field`, `.lp-*`, `.progress-fill` e `transition-all` em 13 ocorrências.
- O `Select` usa `data-[state=closed]:animate-out`, `fade-in-0` e `zoom-in-95` (`src/components/ui/select/index.tsx:75`), e o `Tooltip` usa `fade-in-0 zoom-in-95` (`src/components/ui/tooltip/index.tsx:25`). Essas classes não existem no CSS do projeto (não há `tailwindcss-animate`); a abertura roda `.animate-in` (`fadeSlideUp` 0,32s) e o fechamento não tem animação própria.
- `frontend/DESIGN.md` está desatualizado em relação ao código (Poppins/radius 0/labels uppercase).

### 3.2 Componentes compartilhados existentes

Existem em `frontend/src/components/ui`: `Modal`, `Select`, `Checkbox`, `DatePicker`, `FilterBar`, `DataTable`, `EmptyState`, `Skeleton` (+ `SkeletonPage`), `Spinner`, `StatCard`, `ToastProvider`, `Tooltip`, `HelpHint`, `ConfirmDialog`, `PageHeader`.

Faltam primitivas que já existem no WPP Connector: `Button`/`IconButton`, `Badge`, `Card`/`CardHeader`, `Field`/`Input`/`Textarea`, `Alert`, `FormSection`, `SegmentedControl`, `ToggleChip`, `NavButton`. Também faltam `Popover`, `CodeBlock`/`CodeInline`/`CodeTextarea` e `DetailList`/`DetailRow`, que serão criados na F1.

Divergências entre os dois projetos:

- `ConfirmDialog` deste projeto usa `<button className="btn ... rounded-[8px]">` cru; o WPP usa `Button`.
- `HelpHint` e `ToastProvider` usam `<button>` cru; o WPP usa `IconButton`.
- `Modal` deste projeto tem corpo rolável (`max-h-[calc(100dvh-2rem)]`, flex column, `overflow-y-auto`) e fechamento com `IconButton`; o do WPP está sem scroll interno e com botão de fechamento cru.
- `EmptyState` deste projeto não tem `size="sm"`/`variant="plain"`, usados no WPP.
- Testes de UI existentes: `checkbox/index.test.tsx`, `date-picker/index.test.tsx`, `select/index.test.tsx`, `automation-panel.test.tsx`, `card-modal.test.tsx`, `boards/detalhe/page/index.test.tsx`, `boards/lista/page/index.test.tsx`, `boards/metrics/page/index.test.tsx`, `investidores/page/index.test.tsx`, `investidor/projetos/page/index.test.tsx`. Não há testes para `Modal`, `ConfirmDialog`, `Field`, `Button`, `Toast` nem `FilterBar`.

### 3.3 Selectboxes e formulários crus

- `<select>` nativo em 3 arquivos (9 ocorrências):
  - `features/admin/boards/components/automation-panel.tsx` (6);
  - `features/admin/investidores/page/index.tsx` (2);
  - `features/landing/para-incorporadoras/qualificacao/page/index.tsx` (1).
- `<input>` cru em 43 arquivos (152 linhas) e `<textarea>` cru em 10 arquivos (15 linhas); muitos usam só `className="field"`, sem `Field`, sem `id`/label associado, sem `aria-invalid`/`aria-describedby`.
- `FilterBar` usa `<input className="field ...">` cru (`src/components/ui/filter-bar/index.tsx:93`).
- `Checkbox` interno usa `<input type="checkbox" className="peer sr-only">` (aceitável dentro da primitiva), mas `automation-panel.tsx` usa `<input type="checkbox">` nativo solto.
- Totais de classes soltas em `.tsx`: `btn` 233 ocorrências, `field` 288, `form-group` 133, `card` 181.

### 3.4 Botões e ações

- `<button>` cru em 66 arquivos (270 linhas). Principais concentrações: `board-settings.tsx` (29), `automation-panel.tsx` (15), `board-integrations.tsx` (10), `admin/financeiro/detalhe` (10), `admin/analytics` (10), `date-picker` (11), `notificacoes-bell` (4), layouts `admin-layout`/`incorporadora-layout` (3 cada), `investidor-layout` (1).
- Variam entre `btn btn-outline btn-sm`, `btn btn-navy`, `btn btn-primary`, `btn btn-secondary rounded-[8px]`, ícones em `h-8 w-8`/`p-1.5`, links estilizados como botão e botões sem `focus-visible` consistente.
- Loading é feito com texto + spinner manual ou apenas ícone, sem componente único que troque ícone por spinner mantendo dimensões.

### 3.5 Modais, popovers e overlays

- `Modal` (`src/components/ui/modal/index.tsx`): `max-w-lg` sem prop de tamanho; telas passam `className` com `max-h-[90vh]`, `overflow-y-auto`, `flex max-h-[calc(100vh-2rem)] flex-col overflow-hidden`, `transition-[width,max-height,max-width] duration-200 ease-out` (`board-settings.tsx:472`, `metrics/page:441`, `panel-builder.tsx:313`).
- `DatePicker` (`src/components/ui/date-picker/index.tsx`) abre `<div role="dialog">` customizado, sem portal, sem focus trap, sem `Escape`, sem retorno de foco e com `<button>` sem `focus-visible`; painel com raio 8 e animação inexistente.
- `NotificacoesBell` (`src/components/shared/notificacoes-bell/index.tsx`) usa portal com backdrop e `role="dialog"`, mas sem focus trap/retorno de foco e com `<button>` cru; painel `rounded-[12px]`.
- `LabelPicker` (`features/admin/boards/components/label-picker.tsx`) e `AssigneePicker` (`.../assignee-picker.tsx`) têm dropdowns customizados.
- `ColumnActionsMenu` e `BoardNotificationRecipients` já usam `@radix-ui/react-dropdown-menu`, mas repetem classes e não compartilham animação com `Select`/`Tooltip`.
- `board-settings.tsx` e `panel-builder.tsx` sobrescrevem overflow/altura do modal, quebrando cabeçalho fixo e corpo rolável.

### 3.6 Cores, superfícies e raios

- Fora dos tokens `status-*`:
  - `features/admin/api-docs/page/index.tsx` usa `text-emerald-*`, `amber-*`, `rose-*`, `blue-*` e `bg-slate-*`/`text-slate-*`;
  - `features/admin/boards/components/board-integrations.tsx` usa `emerald`/`amber`/`sky`;
  - `features/admin/boards/metrics/page/index.tsx` usa `bg-slate-950` no editor JSON;
  - a landing usa hex ad hoc (`#D2A047`, `#FFF8EB`, etc.) e `rounded-[14px]`/`rounded-[10px]` em `para-incorporadoras`, `qualificacao`, `projetos`, `quem-somos`.
- 317 ocorrências de `rounded-[...]` em `.tsx`.
- `api-docs`/editor JSON não têm `CodeBlock`/`CodeInline`/`CodeTextarea`; a mesma mistura aparece no `endpoints` do WPP.

### 3.7 Skeletons, estados vazios e carregamento

- `SkeletonPage` é usado em 40 páginas; 4 usam `<Skeleton>` manualmente sem `SkeletonPage`: `investidor/projeto`, `investidor/projetos`, `admin/boards/detalhe`, `incorporadora/notificacoes`.
- 6 páginas retornam `PageSpinner` genérico: `admin/incorporadoras/detalhe`, `admin/documentos`, `admin/curadoria/detalhe`, `incorporadora/perfil`, `incorporadora/projetos/detalhe`, `incorporadora/projetos/editar`.
- `FilterBar` e `DatePicker` usam `h-9` contra `2.75rem` (44px) do `.field`, gerando alturas diferentes sem escala explícita.

## 4. Sistema alvo

### 4.1 Tokens

- **Cores:** manter navy/gold e tokens semânticos. Proibir `emerald/orange/amber/blue/green/red/yellow/gray/slate/rose/sky` em status/UI; usar `status-success/warning/danger/info` ou tokens `chart-*` documentados. Exceções documentadas: landing (`lp-*`/decisão de marca), gráficos e `CodeBlock`/`CodeInline`/`CodeTextarea`.
- **Tipografia:** Roboto; títulos `text-lg font-semibold tracking-tight` (página), `text-base font-semibold` (modal/seção), corpo `text-sm`, auxiliar `text-xs`, label `text-[12px] font-medium text-muted-foreground`, micro `text-[11px]`; `font-mono` só em IDs, tokens, paths e código.
- **Raios:** `--radius-sm: 4px` (checkbox/opções/chips/código inline), `--radius-md: 6px` (badges/menus/blocos de código), `--radius: 8px` (cards/inputs/modais), `--radius-full: 9999px` (avatar/dot/pill/trilho). `tailwind.config.ts` deve mapear `rounded-sm=4px`, `rounded-md=6px`, `rounded/DEFAULT/lg=8px` e `rounded-full=9999px`; remover a sobrescrita para 0.
- **Sombras (valores exatos):**
  - `shadow-sm`: `0 1px 2px rgb(15 23 42 / 0.04)`;
  - `shadow-card`: `0 1px 2px rgb(15 23 42 / 0.04), 0 6px 16px rgb(15 23 42 / 0.05)`;
  - `shadow-modal`: `0 8px 30px rgb(15 23 42 / 0.16)` (modais/menus/popovers);
  - `shadow-navy-sm`/`shadow-gold-sm` mantidos para CTAs/landing.
  Atualizar `boxShadow.card` (hoje `"none"`) e adicionar `boxShadow.modal`; remover sombras hex repetidas nas páginas.
- **Alturas oficiais:** `sm` 36px (`h-9`, `px-3`, `text-xs`), `md` 44px (`h-11`, `px-3.5`/`px-5`, `text-sm`), `lg` 48px (`h-12`, `px-7`, `text-base`). `Field`/`Input`/`Textarea`/`Select`/`DatePicker` usam `md` por padrão e `sm` em filtros/toolbars; `Button` `icon` = `h-9 w-9 p-0`.
- **Espaçamento:** páginas `page-content space-y-5`; cards `p-5`/`p-6`; formulários `space-y-4`/`gap-2.5`; grids `gap-5`.

### 4.2 Movimento

Sem nova dependência para animação. Criar em `globals.css` e mapear em `tailwind.config.ts`:

| Utilitário | Keyframe/uso | Duração/easing |
| --- | --- | --- |
| `.animate-in` | `fadeSlideUp` (entrada de página/lista/empty) | 220ms ease-out |
| `.animate-modal-in` / `.animate-modal-out` | `modalSlideDown` / `modalSlideUp` | 200ms `cubic-bezier(0.16, 1, 0.3, 1)` / 150ms ease-in |
| `.animate-overlay-in` / `.animate-overlay-out` | `modalFadeIn` / `modalFadeOut` | 200ms ease-out / 150ms ease-in |
| `.animate-popover-in` / `.animate-popover-out` | `popoverIn` (opacity 0→1, translateY -4px→0) / `popoverOut` (opacity 1→0, translateY 0→-4px) | 160ms ease-out / 120ms ease-in |
| Hover/focus/controles | transições específicas (border/background/color/box-shadow/opacity) | 150ms ease-out |
| Progresso/barra | `.progress-fill` | 300ms ease-out |
| Landing `lp-*` | manter identidade atual | 300–350ms |

Regras: animar apenas `opacity`/`transform` quando possível; trocar `transition-all` por propriedades específicas; remover `fade-in-0`, `zoom-in-95`, `animate-out` e `fade-out-0` sem definição; manter `prefers-reduced-motion` global; spinners/skeletons não podem causar movimento excessivo.

### 4.3 Contratos de componentes

- **`Button` / `IconButton`:**
  - variantes: `primary`, `secondary`, `outline`, `ghost`, `danger`, `success`, `navy`, `gold`, `link`;
  - tamanhos: `sm` (`h-9 px-3 text-xs`), `md` (`h-11 px-5 text-sm`, padrão), `lg` (`h-12 px-7 text-base`), `icon` (`h-9 w-9 p-0`);
  - `isLoading` troca `leftIcon` por `<Spinner size="sm" className="border-white/30 border-t-current" />`, desabilita o botão e preserva largura; `fullWidth`; `buttonStyles` para links;
  - `success` usa nova classe `.btn-success` (`@apply btn bg-status-success px-5 py-2.5 text-white hover:opacity-90`), sem utilitários ad hoc;
  - nenhum `<button>` cru em páginas; exceções documentadas: elementos estruturais de arraste do board e o próprio primitivo.
- **`Field` + `Input`/`Textarea`/`Select`/`Checkbox`:**
  - `Field` permanece composicional (`label?`, `htmlFor`, `hint?`, `error?`, `required?`, `className?`, `children`); renderiza `<label htmlFor>`, hint com `id="${htmlFor}-hint"` e erro com `id="${htmlFor}-error"`; classe `form-group-error` quando há erro;
  - `Input`/`Textarea`: `invalid?: boolean`, `describedBy?: string`; aplicam `field`, `field-error`, `aria-invalid={invalid}` e `aria-describedby={describedBy}`; o chamador passa `id={htmlFor}` e `describedBy` correspondente quando houver hint/erro (teste garante a associação);
  - `Select`: apenas Radix; props `value`, `onValueChange`, `options`, `placeholder`, `id`, `className`, `disabled`, `required`, `ariaLabel`, `invalid?`, `describedBy?`, `size?: 'sm' | 'md'` (padrão `md`; `sm` aplica `h-9 py-1 text-xs`); normaliza `''` via `EMPTY_VALUE`; popover usa `shadow-modal` e `data-[state=open]:animate-popover-in data-[state=closed]:animate-popover-out`;
  - `Checkbox`: único checkbox custom com ícone `Check` (o `Field.Checkbox` nativo do WPP não será portado); props `checked`, `onChange`, `label?`, `id?`, `disabled?`, `className?`, `ariaLabel?`, `invalid?`.
- **`DatePicker`:** mantém API atual (`value`, `onValueChange`, `placeholder`, `id`, `className`, `disabled`, `required`, `ariaLabel`, `min`, `max`); passa a usar o `Popover` Radix; trigger `field` com tamanho `md`/`sm` via classe; calendário com foco roving: `ArrowLeft/ArrowRight` ±1 dia, `ArrowUp/ArrowDown` ±7 dias, `PageUp/PageDown` ±1 mês, `Home/End` início/fim da semana, `Enter/Space` seleciona, `Escape` fecha e devolve foco ao trigger; cada dia com `aria-label` completo (ex.: “15 de dezembro de 2026”) e `aria-selected`; dias fora de `min`/`max` `disabled`.
- **`Modal`:**
  - props `open`, `onOpenChange`, `title`, `description?`, `children`, `size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl'`, `className?`;
  - `size` mapeia 1:1 para `max-w-sm`…`max-w-5xl`; padrão `lg`; `className` só adiciona classes não relacionadas a largura/altura/overflow;
  - painel: `flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-[8px] border border-border bg-card p-6 shadow-modal`, header `shrink-0`, corpo `min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1`; fechamento `<Dialog.Close asChild><IconButton label="Fechar" variant="outline"><X /></IconButton></Dialog.Close>`; overlay `bg-navy-dark/40 backdrop-blur-[2px]` com `animate-overlay-in/out`; painel `animate-modal-in/out`;
  - `ConfirmDialog` usa `Modal size="md"` + `Button`, sem botões crus.
- **`Popover`:** adicionar `@radix-ui/react-popover` em `frontend/package.json` (mesma família Radix já usada para Dialog/Select/Tooltip; justificativa: portal, posicionamento, dismiss/fora, Escape e foco acessíveis sem reimplementação manual). API: `open?`, `onOpenChange?`, `trigger: ReactNode` (via `asChild`), `children`, `side?: 'top'|'right'|'bottom'|'left'` (padrão `bottom`), `align?: 'start'|'center'|'end'` (padrão `start`), `sideOffset?: number` (padrão 4), `className?`; portal, `collisionPadding=8`, `shadow-modal`, `rounded-[6px]`, animações `animate-popover-in/out`; usado por `DatePicker`, `LabelPicker`, `AssigneePicker` e `NotificacoesBell` (no mobile pode usar `Modal`). `Select`/`Tooltip` mantêm Radix próprio, mas usam os mesmos utilitários de animação/sombra/raio.
- **`Card` / `CardHeader`:** `Card` adiciona `variant?: 'default' | 'navy'` (padrão `default`; `navy` aplica `card-navy text-white`), mantendo `className`/`children`; `padding` continua via `className` (`p-5`/`p-6`/`p-0`) para não quebrar usos atuais.
- **`CodeBlock` / `CodeInline` / `CodeTextarea`** (em `components/ui/code-block`, criados na F1):
  - `CodeBlock`: `children: ReactNode`, `className?`, `maxHeight?: 'sm' | 'md' | 'lg' | 'none'` (padrão `none`); `<pre>` com `overflow-auto rounded-[6px] border border-border bg-muted/30 p-3 font-mono text-xs leading-relaxed text-foreground`, `max-h-48`/`max-h-80`/`max-h-[55vh]` para `sm`/`md`/`lg`;
  - `CodeInline`: `<code>` com `rounded-[4px] border border-border bg-muted/40 px-1 py-0.5 font-mono text-[11px] text-foreground`;
  - `CodeTextarea`: estende `TextareaHTMLAttributes<HTMLTextAreaElement>`; base `min-h-[55vh] w-full resize-y rounded-[6px] border border-border bg-navy-dark p-4 font-mono text-[11px] leading-relaxed text-white outline-none focus:border-navy focus-visible:ring-2 focus-visible:ring-navy/20`.
- **`DetailList` / `DetailRow`** (em `components/ui/detail-list`, criados na F1): `DetailList` envolve `div className="divide-y divide-border"`; `DetailRow` recebe `label: string`, `value: ReactNode`, `mono?: boolean`; grid `grid-cols-[130px_minmax(0,1fr)] gap-3 py-2 text-sm`, label `text-muted-foreground`, valor `break-all font-medium text-foreground` (ou `font-mono text-xs` quando `mono`). Usado em `FailureDetailsModal` (WPP), detalhes de tokens em `api-tokens`/`usuarios` e blocos equivalentes.
- **`Badge`/`Alert`/`FormSection`/`SegmentedControl`/`ToggleChip`/`NavButton`:** portar do WPP com os mesmos contratos; `SegmentedControl` usa `rounded-md` e itens `rounded-sm`; `ToggleChip` usa `badge` com raio `md`.
- **`DataTable`/tabelas:** cabeçalho `bg-muted/70`, células `px-5 py-3.5`, hover `bg-muted/60`, wrapper `rounded-[8px] border border-border bg-card shadow-card`; ações à direita com `Button`/`IconButton`; IDs com `font-mono text-[11px]`.
- **`Skeleton`:** `SkeletonPage`/`SkeletonFilterBar`/`SkeletonTable`/`SkeletonCard` com alturas `sm`/`md`; `PageSpinner` só fallback de rota/erro.
- **Acessibilidade:** label associado ou `aria-label`; `focus-visible` em todos os interativos; diálogos via Radix com focus trap; ícones decorativos `aria-hidden`; status não apenas por cor; `aria-expanded`/`aria-haspopup` em disclosures/menus.
- **Exceção intencional da landing/qualificação:** os cartões de opção customizados (única/múltipla) permanecem componente local da página, com foco/hover/raio/tokens alinhados; não serão convertidos em `Checkbox`/`Radio` nesta entrega para não alterar a UX do formulário público. A landing mantém `lp-*` e composição própria; apenas controles de formulário (`Select` de estado, `Input` de cidade/nome/telefone), botões, foco e tokens fora de marca são padronizados.

## 5. Fases de implementação

### F0 — Fundação (tokens, CSS, Tailwind, docs)

Arquivos: `frontend/src/styles/globals.css`, `frontend/tailwind.config.ts`, `frontend/index.html`, `frontend/DESIGN.md`.

1. Aplicar a decisão registrada: Roboto + raios 4/6/8/9999 + labels em caixa normal.
2. Corrigir `borderRadius` e `boxShadow` no Tailwind conforme §4.1; manter `.btn`, `.field`, `.card`, `.badge` como base dos primitivos; adicionar `.btn-success`.
3. Adicionar keyframes/utilitários de animação de modal/overlay/popover (§4.2); remover referências mortas em `Select`/`Tooltip`; trocar `transition-all` por transições específicas.
4. Ajustar alturas/tamanhos de `.btn`/`.btn-sm`/`.field`/`.select`/`textarea.field` para `sm`/`md`/`lg`.
5. Atualizar `frontend/DESIGN.md`: tokens, motion, contratos, tamanhos, exceções (landing, gráficos, código) e remover regras de Poppins/radius 0/labels uppercase.

Aceite: `npm run build`/`lint`/`test` existentes passam; nenhuma classe de animação citada em componente fica sem definição; tokens documentados.

### F1 — Primitivas compartilhadas

Arquivos: `frontend/src/components/ui/**`, `frontend/package.json` (`@radix-ui/react-popover`), `frontend/src/components/ui/*/index.test.tsx`.

1. Portar/adaptar do WPP: `Button`, `IconButton`, `Badge`, `Card`/`CardHeader`, `Field`/`Input`/`Textarea`, `Alert`, `FormSection`, `SegmentedControl`, `ToggleChip`, `NavButton` — portar `Field` já sem `Checkbox` nativo.
2. Unificar `Checkbox` (ícone custom) como único checkbox; atualizar `Field`/`Input`/`Textarea` com `invalid`/`describedBy`/ids de hint/erro.
3. Corrigir `Modal` (contrato §4.3, `IconButton`, tamanhos), `ConfirmDialog` (`Modal size="md"` + `Button`), `HelpHint`/`ToastProvider` (`IconButton`/`Button`), `EmptyState` (`size`/`variant`).
4. Adicionar `@radix-ui/react-popover` e criar `Popover` (§4.3); refatorar `DatePicker` para usá-lo e implementar teclado/aria/foco/Escape; alinhar `Select` (`size`, `invalid`, `describedBy`, animação) e `Tooltip`.
5. Criar `CodeBlock`/`CodeInline`/`CodeTextarea` e `DetailList`/`DetailRow` (§4.3).
6. Ajustar `SkeletonPage`/`SkeletonFilterBar`/`SkeletonTable` para alturas `sm`/`md`; migrar `FilterBar` para `Input` e `Select` com `size="sm"` (mover do F2 para cá).

Aceite: cada primitiva tem contrato no `DESIGN.md`; testes unitários para `Button`, `IconButton`, `Field`/`Input`/`Textarea` (erro/hint/aria), `Select` (teclado/empty/disabled/size), `Checkbox`, `DatePicker` (teclado/Escape/retorno de foco), `Modal`/`ConfirmDialog` (Escape/foco/scroll/tamanhos), `Popover`, `CodeBlock`/`DetailList`, `Toast`, `FilterBar`; nenhum primitivo usa `<button>`/`<input>` fora do próprio wrapper (incluindo `FilterBar`).

### F2 — Formulários e selectboxes

1. **Selects nativos → `Select`:** `automation-panel.tsx`, `admin/investidores/page/index.tsx`, `landing/para-incorporadoras/qualificacao/page/index.tsx`. Na qualificação, apenas o `Select` de estado e os inputs de cidade/nome/telefone são migrados; os cartões de opção customizados permanecem locais com tokens/foco/hover alinhados (exceção documentada).
2. **Inputs/textareas → `Field` + `Input`/`Textarea`:** migrar os arquivos com controles crus, em ondas:
   - autenticação: `auth/cadastro`, `cadastro-investidor`, `confirmar-email`, `esqueci-senha`, `login`, `redefinir-senha`, `verificar-codigo-senha`;
   - incorporadora: `perfil`, `projetos/novo`, `projetos/editar`;
   - investidor: `perfil`, `senha`;
   - boards: `automation-panel`, `board-integrations`, `board-settings`, `card-modal`, `column-actions-menu`, `file-field`, `label-picker`, `lista`, `metrics/panel-builder`, `metrics/page`;
   - admin: `analytics/page`, `analytics/users`, `api-docs`, `api-tokens`, `configuracoes/sections/security-section`, `curadoria/detalhe`, `documentos`, `financeiro/detalhe`, `financeiro/lista`, `usuarios`;
   - shared: `cronograma-painel`, `currency-input` (manter máscara, usar `Input`), `documentos-checklist`, `equipe-editor`, `projeto-fotos-field`, `viabilidade-calculator`;
   - landing/qualificação: inputs de cidade/nome/telefone.
3. **Validação:** erros usam `Field error` + `invalid` + `aria-invalid` + `aria-describedby`; labels associados por `htmlFor`/`id`.
4. **Checkbox:** substituir checkboxes nativos em `automation-panel`, `board-settings`, `board-integrations`, `card-modal`, etc. pelo `Checkbox` padrão.

Aceite: `grep -rn "<select" frontend/src` retorna zero fora de primitivas; inputs/textareas crus só dentro de `components/ui` e casos estruturais documentados (ex.: upload nativo escondido); testes de interação de `automation-panel`, `card-modal`, `investidores`, `investidor/projetos` e novos testes das telas de auth/qualificação passando.

### F3 — Modais, confirmações e overlays

1. Remover overrides de `max-h`, `overflow`, `flex-col` e `transition-[width,max-height]` de `board-settings`, `metrics/page`, `panel-builder`, `board-members` e demais chamadas; mapear para `Modal size`: `board-settings`/`endpoints create` (`3xl`), `metrics/page`/`panel-builder` (`5xl`), `board-members` (`4xl`), `automation-panel`/`api-tokens` (`2xl`), `confirm-dialog` (`md`), demais conforme `max-w` atual.
2. `DatePicker` já refatorado na F1; revisar integração nos formulários/filtros.
3. Refatorar `NotificacoesBell` para `Popover` (desktop) e `Modal`/painel equivalente no mobile, usando `IconButton` no sino/fechar e `Button` nas ações; painel com `rounded-[8px]`/`shadow-modal`.
4. Converter `LabelPicker` e `AssigneePicker` para `Popover`/`Select` apropriado; seleção múltipla com `Checkbox` quando necessário, sem dropdowns customizados.
5. Unificar item/estado de `ColumnActionsMenu` e `BoardNotificationRecipients` (Radix DropdownMenu) com o estilo/animação do `Select`.
6. Revisar `api-docs`/disclosures para usar `Button` ghost/ícone com `aria-expanded`.

Aceite: todos os overlays fecham com Escape, retornam foco ao gatilho, travam scroll quando modal, têm animação de entrada/saída; nenhum modal com scroll duplicado; teste manual de teclado em modal de card, board settings, automação, date picker e notificações; testes unitários de `Popover`/`NotificacoesBell` cobrindo foco/Escape.

### F4 — Botões e ações

1. Substituir `<button>` cru por `Button`/`IconButton` em todas as páginas e componentes, priorizando:
   - layouts `admin-layout`, `incorporadora-layout`, `investidor-layout`;
   - board components (`board-settings`, `automation-panel`, `board-integrations`, `column-actions-menu`, `board-members`, `board-header`, `card-modal`, `file-field`, `label-picker`, `assignee-picker`, `board-notification-recipients`, `detalhe`, `lista`, `metrics`);
   - admin pages (`analytics`, `api-docs`, `api-tokens`, `curadoria/detalhe`, `documentos`, `financeiro/*`, `investidores`, `usuarios`, `configuracoes`, `captacao`, `cronograma`);
   - auth pages, incorporadora/investidor pages, shared (`cronograma-painel`, `documentos-checklist`, `document-link`, `equipe-editor`, `notificacoes-bell`, `projeto-fotos-field`, `cartao-obra-painel`).
2. Exceções documentadas: cartões de opção da landing/qualificação permanecem locais; botões de arraste/estruturais do board podem permanecer se não houver equivalência; `confirm-dialog`/`date-picker`/`filter-bar`/`help-hint`/`toast-provider` já foram tratados na F1.
3. Padronizar loading: `Button isLoading` em todas as ações assíncronas; remover spinners inline duplicados; impedir duplo clique.

Aceite: nenhum `<button>` cru fora de `components/ui`, landing decorativa/opção local e exceções documentadas; todos os botões têm variante/tamanho coerente e `focus-visible`.

### F5 — Tabelas, cards, cores, skeletons e páginas

1. **Cores/raios:** substituir `emerald/amber/sky/blue/rose` por `status-*` em `board-integrations`, `api-docs` e `metrics`; usar `CodeBlock`/`CodeInline`/`CodeTextarea` (F1) em `api-docs`, editor JSON de `metrics`, tokens de `api-tokens`/`usuarios` e logs; reduzir `rounded-[...]` aos tokens; na landing, migrar hex para `gold`/`navy`/tokens apenas onde não for decisão de marca documentada.
2. **Skeletons:** substituir `PageSpinner` por `SkeletonPage` fiel em `admin/incorporadoras/detalhe`, `admin/documentos`, `admin/curadoria/detalhe`, `incorporadora/perfil`, `incorporadora/projetos/detalhe`, `incorporadora/projetos/editar`; converter skeletons manuais em `investidor/projeto`, `investidor/projetos`, `admin/boards/detalhe`, `incorporadora/notificacoes` para composições `SkeletonPage`/`SkeletonTable`.
3. **Cards/seções:** usar `Card`/`CardHeader`/`FormSection` em blocos que hoje repetem `className="card ..."`; alinhar `p-5`/`p-6` e headers.
4. **Landing:** preservar `lp-*`, animações e composição; padronizar apenas controles do formulário de qualificação, botões, foco e tokens fora de marca; documentar exceções no `DESIGN.md`.
5. **Revisão por portal:** usar a matriz completa da §6.2; conferir header, conteúdo, loading/empty/error, responsividade e consistência entre páginas irmãs.

Aceite: inspeção visual em 1440/1024/768/390 das telas da matriz; nenhuma quebra de layout; contraste/foco conferidos; todos os itens da matriz com fase/ação concluída.

### F6 — Documentação e validação final

1. Atualizar `frontend/DESIGN.md` (tokens, contratos, exceções, motion, templates de página/skeleton), registrar status/evidências neste plano e adicionar entrada no `CHANGELOG.md`; atualizar `docs/board-automations-api.md`/runbooks somente se a UI alterar textos/contratos visíveis (não previsto).
2. Rodar `cd frontend && npm run format && npm run lint && npm run build && npm test`; adicionar/ajustar os testes da §7.
3. Registrar validação visual/keyboard conforme §7 em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.

## 6. Matrizes de rastreabilidade e cobertura

### 6.1 Requisitos → tarefas → verificação

| Requisito de origem | Tarefa(s) | Verificação |
| --- | --- | --- |
| Análise completa do frontend Atlas | §3 + §6.2 | Inventário conferido por grep e matriz de páginas |
| Padronizar todas as telas/componentes | F2–F5 + §6.2 | Checklist visual/keyboard por página nos 4 breakpoints + critérios de pronto |
| Selectboxes padronizados | F1 `Select` (size/invalid/aria) + F2.1 (3 arquivos) | Testes `Select` + `grep <select` zero fora de primitivas |
| Modais/popovers/dropdowns | F1 `Modal`/`Popover`/`DatePicker` + F3 | Testes unitários de foco/Escape/scroll/tamanho; teclado manual |
| Inputs/textareas/checkboxes/Field | F1 `Field`/`Input`/`Textarea`/`Checkbox` + F2.2–F2.4 | Testes de aria/invalid + testes de fluxo existentes/novos |
| Transições/animações/reduced motion | F0 tokens/motion + F1/F5 aplicação | `grep` classes mortas zero; teste manual `prefers-reduced-motion`; inspeção visual |
| Cores/raios/tipografia/alturas consistentes | F0 tokens + F5.1/F5.3 | `grep` cores proibidas/`rounded-[...]` reduzidos; checklist visual |
| Skeletons fiéis ao layout | F5.2 | Lista das 10 páginas conferida; inspeção visual antes/depois do loading |
| Documentação e testes | F6 + §7 | Comandos executados e evidências registradas |

### 6.2 Matriz completa de páginas (54 páginas de feature)

Legenda: colunas `Inputs`/`Selects`/`Textareas`/`Botões` = ocorrências cruas no arquivo; `Loading` = `PageSpinner` (spinner genérico), `manual` (Skeleton sem SkeletonPage), `SkeletonPage` ou `—`. **Ação obrigatória:** F2 se houver input/select/textarea > 0; F4 se botões > 0; F5.2 conforme coluna Loading; F6 (revisão visual/tokens/keyboard nos 4 breakpoints) em todas.

| Página | Inputs | Selects | Textareas | Botões | Loading |
| --- | --- | --- | --- | --- | --- |
| `features/admin/analytics/page/index.tsx` | 7 | 0 | 0 | 10 | SkeletonPage |
| `features/admin/analytics/users/page/index.tsx` | 1 | 0 | 0 | 0 | SkeletonPage |
| `features/admin/api-docs/page/index.tsx` | 1 | 0 | 0 | 7 | SkeletonPage |
| `features/admin/api-tokens/page/index.tsx` | 1 | 0 | 0 | 7 | SkeletonPage |
| `features/admin/boards/detalhe/page/index.tsx` | 0 | 0 | 0 | 3 | manual |
| `features/admin/boards/lista/page/index.tsx` | 1 | 0 | 1 | 4 | SkeletonPage |
| `features/admin/boards/metrics/page/index.tsx` | 1 | 0 | 1 | 11 | SkeletonPage |
| `features/admin/captacao/lista/page/index.tsx` | 0 | 0 | 0 | 1 | SkeletonPage |
| `features/admin/captacao/oferta/page/index.tsx` | 0 | 0 | 0 | 0 | SkeletonPage |
| `features/admin/configuracoes/page/index.tsx` | 0 | 0 | 0 | 1 | — |
| `features/admin/cronograma/detalhe/page/index.tsx` | 0 | 0 | 0 | 0 | SkeletonPage |
| `features/admin/cronograma/lista/page/index.tsx` | 0 | 0 | 0 | 1 | SkeletonPage |
| `features/admin/curadoria/detalhe/page/index.tsx` | 4 | 0 | 4 | 8 | PageSpinner |
| `features/admin/curadoria/fila/page/index.tsx` | 0 | 0 | 0 | 0 | SkeletonPage |
| `features/admin/dashboard/page/index.tsx` | 0 | 0 | 0 | 0 | SkeletonPage |
| `features/admin/documentos/page/index.tsx` | 5 | 0 | 0 | 6 | PageSpinner |
| `features/admin/financeiro/detalhe/page/index.tsx` | 5 | 0 | 0 | 10 | SkeletonPage |
| `features/admin/financeiro/lista/page/index.tsx` | 2 | 0 | 0 | 5 | SkeletonPage |
| `features/admin/historico/page/index.tsx` | 0 | 0 | 0 | 0 | SkeletonPage |
| `features/admin/incorporadoras/detalhe/page/index.tsx` | 0 | 0 | 0 | 0 | PageSpinner |
| `features/admin/incorporadoras/lista/page/index.tsx` | 0 | 0 | 0 | 0 | SkeletonPage |
| `features/admin/investidores/page/index.tsx` | 1 | 2 | 0 | 5 | SkeletonPage |
| `features/admin/usuarios/page/index.tsx` | 2 | 0 | 0 | 7 | SkeletonPage |
| `features/auth/cadastro/page/index.tsx` | 9 | 0 | 0 | 7 | — |
| `features/auth/cadastro-investidor/page/index.tsx` | 5 | 0 | 0 | 3 | — |
| `features/auth/confirmar-email/page/index.tsx` | 2 | 0 | 0 | 3 | — |
| `features/auth/esqueci-senha/page/index.tsx` | 1 | 0 | 0 | 1 | — |
| `features/auth/login/page/index.tsx` | 3 | 0 | 0 | 4 | — |
| `features/auth/redefinir-senha/page/index.tsx` | 8 | 0 | 0 | 3 | — |
| `features/auth/verificar-codigo-senha/page/index.tsx` | 2 | 0 | 0 | 2 | — |
| `features/incorporadora/dashboard/page/index.tsx` | 0 | 0 | 0 | 0 | SkeletonPage |
| `features/incorporadora/notificacoes/page/index.tsx` | 0 | 0 | 0 | 2 | manual |
| `features/incorporadora/perfil/page/index.tsx` | 7 | 0 | 2 | 1 | PageSpinner |
| `features/incorporadora/projetos/cronograma/page/index.tsx` | 0 | 0 | 0 | 1 | SkeletonPage |
| `features/incorporadora/projetos/detalhe/page/index.tsx` | 0 | 0 | 0 | 1 | PageSpinner |
| `features/incorporadora/projetos/editar/page/index.tsx` | 7 | 0 | 1 | 1 | PageSpinner |
| `features/incorporadora/projetos/novo/page/index.tsx` | 9 | 0 | 1 | 4 | — |
| `features/investidor/perfil/page/index.tsx` | 3 | 0 | 0 | 1 | — |
| `features/investidor/projeto/page/index.tsx` | 0 | 0 | 0 | 1 | manual |
| `features/investidor/projetos/page/index.tsx` | 0 | 0 | 0 | 1 | manual |
| `features/investidor/senha/page/index.tsx` | 3 | 0 | 0 | 2 | — |
| `features/landing/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/landing/para-incorporadoras/obrigado/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/landing/para-incorporadoras/page/index.tsx` | 4 | 0 | 0 | 1 | — |
| `features/landing/para-incorporadoras/qualificacao/page/index.tsx` | 1 | 1 | 0 | 3 | — |
| `features/landing/para-investidores/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/landing/projetos/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/landing/quem-somos/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/legal/central/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/legal/comunicacoes/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/legal/cookies/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/legal/privacidade/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/legal/seguranca/page/index.tsx` | 0 | 0 | 0 | 0 | — |
| `features/legal/termos/page/index.tsx` | 0 | 0 | 0 | 0 | — |

**Componentes compartilhados fora das páginas:** layouts `admin-layout`/`incorporadora-layout`/`investidor-layout` (botões crus, avatar, overlay mobile); `components/shared/*` (inventário em §6.3); `components/ui/*` (F1). Todos entram na revisão F6.

### 6.3 Inventário de arquivos com controles crus (base da F2/F4)

- **Inputs/Textareas (43 + 10 arquivos):** `admin/analytics/page`, `admin/analytics/users/page`, `admin/api-docs/page`, `admin/api-tokens/page`, `admin/boards/components/{automation-panel,board-integrations,board-settings,card-modal,column-actions-menu,file-field,label-picker}`, `admin/boards/lista/page`, `admin/boards/metrics/components/panel-builder`, `admin/boards/metrics/page`, `admin/configuracoes/sections/security-section`, `admin/curadoria/detalhe/page`, `admin/documentos/page`, `admin/financeiro/detalhe/page`, `admin/financeiro/lista/page`, `admin/investidores/page`, `admin/usuarios/page`, `auth/{cadastro,cadastro-investidor,confirmar-email,esqueci-senha,login,redefinir-senha,verificar-codigo-senha}/page`, `components/shared/{cronograma-painel,currency-input,documentos-checklist,equipe-editor,projeto-fotos-field,viabilidade-calculator}`, `components/ui/{checkbox,filter-bar}`, `incorporadora/{perfil,projetos/editar,projetos/novo}/page`, `investidor/{perfil,senha}/page`, `landing/para-incorporadoras/page`, `landing/para-incorporadoras/qualificacao/page`.
- **Selects nativos (3 arquivos):** `admin/boards/components/automation-panel.tsx`, `admin/investidores/page/index.tsx`, `landing/para-incorporadoras/qualificacao/page/index.tsx`.
- **Botões crus (66 arquivos; principais):** layouts `app/layouts/{admin-layout,incorporadora-layout,investidor-layout}.tsx`; shared `cartao-obra-painel`, `cronograma-painel`, `document-link`, `documentos-checklist`, `equipe-editor`, `notificacoes-bell`, `projeto-fotos-field`; UI `confirm-dialog`, `date-picker`, `filter-bar`, `help-hint`, `toast-provider` (F1); admin `analytics`, `api-docs`, `api-tokens`, `boards/*` (assignee-picker, automation-panel, board-header, board-integrations, board-members, board-notification-recipients, board-settings, card-modal, column-actions-menu, file-field, label-picker, detalhe, lista, metrics/panel-builder, metrics/page), `captacao/lista`, `configuracoes`, `cronograma/lista`, `curadoria/detalhe`, `documentos`, `financeiro/detalhe`, `financeiro/lista`, `investidores`, `usuarios`; auth `auth/{cadastro,cadastro-investidor,confirmar-email,esqueci-senha,login,redefinir-senha,verificar-codigo-senha}`; incorporadora `incorporadora/{notificacoes,perfil,projetos/cronograma,projetos/detalhe,projetos/editar,projetos/novo}`; investidor `investidor/{perfil,projeto,projetos,senha}`; landing `landing/{components/cvm-banner,components/marketing-shell,components/projetos-atlas,para-incorporadoras/page,para-incorporadoras/qualificacao/page}`.

## 7. Testes e validação

### 7.1 Testes existentes afetados (10 arquivos)

- Primitivas: `frontend/src/components/ui/{checkbox,date-picker,select}/index.test.tsx` — manter e ampliar para size/invalid/aria/teclado.
- Fluxos: `frontend/src/features/admin/boards/components/{automation-panel,card-modal}.test.tsx`, `boards/{detalhe,lista,metrics}/page/index.test.tsx`, `investidores/page/index.test.tsx`, `investidor/projetos/page/index.test.tsx` — executar sem enfraquecer asserts; ajustar seletores apenas se a marcação acessível mudar (ex.: role/label).
- Não existe teste de `qualificacao` hoje; criar teste de interação para o fluxo de select/inputs e preservação dos cartões de opção.

### 7.2 Novos testes obrigatórios (Vitest + Testing Library já configurados em `frontend/vitest.config.ts`)

- `Button`/`IconButton`: variantes, loading troca ícone/desabilita, clique único.
- `Field`/`Input`/`Textarea`: erro/hint, `aria-invalid`, `aria-describedby`, label associado.
- `Select`: abrir/selecionar, vazio explícito, disabled, teclado, `size="sm"`.
- `Checkbox`: toggle, disabled, label.
- `Popover`/`DatePicker`: abrir/fechar com Escape, retorno de foco, teclado (setas/PageUp/PageDown/Home/End), `min`/`max`.
- `Modal`/`ConfirmDialog`: Escape/foco preso/retorno, corpo rolável com conteúdo alto, cada tamanho aplica `max-w` correto, sem overflow duplicado.
- `Toast`/`FilterBar`/`CodeBlock`/`DetailList`: render, ações e associações.
- `NotificacoesBell`/`LabelPicker`/`AssigneePicker` (se extraídos como componentes testáveis): foco/Escape/seleção.

### 7.3 Validação visual e manual (sem adicionar Playwright ao projeto)

- Usar navegador/Playwright MCP externo ao build (sem dependência em `package.json`) para capturar screenshots em 1440×900, 1024×768, 768×1024 e 390×844 das telas da §6.2, salvando em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/` (antes/depois por fase).
- Checklist manual registrado: Tab/Shift+Tab, Enter/Space/Escape, foco visível, zoom 200%, `prefers-reduced-motion`, contraste, ausência de overflow/clipping, estados default/hover/focus/disabled/loading/empty/error/success.
- Comandos finais: `cd frontend && npm run format && npm run lint && npm run build && npm test`.
- Sem deploy/commit automático; cada fase pode ser entregue em PR próprio para revisão.

## 8. Riscos e mitigação

- **Regressão em formulários longos (projetos/qualificação):** migrar campo a campo mantendo `name`, `value`, `onChange`, validação e testes; não alterar regra de negócio; preservar cartões de opção locais.
- **Selects controlados/empty value:** `Select` já normaliza `''`; garantir string e não `undefined`.
- **Modais com conteúdo dinâmico (card-modal, board-settings, panel-builder):** validar scroll interno e foco antes de remover overrides; testes cobrem conteúdo alto.
- **Dependência Radix Popover:** adicionada na F1 com justificativa de acessibilidade; rodar `npm install` e verificar lockfile; se ausente no ambiente, bloquear F1 até instalar (não reimplementar popover manualmente).
- **Landing:** não uniformizar composição; exceções documentadas no `DESIGN.md`; validar conversão/qualificação manualmente.
- **Cobertura de testes:** ampliar primitivas antes da migração em massa; executar testes de fluxo existentes a cada onda.
- **Mudança visual ampla:** validar screenshots por portal/fase e manter PRs incrementais.

## 9. Critérios de pronto

- Decisão 0 aplicada e `frontend/DESIGN.md` alinhado ao código (Roboto, raios 4/6/8/9999, labels caixa normal, motion, exceções).
- Todos os primitivos da F1 existem, têm contrato documentado e testes; `FilterBar` sem input cru.
- Zero `<select>` nativo e zero `<input>`/`<textarea>`/`<button>` cru fora de `components/ui` e exceções documentadas (landing/opção local, drag estrutural).
- Modais/overlays/selects/date picker/menus com foco, Escape, animação consistente e reduced motion; nenhum `max-w`/`max-h`/`overflow` ad hoc em `Modal` para dimensão.
- Matriz §6.2 com todas as 54 páginas verificadas nos 4 breakpoints; skeletons fiéis nas 10 páginas previstas; cores semânticas; raios/tipografia/alturas/tokens consistentes.
- `npm run format`, `npm run lint`, `npm run build`, `npm test` passando; evidências visuais/keyboard registradas.
