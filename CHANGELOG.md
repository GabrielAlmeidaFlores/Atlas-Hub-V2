# Changelog

Registro resumido das mudanças do Atlas Hub V2.

Este arquivo contém apenas o resumo e os metadados de cada entrega. Decisões técnicas, fluxos, arquivos impactados, testes e critérios de aceite ficam no plano de implementação correspondente em `docs/implementation-plan/`.

## Convenções

- Cada entrada deve ter status, data, branch, commits, autor, resumo e link do plano completo.
- O changelog não deve repetir o plano de implementação.
- Entradas planejadas usam a seção `[Não lançado]`.
- Commits ainda não publicados devem ser indicados como `pendente`.
- A descrição deve caber em poucos parágrafos e explicar apenas o resultado entregue ou planejado.

## [Não lançado] — Padronização de UI/UX do frontend

- **Status:** implementação parcial no working tree; pendente de validação visual, revisão, commit e deploy.
- **Data do plano:** 2026-12-15.
- **Branch:** `master`/`develop` (prevista).
- **Commits:** pendente.
- **Autor:** Gabriel Almeida Flores.
- **Plano completo:** [docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md](docs/implementation-plan/2026-12-15-padronizacao-ui-ux-frontend.md)

### Resumo

Adota a Decisão 0 (Roboto, raios 4/6/8/9999, labels em caixa normal), corrige tokens/Tailwind e animações, cria/porta primitivas (`Button`, `IconButton`, `Field`/`Input`/`Textarea`, `Card`, `Badge`, `Alert`, `FormSection`, `SegmentedControl`, `ToggleChip`, `NavButton`, `Popover`, `CodeBlock`/`CodeInline`/`CodeTextarea`, `DetailList`/`DetailRow`), refatora `Modal`/`DatePicker`/`FilterBar`/notificações/pickers, migra selects e formulários críticos (automação, investidores, qualificação, card-modal) e adiciona testes de primitivas. A migração de todos os controles crus restantes e a validação visual ficam registradas como pendências no plano/implementação.

## [Não lançado] — Filtro de coluna de origem em `card.move`

- **Status:** implementado no working tree; pendente de commit e deploy.
- **Data do plano:** 2026-12-15.
- **Branch:** `master`/`develop` (prevista).
- **Commits:** pendente.
- **Autor:** Gabriel Almeida Flores.
- **Plano completo:** [docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem.md](docs/implementation-plan/2026-12-15-automacao-card-move-coluna-origem.md)

### Resumo

Adiciona `actionConfig.fromColumnId` opcional à ação `card.move` para que a automação só mova cards que estejam na coluna de origem configurada. Cards fora da origem retornam HTTP 200 com `operation: "skipped"` (`SOURCE_COLUMN_MISMATCH`/`SOURCE_COLUMN_UNAVAILABLE`) sem retry. A checagem de coluna no movimento usa transação condicional para evitar movimentos indevidos em concorrência; automações sem `fromColumnId` mantêm o comportamento anterior. Inclui campo na UI de automações, testes e documentação de API/runbook.

## [Não lançado] — Automação com endpoints dinâmicos em boards

- **Status:** implementado no working tree; pendente de revisão, commit e deploy.
- **Data do plano:** 2026-12-14.
- **Branch:** `develop` (prevista).
- **Commits:** pendente.
- **Autor:** Gabriel Almeida Flores.
- **Plano completo:** [docs/implementation-plan/2026-12-14-automacao-endpoints-dinamicos-boards.md](docs/implementation-plan/2026-12-14-automacao-endpoints-dinamicos-boards.md)

### Resumo

Adicionar a aba **Automação** em **Configurar quadro** para configurar endpoints HTTP exclusivos que executam ações em cards: criar, atualizar, mover, arquivar e fazer upsert por `cardId`. Owner/admin configura; membros visualizam.

Cada automação terá token próprio `autm_`, mapeamento validado de payload, idempotência obrigatória, rate limit, teste dry-run e log de execuções por 30 dias. As ações usam o `BoardService` existente, registram a automação no histórico do card e disparam normalmente notificações e integrações de saída.

### Fora do escopo

- Exclusão permanente de cards.
- Automações por evento, cron ou SLA.
- Busca de card por campos do template.
- Múltiplas ações por endpoint.

## [Não lançado] — Integrações dinâmicas por webhook em boards

- **Status:** implementado no working tree; pendente de commit, validação integrada e deploy.
- **Data da implementação:** 2026-12-02.
- **Branch:** `develop`.
- **Commits:** pendente.
- **Autor:** Gabriel Almeida Flores.
- **Plano completo:** [docs/implementation-plan/2026-12-02-integracoes-webhook-board.md](docs/implementation-plan/2026-12-02-integracoes-webhook-board.md)

### Resumo

Adicionar uma área de integrações configuráveis por board para enviar eventos de cards para serviços externos por webhook. O owner ou admin do board poderá escolher eventos, filtros por coluna e label, campos do card, campos de arquivo e destino HTTPS.

As entregas serão assíncronas, assinadas com HMAC, com retry, DLQ e histórico armazenado no DynamoDB por 30 dias. Arquivos serão enviados como links assinados com validade de uma hora, nunca como binário no payload.

### Fora do escopo

- Integração de WhatsApp.
- Destinatários externos sem configuração de webhook.
- Automações de campanha ou disparo em massa.

## 2026-11-19 — Notificações por e-mail em cards

- **Status:** implementado e commitado; validação operacional e deploy registrados no plano.
- **Data:** 2026-11-19.
- **Branch:** `develop` e `master`.
- **Commits:** `f78a112`, `3c6afbe`.
- **Autor:** Gabriel Almeida Flores.
- **Plano completo:** [docs/implementation-plan/2026-11-19-notificacoes-email-cards.md](docs/implementation-plan/2026-11-19-notificacoes-email-cards.md)

### Resumo

Adicionar notificações configuráveis por quadro para criação, movimentação, alteração, arquivamento e remoção de cards. O owner ou admin escolhe os participantes do quadro que recebem os e-mails, com uma mensagem por evento e por destinatário.

A configuração é salva no quadro, o processamento usa DynamoDB Streams, SQS FIFO e um worker separado, e o envio não bloqueia a operação do card. Leads públicos e qualificações também geram eventos quando entram ou mudam de coluna.
