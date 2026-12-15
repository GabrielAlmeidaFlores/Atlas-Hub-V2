# Re-revisão independente — Padronização de UI/UX do frontend do Atlas-Hub-V2

**Plano revisado:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md` (revisão 2, 2026-12-15)
**Revisão anterior:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend-review.md` — REJECTED
**Repositório/base:** `project/Atlas-Hub-V2`, `master` em `ddf7927`; somente documentação alterada.
**Resultado:** **APPROVED** — os achados bloqueantes H1–H5 e os achados M1–M2 da revisão anterior foram endereçados no plano revisado, com contratos, matrizes e validação executável; L1 também foi corrigido. Restam apenas observações não bloqueantes.

## 1. Verificação dos achados anteriores

| Achado | Status | Evidência na revisão 2 |
| --- | --- | --- |
| H1 — Decisão 0 aberta | Corrigido | §2 agora registra decisão: Roboto + raios 4/6/8/9999 + labels em caixa normal, com justificativa e atualização do `DESIGN.md` na F0 |
| H2 — Contratos indefinidos | Corrigido | §4.1–§4.3 definem valores de sombra/raio/altura, `.btn-success`, tamanhos de `Button`/`Modal`, `Select size`, `Card variant`, `CodeBlock`/`CodeInline`/`CodeTextarea`, `DetailList`/`DetailRow` e `Popover` via `@radix-ui/react-popover` com API, foco/Escape/posicionamento e animações |
| H3 — Cartões de opção da qualificação contraditórios | Corrigido | §4.3 e F2.1/F4/F5 estabelecem exceção explícita: cartões de opção permanecem locais na landing/qualificação com tokens/foco/hover alinhados; apenas `Select` de estado e inputs são migrados; sem `Radio` inexistente |
| H4 — Sem matriz completa de telas/requisitos | Corrigido | §6.1 (requisitos → tarefas → verificação) e §6.2 (54 páginas de feature com contagens de controles crus e estado de loading); §6.3 mantém inventário de componentes |
| H5 — Testes/validação não executáveis | Corrigido | §7 lista os 10 testes existentes afetados, novos testes por primitiva/fluxo, validação visual via navegador/Playwright MCP externo com screenshots em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/` e inclui `npm run format` |
| M1 — Conflito de sequenciamento F1×F2/F4 | Corrigido | `FilterBar` foi movida para F1.6; F1.1 já porta `Field` sem Checkbox nativo; F4 referencia F1 sem duplicar tarefas |
| M2 — Tokens/regras ambíguas | Corrigido | §4.1 define valores exatos de sombra, raios, alturas, exceções; §4.3 define superfícies de código (`CodeBlock`/`CodeInline`/`CodeTextarea`) e `Card` |
| L1 — Docs/changelog genéricos | Corrigido | F6.1 nomeia `frontend/DESIGN.md`, este plano, `CHANGELOG.md` e condicionais de API/runbook |

## 2. Checagem de novas contradições

- O aceite da F1 agora é compatível com as tarefas da própria fase (`FilterBar` incluída na F1).
- A exceção dos cartões de opção da qualificação está consistente entre §4.3, F2, F4 e F5.
- A adição de `@radix-ui/react-popover` está justificada e restrita à F1; nenhum conflito com as regras de dependências do `AGENTS.md` (sem dependência cosmética injustificada; acessibilidade/foco são requisito).
- A matriz §6.2 está alinhada às contagens verificadas no repositório (3 selects, 43 inputs, 10 textareas, 66 arquivos com botões crus, 6 `PageSpinner`, 4 skeletons manuais).

## 3. Rastreabilidade, arquitetura e testes

- Cobertura de requisitos: todos os itens do pedido (análise dos dois projetos, todas as telas/componentes, selects, modais, inputs, transições, UI/UX) têm tarefa e verificação na §6.1/§6.2.
- Arquitetura/padrões: sem alteração de backend/API/rotas/autenticação; respeito a `frontend/AGENTS.md`, sem comentários, TS estrito, `@/` imports; dependência Radix justificada.
- Testes: estratégia executável com testes existentes mapeados, novos casos definidos e validação visual com ferramenta externa + screenshots; comandos de formatação/lint/build/test definidos.

## 4. Observações não bloqueantes

- Na implementação, confirmar se `@radix-ui/react-popover` está disponível na versão compatível com os demais pacotes Radix e atualizar o lockfile no mesmo PR da F1.
- Manter o diretório de evidências enxuto (apenas screenshots representativos por fase/portal).
- Recomenda-se um teste simples de regressão (grep/script) para impedir novos `<select>`/`rounded-[...]`/classes de animação mortas após a F6.

## 5. Próximo estágio

Plano **aprovado** para implementação. Seguir o fluxo do repositório: registrar/executar impact analysis e standards enforcement quando exigidos pelo projeto antes de codar; implementar em PRs incrementais por fase, sem commit/push/deploy sem autorização explícita.
