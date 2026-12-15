import { useEffect, useState, type ReactNode } from "react";
import { ExternalLink, Plus, RefreshCw, Trash2 } from "lucide-react";
import { boardsApi, type BoardIntegrationInput } from "@/services/boards";
import { getApiErrorMessage } from "@/services/api";
import { useToastStore } from "@/stores/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { SkeletonList } from "@/components/ui/skeleton";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/field";
import { FormSection } from "@/components/ui/form-section";
import { IconButton } from "@/components/ui/icon-button";
import { CodeBlock } from "@/components/ui/code-block";
import type {
  BoardIntegration,
  BoardIntegrationDelivery,
  BoardIntegrationInclude,
  BoardNotificationEvent,
  BoardView,
} from "@/types";

const EVENT_LABELS: Record<BoardNotificationEvent, string> = {
  CARD_CREATED: "Card criado",
  CARD_UPDATED: "Card atualizado",
  CARD_MOVED_TO_COLUMN: "Card movido",
  CARD_ARCHIVED: "Card arquivado",
  CARD_REMOVED: "Card removido",
};

const EVENTS = Object.keys(EVENT_LABELS) as BoardNotificationEvent[];
const EMPTY_INCLUDE: BoardIntegrationInclude = {
  cardFields: false,
  fieldIds: [],
  labels: false,
  assignees: false,
  description: false,
  changedFields: false,
  fileLinks: false,
};

type PreviewField = BoardView["templates"][number]["fields"][number];

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function previewFieldValue(field: PreviewField, fileLinks: boolean): unknown {
  const file = {
    name: "documento.pdf",
    size: 12345,
    contentType: "application/pdf",
    ...(fileLinks
      ? {
          url: "https://s3.amazonaws.com/arquivo-assinado",
          expiresAt: "2026-12-02T13:00:00.000Z",
        }
      : {}),
  };
  switch (field.type) {
    case "number":
      return 12345;
    case "checkbox":
      return true;
    case "date":
      return "2026-12-31";
    case "select":
      return field.options?.[0] ?? "Opção 1";
    case "email":
      return "contato@exemplo.com";
    case "url":
      return "https://exemplo.com";
    case "phone":
      return "(11) 99999-9999";
    case "longText":
      return "Texto de exemplo do campo.";
    case "file":
      return file;
    case "files":
      return [file];
    default:
      return "Texto de exemplo";
  }
}

function buildIntegrationPreview(input: {
  readonly board: BoardView;
  readonly integrationId?: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly url: string;
  readonly apiKey: string;
  readonly hasStoredApiKey: boolean;
  readonly removeApiKey: boolean;
  readonly events: readonly BoardNotificationEvent[];
  readonly columnIds: readonly string[];
  readonly labelIds: readonly string[];
  readonly include: BoardIntegrationInclude;
}): { readonly payload: Record<string, unknown>; readonly curl: string } {
  const event = input.events[input.events.length - 1] ?? "CARD_UPDATED";
  const column =
    input.board.columns.find((item) =>
      input.columnIds.includes(item.columnId),
    ) ?? input.board.columns[0];
  const selectedFieldIds = input.include.cardFields
    ? input.include.fieldIds
    : [];
  const fields = Object.fromEntries(
    selectedFieldIds.flatMap((fieldId) => {
      const field = input.board.templates
        .flatMap((template) => template.fields)
        .find((item) => item.fieldId === fieldId);
      if (field === undefined) return [];
      return [
        [
          fieldId,
          {
            label: field.label,
            type: field.type,
            value: previewFieldValue(field, input.include.fileLinks),
          },
        ],
      ];
    }),
  );
  const previewLabels = (
    input.labelIds.length > 0
      ? input.labelIds
      : input.board.labels.slice(0, 2).map((label) => label.labelId)
  ).flatMap((labelId) => {
    const label = input.board.labels.find((item) => item.labelId === labelId);
    return label === undefined ? [] : [{ id: label.labelId, name: label.name }];
  });
  const authorEmail =
    input.board.board.createdByEmail ??
    input.board.board.members?.[0]?.email ??
    "contato@exemplo.com";
  const firstFieldId = selectedFieldIds[0];
  const card = {
    id: "card-exemplo",
    title: "Card de exemplo",
    columnId: column?.columnId ?? "column-id",
    columnName: column?.name ?? "Coluna",
    ...(input.include.description
      ? {
          description:
            input.board.board.description ?? "Descrição de exemplo do card.",
        }
      : {}),
    ...(input.include.changedFields && event === "CARD_UPDATED"
      ? {
          changedFields: [
            "title",
            ...(firstFieldId === undefined ? [] : [`field:${firstFieldId}`]),
          ],
        }
      : {}),
    ...(input.include.labels ? { labels: previewLabels } : {}),
    ...(input.include.assignees ? { assignees: [authorEmail] } : {}),
    ...(input.include.cardFields ? { fields } : {}),
  };
  const payload = {
    schemaVersion: 1,
    event,
    deliveryId: "exemplo-de-delivery-id",
    integrationId: input.integrationId ?? "id-da-integracao",
    occurredAt: "2026-12-02T12:00:00.000Z",
    board: { id: input.board.board.boardId, name: input.board.board.name },
    card,
    metadata: { cardId: card.id },
    actor: { label: authorEmail },
  };
  const targetUrl =
    input.url.trim().length > 0
      ? input.url.trim()
      : "https://seu-endpoint.com/webhook";
  const body = JSON.stringify(payload, null, 2);
  const integrationName =
    input.name.trim().length > 0 ? input.name.trim() : "Nova integração";
  const apiKey = input.apiKey.trim();
  const hasApiKey = apiKey.length > 0;
  const hasStoredApiKey =
    input.hasStoredApiKey && !input.removeApiKey && !hasApiKey;
  const authorizationHeader = hasApiKey
    ? `Authorization: Bearer ${apiKey}`
    : hasStoredApiKey
      ? "Authorization: Bearer <api-key-configurada>"
      : null;
  const curl = [
    `# Integração: ${integrationName}`,
    input.enabled
      ? "# Status: ativa"
      : "# Status: inativa — nenhum evento será enviado",
    `curl -X POST ${shellQuote(targetUrl)} \\`,
    `  -H ${shellQuote("Content-Type: application/json")} \\`,
    ...(authorizationHeader === null
      ? []
      : [`  -H ${shellQuote(authorizationHeader)} \\`]),
    `  -H ${shellQuote(`X-Atlas-Event: ${event}`)} \\`,
    `  -H ${shellQuote("X-Atlas-Delivery: exemplo-de-delivery-id")} \\`,
    `  -H ${shellQuote("X-Atlas-Timestamp: 2026-12-02T12:00:00.000Z")} \\`,
    `  -H ${shellQuote("X-Atlas-Signature: sha256=<assinatura_hmac_do_corpo>")} \\`,
    `  --data-raw ${shellQuote(body)}`,
  ].join("\n");
  return { payload, curl };
}

function statusLabel(integration: BoardIntegration): string {
  if (!integration.enabled) return "Inativa";
  if (integration.lastDelivery === undefined) return "Ainda não executada";
  return integration.lastDelivery.status === "success"
    ? "Última entrega OK"
    : "Última entrega com falha";
}

export function BoardIntegrations({
  board,
}: {
  readonly board: BoardView;
}): ReactNode {
  const addToast = useToastStore((s) => s.addToast);
  const confirm = useConfirm();
  const [items, setItems] = useState<readonly BoardIntegration[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BoardIntegration | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [removeApiKey, setRemoveApiKey] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [events, setEvents] = useState<readonly BoardNotificationEvent[]>([
    "CARD_CREATED",
  ]);
  const [columnIds, setColumnIds] = useState<readonly string[]>([]);
  const [labelIds, setLabelIds] = useState<readonly string[]>([]);
  const [include, setInclude] =
    useState<BoardIntegrationInclude>(EMPTY_INCLUDE);
  const [secret, setSecret] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<BoardIntegration | null>(null);
  const [history, setHistory] = useState<readonly BoardIntegrationDelivery[]>(
    [],
  );
  const [historyLoading, setHistoryLoading] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const fields = board.templates.flatMap((template) => template.fields);
  const integrationPreview = buildIntegrationPreview({
    board,
    ...(editing?.integrationId !== undefined
      ? { integrationId: editing.integrationId }
      : {}),
    name,
    enabled,
    url,
    apiKey,
    hasStoredApiKey: editing?.apiKeySet === true,
    removeApiKey,
    events,
    columnIds,
    labelIds,
    include,
  });
  const curlPreview = integrationPreview.curl;
  const payloadPreview = JSON.stringify(integrationPreview.payload, null, 2);

  async function copyCurlPreview(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(curlPreview);
      addToast({ type: "success", title: "cURL copiado" });
      return true;
    } catch {
      addToast({ type: "error", title: "Não foi possível copiar o cURL" });
      return false;
    }
  }

  async function copyPayloadPreview(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(payloadPreview);
      addToast({ type: "success", title: "Payload copiado" });
      return true;
    } catch {
      addToast({ type: "error", title: "Não foi possível copiar o payload" });
      return false;
    }
  }

  async function load(): Promise<void> {
    try {
      setItems(await boardsApi.listIntegrations(board.board.boardId));
    } catch (err) {
      addToast({
        type: "error",
        title: "Erro ao carregar integrações",
        description: getApiErrorMessage(err),
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [board.board.boardId]);

  function resetForm(): void {
    setEditing(null);
    setName("");
    setUrl("");
    setApiKey("");
    setRemoveApiKey(false);
    setEnabled(true);
    setEvents(["CARD_CREATED"]);
    setColumnIds([]);
    setLabelIds([]);
    setInclude(EMPTY_INCLUDE);
    setSecret(null);
    setFormOpen(false);
  }

  function edit(item: BoardIntegration): void {
    setEditing(item);
    setName(item.name);
    setUrl(item.url);
    setApiKey("");
    setRemoveApiKey(false);
    setEnabled(item.enabled);
    setEvents(item.events);
    setColumnIds(item.filters.columnIds);
    setLabelIds(item.filters.labelIds);
    setInclude(item.include);
    setSecret(null);
    setFormOpen(true);
  }

  function toggleEvent(event: BoardNotificationEvent): void {
    setEvents((current) =>
      current.includes(event)
        ? current.filter((item) => item !== event)
        : [...current, event],
    );
  }

  function toggleColumn(columnId: string): void {
    setColumnIds((current) =>
      current.includes(columnId)
        ? current.filter((item) => item !== columnId)
        : [...current, columnId],
    );
  }

  function toggleLabel(labelId: string): void {
    setLabelIds((current) =>
      current.includes(labelId)
        ? current.filter((item) => item !== labelId)
        : [...current, labelId],
    );
  }

  function toggleField(fieldId: string): void {
    setInclude((current) => ({
      ...current,
      fieldIds: current.fieldIds.includes(fieldId)
        ? current.fieldIds.filter((item) => item !== fieldId)
        : [...current.fieldIds, fieldId],
    }));
  }

  async function save(): Promise<void> {
    if (name.trim().length < 2)
      return addToast({ type: "error", title: "Informe um nome" });
    if (events.length === 0)
      return addToast({ type: "error", title: "Selecione ao menos um evento" });
    const trimmedApiKey = apiKey.trim();
    const hasApiKey = trimmedApiKey.length > 0;
    const shouldRemoveApiKey =
      removeApiKey && editing?.apiKeySet === true && !hasApiKey;
    const input: BoardIntegrationInput = {
      name: name.trim(),
      url: url.trim(),
      ...(hasApiKey
        ? { apiKey: trimmedApiKey }
        : shouldRemoveApiKey
          ? { apiKey: "" }
          : {}),
      enabled,
      events,
      filters: { columnIds, labelIds },
      include,
    };
    setBusy(true);
    try {
      if (editing === null) {
        const created = await boardsApi.createIntegration(
          board.board.boardId,
          input,
        );
        setSecret(created.secret);
        addToast({ type: "success", title: "Integração criada" });
      } else {
        await boardsApi.updateIntegration(
          board.board.boardId,
          editing.integrationId,
          input,
        );
        addToast({ type: "success", title: "Integração atualizada" });
      }
      await load();
      setEditing(null);
      setName("");
      setUrl("");
      setApiKey("");
      setRemoveApiKey(false);
      setEvents(["CARD_CREATED"]);
      setColumnIds([]);
      setLabelIds([]);
      setInclude(EMPTY_INCLUDE);
      setFormOpen(false);
    } catch (err) {
      addToast({
        type: "error",
        title: "Erro ao salvar integração",
        description: getApiErrorMessage(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: BoardIntegration): Promise<void> {
    const ok = await confirm({
      title: "Excluir integração",
      description: `Excluir ${item.name}?`,
      confirmLabel: "Excluir",
      destructive: true,
    });
    if (!ok) return;
    try {
      await boardsApi.deleteIntegration(
        board.board.boardId,
        item.integrationId,
      );
      await load();
      addToast({ type: "success", title: "Integração excluída" });
    } catch (err) {
      addToast({
        type: "error",
        title: "Erro ao excluir",
        description: getApiErrorMessage(err),
      });
    }
  }

  async function test(item: BoardIntegration): Promise<void> {
    try {
      const result = await boardsApi.testIntegration(
        board.board.boardId,
        item.integrationId,
      );
      addToast({
        type: result.status === "success" ? "success" : "error",
        title: result.status === "success" ? "Teste enviado" : "Teste falhou",
        description:
          result.error ?? `HTTP ${String(result.httpStatus ?? "sem resposta")}`,
      });
      await load();
    } catch (err) {
      addToast({
        type: "error",
        title: "Erro ao testar",
        description: getApiErrorMessage(err),
      });
    }
  }

  async function openHistory(item: BoardIntegration): Promise<void> {
    setHistoryFor(item);
    setHistory([]);
    setNextCursor(undefined);
    setHistoryLoading(true);
    try {
      const page = await boardsApi.listIntegrationDeliveries(
        board.board.boardId,
        item.integrationId,
      );
      setHistory(page.items);
      setNextCursor(page.nextCursor);
    } catch (err) {
      addToast({
        type: "error",
        title: "Erro ao carregar histórico",
        description: getApiErrorMessage(err),
      });
    } finally {
      setHistoryLoading(false);
    }
  }

  async function moreHistory(): Promise<void> {
    if (historyFor === null || nextCursor === undefined) return;
    try {
      const page = await boardsApi.listIntegrationDeliveries(
        board.board.boardId,
        historyFor.integrationId,
        nextCursor,
      );
      setHistory((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      addToast({
        type: "error",
        title: "Erro ao carregar histórico",
        description: getApiErrorMessage(err),
      });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Integrações do quadro
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Envie eventos de cards para serviços externos por webhook.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Nova integração
        </Button>
      </div>

      {secret !== null && (
        <Alert
          tone="warning"
          title="Copie o segredo agora. Ele não será exibido novamente."
        >
          <CodeBlock
            language="text"
            showLineNumbers={false}
            onCopy={async () => {
              try {
                await navigator.clipboard.writeText(secret);
                return true;
              } catch {
                addToast({
                  type: "error",
                  title: "Não foi possível copiar o segredo",
                });
                return false;
              }
            }}
            className="mt-2 [&_code]:min-w-0 [&_code]:whitespace-pre-wrap [&_code]:break-all [&_code]:py-2"
          >
            {secret}
          </CodeBlock>
        </Alert>
      )}

      <Modal
        open={formOpen}
        onOpenChange={(next) => {
          if (!next) resetForm();
        }}
        title={editing === null ? "Nova integração" : "Editar integração"}
        description="Envie eventos de cards para serviços externos por webhook."
        size="3xl"
      >
        <div className="space-y-4">
          <FormSection title="Conexão">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome" htmlFor="integration-name" required>
                <Input
                  id="integration-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                />
              </Field>
              <Field label="URL HTTPS" htmlFor="integration-url" required>
                <Input
                  id="integration-url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://..."
                />
              </Field>
            </div>
            <Field
              label="API key para envio (opcional)"
              htmlFor="integration-api-key"
              hint="Enviada no header Authorization: Bearer <api-key>. O corpo continua sendo o evento do quadro."
            >
              <Input
                id="integration-api-key"
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={
                  editing?.apiKeySet === true
                    ? "Deixe em branco para manter a atual"
                    : "wpp_..."
                }
                autoComplete="new-password"
                maxLength={512}
              />
            </Field>
            <div className="flex flex-wrap gap-4">
              <Checkbox
                label="Integração ativa"
                checked={enabled}
                onChange={setEnabled}
              />
              {editing?.apiKeySet === true && (
                <Checkbox
                  label="Remover API key existente"
                  checked={removeApiKey}
                  onChange={setRemoveApiKey}
                />
              )}
            </div>
          </FormSection>

          <FormSection title="Eventos e filtros">
            <div>
              <p className="form-label">Eventos</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {EVENTS.map((event) => (
                  <Checkbox
                    key={event}
                    label={EVENT_LABELS[event]}
                    checked={events.includes(event)}
                    onChange={() => toggleEvent(event)}
                  />
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="form-label">Colunas</p>
                <div className="mt-2 space-y-1.5">
                  {board.columns.map((column) => (
                    <Checkbox
                      key={column.columnId}
                      label={column.name}
                      className="text-xs"
                      checked={columnIds.includes(column.columnId)}
                      onChange={() => toggleColumn(column.columnId)}
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="form-label">Labels</p>
                <div className="mt-2 space-y-1.5">
                  {board.labels.map((label) => (
                    <Checkbox
                      key={label.labelId}
                      label={label.name}
                      className="text-xs"
                      checked={labelIds.includes(label.labelId)}
                      onChange={() => toggleLabel(label.labelId)}
                    />
                  ))}
                </div>
              </div>
            </div>
          </FormSection>

          <FormSection title="Conteúdo do payload">
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["labels", "Labels"],
                  ["assignees", "Responsáveis"],
                  ["description", "Descrição"],
                  ["changedFields", "Campos alterados"],
                  ["cardFields", "Campos do card"],
                  ["fileLinks", "Links de arquivos"],
                ] as const
              ).map(([key, label]) => (
                <Checkbox
                  key={key}
                  label={label}
                  checked={include[key]}
                  onChange={(checked) =>
                    setInclude((current) => ({ ...current, [key]: checked }))
                  }
                />
              ))}
            </div>
            {include.cardFields && (
              <div>
                <p className="form-label">Campos selecionados</p>
                <div className="mt-2 grid max-h-48 gap-1.5 overflow-auto sm:grid-cols-2">
                  {fields.map((field) => (
                    <Checkbox
                      key={field.fieldId}
                      className="text-xs"
                      checked={include.fieldIds.includes(field.fieldId)}
                      onChange={() => toggleField(field.fieldId)}
                      label={
                        <span>
                          {field.label}{" "}
                          <span className="text-muted-foreground">
                            ({field.type})
                          </span>
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Campos pessoais e arquivos só devem ser enviados para destinos
              confiáveis. Links de arquivo expiram em 1 hora.
            </p>
          </FormSection>

          <FormSection
            title="Prévia da requisição"
            action={<Badge tone="navy">POST</Badge>}
          >
            <p className="text-[11px] text-muted-foreground">
              {name.trim().length > 0 ? name.trim() : "Nova integração"} ·{" "}
              {enabled ? "Ativa" : "Inativa"} · exemplo gerado com os valores
              atuais.
            </p>
            <div className="space-y-3">
              <CodeBlock
                language="json"
                title="Payload que será enviado"
                description="Este JSON representa o corpo do evento que será enviado à URL configurada quando um dos eventos selecionados acontecer. Os campos incluídos respeitam as opções de conteúdo marcadas acima, e metadata.cardId identifica o card de origem para correlação no destino."
                maxHeight="lg"
                onCopy={() => copyPayloadPreview()}
              >
                {payloadPreview}
              </CodeBlock>
              <CodeBlock
                language="bash"
                title="Exemplo de cURL"
                description="Este comando mostra a requisição exata que a integração fará ao endpoint externo: método POST, cabeçalhos de assinatura e API key quando configurada, além do mesmo corpo JSON exibido acima. A assinatura HMAC aparece como placeholder porque é calculada no momento do envio."
                maxHeight="lg"
                onCopy={() => copyCurlPreview()}
              >
                {curlPreview}
              </CodeBlock>
            </div>
            <p className="text-[11px] text-muted-foreground">
              A assinatura HMAC é gerada no envio com o segredo da integração;
              por isso aparece como placeholder. O endpoint externo deve
              responder 2xx em até 10s.
            </p>
          </FormSection>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={resetForm}
              disabled={busy}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={busy}
              onClick={() => void save()}
            >
              {editing === null ? "Criar integração" : "Salvar integração"}
            </Button>
          </div>
        </div>
      </Modal>

      {loading ? (
        <div className="space-y-3">
          <SkeletonList itemClassName="h-24 w-full rounded-lg" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Nenhuma integração configurada.
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <Card key={item.integrationId} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-foreground">{item.name}</p>
                    <Badge
                      tone={
                        !item.enabled
                          ? "neutral"
                          : item.lastDelivery?.status === "success"
                            ? "success"
                            : item.lastDelivery !== undefined
                              ? "danger"
                              : "neutral"
                      }
                    >
                      {statusLabel(item)}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.url}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {item.apiKeySet ? "API key configurada" : "Sem API key"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void test(item)}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    Testar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => edit(item)}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void openHistory(item)}
                    leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  >
                    Histórico
                  </Button>
                  <IconButton
                    label="Excluir integração"
                    variant="ghost"
                    className="text-status-danger"
                    onClick={() => void remove(item)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconButton>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={historyFor !== null}
        onOpenChange={(next) => {
          if (!next) {
            setHistoryFor(null);
            setHistory([]);
          }
        }}
        title={`Entregas de ${historyFor?.name ?? "integração"}`}
        size="2xl"
      >
        <div className="space-y-3">
          {historyLoading ? (
            <div className="space-y-3">
              <SkeletonList itemClassName="h-10 w-full" />
            </div>
          ) : history.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nenhuma entrega registrada.
            </p>
          ) : (
            <div className="space-y-2">
              {history.map((delivery) => (
                <div
                  key={delivery.deliveryId}
                  className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2 text-xs"
                >
                  <Badge
                    tone={
                      delivery.status === "success"
                        ? "success"
                        : delivery.status === "pending"
                          ? "warning"
                          : "danger"
                    }
                  >
                    {delivery.status}
                  </Badge>
                  <span className="text-muted-foreground">
                    {new Date(delivery.createdAt).toLocaleString("pt-BR")}
                  </span>
                  <span className="text-muted-foreground">
                    HTTP {delivery.httpStatus ?? "—"}
                  </span>
                  <span className="text-muted-foreground">
                    {delivery.attempts} tentativa(s)
                  </span>
                  {delivery.error !== undefined && (
                    <span className="w-full text-status-danger">
                      {delivery.error}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          {nextCursor !== undefined && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void moreHistory()}
            >
              Carregar mais
            </Button>
          )}
        </div>
      </Modal>
    </div>
  );
}
