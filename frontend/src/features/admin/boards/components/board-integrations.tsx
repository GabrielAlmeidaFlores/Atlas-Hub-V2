import { useEffect, useState, type ReactNode } from "react";
import { Check, Clock3, Copy, ExternalLink, Plus, RefreshCw, Terminal, Trash2 } from "lucide-react";
import { boardsApi, type BoardIntegrationInput } from "@/services/boards";
import { getApiErrorMessage } from "@/services/api";
import { useToastStore } from "@/stores/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";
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
    ...(fileLinks ? { url: "https://s3.amazonaws.com/arquivo-assinado", expiresAt: "2026-12-02T13:00:00.000Z" } : {}),
  };
  switch (field.type) {
    case "number": return 12345;
    case "checkbox": return true;
    case "date": return "2026-12-31";
    case "select": return field.options?.[0] ?? "Opção 1";
    case "email": return "contato@exemplo.com";
    case "url": return "https://exemplo.com";
    case "phone": return "(11) 99999-9999";
    case "longText": return "Texto de exemplo do campo.";
    case "file": return file;
    case "files": return [file];
    default: return "Texto de exemplo";
  }
}

function buildIntegrationCurlPreview(input: {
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
}): string {
  const event = input.events[input.events.length - 1] ?? "CARD_UPDATED";
  const column = input.board.columns.find((item) => input.columnIds.includes(item.columnId)) ?? input.board.columns[0];
  const selectedFieldIds = input.include.cardFields ? input.include.fieldIds : [];
  const fields = Object.fromEntries(selectedFieldIds.flatMap((fieldId) => {
    const field = input.board.templates.flatMap((template) => template.fields).find((item) => item.fieldId === fieldId);
    if (field === undefined) return [];
    return [[fieldId, {
      label: field.label,
      type: field.type,
      value: previewFieldValue(field, input.include.fileLinks),
    }]];
  }));
  const previewLabels = (input.labelIds.length > 0 ? input.labelIds : input.board.labels.slice(0, 2).map((label) => label.labelId))
    .flatMap((labelId) => {
      const label = input.board.labels.find((item) => item.labelId === labelId);
      return label === undefined ? [] : [{ id: label.labelId, name: label.name }];
    });
  const authorEmail = input.board.board.createdByEmail ?? input.board.board.members?.[0]?.email ?? "contato@exemplo.com";
  const firstFieldId = selectedFieldIds[0];
  const card = {
    id: "card-exemplo",
    title: "Card de exemplo",
    columnId: column?.columnId ?? "column-id",
    columnName: column?.name ?? "Coluna",
    ...(input.include.description ? { description: input.board.board.description ?? "Descrição de exemplo do card." } : {}),
    ...(input.include.changedFields && event === "CARD_UPDATED" ? {
      changedFields: ["title", ...(firstFieldId === undefined ? [] : [`field:${firstFieldId}`])],
    } : {}),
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
    actor: { label: authorEmail },
  };
  const targetUrl = input.url.trim().length > 0 ? input.url.trim() : "https://seu-endpoint.com/webhook";
  const body = JSON.stringify(payload, null, 2);
  const integrationName = input.name.trim().length > 0 ? input.name.trim() : "Nova integração";
  const apiKey = input.apiKey.trim();
  const hasApiKey = apiKey.length > 0;
  const hasStoredApiKey = input.hasStoredApiKey && !input.removeApiKey && !hasApiKey;
  const authorizationHeader = hasApiKey
    ? `Authorization: Bearer ${apiKey}`
    : hasStoredApiKey
      ? "Authorization: Bearer <api-key-configurada>"
      : null;
  return [
    `# Integração: ${integrationName}`,
    input.enabled ? "# Status: ativa" : "# Status: inativa — nenhum evento será enviado",
    `curl -X POST ${shellQuote(targetUrl)} \\`,
    `  -H ${shellQuote("Content-Type: application/json")} \\`,
    ...(authorizationHeader === null ? [] : [`  -H ${shellQuote(authorizationHeader)} \\`]),
    `  -H ${shellQuote(`X-Atlas-Event: ${event}`)} \\`,
    `  -H ${shellQuote("X-Atlas-Delivery: exemplo-de-delivery-id")} \\`,
    `  -H ${shellQuote("X-Atlas-Timestamp: 2026-12-02T12:00:00.000Z")} \\`,
    `  -H ${shellQuote("X-Atlas-Signature: sha256=<assinatura_hmac_do_corpo>")} \\`,
    `  --data-raw ${shellQuote(body)}`,
  ].join("\n");
}

function statusLabel(integration: BoardIntegration): string {
  if (!integration.enabled) return "Inativa";
  if (integration.lastDelivery === undefined) return "Ainda não executada";
  return integration.lastDelivery.status === "success" ? "Última entrega OK" : "Última entrega com falha";
}

function statusClass(integration: BoardIntegration): string {
  if (!integration.enabled) return "text-muted-foreground";
  if (integration.lastDelivery?.status === "success") return "text-status-success";
  if (integration.lastDelivery !== undefined) return "text-status-danger";
  return "text-muted-foreground";
}

export function BoardIntegrations({ board }: { readonly board: BoardView }): ReactNode {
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
  const [events, setEvents] = useState<readonly BoardNotificationEvent[]>(["CARD_CREATED"]);
  const [columnIds, setColumnIds] = useState<readonly string[]>([]);
  const [labelIds, setLabelIds] = useState<readonly string[]>([]);
  const [include, setInclude] = useState<BoardIntegrationInclude>(EMPTY_INCLUDE);
  const [secret, setSecret] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<BoardIntegration | null>(null);
  const [history, setHistory] = useState<readonly BoardIntegrationDelivery[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const fields = board.templates.flatMap((template) => template.fields);
  const curlPreview = buildIntegrationCurlPreview({
    board,
    ...(editing?.integrationId !== undefined ? { integrationId: editing.integrationId } : {}),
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

  async function copyCurlPreview(): Promise<void> {
    try {
      await navigator.clipboard.writeText(curlPreview);
      addToast({ type: "success", title: "cURL copiado" });
    } catch {
      addToast({ type: "error", title: "Não foi possível copiar o cURL" });
    }
  }

  async function load(): Promise<void> {
    try {
      setItems(await boardsApi.listIntegrations(board.board.boardId));
    } catch (err) {
      addToast({ type: "error", title: "Erro ao carregar integrações", description: getApiErrorMessage(err) });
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
    setEvents((current) => current.includes(event) ? current.filter((item) => item !== event) : [...current, event]);
  }

  function toggleColumn(columnId: string): void {
    setColumnIds((current) => current.includes(columnId) ? current.filter((item) => item !== columnId) : [...current, columnId]);
  }

  function toggleLabel(labelId: string): void {
    setLabelIds((current) => current.includes(labelId) ? current.filter((item) => item !== labelId) : [...current, labelId]);
  }

  function toggleField(fieldId: string): void {
    setInclude((current) => ({
      ...current,
      fieldIds: current.fieldIds.includes(fieldId) ? current.fieldIds.filter((item) => item !== fieldId) : [...current.fieldIds, fieldId],
    }));
  }

  async function save(): Promise<void> {
    if (name.trim().length < 2) return addToast({ type: "error", title: "Informe um nome" });
    if (events.length === 0) return addToast({ type: "error", title: "Selecione ao menos um evento" });
    const trimmedApiKey = apiKey.trim();
    const hasApiKey = trimmedApiKey.length > 0;
    const shouldRemoveApiKey = removeApiKey && editing?.apiKeySet === true && !hasApiKey;
    const input: BoardIntegrationInput = {
      name: name.trim(),
      url: url.trim(),
      ...(hasApiKey ? { apiKey: trimmedApiKey } : shouldRemoveApiKey ? { apiKey: "" } : {}),
      enabled,
      events,
      filters: { columnIds, labelIds },
      include,
    };
    setBusy(true);
    try {
      if (editing === null) {
        const created = await boardsApi.createIntegration(board.board.boardId, input);
        setSecret(created.secret);
        addToast({ type: "success", title: "Integração criada" });
      } else {
        await boardsApi.updateIntegration(board.board.boardId, editing.integrationId, input);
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
      addToast({ type: "error", title: "Erro ao salvar integração", description: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: BoardIntegration): Promise<void> {
    const ok = await confirm({ title: "Excluir integração", description: `Excluir ${item.name}?`, confirmLabel: "Excluir", destructive: true });
    if (!ok) return;
    try {
      await boardsApi.deleteIntegration(board.board.boardId, item.integrationId);
      await load();
      addToast({ type: "success", title: "Integração excluída" });
    } catch (err) {
      addToast({ type: "error", title: "Erro ao excluir", description: getApiErrorMessage(err) });
    }
  }

  async function test(item: BoardIntegration): Promise<void> {
    try {
      const result = await boardsApi.testIntegration(board.board.boardId, item.integrationId);
      addToast({
        type: result.status === "success" ? "success" : "error",
        title: result.status === "success" ? "Teste enviado" : "Teste falhou",
        description: result.error ?? `HTTP ${String(result.httpStatus ?? "sem resposta")}`,
      });
      await load();
    } catch (err) {
      addToast({ type: "error", title: "Erro ao testar", description: getApiErrorMessage(err) });
    }
  }

  async function openHistory(item: BoardIntegration): Promise<void> {
    setHistoryFor(item);
    setHistory([]);
    setNextCursor(undefined);
    try {
      const page = await boardsApi.listIntegrationDeliveries(board.board.boardId, item.integrationId);
      setHistory(page.items);
      setNextCursor(page.nextCursor);
    } catch (err) {
      addToast({ type: "error", title: "Erro ao carregar histórico", description: getApiErrorMessage(err) });
    }
  }

  async function moreHistory(): Promise<void> {
    if (historyFor === null || nextCursor === undefined) return;
    try {
      const page = await boardsApi.listIntegrationDeliveries(board.board.boardId, historyFor.integrationId, nextCursor);
      setHistory((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      addToast({ type: "error", title: "Erro ao carregar histórico", description: getApiErrorMessage(err) });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Integrações do quadro</h3>
          <p className="mt-1 text-xs text-muted-foreground">Envie eventos de cards para serviços externos por webhook.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { resetForm(); setFormOpen(true); }}>
          <Plus className="h-4 w-4" /> Nova integração
        </button>
      </div>

      {secret !== null && (
        <div className="rounded-[8px] border border-status-warning-border bg-status-warning-subtle p-4">
          <p className="text-sm font-semibold text-status-warning">Copie o segredo agora. Ele não será exibido novamente.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-[6px] border border-border bg-card px-3 py-2 text-xs">{secret}</code>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void navigator.clipboard.writeText(secret)}>
              <Copy className="h-4 w-4" /> Copiar
            </button>
          </div>
        </div>
      )}

      {formOpen && (
        <div className="space-y-4 rounded-[8px] border border-border bg-muted/20 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="form-group"><span className="form-label">Nome</span><input className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} /></label>
            <label className="form-group"><span className="form-label">URL HTTPS</span><input className="field" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." /></label>
          </div>
          <label className="form-group">
            <span className="form-label">API key para envio (opcional)</span>
            <input
              type="password"
              className="field"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={editing?.apiKeySet === true ? "Deixe em branco para manter a atual" : "wpp_..."}
              autoComplete="new-password"
              maxLength={512}
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">Enviada no header Authorization: Bearer &lt;api-key&gt;. O corpo continua sendo o evento do quadro; para o conector WhatsApp é necessário um adaptador de payload.</span>
          </label>
          {editing?.apiKeySet === true && (
            <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={removeApiKey} onChange={(event) => setRemoveApiKey(event.target.checked)} /> Remover API key existente</label>
          )}
          <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Integração ativa</label>
          <div>
            <p className="form-label">Eventos</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {EVENTS.map((event) => (
                <label key={event} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={events.includes(event)} onChange={() => toggleEvent(event)} /> {EVENT_LABELS[event]}</label>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><p className="form-label">Colunas</p><div className="mt-2 space-y-1.5">{board.columns.map((column) => <label key={column.columnId} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={columnIds.includes(column.columnId)} onChange={() => toggleColumn(column.columnId)} /> {column.name}</label>)}</div></div>
            <div><p className="form-label">Labels</p><div className="mt-2 space-y-1.5">{board.labels.map((label) => <label key={label.labelId} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={labelIds.includes(label.labelId)} onChange={() => toggleLabel(label.labelId)} /> {label.name}</label>)}</div></div>
          </div>
          <div>
            <p className="form-label">Conteúdo do payload</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {([["labels", "Labels"], ["assignees", "Responsáveis"], ["description", "Descrição"], ["changedFields", "Campos alterados"], ["cardFields", "Campos do card"], ["fileLinks", "Links de arquivos"]] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={include[key]} onChange={(event) => setInclude((current) => ({ ...current, [key]: event.target.checked }))} /> {label}</label>
              ))}
            </div>
          </div>
          {include.cardFields && (
            <div><p className="form-label">Campos selecionados</p><div className="mt-2 grid max-h-48 gap-1.5 overflow-auto sm:grid-cols-2">{fields.map((field) => <label key={field.fieldId} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={include.fieldIds.includes(field.fieldId)} onChange={() => toggleField(field.fieldId)} /> {field.label} <span className="text-muted-foreground">({field.type})</span></label>)}</div></div>
          )}
          <div className="rounded-[6px] border border-border bg-card p-3 text-xs text-muted-foreground">Campos pessoais e arquivos só devem ser enviados para destinos confiáveis. Links de arquivo expiram em 1 hora.</div>
          <div className="border-t border-border pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="form-label">Prévia da requisição</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{name.trim().length > 0 ? name.trim() : "Nova integração"} · {enabled ? "Ativa" : "Inativa"} · exemplo gerado com os valores atuais.</p>
              </div>
              <span className="rounded-[4px] bg-navy px-2 py-1 font-mono text-[10px] font-semibold text-white">POST</span>
            </div>
            <div className="mt-2 overflow-hidden rounded-[8px] border border-slate-800 bg-slate-950">
              <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
                <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  <Terminal className="h-3 w-3" /> curl
                </span>
                <button type="button" className="flex items-center gap-1 text-[10px] font-medium text-slate-400 transition-colors hover:text-white" onClick={() => void copyCurlPreview()}>
                  <Copy className="h-3 w-3" /> Copiar
                </button>
              </div>
              <pre className="overflow-x-auto p-4 text-[11px] leading-relaxed text-slate-200"><code>{curlPreview}</code></pre>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">A assinatura HMAC é gerada no envio com o segredo da integração; por isso aparece como placeholder.</p>
          </div>
          <div className="flex justify-end gap-2"><button type="button" className="btn btn-outline btn-sm" onClick={resetForm}>Cancelar</button><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void save()}>{busy ? "Salvando…" : "Salvar integração"}</button></div>
        </div>
      )}

      {loading ? <p className="text-sm text-muted-foreground">Carregando integrações…</p> : items.length === 0 ? <div className="rounded-[8px] border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Nenhuma integração configurada.</div> : (
        <div className="space-y-2">
          {items.map((item) => (
            <div key={item.integrationId} className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-card p-4">
              <div className="min-w-0">
                <p className="font-semibold text-foreground">{item.name}</p>
                <p className="truncate text-xs text-muted-foreground">{item.url}</p>
                <p className="text-[11px] text-muted-foreground">{item.apiKeySet ? "API key configurada" : "Sem API key"}</p>
                <p className={`mt-1 flex items-center gap-1 text-[11px] ${statusClass(item)}`}><Clock3 className="h-3 w-3" /> {statusLabel(item)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void test(item)}><RefreshCw className="h-3.5 w-3.5" /> Testar</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => edit(item)}>Editar</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openHistory(item)}><ExternalLink className="h-3.5 w-3.5" /> Histórico</button>
                <button type="button" className="btn btn-ghost btn-sm text-status-danger" onClick={() => void remove(item)}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {historyFor !== null && (
        <div className="rounded-[8px] border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-semibold text-foreground">Entregas de {historyFor.name}</h4><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setHistoryFor(null); setHistory([]); }}>Fechar</button></div>
          {history.length === 0 ? <p className="mt-3 text-xs text-muted-foreground">Nenhuma entrega registrada.</p> : <div className="mt-3 space-y-2">{history.map((delivery) => <div key={delivery.deliveryId} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs"><span className="flex items-center gap-1"><Check className={`h-3 w-3 ${delivery.status === "success" ? "text-status-success" : "text-status-danger"}`} /> {delivery.status}</span><span className="text-muted-foreground">{new Date(delivery.createdAt).toLocaleString("pt-BR")}</span><span className="text-muted-foreground">HTTP {delivery.httpStatus ?? "—"}</span><span className="text-muted-foreground">{delivery.attempts} tentativa(s)</span>{delivery.error !== undefined && <span className="w-full text-status-danger">{delivery.error}</span>}</div>)}</div>}
          {nextCursor !== undefined && <button type="button" className="btn btn-outline btn-sm mt-3" onClick={() => void moreHistory()}>Carregar mais</button>}
        </div>
      )}
    </div>
  );
}
