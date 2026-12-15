import { useEffect, useState, type ReactNode } from "react";
import {
  History,
  KeyRound,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormSection } from "@/components/ui/form-section";
import { IconButton } from "@/components/ui/icon-button";
import { Select } from "@/components/ui/select";
import { CodeBlock } from "@/components/ui/code-block";
import { SkeletonList } from "@/components/ui/skeleton";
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

const ACTION_HELP: Record<BoardAutomationAction, string> = {
  "card.create":
    "Cria um novo card na coluna definida no mapeamento do payload.",
  "card.update":
    "Atualiza título, descrição, campos, labels ou responsáveis de um card existente.",
  "card.move":
    "Move um card para a coluna de destino; pode configurar uma coluna de origem opcional.",
  "card.archive": "Arquiva um card existente.",
  "card.upsert":
    "Cria o card quando o cardId não existir; caso contrário, atualiza o card existente.",
};

const BASE_TARGETS: Record<BoardAutomationAction, readonly string[]> = {
  "card.create": [
    "columnId",
    "title",
    "description",
    "templateId",
    "labelIds",
    "assigneeEmails",
  ],
  "card.update": [
    "cardId",
    "title",
    "description",
    "templateId",
    "labelIds",
    "assigneeEmails",
    "pinned",
  ],
  "card.move": ["cardId", "columnId", "position"],
  "card.archive": ["cardId"],
  "card.upsert": [
    "cardId",
    "columnId",
    "title",
    "description",
    "templateId",
    "labelIds",
    "assigneeEmails",
  ],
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

function defaultMapping(
  board: BoardView,
  actionType: BoardAutomationAction,
): readonly MappingDraft[] {
  const columnId = board.columns[0]?.columnId ?? "";
  if (actionType === "card.archive") {
    return [
      {
        target: "cardId",
        source: "body",
        path: "cardId",
        value: "",
        required: true,
      },
    ];
  }
  if (actionType === "card.move") {
    return [
      {
        target: "cardId",
        source: "body",
        path: "cardId",
        value: "",
        required: true,
      },
      {
        target: "columnId",
        source: "fixed",
        path: "",
        value: columnId,
        required: true,
      },
    ];
  }
  if (actionType === "card.update") {
    return [
      {
        target: "cardId",
        source: "body",
        path: "cardId",
        value: "",
        required: true,
      },
    ];
  }
  if (actionType === "card.upsert") {
    return [
      {
        target: "cardId",
        source: "body",
        path: "cardId",
        value: "",
        required: false,
      },
      {
        target: "columnId",
        source: "fixed",
        path: "",
        value: columnId,
        required: true,
      },
      {
        target: "title",
        source: "body",
        path: "title",
        value: "",
        required: true,
      },
    ];
  }
  return [
    {
      target: "columnId",
      source: "fixed",
      path: "",
      value: columnId,
      required: true,
    },
    {
      target: "title",
      source: "body",
      path: "title",
      value: "",
      required: true,
    },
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
    fromColumnId:
      typeof automation.actionConfig?.["fromColumnId"] === "string"
        ? automation.actionConfig["fromColumnId"]
        : "",
    mapping: automation.mapping.map((rule) => ({
      target: rule.target,
      source: rule.source,
      path: rule.path ?? "",
      value:
        rule.value === undefined
          ? ""
          : typeof rule.value === "string"
            ? rule.value
            : JSON.stringify(rule.value),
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

function toMappingPayload(
  mapping: readonly MappingDraft[],
): readonly AutomationMappingRule[] {
  return mapping.map((rule) => ({
    target: rule.target.trim(),
    source: rule.source,
    ...(rule.source === "body"
      ? { path: rule.path.trim(), required: rule.required }
      : {}),
    ...(rule.source === "fixed"
      ? { value: parseFixedValue(rule.target.trim(), rule.value) }
      : {}),
  }));
}

function targetOptions(
  board: BoardView,
  actionType: BoardAutomationAction,
): readonly string[] {
  const fields = board.templates.flatMap((template) =>
    template.fields.map((field) => `fieldValues.${field.fieldId}`),
  );
  return [...BASE_TARGETS[actionType], ...fields];
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function setNestedExample(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const parts = path.split(".").filter((part) => part.length > 0);
  if (parts.length === 0) return;
  let current = target;
  parts.forEach((part, index) => {
    const isLast = index === parts.length - 1;
    if (isLast) {
      current[part] = value;
      return;
    }
    const existing = current[part];
    const isObject =
      typeof existing === "object" &&
      existing !== null &&
      !Array.isArray(existing);
    if (isObject) {
      current = existing as Record<string, unknown>;
      return;
    }
    const next: Record<string, unknown> = {};
    current[part] = next;
    current = next;
  });
}

function exampleValueForTarget(target: string, board: BoardView): unknown {
  if (target === "columnId") return board.columns[0]?.columnId ?? "column-id";
  if (target === "cardId") return "00000000-0000-4000-8000-000000000000";
  if (target === "title") return "Card de exemplo";
  if (target === "description") return "Descrição de exemplo do card.";
  if (target === "position") return 0;
  if (target === "pinned") return false;
  if (target === "labelIds" || target === "assigneeEmails") return [];
  if (target === "templateId")
    return board.templates[0]?.templateId ?? "template-id";
  return "valor-exemplo";
}

function buildAutomationExamplePayload(
  board: BoardView,
  form: AutomationForm,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const rule of form.mapping) {
    if (rule.source !== "body") continue;
    const path = rule.path.trim().length > 0 ? rule.path.trim() : rule.target;
    setNestedExample(payload, path, exampleValueForTarget(rule.target, board));
  }
  if (form.idempotencySource === "body") {
    setNestedExample(
      payload,
      form.bodyPath.trim().length > 0 ? form.bodyPath.trim() : "idempotencyKey",
      "idempotency-key-exemplo",
    );
  }
  return payload;
}

function buildAutomationCurlPreview(
  board: BoardView,
  form: AutomationForm,
  automationId: string | undefined,
): string {
  const payload = buildAutomationExamplePayload(board, form);
  const baseUrl =
    VITE_API_URL.length > 0 ? VITE_API_URL : "https://api.exemplo.com";
  const targetUrl = `${baseUrl}/automations/${automationId ?? "{automationId}"}`;
  const lines = [
    `# Automação: ${form.name.trim().length > 0 ? form.name.trim() : "Nova automação"}`,
    form.enabled
      ? "# Status: ativa"
      : "# Status: inativa — nenhuma requisição será aceita",
    `curl -X POST ${shellQuote(targetUrl)} \\`,
    `  -H ${shellQuote("Content-Type: application/json")} \\`,
    `  -H ${shellQuote("Authorization: Bearer <token-da-automacao>")} \\`,
    ...(form.idempotencySource === "header"
      ? [`  -H ${shellQuote("Idempotency-Key: <idempotency-key>")} \\`]
      : []),
    `  --data-raw ${shellQuote(JSON.stringify(payload, null, 2))}`,
  ];
  return lines.join("\n");
}

export function BoardAutomationPanel({
  board,
}: {
  readonly board: BoardView;
}): ReactNode {
  const addToast = useToastStore((state) => state.addToast);
  const confirm = useConfirm();
  const boardId = board.board.boardId;
  const [items, setItems] = useState<readonly BoardAutomation[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BoardAutomation | null>(null);
  const [form, setForm] = useState<AutomationForm>(() => defaultForm(board));
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<{
    readonly automationId: string;
    readonly value: string;
  } | null>(null);
  const [testFor, setTestFor] = useState<BoardAutomation | null>(null);
  const [testPayload, setTestPayload] = useState(
    '{\n  "title": "Card de teste"\n}',
  );
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<BoardAutomation | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [executions, setExecutions] = useState<readonly AutomationExecution[]>(
    [],
  );
  const [nextCursor, setNextCursor] = useState<string | undefined>();

  async function load(): Promise<void> {
    try {
      setItems(await boardAutomationsApi.list(boardId));
    } catch (error) {
      addToast({
        type: "error",
        title: "Erro ao carregar automações",
        description: getApiErrorMessage(error),
      });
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
    setForm((current) => ({
      ...current,
      actionType,
      fromColumnId: "",
      mapping: defaultMapping(board, actionType),
    }));
  }

  function updateMapping(index: number, patch: Partial<MappingDraft>): void {
    setForm((current) => ({
      ...current,
      mapping: current.mapping.map((rule, ruleIndex) =>
        ruleIndex === index ? { ...rule, ...patch } : rule,
      ),
    }));
  }

  function addMapping(): void {
    const options = targetOptions(board, form.actionType);
    const used = new Set(form.mapping.map((rule) => rule.target));
    const target =
      options.find((option) => !used.has(option)) ?? options[0] ?? "title";
    setForm((current) => ({
      ...current,
      mapping: [
        ...current.mapping,
        { target, source: "body", path: "", value: "", required: false },
      ],
    }));
  }

  function removeMapping(index: number): void {
    setForm((current) => ({
      ...current,
      mapping: current.mapping.filter((_, ruleIndex) => ruleIndex !== index),
    }));
  }

  async function save(): Promise<void> {
    setBusy(true);
    try {
      const rateLimit = Number(form.rateLimit);
      const input = {
        name: form.name.trim(),
        ...(form.description.trim().length > 0
          ? { description: form.description.trim() }
          : {}),
        enabled: form.enabled,
        actionType: form.actionType,
        actionConfig:
          form.actionType === "card.move" && form.fromColumnId.length > 0
            ? { fromColumnId: form.fromColumnId }
            : {},
        mapping: toMappingPayload(form.mapping),
        idempotencyConfig: {
          source: form.idempotencySource,
          ...(form.idempotencySource === "body"
            ? { bodyPath: form.bodyPath.trim() }
            : {}),
        },
        rateLimitPerMinute:
          Number.isFinite(rateLimit) && rateLimit > 0
            ? Math.min(Math.trunc(rateLimit), 300)
            : 60,
      };
      if (editing === null) {
        const created = await boardAutomationsApi.create(boardId, input);
        if (created.token !== undefined)
          setToken({
            automationId: created.automation.automationId,
            value: created.token,
          });
        addToast({ type: "success", title: "Automação criada" });
      } else {
        await boardAutomationsApi.update(boardId, editing.automationId, input);
        addToast({ type: "success", title: "Automação atualizada" });
      }
      setFormOpen(false);
      await load();
    } catch (error) {
      addToast({
        type: "error",
        title: "Erro ao salvar automação",
        description: getApiErrorMessage(error),
      });
    } finally {
      setBusy(false);
    }
  }

  async function toggleEnabled(automation: BoardAutomation): Promise<void> {
    try {
      await boardAutomationsApi.update(boardId, automation.automationId, {
        enabled: !automation.enabled,
      });
      await load();
    } catch (error) {
      addToast({
        type: "error",
        title: "Erro ao atualizar automação",
        description: getApiErrorMessage(error),
      });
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
      const result = await boardAutomationsApi.rotateToken(
        boardId,
        automation.automationId,
      );
      if (result.token !== undefined)
        setToken({
          automationId: automation.automationId,
          value: result.token,
        });
      addToast({ type: "success", title: "Token rotacionado" });
      await load();
    } catch (error) {
      addToast({
        type: "error",
        title: "Erro ao rotacionar token",
        description: getApiErrorMessage(error),
      });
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
      addToast({
        type: "error",
        title: "Erro ao excluir automação",
        description: getApiErrorMessage(error),
      });
    }
  }

  async function openTest(automation: BoardAutomation): Promise<void> {
    setTestFor(automation);
    setTestResult(null);
    setTestError(null);
    try {
      const example: Record<string, string> = {};
      for (const rule of automation.mapping) {
        if (rule.source === "body" && rule.path !== undefined)
          example[rule.path.split(".")[0] ?? rule.path] = "valor-exemplo";
      }
      const sample =
        Object.keys(example).length > 0 ? example : { title: "Card de teste" };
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
      if (
        parsed === null ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        setTestError("O payload deve ser um objeto JSON");
        return;
      }
      const result = await boardAutomationsApi.test(
        boardId,
        testFor.automationId,
        parsed as Record<string, unknown>,
      );
      setTestResult(JSON.stringify(result, null, 2));
    } catch (error) {
      setTestError(
        error instanceof SyntaxError
          ? "JSON inválido"
          : getApiErrorMessage(error),
      );
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(automation: BoardAutomation): Promise<void> {
    setHistoryFor(automation);
    setExecutions([]);
    setNextCursor(undefined);
    setHistoryLoading(true);
    try {
      const page = await boardAutomationsApi.listExecutions(
        boardId,
        automation.automationId,
      );
      setExecutions(page.items);
      setNextCursor(page.nextCursor);
    } catch (error) {
      addToast({
        type: "error",
        title: "Erro ao carregar execuções",
        description: getApiErrorMessage(error),
      });
    } finally {
      setHistoryLoading(false);
    }
  }

  async function moreHistory(): Promise<void> {
    if (historyFor === null || nextCursor === undefined) return;
    try {
      const page = await boardAutomationsApi.listExecutions(
        boardId,
        historyFor.automationId,
        nextCursor,
      );
      setExecutions((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      addToast({
        type: "error",
        title: "Erro ao carregar execuções",
        description: getApiErrorMessage(error),
      });
    }
  }

  async function copy(value: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(value);
      addToast({ type: "success", title: "Copiado" });
      return true;
    } catch {
      addToast({ type: "error", title: "Não foi possível copiar" });
      return false;
    }
  }

  const examplePayload = buildAutomationExamplePayload(board, form);
  const curlPreview = buildAutomationCurlPreview(
    board,
    form,
    editing?.automationId,
  );
  const endpointUrl = `${VITE_API_URL.length > 0 ? VITE_API_URL : "<API_URL>"}/automations/${editing?.automationId ?? "{automationId}"}`;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Endpoints de automação
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Permita que aplicações externas executem ações nos cards deste
            quadro.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={openCreate}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Nova automação
        </Button>
      </div>

      {token !== null && (
        <Alert
          tone="warning"
          title="Copie o token agora. Ele não será exibido novamente."
        >
          <CodeBlock
            language="text"
            showLineNumbers={false}
            onCopy={() => copy(token.value)}
            className="mt-2 [&_code]:min-w-0 [&_code]:whitespace-pre-wrap [&_code]:break-all [&_code]:py-2"
          >
            {token.value}
          </CodeBlock>
          <CodeBlock
            language="text"
            showLineNumbers={false}
            className="mt-2 [&_code]:min-w-0 [&_code]:whitespace-pre-wrap [&_code]:break-all [&_code]:py-2"
          >
            {`POST ${VITE_API_URL}/automations/${token.automationId}`}
          </CodeBlock>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-3">
          <SkeletonList itemClassName="h-24 w-full rounded-lg" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Nenhuma automação configurada.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((automation) => (
            <Card key={automation.automationId} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {automation.name}
                    </span>
                    <Badge tone={automation.enabled ? "success" : "neutral"}>
                      {automation.enabled ? "Ativa" : "Inativa"}
                    </Badge>
                    <Badge tone="navy">
                      {ACTION_LABELS[automation.actionType]}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {automation.actionType === "card.move" &&
                    typeof automation.actionConfig?.["fromColumnId"] ===
                      "string"
                      ? `${board.columns.find((column) => column.columnId === automation.actionConfig["fromColumnId"])?.name ?? "origem configurada"} → ${board.columns.find((column) => column.columnId === automation.mapping.find((rule) => rule.target === "columnId")?.value)?.name ?? "destino"} · `
                      : ""}
                    {automation.rateLimitPerMinute} req/min
                  </p>
                  {automation.description !== undefined && (
                    <p className="text-xs text-foreground">
                      {automation.description}
                    </p>
                  )}
                  <p className="break-all font-mono text-[10px] text-muted-foreground">
                    POST /automations/{automation.automationId}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void openTest(automation)}
                    leftIcon={<Play className="h-3.5 w-3.5" />}
                  >
                    Testar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(automation)}
                    leftIcon={<Pencil className="h-3.5 w-3.5" />}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void toggleEnabled(automation)}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    {automation.enabled ? "Desativar" : "Ativar"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void rotateToken(automation)}
                    leftIcon={<KeyRound className="h-3.5 w-3.5" />}
                  >
                    Token
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void openHistory(automation)}
                    leftIcon={<History className="h-3.5 w-3.5" />}
                  >
                    Execuções
                  </Button>
                  <IconButton
                    label="Excluir automação"
                    variant="ghost"
                    className="text-status-danger"
                    onClick={() => void remove(automation)}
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
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing === null ? "Nova automação" : "Editar automação"}
        size="2xl"
      >
        <div className="space-y-4">
          <FormSection title="Identificação">
            <Field label="Nome" htmlFor="automation-name">
              <Input
                id="automation-name"
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
                maxLength={120}
              />
            </Field>
            <Field label="Descrição" htmlFor="automation-description">
              <Input
                id="automation-description"
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                maxLength={500}
              />
            </Field>
          </FormSection>
          <FormSection title="Ação">
            <Field label="Ação" htmlFor="automation-action">
              <Select
                id="automation-action"
                value={form.actionType}
                onValueChange={(value) =>
                  changeAction(value as BoardAutomationAction)
                }
                options={BOARD_AUTOMATION_ACTIONS.map((action) => ({
                  value: action,
                  label: ACTION_LABELS[action],
                }))}
              />
              <p className="text-[11px] text-muted-foreground">
                {ACTION_HELP[form.actionType]}
              </p>
            </Field>
            <Checkbox
              label="Automação ativa"
              checked={form.enabled}
              onChange={(checked) =>
                setForm((current) => ({ ...current, enabled: checked }))
              }
            />
            {form.actionType === "card.move" && (
              <Field
                label="Coluna de origem (opcional)"
                htmlFor="automation-from-column"
              >
                <Select
                  id="automation-from-column"
                  value={form.fromColumnId}
                  onValueChange={(value) =>
                    setForm((current) => ({ ...current, fromColumnId: value }))
                  }
                  options={[
                    { value: "", label: "Qualquer coluna" },
                    ...board.columns
                      .filter((column) => column.archivedAt === undefined)
                      .map((column) => ({
                        value: column.columnId,
                        label: column.name,
                      })),
                  ]}
                />
              </Field>
            )}
          </FormSection>

          <FormSection
            title="Mapeamento do payload"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={addMapping}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Campo
              </Button>
            }
          >
            <p className="text-[11px] text-muted-foreground">
              Cada linha liga um campo do card (destino) a um valor vindo do
              payload, fixo ou do momento atual.
            </p>
            {form.mapping.map((rule, index) => (
              <div
                key={`${rule.target}-${String(index)}`}
                className="grid gap-2 rounded-md border border-border p-2 sm:grid-cols-[1fr_100px_1fr_auto]"
              >
                <Select
                  value={rule.target}
                  onValueChange={(value) =>
                    updateMapping(index, { target: value })
                  }
                  options={targetOptions(board, form.actionType).map(
                    (target) => ({ value: target, label: target }),
                  )}
                  ariaLabel="Campo de destino"
                  size="sm"
                />
                <Select
                  value={rule.source}
                  onValueChange={(value) =>
                    updateMapping(index, {
                      source: value as AutomationMappingSource,
                    })
                  }
                  options={[
                    { value: "body", label: "Payload" },
                    { value: "fixed", label: "Fixo" },
                    { value: "now", label: "Agora" },
                  ]}
                  ariaLabel="Origem do valor"
                  size="sm"
                />
                {rule.source === "body" && (
                  <Input
                    className="h-9 py-1 text-xs"
                    aria-label="Caminho no payload"
                    placeholder="ex.: message.metadata.cardId"
                    value={rule.path}
                    onChange={(event) =>
                      updateMapping(index, { path: event.target.value })
                    }
                  />
                )}
                {rule.source === "fixed" &&
                  (rule.target === "columnId" ? (
                    <Select
                      value={rule.value}
                      onValueChange={(value) => updateMapping(index, { value })}
                      options={board.columns.map((column) => ({
                        value: column.columnId,
                        label: column.name,
                      }))}
                      ariaLabel="Coluna fixa"
                      size="sm"
                    />
                  ) : (
                    <Input
                      className="h-9 py-1 text-xs"
                      aria-label="Valor fixo"
                      placeholder="valor fixo"
                      value={rule.value}
                      onChange={(event) =>
                        updateMapping(index, { value: event.target.value })
                      }
                    />
                  ))}
                {rule.source === "now" && (
                  <span className="self-center text-xs text-muted-foreground">
                    timestamp atual
                  </span>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeMapping(index)}
                  aria-label="Remover mapeamento"
                  className="text-status-danger"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                />
                {rule.source === "body" && (
                  <Checkbox
                    label="obrigatório"
                    className="text-[11px] text-muted-foreground sm:col-span-4"
                    checked={rule.required}
                    onChange={(checked) =>
                      updateMapping(index, { required: checked })
                    }
                  />
                )}
              </div>
            ))}
          </FormSection>

          <FormSection title="Segurança e idempotência">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Idempotência" htmlFor="automation-idempotency">
                <Select
                  id="automation-idempotency"
                  value={form.idempotencySource}
                  onValueChange={(value) =>
                    setForm((current) => ({
                      ...current,
                      idempotencySource: value as "header" | "body",
                    }))
                  }
                  options={[
                    { value: "header", label: "Header Idempotency-Key" },
                    { value: "body", label: "Campo do payload" },
                  ]}
                />
              </Field>
              {form.idempotencySource === "body" ? (
                <Field label="Caminho do campo" htmlFor="automation-body-path">
                  <Input
                    id="automation-body-path"
                    value={form.bodyPath}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        bodyPath: event.target.value,
                      }))
                    }
                    placeholder="idempotencyKey"
                  />
                </Field>
              ) : (
                <div />
              )}
              <Field
                label="Requisições por minuto"
                htmlFor="automation-rate-limit"
              >
                <Input
                  id="automation-rate-limit"
                  type="number"
                  min={1}
                  max={300}
                  value={form.rateLimit}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      rateLimit: event.target.value,
                    }))
                  }
                />
              </Field>
            </div>
          </FormSection>

          <FormSection title="Exemplos do webhook" className="bg-muted/20">
            <div>
              <CodeBlock
                language="text"
                showLineNumbers={false}
                className="[&_code]:min-w-0 [&_code]:whitespace-pre-wrap [&_code]:break-all [&_code]:py-2"
              >
                {`POST ${endpointUrl}`}
              </CodeBlock>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Header obrigatório: Authorization: Bearer &lt;token&gt;. Os
                exemplos abaixo usam os valores atuais do formulário.
              </p>
            </div>
            <div className="mt-3 space-y-3">
              <CodeBlock
                language="json"
                title="Payload de exemplo"
                description="Este JSON mostra o corpo que será enviado no POST do webhook. As chaves são geradas pelo mapeamento configurado acima e os valores de exemplo indicam o formato que o sistema externo deve enviar para executar a ação escolhida."
                maxHeight="lg"
                onCopy={() => copy(JSON.stringify(examplePayload, null, 2))}
              >
                {JSON.stringify(examplePayload, null, 2)}
              </CodeBlock>
              <CodeBlock
                language="bash"
                title="Exemplo de cURL"
                description="Este comando reproduz a chamada HTTP esperada pelo webhook: método POST para a URL exibida acima, token no cabeçalho Authorization e o payload JSON no corpo. Use-o para testar a integração ou como referência para implementar o envio no seu sistema."
                maxHeight="lg"
                onCopy={() => copy(curlPreview)}
              >
                {curlPreview}
              </CodeBlock>
            </div>
          </FormSection>
        </div>
        <div className="mt-4 border-t border-border pt-4 flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFormOpen(false)}
          >
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={busy}
            disabled={form.name.trim().length === 0}
            onClick={() => void save()}
          >
            {editing === null ? "Criar automação" : "Salvar"}
          </Button>
        </div>
      </Modal>

      <Modal
        open={testFor !== null}
        onOpenChange={(open) => {
          if (!open) setTestFor(null);
        }}
        title={`Testar ${testFor?.name ?? "automação"}`}
        description="Dry-run: valida o mapeamento e a ação sem alterar o quadro."
      >
        <div className="space-y-3">
          <Field label="Payload JSON" htmlFor="automation-test-payload">
            <Textarea
              id="automation-test-payload"
              className="min-h-32 font-mono text-xs"
              value={testPayload}
              onChange={(event) => setTestPayload(event.target.value)}
            />
          </Field>
          {testError !== null && (
            <p className="text-sm text-status-danger">{testError}</p>
          )}
          {testResult !== null && (
            <CodeBlock
              language="json"
              title="Resultado do dry-run"
              description="Este JSON é a resposta simulada do teste. Ele mostra o que a automação faria com o payload informado, sem alterar os cards do quadro."
              maxHeight="sm"
            >
              {testResult}
            </CodeBlock>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTestFor(null)}
            >
              Fechar
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={busy}
              onClick={() => void runTest()}
            >
              Executar teste
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={historyFor !== null}
        onOpenChange={(open) => {
          if (!open) setHistoryFor(null);
        }}
        title={`Execuções de ${historyFor?.name ?? "automação"}`}
        size="2xl"
      >
        <div className="space-y-3">
          {historyLoading ? (
            <div className="space-y-3">
              <SkeletonList itemClassName="h-14 w-full" />
            </div>
          ) : executions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma execução registrada.
            </p>
          ) : (
            <div className="space-y-2">
              {executions.map((execution) => (
                <div
                  key={execution.executionId}
                  className="rounded-md border border-border p-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        execution.status === "success"
                          ? "font-semibold text-status-success"
                          : "font-semibold text-status-danger"
                      }
                    >
                      {execution.status === "success" ? "Sucesso" : "Falha"}
                    </span>
                    <span className="text-muted-foreground">
                      HTTP {execution.httpStatus}
                    </span>
                    <span className="text-muted-foreground">
                      {execution.actionType}
                    </span>
                    <span className="text-muted-foreground">
                      {new Date(execution.createdAt).toLocaleString("pt-BR")}
                    </span>
                  </div>
                  {execution.executionId !== undefined && (
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {execution.executionId}
                    </p>
                  )}
                  {execution.errorMessage !== undefined && (
                    <p className="mt-1 text-status-danger">
                      {execution.errorCode ?? "Erro"}: {execution.errorMessage}
                    </p>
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
