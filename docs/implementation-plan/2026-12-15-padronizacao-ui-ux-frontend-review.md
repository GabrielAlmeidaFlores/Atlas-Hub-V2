# Revisão independente — Padronização de UI/UX do frontend do Atlas-Hub-V2

**Plano revisado:** `docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md` (versão única, 2026-12-15)
**Repositório/base:** `project/Atlas-Hub-V2`, `master` em `ddf7927`; o plano é untracked e não há alteração de código de aplicação.
**Requisito de origem:** análise completa dos frontends Atlas-Hub-V2 e WPP Connector e criação de planos para padronizar todas as telas/componentes (selectboxes, modais, inputs, animações/transições etc.).
**Escopo da revisão:** plano, repositório em modo somente leitura, instruções `frontend/AGENTS.md`, `frontend/src/**/AGENTS.md`, `frontend/DESIGN.md` e scripts/configurações de teste.
**Limitações:** não foi feita validação visual em navegador; a revisão verificou plano, arquivos, símbolos, scripts e evidências citadas.
**Resultado geral:** **REJECTED** — o plano tem boa cobertura factual e fases coerentes, mas depende de decisão de produto não resolvida e contém lacunas de contrato, escopo e testabilidade que impedem execução segura sem adivinhação.

## 1. Achados (ordenados por severidade)

### H1 — Decisão 0 de fundação visual continua aberta e é bloqueante
- **Severidade:** High (bloqueia implementação)
- **Evidência:** o plano declara “Decisão 0 — fundação visual (bloqueante antes de codar)” (`§2`) e oferece duas alternativas (Roboto + raios 4/6/8/9999 ou Poppins + radius 0), sem decisão registrada. O repositório confirma a divergência: `frontend/DESIGN.md:13-15` exige radius 0, Poppins e labels uppercase; `frontend/src/styles/globals.css` define `--radius: 8px`; `frontend/tailwind.config.ts:79` mapeia a escala de raio para 0. O plano também precisa da mesma decisão no WPP.
- **Impacto:** todas as fases F0–F6 mudam de alvo visual, tamanho de diff e aceite conforme a escolha; iniciar sem decisão produz retrabalho e validação visual inválida.
- **Remediação:** registrar a decisão aprovada no plano (ou ADR) antes de implementar, de forma idêntica nos dois repositórios; atualizar `frontend/DESIGN.md` e o documento 23 do WPP como parte da F0 somente depois da decisão.
- **Bloqueia?** Sim.

### H2 — Contratos das novas primitivas e de tokens não estão especificados o suficiente para execução
- **Severidade:** High (bloqueia F1/F3)
- **Evidência:** o plano manda “criar `Popover` compartilhado” (`§4.3`, `§5 F1.4`) sem definir API/props, posicionamento, portal, foco, teclado, scroll lock, dismiss ou testes; diz “sem nova dependência” (`§4.2`) apesar de `Popover` acessível ser trabalhoso com as dependências atuais. Também cita tokens `shadow-card`/`shadow-modal` (`§4.1`) sem valores, enquanto `frontend/tailwind.config.ts:90-93` tem `card: "none"` e não tem `shadow-modal`; define tamanhos `sm|md|lg|xl|2xl` de `Modal` sem mapear os `max-w-*`/`max-h-*` exatos; e menciona `Card variant="default|navy"` “se necessário” sem decisão.
- **Impacto:** o implementador terá que inventar a API e o comportamento acessível, podendo gerar divergência entre `DatePicker`, `NotificacoesBell`, `LabelPicker`, `AssigneePicker`, `Select` e `Tooltip`.
- **Remediação:** adicionar à F1 uma tabela de contrato para cada primitiva nova/alterada (props, variantes, estados, teclado, foco, `aria-*`, portal/dismiss, z-index, animação e testes). Decidir explicitamente: reutilizar `@radix-ui/react-dropdown-menu`/`Select`/`Dialog` existentes ou justificar dependência Radix Popover; definir valores exatos de sombra e tamanhos de `Modal`.
- **Bloqueia?** Sim.

### H3 — Escopo dos cartões de opção do formulário de qualificação está contraditório
- **Severidade:** High (bloqueia F2/F4 na landing)
- **Evidência:** `§5 F2.1` manda substituir os cartões de opção customizados por “`Checkbox`/padrão de opção única em `Radio`/botão de opção com tokens”; não existe primitiva `Radio` no plano nem em `frontend/src/components/ui`. Em contrapartida, `§5 F4.2` diz que “opções customizadas da landing/qualificação podem ser componentes de opção próprios” e `§5 F5.4` manda preservar a composição da landing. O formulário em `frontend/src/features/landing/para-incorporadoras/qualificacao/page/index.tsx` usa cartões de opção única e múltipla com estado próprio.
- **Impacto:** a tarefa central do formulário público fica ambígua: pode virar troca de UX/estrutura ou apenas padronização visual; o `Checkbox` padrão não cobre cartão de opção múltipla/única sem contrato adicional.
- **Remediação:** decidir entre (a) criar primitiva explícita `ChoiceCard`/`RadioCard` na F1 com contrato e testes, integrada ao formulário, ou (b) retirar os cartões de opção do escopo de migração e limitar a landing a tokens/foco/select/inputs, documentando a exceção. Remover a contradição entre F2, F4 e F5.
- **Bloqueia?** Sim.

### H4 — Cobertura “todas as telas” não é verificável por matriz de requisitos/páginas
- **Severidade:** High (bloqueia o critério de completude)
- **Evidência:** o plano cita 54 páginas de feature e lista arquivos com controles crus/PageSpinner, mas não apresenta matriz página × problema × ação × teste, nem checklist de aceite por rota. A F5.5 diz apenas “Revisão por portal” sem enumerar as páginas restantes (ex.: `auth`, `legal`, landing, `admin/analytics`, `capturacao`, `cronograma`, `historico`, etc.). A lista de botões crus em `§6` usa nomes abreviados e não é uma matriz de rastreabilidade requisito→tarefa→verificação.
- **Impacto:** não é possível demonstrar que “todas as telas e componentes” foram cobertos; páginas sem controle cru podem ficar fora da revisão visual e de estados.
- **Remediação:** incluir apêndice com todas as páginas/rotas e componentes compartilhados, marcando problema encontrado, fase/tarefa e verificação; mapear explicitamente cada requisito do pedido (selectboxes, modais, inputs, animações, etc.) para tarefas e testes.
- **Bloqueia?** Sim.

### H5 — Estratégia de testes/validação tem comandos e ferramentas não resolvidos
- **Severidade:** High (bloqueia o aceite de regressão)
- **Evidência:** o plano manda “Validação manual/visual com Playwright/screenshots” (`§5 F6.4`, `§7`) e “Verificação visual com Playwright em 1440/1024/768/390”, mas `frontend/package.json` não tem Playwright nem configuração de screenshots; o plano não define como instalar/rodar ou se será validação manual assistida. Também diz “Testes existentes de `automation-panel`, `card-modal`, boards e `qualificacao` se houver” (`§7`); os testes existentes verificados são 10 arquivos (`checkbox`, `date-picker`, `select`, `automation-panel`, `card-modal`, `boards/detalhe`, `boards/lista`, `boards/metrics`, `investidores`, `investidor/projetos`), não há teste de `qualificacao` e o plano não identifica quais testes existentes precisam de ajuste/novos asserts por fase. `frontend/package.json` tem `npm run format` mas o plano não o inclui na validação final.
- **Impacto:** a verificação visual e de regressão fica não executável/ambígua; risco de aprovar “testes passando” sem cobrir as mudanças de UI.
- **Remediação:** decidir ferramenta de verificação visual (Playwright adicionado apenas em dev/CI com comandos e roteiro, ou checklist manual com screenshots em diretório definido); listar os testes existentes afetados e os novos casos por primitiva/fluxo; incluir `npm run format`/verificação de formatação quando aplicável.
- **Bloqueia?** Sim.

### M1 — Conflito de sequenciamento/aceite entre F1 e F2/F4
- **Severidade:** Medium
- **Evidência:** `§5 F1` aceita “nenhum primitivo usa `<button>`/`<input>` fora do próprio wrapper”, mas `FilterBar` (`frontend/src/components/ui/filter-bar/index.tsx:93`) só é migrado na F2.3; `ConfirmDialog`, `HelpHint` e `ToastProvider` são corrigidos na F1 e listados novamente na F4.5. `§5 F1.1` também manda portar `Field`/`Input`/`Textarea` do WPP, mas o WPP tem `Field.Checkbox` nativo que só é removido no item F1.2.
- **Impacto:** o critério de aceite da F1 não pode ser atendido ao final da própria fase e os limites de PR ficam ambíguos.
- **Remediação:** mover `FilterBar` para F1 ou ajustar o aceite da F1; remover duplicações de F4; declarar que `Field` é portado já sem o Checkbox nativo.
- **Bloqueia?** Não, mas deve ser corrigido antes de executar F1.

### M2 — Tokens e regras de estilo ainda têm ambiguidades de aplicação
- **Severidade:** Medium
- **Evidência:** `§4.1` proíbe `slate/gray` etc. “fora de dados/gráficos e código” e manda migrar hex da landing “onde não forem decisão de marca”, sem lista de exceções; `§5 F5.1` manda criar `CodeBlock`/tokens de código, mas não define tokens nem componente; `§4.1` define alturas `sm` 36px/`md` 44px/`lg` 48px, mas não diz quais tamanhos de `.btn`/`.field` atuais serão alterados (hoje `.btn` não tem altura fixa e `.field` tem 44px; `FilterBar` usa `h-9`).
- **Impacto:** diferentes implementadores podem aplicar regras distintas em landing/api-docs/botões, gerando nova inconsistência.
- **Remediação:** listar exceções permitidas (landing `lp-*`, gráficos, bloco de código) e especificar tokens/classes de `CodeBlock` e alturas por variante de `Button`/`Field`.
- **Bloqueia?** Não, mas corrigir antes de F0/F5.

### L1 — Documentação de UI e changelog precisam de alvos concretos
- **Severidade:** Low
- **Evidência:** `§5 F6.2` diz “Atualizar `docs/` se houver documentação de UI impactada e adicionar entrada no `CHANGELOG.md`”; não nomeia documentos de UI além do `DESIGN.md` nem define o conteúdo mínimo da entrada.
- **Impacto:** documentação pode ficar incompleta, apesar de o próprio `DESIGN.md` ser fonte de padrões.
- **Remediação:** nomear `frontend/DESIGN.md`, `CHANGELOG.md` e eventuais docs de referência de API/UI afetados, com conteúdo esperado (tokens, contratos, exceções, roteiro de migração).
- **Bloqueia?** Não.

## 2. Rastreabilidade de requisitos (resumo)

| Requisito de origem | Cobertura no plano | Status |
| --- | --- | --- |
| Análise completa dos dois projetos | Auditoria deste repositório com contagens, arquivos e problemas; comparação com WPP no plano irmão | Parcial: falta matriz completa página × problema × ação × verificação (H4) |
| Padronizar todas as telas/componentes | Fases F2–F5 e inventário de arquivos | Parcial: sem checklist exaustivo de páginas/rotas (H4) |
| Selectboxes | F2.1 cobre 3 arquivos com `<select>` | OK quanto à evidência; qualificação com contradição (H3) |
| Modais/overlays | F1/F3 + contratos parciais | Parcial: contrato de `Modal`/`Popover` incompleto (H2) |
| Inputs/textareas/checkboxes/date picker | F2/F3 + inventário | Coberto, mas contratos de altura/erro/aria precisam detalhamento (H2/M2) |
| Transições/animações | F0/F1 + tabela de movimento | Coberto; falta decidir definição exata de utilitários e tokens de sombra (H2) |
| UI/UX padronizada | Critérios de pronto e fases | Parcial: decisão visual aberta (H1), cobertura não mensurável (H4), validação visual não executável (H5) |

## 3. Verificação do repositório

- **Verificado:** `frontend/DESIGN.md` linhas 13–15 e 26; `frontend/tailwind.config.ts` `borderRadius`/`boxShadow`; `frontend/src/styles/globals.css` `--radius` e `transition-all`; `frontend/package.json` scripts e ausência de Playwright; `frontend/vitest.config.ts`; 10 arquivos `*.test.tsx`; `frontend/src/components/ui/*`; `frontend/src/features/landing/para-incorporadoras/qualificacao/page/index.tsx` com cartões de opção; `frontend/src/components/ui/filter-bar/index.tsx:93`.
- **Contagem conferida:** `<select>` cru em 3 arquivos; `<input>` em 43 arquivos; `<textarea>` em 10; `<button>` em 66 arquivos (270 linhas); 317 ocorrências de `rounded-[...]`; 20 páginas com `SkeletonPage`, 4 páginas com Skeleton manual sem `SkeletonPage`, 6 páginas com `PageSpinner`.
- **Não verificado:** execução de build/lint/testes (revisão somente leitura) e validação visual real.

## 4. Arquitetura, padrões e dependências

- O plano respeita a separação `features/`/`components/ui`/`services` e não propõe alteração de backend/API/rotas.
- **Ponto de atenção:** a criação de `Popover` sem dependência precisa respeitar as convenções do repositório (sem comentários, TypeScript estrito, `@/` imports) e o custo de acessibilidade; a decisão entre reutilizar Radix existente ou adicionar dependência deve ser explícita (H2).
- O plano propõe que o Atlas seja fonte canônica dos primitivos, mas não define o mecanismo de sincronização com o WPP além de “checklist/diff” genérico; ver plano do WPP para o mesmo risco.

## 5. Estratégia de testes e riscos

- **Testes unitários de primitivas:** previstos, mas sem casos detalhados por estado/foco/teclado; a F1 depende de decisões de contrato (H2).
- **Regressão de telas:** apenas validação manual/visual sem ferramenta instalada (H5); não há testes de fluxo para migração em massa de inputs/botões.
- **Riscos bem identificados:** regressão em formulários longos, modais dinâmicos, landing, selects controlados.
- **Riscos subestimados:** `Popover` acessível construído do zero (H2); alteração dos cartões de opção da qualificação (H3); falta de matriz de cobertura (H4).

## 6. Correções obrigatórias antes de implementar

1. Resolver e registrar a Decisão 0, de forma idêntica ao WPP.
2. Detalhar contratos de todas as primitivas novas/alteradas (incluindo `Popover`, tamanhos de `Modal`, tokens de sombra e altura, decisão sobre dependência Radix/implementação própria).
3. Resolver a contradição do formulário de qualificação: primitiva `ChoiceCard`/`RadioCard` definida ou exclusão explícita dos cartões de opção.
4. Adicionar matriz completa de páginas/rotas e requisitos→tarefas→testes, com checklist de aceite por portal.
5. Definir ferramenta/roteiro executável de validação visual e listar os testes existentes afetados e novos testes com casos concretos; incluir formatação na validação final.
6. Corrigir o conflito de sequenciamento F1×F2/F4 e remover duplicações de tarefas.

## 7. Recomendações não bloqueantes

- Adicionar uma tabela de exceções visuais permitidas (landing, gráficos, código) no `DESIGN.md`.
- Avaliar um script de lint/check simples para impedir novos `<select>`/`rounded-[...]`/classes de animação mortas.
- Separar as migrações em PRs por fase/portal para revisão visual incremental.

## 8. Re-revisão

**Re-revisão obrigatória** após correções de H1–H5 e M1–M2. A re-revisão deve verificar os contratos e a matriz no plano revisado, não apenas supposições de que os itens foram “endereçados”.
