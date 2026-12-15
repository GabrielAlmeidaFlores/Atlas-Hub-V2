# Frontend — Design System Atlas Hub

Espelha o system design do **PULSE-IPS**. Só a marca Atlas muda (navy/gold + logo).

## Não mudar

- Fluxos de negócio / rotas / contratos de API
- Navy `#1B2B5E`, gold `#C49020`
- `public/atlas-logo.png`, `public/atlas-icon.png`

## Regras de UI

1. **Raios:** `sm=4px` (checkbox/opções/código inline), `md=6px` (badges/menus/blocos de código), `default=8px` (cards/inputs/modais), `full=9999px` (avatar/dot/pill/trilho).
2. **Roboto** como fonte de produto; Montserrat apenas na exceção decorativa da landing.
3. Labels de formulário em caixa normal (`text-[12px] font-medium text-muted-foreground`).
4. Status via tokens `status-success|warning|danger|info` — não usar `emerald`/`orange`/`blue`/`amber` soltos.
5. Superfícies: `bg-muted`, `border-border`, `text-foreground`, `text-muted-foreground` — evitar hex cinza ad hoc (`#E5E7EB`, `#F9FAFB`, etc.).
6. KPIs com `StatCard` (`border-l-4`) ou `kpi-strip`.
7. Listas: `FilterBar` + `DataTable` (`components/ui/filter-bar`, `data-table`) — chrome afiado PULSE.
8. Landing: utilitários `lp-*` + `AnimateIn`.
9. Ações positivas de decisão: `bg-status-success` ou `btn-primary` — não `green-600`.
10. **Loading skeletons espelham o layout final.** Mesmo grid/colunas, quantidade de cards, linhas e altura; preserve o header e use `SkeletonPage` com `stats`, `toolbar`, `table`, `sections` e `cards` correspondentes. Nunca use o skeleton genérico de KPI+tabela em páginas de cards, detalhe ou dashboard com estrutura diferente.

## Status da paridade (2026-07-17)

Alinhado ao chrome de produto: Roboto, raios 4/6/8/9999, tokens `status-*`, shells `h-14`/`h-12`, `FilterBar`/`DataTable`, KPIs `border-l-4`, LP `lp-*`.

**Mantido de propósito (marca Atlas):** navy `#1B2B5E`, gold `#C49020`, logos.

**Exceções intencionais:** landing (`lp-*` e composição própria), cartões de opção locais da qualificação, gráficos/dados e blocos de código (`CodeBlock`/`CodeInline`/`CodeTextarea`), botões estruturais de arraste do board.

**Motion:** controles 150ms; modais/overlays 200ms entrada (`cubic-bezier(0.16, 1, 0.3, 1)`) / 150ms saída; popovers/selects/menus 160ms/120ms; `.animate-in` 220ms; progresso 300ms; `prefers-reduced-motion` respeitado.

**Diferenças estruturais aceitas (não são estilo de produto):** Vite+RR vs Next; toasts próprios vs `sonner`; Tailwind 3 vs 4.

## Onde editar

| O quê | Onde |
|---|---|
| Tokens / `.btn` / `.field` / `.table` | `src/styles/globals.css` |
| Tailwind theme | `tailwind.config.ts` |
| Badges helpers | `src/lib/badge-labels.ts` |
| Shells | `src/app/layouts/` |
| Toasts | `src/components/ui/toast-provider` |
| Tabelas / filtros | `src/components/ui/data-table`, `filter-bar` |

## Referência

`/Users/gabrielflores/Documents/projects/production/PULSE-IPS` — `src/app/globals.css`, `src/libs/design-system/*`.
