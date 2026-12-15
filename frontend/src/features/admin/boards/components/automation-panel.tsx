import { useEffect, useState, type ReactNode } from "react";
import { Copy, History, KeyRound, Pencil, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToastStore } from "@/stores/toast";
import { getApiErrorMessage } from "@/services/api";
import { VITE_API_URL } from "@/lib/env";
import type { BoardView } from "@/types";
import {
  BOARD_AUTOMATION_ACTIONS,
  boardAutomationsApi,
  type AutomationExecution,
  type AutomationMappingRule,
  type AutomationMappingSource,
  type BoardAutomation,
  type BoardAutomationAction,
} from "@/services/board-automations";

const ACTION_LABELS: Record<BoardAutomationAction, string> = {
  "card.create": "Criar card",
  "card.update": "Atualizar card",
  "card.move": "Mover card",
  "card.archive": "Arquivar card",
  "card.upsert": "Criar ou atualizar card (upsert)",
};

const BASE_TARGETS: Record<BoardAutomationAction, readonly string[]> = {
  "card.create": ["columnId", "title", "description", "templateId", "labelIds", "assigneeEmails"],
  "card.update": ["cardId", "title", "description", "templateId", "labelIds", "assigneeEmails", "pinned"],
  "card.move": ["cardId", "columnId", "position"],
  "card.archive": ["cardId"],
  "card.upsert": ["cardId", "columnId", "title", "description", "templateId", "labelIds", "assigneeEmails"],
};

interface MappingDraft {
  readonly target: string;
  readonly source: AutomationMappingSource;
  readonly path: string;
  readonly value: string;
  readonly required: boolean;
}

interface AutomationForm {
  readonly name: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly actionType: BoardAutomationAction;
  readonly fromColumnId: string;
  readonly mapping: readonly MappingDraft[];
  readonly idempotencySource: "header" | "body";
  readonly bodyPath: string;
  readonly rateLimit: string;
}

function defaultMapping(board: BoardView, actionType: BoardAutomationAction): readonly MappingDraft[] {
  const columnId = board.columns[0]?.columnId ?? "";
  if (actionType === "card.archive") {
    return [{ target: "cardId", source: "body", path: "cardId", value: "", required: true }];
  }
  if (actionType === "card.move") {
    return [
      { target: "cardId", source: "body", path: "cardId", value: "", required: true },
      { target: "columnId", source: "fixed", path: "", value: columnId, required: true },
    ];
  }
  if (actionType === "card.update") {
    return [{ target: "cardId", source: "body", path: "cardId", value: "", required: true }];
  }
  if (actionType === "card.upsert") {
    return [
      { target: "cardId", source: "body", path: "cardId", value: "", required: false },
      { target: "columnId", source: "fixed", path: "", value: columnId, required: true },
      { target: "title", source: "body", path: "title", value: "", required: true },
    ];
  }
  return [
    { target: "columnId", source: "fixed", path: "", value: columnId, required: true },
    { target: "title", source: "body", path: "title", value: "", required: true },
  ];
}

function defaultForm(board: BoardView): AutomationForm {
  return {
    name: "",
    description: "",
    enabled: true,
    actionType: "card.create",
    fromColumnId: "",
    mapping: defaultMapping(board, "card.create"),
    idempotencySource: "header",
    bodyPath: "",
    rateLimit: "60",
  };
}

function toDraft(automation: BoardAutomation): AutomationForm {
  return {
    name: automation.name,
    description: automation.description ?? "",
    enabled: automation.enabled,
    actionType: automation.actionType,
    fromColumnId: typeof automation.actionConfig?.["fromColumnId"] === "string" ? automation.actionConfig["fromColumnId"] : "",
    mapping: automation.mapping.map((rule) => ({
      target: rule.target,
      source: rule.source,
      path: rule.path ?? "",
      value: rule.value === undefined ? "" : typeof rule.value === "string" ? rule.value : JSON.stringify(rule.value),
      required: rule.required === true,
    })),
    idempotencySource: automation.idempotencyConfig.source,
    bodyPath: automation.idempotencyConfig.bodyPath ?? "",
    rateLimit: String(automation.rateLimitPerMinute),
  };
}

function parseFixedValue(target: string, value: string): unknown {
  if (target === "position") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : value;
  }
  if (target === "pinned") return value === "true";
  return value;
}

function toMappingPayload(mapping: readonly MappingDraft[]): readonly AutomationMappingRule[] {
  return mapping.map((rule) => ({
    target: rule.target.trim(),
    source: rule.source,
    ...(rule.source === "body" ? { path: rule.path.trim(), required: rule.required } : {}),
    ...(rule.source === "fixed" ? { value: parseFixedValue(rule.target.trim(), rule.value) } : {}),
  }));
}

function targetOptions(board: BoardView, actionType: BoardAutomationAction): readonly string[] {
  const fields = board.templates.flatMap((template) => template.fields.map((field) => `fieldValues.${field.fieldId}`));
  return [...BASE_TARGETS[actionType], ...fields];
}

export function BoardAutomationPanel({ board }: { readonly board: BoardView }): ReactNode {
  const addToast = useToastStore((state) => state.addToast);
  const confirm = useConfirm();
  const boardId = board.board.boardId;
  const [items, setItems] = useState<readonly BoardAutomation[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BoardAutomation | null>(null);
  const [form, setForm] = useState<AutomationForm>(() => defaultForm(board));
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<{ readonly automationId: string; readonly value: string } | null>(null);
  const [testFor, setTestFor] = useState<BoardAutomation | null>(null);
  const [testPayload, setTestPayload] = useState('{\n  "title": "Card de teste"\n}');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<BoardAutomation | null>(null);
  const [executions, setExecutions] = useState<readonly AutomationExecution[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();

  async function load(): Promise<void> {
    try {
      setItems(await boardAutomationsApi.list(boardId));
    } catch (error) {
      addToast({ type: "error", title: "Erro ao carregar automações", description: getApiErrorMessage(error) });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [boardId]);

  function openCreate(): void {
    setEditing(null);
    setForm(defaultForm(board));
    setToken(null);
    setFormOpen(true);
  }

  function openEdit(automation: BoardAutomation): void {
    setEditing(automation);
    setForm(toDraft(automation));
    setToken(null);
    setFormOpen(true);
  }

  function changeAction(actionType: BoardAutomationAction): void {
    setForm((current) => ({ ...current, actionType, fromColumnId: "", mapping: defaultMapping(board, actionType) }));
  }

  function updateMapping(index: number, patch: Partial<MappingDraft>): void {
    setForm((current) => ({
      ...current,
      mapping: current.mapping.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...patch } : rule),
    }));
  }

  function addMapping(): void {
    const options = targetOptions(board, form.actionType);
    const used = new Set(form.mapping.map((rule) => rule.target));
    const target = options.find((option) => !used.has(option)) ?? options[0] ?? "title";
    setForm((current) => ({
      ...current,
      mapping: [...current.mapping, { target, source: "body", path: "", value: "", required: false }],
    }));
  }

  function removeMapping(index: number): void {
    setForm((current) => ({ ...current, mapping: current.mapping.filter((_, ruleIndex) => ruleIndex !== index) }));
  }

  async function save(): Promise<void> {
    setBusy(true);
    try {
      const rateLimit = Number(form.rateLimit);
      const input = {
        name: form.name.trim(),
        ...(form.description.trim().length > 0 ? { description: form.description.trim() } : {}),
        enabled: form.enabled,
        actionType: form.actionType,
        actionConfig: form.actionType === "card.move" && form.fromColumnId.length > 0 ? { fromColumnId: form.fromColumnId } : {},
        mapping: toMappingPayload(form.mapping),
        idempotencyConfig: {
          source: form.idempotencySource,
          ...(form.idempotencySource === "body" ? { bodyPath: form.bodyPath.trim() } : {}),
        },
        rateLimitPerMinute: Number.isFinite(rateLimit) && rateLimit > 0 ? Math.min(Math.trunc(rateLimit), 300) : 60,
      };
      if (editing === null) {
        const created = await boardAutomationsApi.create(boardId, input);
        if (created.token !== undefined) setToken({ automationId: created.automation.automationId, value: created.token });
        addToast({ type: "success", title: "Automação criada" });
      } else {
        await boardAutomationsApi.update(boardId, editing.automationId, input);
        addToast({ type: "success", title: "Automação atualizada" });
      }
      setFormOpen(false);
      await load();
    } catch (error) {
      addToast({ type: "error", title: "Erro ao salvar automação", description: getApiErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function toggleEnabled(automation: BoardAutomation): Promise<void> {
    try {
      await boardAutomationsApi.update(boardId, automation.automationId, { enabled: !automation.enabled });
      await load();
    } catch (error) {
      addToast({ type: "error", title: "Erro ao atualizar automação", description: getApiErrorMessage(error) });
    }
  }

  async function rotateToken(automation: BoardAutomation): Promise<void> {
    const confirmed = await confirm({
      title: "Rotacionar token",
      description: `Rotacionar o token de “${automation.name}”? O token anterior deixa de funcionar imediatamente.`,
      confirmLabel: "Rotacionar",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const result = await boardAutomationsApi.rotateToken(boardId, automation.automationId);
      if (result.token !== undefined) setToken({ automationId: automation.automationId, value: result.token });
      addToast({ type: "success", title: "Token rotacionado" });
      await load();
    } catch (error) {
      addToast({ type: "error", title: "Erro ao rotacionar token", description: getApiErrorMessage(error) });
    }
  }

  async function remove(automation: BoardAutomation): Promise<void> {
    const confirmed = await confirm({
      title: "Excluir automação",
      description: `Excluir “${automation.name}”? O token será revogado e execuções passadas permanecem no histórico.`,
      confirmLabel: "Excluir",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await boardAutomationsApi.remove(boardId, automation.automationId);
      addToast({ type: "success", title: "Automação excluída" });
      await load();
    } catch (error) {
      addToast({ type: "error", title: "Erro ao excluir automação", description: getApiErrorMessage(error) });
    }
  }

  async function openTest(automation: BoardAutomation): Promise<void> {
    setTestFor(automation);
    setTestResult(null);
    setTestError(null);
    try {
      const example: Record<string, string> = {};
      for (const rule of automation.mapping) {
        if (rule.source === "body" && rule.path !== undefined) example[rule.path.split(".")[0] ?? rule.path] = "valor-exemplo";
      }
      const sample = Object.keys(example).length > 0 ? example : { title: "Card de teste" };
      setTestPayload(JSON.stringify(sample, null, 2));
    } catch {
      setTestPayload("{}");
    }
  }

  async function runTest(): Promise<void> {
    if (testFor === null) return;
    setBusy(true);
    setTestResult(null);
    setTestError(null);
    try {
      const parsed: unknown = JSON.parse(testPayload);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        setTestError("O payload deve ser um objeto JSON");
        return;
      }
      const result = await boardAutomationsApi.test(boardId, testFor.automationId, parsed as Record<string, unknown>);
      setTestResult(JSON.stringify(result, null, 2));
    } catch (error) {
      setTestError(error instanceof SyntaxError ? "JSON inválido" : getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(automation: BoardAutomation): Promise<void> {
    setHistoryFor(automation);
    setExecutions([]);
    setNextCursor(undefined);
    try {
      const page = await boardAutomationsApi.listExecutions(boardId, automation.automationId);
      setExecutions(page.items);
      setNextCursor(page.nextCursor);
    } catch (error) {
      addToast({ type: "error", title: "Erro ao carregar execuções", description: getApiErrorMessage(error) });
    }
  }

  async function moreHistory(): Promise<void> {
    if (historyFor === null || nextCursor === undefined) return;
    try {
      const page = await boardAutomationsApi.listExecutions(boardId, historyFor.automationId, nextCursor);
      setExecutions((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      addToast({ type: "error", title: "Erro ao carregar execuções", description: getApiErrorMessage(error) });
    }
  }

  function copy(value: string): void {
    void navigator.clipboard.writeText(value).then(
      () => addToast({ type: "success", title: "Copiado" }),
      () => addToast({ type: "error", title: "Não foi possível copiar" }),
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Endpoints de automação</h3>
          <p className="mt-1 text-xs text-muted-foreground">Permita que aplicações externas executem ações nos cards deste quadro.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Nova automação
        </button>
      </div>

      {token !== null && (
        <div className="rounded-[8px] border border-status-warning-border bg-status-warning-subtle p-4">
          <p className="text-sm font-semibold text-status-warning">Copie o token agora. Ele não será exibido novamente.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-[6px] border border-border bg-card px-3 py-2 text-xs">{token.value}</code>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => copy(token.value)}>
              <Copy className="h-4 w-4" /> Copiar
            </button>
          </div>
          <p className="mt-2 break-all text-xs text-muted-foreground">
            POST {VITE_API_URL}/automations/{token.automationId}
          </p>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : items.length === 0 ? (
        <div className="rounded-[8px] border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Nenhuma automação configurada.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((automation) => (
            <div key={automation.automationId} className="rounded-[8px] border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{automation.name}</span>
                    <span className={automation.enabled ? "text-[10px] font-medium text-status-success" : "text-[10px] font-medium text-muted-foreground"}>
                      {automation.enabled ? "Ativa" : "Inativa"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ACTION_LABELS[automation.actionType]}
                    {automation.actionType === "card.move" && typeof automation.actionConfig?.["fromColumnId"] === "string"
                      ? ` · ${board.columns.find((column) => column.columnId === automation.actionConfig["fromColumnId"])?.name ?? "origem configurada"} → ${board.columns.find((column) => column.columnId === automation.mapping.find((rule) => rule.target === "columnId")?.value)?.name ?? "destino"}`
                      : ""}
                    {" · "}{automation.rateLimitPerMinute} req/min
                  </p>
                  {automation.description !== undefined && <p className="mt-1 text-xs text-foreground">{automation.description}</p>}
                  <p className="mt-2 font-mono text-[10px] text-muted-foreground">POST /automations/{automation.automationId}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void openTest(automation)}>
                    <Play className="h-3.5 w-3.5" /> Testar
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => openEdit(automation)}>
                    <Pencil className="h-3.5 w-3.5" /> Editar
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggleEnabled(automation)}>
                    <RefreshCw className="h-3.5 w-3.5" /> {automation.enabled ? "Desativar" : "Ativar"}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void rotateToken(automation)}>
                    <KeyRound className="h-3.5 w-3.5" /> Token
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openHistory(automation)}>
                    <History className="h-3.5 w-3.5" /> Execuções
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm text-status-danger" onClick={() => void remove(automation)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={formOpen} onOpenChange={setFormOpen} title={editing === null ? "Nova automação" : "Editar automação"} className="max-w-2xl">
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          <label className="form-group"><span className="form-label">Nome</span><input className="field" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} maxLength={120} /></label>
          <label className="form-group"><span className="form-label">Descrição</span><input className="field" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} maxLength={500} /></label>
          <label className="form-group">
            <span className="form-label">Ação</span>
            <select className="field" value={form.actionType} onChange={(event) => changeAction(event.target.value as BoardAutomationAction)}>
              {BOARD_AUTOMATION_ACTIONS.map((action) => <option key={action} value={action}>{ACTION_LABELS[action]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm((current) => ({ ...current, enabled: event.target.checked }))} /> Automação ativa</label>
          {form.actionType === "card.move" && (
            <label className="form-group">
              <span className="form-label">Coluna de origem (opcional)</span>
              <select className="field" value={form.fromColumnId} onChange={(event) => setForm((current) => ({ ...current, fromColumnId: event.target.value }))}>
                <option value="">Qualquer coluna</option>
                {board.columns.filter((column) => column.archivedAt === undefined).map((column) => (
                  <option key={column.columnId} value={column.columnId}>{column.name}</option>
                ))}
              </select>
            </label>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="form-label">Mapeamento do payload</p>
              <button type="button" className="btn btn-outline btn-sm" onClick={addMapping}><Plus className="h-3.5 w-3.5" /> Campo</button>
            </div>
            {form.mapping.map((rule, index) => (
              <div key={`${rule.target}-${String(index)}`} className="grid gap-2 rounded-[6px] border border-border p-2 sm:grid-cols-[1fr_100px_1fr_auto]">
                <select className="field text-xs" value={rule.target} onChange={(event) => updateMapping(index, { target: event.target.value })}>
                  {targetOptions(board, form.actionType).map((target) => <option key={target} value={target}>{target}</option>)}
                </select>
                <select className="field text-xs" value={rule.source} onChange={(event) => updateMapping(index, { source: event.target.value as AutomationMappingSource })}>
                  <option value="body">Payload</option>
                  <option value="fixed">Fixo</option>
                  <option value="now">Agora</option>
                </select>
                {rule.source === "body" && (
                  <input className="field text-xs" placeholder="caminho no payload" value={rule.path} onChange={(event) => updateMapping(index, { path: event.target.value })} />
                )}
                {rule.source === "fixed" && (
                  rule.target === "columnId" ? (
                    <select className="field text-xs" value={rule.value} onChange={(event) => updateMapping(index, { value: event.target.value })}>
                      {board.columns.map((column) => <option key={column.columnId} value={column.columnId}>{column.name}</option>)}
                    </select>
                  ) : (
                    <input className="field text-xs" placeholder="valor fixo" value={rule.value} onChange={(event) => updateMapping(index, { value: event.target.value })} />
                  )
                )}
                {rule.source === "now" && <span className="self-center text-xs text-muted-foreground">timestamp atual</span>}
                <button type="button" className="btn btn-ghost btn-sm text-status-danger" onClick={() => removeMapping(index)}><Trash2 className="h-3.5 w-3.5" /></button>
                {rule.source === "body" && (
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground sm:col-span-4">
                    <input type="checkbox" checked={rule.required} onChange={(event) => updateMapping(index, { required: event.target.checked })} /> obrigatório
                  </label>
                )}
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="form-group">
              <span className="form-label">Idempotência</span>
              <select className="field" value={form.idempotencySource} onChange={(event) => setForm((current) => ({ ...current, idempotencySource: event.target.value as "header" | "body" }))}>
                <option value="header">Header Idempotency-Key</option>
                <option value="body">Campo do payload</option>
              </select>
            </label>
            {form.idempotencySource === "body" ? (
              <label className="form-group"><span className="form-label">Caminho do campo</span><input className="field" value={form.bodyPath} onChange={(event) => setForm((current) => ({ ...current, bodyPath: event.target.value }))} placeholder="idempotencyKey" /></label>
            ) : <div />}
            <label className="form-group"><span className="form-label">Requisições por minuto</span><input className="field" type="number" min={1} max={300} value={form.rateLimit} onChange={(event) => setForm((current) => ({ ...current, rateLimit: event.target.value }))} /></label>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setFormOpen(false)}>Cancelar</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || form.name.trim().length === 0} onClick={() => void save()}>
            {busy ? "Salvando…" : editing === null ? "Criar automação" : "Salvar"}
          </button>
        </div>
      </Modal>

      <Modal open={testFor !== null} onOpenChange={(open) => { if (!open) setTestFor(null); }} title={`Testar ${testFor?.name ?? "automação"}`} description="Dry-run: valida o mapeamento e a ação sem alterar o quadro.">
        <div className="space-y-3">
          <label className="form-group"><span className="form-label">Payload JSON</span><textarea className="field min-h-32 font-mono text-xs" value={testPayload} onChange={(event) => setTestPayload(event.target.value)} /></label>
          {testError !== null && <p className="text-sm text-status-danger">{testError}</p>}
          {testResult !== null && <pre className="max-h-48 overflow-auto rounded-[6px] border border-border bg-muted/40 p-3 text-xs">{testResult}</pre>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setTestFor(null)}>Fechar</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void runTest()}>{busy ? "Testando…" : "Executar teste"}</button>
          </div>
        </div>
      </Modal>

      <Modal open={historyFor !== null} onOpenChange={(open) => { if (!open) setHistoryFor(null); }} title={`Execuções de ${historyFor?.name ?? "automação"}`} className="max-w-2xl">
        <div className="space-y-3">
          {executions.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma execução registrada.</p> : (
            <div className="max-h-64 space-y-2 overflow-auto">
              {executions.map((execution) => (
                <div key={execution.executionId} className="rounded-[6px] border border-border p-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={execution.status === "success" ? "font-semibold text-status-success" : "font-semibold text-status-danger"}>{execution.status === "success" ? "Sucesso" : "Falha"}</span>
                    <span className="text-muted-foreground">HTTP {execution.httpStatus}</span>
                    <span className="text-muted-foreground">{execution.actionType}</span>
                    <span className="text-muted-foreground">{new Date(execution.createdAt).toLocaleString("pt-BR")}</span>
                  </div>
                  {execution.executionId !== undefined && <p className="mt-1 font-mono text-[10px] text-muted-foreground">{execution.executionId}</p>}
                  {execution.errorMessage !== undefined && <p className="mt-1 text-status-danger">{execution.errorCode ?? "Erro"}: {execution.errorMessage}</p>}
                </div>
              ))}
            </div>
          )}
          {nextCursor !== undefined && <button type="button" className="btn btn-outline btn-sm" onClick={() => void moreHistory()}>Carregar mais</button>}
        </div>
      </Modal>
    </div>
  );
}
