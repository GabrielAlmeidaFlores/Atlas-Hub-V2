import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArchiveRestore,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { boardsApi, type TemplateFieldInput } from "@/services/boards";
import { ApiRequestError, getApiErrorMessage } from "@/services/api";
import { useToastStore } from "@/stores/toast";
import type {
  BoardColumnColor,
  BoardFieldType,
  BoardLabelColor,
  BoardLabelDisplayMode,
  BoardNotificationRule,
  BoardTemplate,
  BoardTemplateField,
  BoardView,
} from "@/types";
import { Modal } from "@/components/ui/modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useDiscardGuard } from "@/components/ui/confirm-dialog/use-discard-guard";
import { cn } from "@/lib/utils";
import { BOARD_COLUMN_COLORS, BOARD_LABEL_COLORS } from "@/types";
import {
  COLUMN_COLOR_CLASSES,
  COLUMN_COLOR_LABELS,
  LABEL_COLOR_CLASSES,
  LABEL_COLOR_LABELS,
} from "../labels";
import { boardParticipants } from "../participants";
import { BoardNotificationRecipients } from "./board-notification-recipients";
import { BoardIntegrations } from "./board-integrations";
import { BoardAutomationPanel } from "./automation-panel";

interface BoardSettingsProps {
  readonly open: boolean;
  readonly board: BoardView;
  readonly onClose: () => void;
  readonly onSaved: () => Promise<void>;
}

interface FieldDraft {
  readonly fieldId?: string;
  readonly label: string;
  readonly type: BoardFieldType;
  readonly required: boolean;
  readonly options: string;
}

interface TemplateDraft {
  readonly templateId?: string;
  readonly name: string;
  readonly fields: readonly FieldDraft[];
}

type Tab =
  | "general"
  | "labels"
  | "columns"
  | "templates"
  | "notifications"
  | "integrations"
  | "automations";

const BODY_MAX_HEIGHT_CSS = "calc(90vh - 10.5rem)";
const BODY_MAX_HEIGHT_REM = 10.5;

function fieldDraftFrom(field: BoardTemplateField): FieldDraft {
  return {
    fieldId: field.fieldId,
    label: field.label,
    type: field.type,
    required: field.required,
    options: (field.options ?? []).join(", "),
  };
}

function emptyField(): FieldDraft {
  return { label: "", type: "text", required: false, options: "" };
}

function draftFrom(template: BoardTemplate): TemplateDraft {
  return {
    templateId: template.templateId,
    name: template.name,
    fields: template.fields.map(fieldDraftFrom),
  };
}

function notificationRulesKey(rules: readonly BoardNotificationRule[]): string {
  return JSON.stringify(
    rules
      .map((rule) => ({
        id: rule.id,
        event: rule.event,
        columnId: rule.columnId ?? null,
        recipientEmails: [...rule.recipientEmails].sort(),
        enabled: rule.enabled,
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
  );
}

export function BoardSettings({
  open,
  board,
  onClose,
  onSaved,
}: BoardSettingsProps): ReactNode {
  const addToast = useToastStore((s) => s.addToast);
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>("general");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [boardName, setBoardName] = useState(board.board.name);
  const [boardDescription, setBoardDescription] = useState(
    board.board.description ?? "",
  );
  const [labelDisplayMode, setLabelDisplayMode] =
    useState<BoardLabelDisplayMode>(board.board.labelDisplayMode ?? "hover");
  const [newLabel, setNewLabel] = useState("");
  const [newLabelColor, setNewLabelColor] = useState<BoardLabelColor>("blue");
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [labelName, setLabelName] = useState("");
  const [labelColor, setLabelColor] = useState<BoardLabelColor>("blue");
  const [newColumn, setNewColumn] = useState("");
  const [newColumnColor, setNewColumnColor] =
    useState<BoardColumnColor>("slate");
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [columnName, setColumnName] = useState("");
  const [columnColor, setColumnColor] = useState<BoardColumnColor>("slate");
  const [templateDraft, setTemplateDraft] = useState<TemplateDraft | null>(
    null,
  );
  const [templateInitial, setTemplateInitial] = useState<TemplateDraft | null>(
    null,
  );
  const [labelModalOpen, setLabelModalOpen] = useState(false);
  const [columnModalOpen, setColumnModalOpen] = useState(false);
  const [notificationModalOpen, setNotificationModalOpen] = useState(false);
  const [notificationDraft, setNotificationDraft] = useState<{
    readonly event: BoardNotificationRule["event"];
    readonly columnId: string;
    readonly recipientEmails: readonly string[];
    readonly enabled: boolean;
  }>({
    event: "CARD_CREATED",
    columnId: "",
    recipientEmails: [],
    enabled: true,
  });
  const [notificationRules, setNotificationRules] = useState<
    BoardNotificationRule[]
  >([]);
  const [
    expectedNotificationRulesVersion,
    setExpectedNotificationRulesVersion,
  ] = useState(0);
  const [bodyContent, setBodyContent] = useState<HTMLDivElement | null>(null);
  const [bodyHeight, setBodyHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (bodyContent === null) return;
    const update = (): void => {
      const height = Math.ceil(bodyContent.getBoundingClientRect().height);
      const rootFontSize =
        Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ) || 16;
      const maxHeight = Math.max(
        0,
        window.innerHeight * 0.9 - BODY_MAX_HEIGHT_REM * rootFontSize,
      );
      setBodyHeight(Math.min(height, maxHeight));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bodyContent);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [bodyContent]);

  useEffect(() => {
    if (!open) {
      setError(null);
      setBoardName(board.board.name);
      setBoardDescription(board.board.description ?? "");
      setLabelDisplayMode(board.board.labelDisplayMode ?? "hover");
      setNewLabel("");
      setNewLabelColor("blue");
      setEditingLabelId(null);
      setLabelName("");
      setLabelColor("blue");
      setNewColumn("");
      setNewColumnColor("slate");
      setEditingColumnId(null);
      setColumnName("");
      setTemplateDraft(null);
      setTemplateInitial(null);
      setLabelModalOpen(false);
      setColumnModalOpen(false);
      setNotificationModalOpen(false);
      setNotificationRules([]);
      setExpectedNotificationRulesVersion(0);
      return;
    }
    setBoardName(board.board.name);
    setBoardDescription(board.board.description ?? "");
    setLabelDisplayMode(board.board.labelDisplayMode ?? "hover");
    setNotificationRules([...(board.board.notificationRules ?? [])]);
    setExpectedNotificationRulesVersion(
      board.board.notificationRulesVersion ?? 0,
    );
  }, [open, board.board.boardId]);

  function startTemplate(draft: TemplateDraft): void {
    setTemplateDraft(draft);
    setTemplateInitial(draft);
  }

  function clearTemplate(): void {
    setTemplateDraft(null);
    setTemplateInitial(null);
  }

  const templateDirty =
    templateDraft !== null &&
    JSON.stringify(templateDraft) !== JSON.stringify(templateInitial);
  const notificationsDirty =
    notificationRulesKey(notificationRules) !==
    notificationRulesKey(board.board.notificationRules ?? []);
  const generalDirty =
    boardName.trim() !== board.board.name ||
    boardDescription.trim() !== (board.board.description ?? "") ||
    labelDisplayMode !== (board.board.labelDisplayMode ?? "hover");
  const settingsDirty = generalDirty || templateDirty || notificationsDirty;
  const closeSettings = (): void => {
    setBoardName(board.board.name);
    setBoardDescription(board.board.description ?? "");
    setLabelDisplayMode(board.board.labelDisplayMode ?? "hover");
    setNewLabel("");
    setNewLabelColor("blue");
    setEditingLabelId(null);
    setLabelName("");
    setLabelColor("blue");
    setNewColumn("");
    setNewColumnColor("slate");
    setEditingColumnId(null);
    setColumnName("");
    setColumnColor("slate");
    clearTemplate();
    setLabelModalOpen(false);
    setColumnModalOpen(false);
    setNotificationModalOpen(false);
    setNotificationRules([...(board.board.notificationRules ?? [])]);
    setExpectedNotificationRulesVersion(
      board.board.notificationRulesVersion ?? 0,
    );
    setError(null);
    onClose();
  };
  const requestClose = useDiscardGuard(settingsDirty, closeSettings);
  const requestCloseTemplate = useDiscardGuard(templateDirty, clearTemplate, {
    title: "Descartar alterações do template?",
    description:
      "Você tem alterações não salvas no template. Se sair agora, elas serão perdidas.",
    confirmLabel: "Sair sem salvar",
    cancelLabel: "Continuar editando",
  });

  async function execute(
    action: () => Promise<unknown>,
    message: string,
  ): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onSaved();
      addToast({ type: "success", title: message });
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveGeneral(): Promise<void> {
    if (boardName.trim().length === 0) {
      setError("Informe o nome do quadro");
      return;
    }
    if (boardDescription.trim().length > 300) {
      setError("A descrição deve ter no máximo 300 caracteres");
      return;
    }
    await execute(async () => {
      await boardsApi.update(board.board.boardId, {
        name: boardName.trim(),
        description:
          boardDescription.trim().length > 0 ? boardDescription.trim() : null,
        labelDisplayMode,
      });
    }, "Quadro atualizado");
  }

  function openLabelModal(editing?: {
    readonly labelId: string;
    readonly name: string;
    readonly color: BoardLabelColor;
  }): void {
    setError(null);
    if (editing === undefined) {
      setEditingLabelId(null);
      setLabelName("");
      setLabelColor("blue");
      setNewLabel("");
      setNewLabelColor("blue");
    } else {
      setEditingLabelId(editing.labelId);
      setLabelName(editing.name);
      setLabelColor(editing.color);
    }
    setLabelModalOpen(true);
  }

  function closeLabelModal(): void {
    setLabelModalOpen(false);
    setEditingLabelId(null);
    setLabelName("");
    setLabelColor("blue");
    setNewLabel("");
    setNewLabelColor("blue");
    setError(null);
  }

  function labelDraftName(): string {
    return editingLabelId === null ? newLabel : labelName;
  }

  function labelDraftColor(): BoardLabelColor {
    return editingLabelId === null ? newLabelColor : labelColor;
  }

  function setLabelDraftName(value: string): void {
    if (editingLabelId === null) setNewLabel(value);
    else setLabelName(value);
  }

  function setLabelDraftColor(color: BoardLabelColor): void {
    if (editingLabelId === null) setNewLabelColor(color);
    else setLabelColor(color);
  }

  async function submitLabel(): Promise<void> {
    const name = labelDraftName().trim();
    const color = labelDraftColor();
    if (name.length === 0) return;
    await execute(
      async () => {
        if (editingLabelId === null) {
          await boardsApi.createLabel(board.board.boardId, { name, color });
        } else {
          await boardsApi.updateLabel(board.board.boardId, editingLabelId, {
            name,
            color,
          });
        }
        closeLabelModal();
      },
      editingLabelId === null ? "Label criada" : "Label atualizada",
    );
  }

  async function deleteLabel(labelId: string): Promise<void> {
    const confirmed = await confirm({
      title: "Excluir label",
      description:
        "A label será removida dos cards que a utilizam. Deseja continuar?",
      confirmLabel: "Excluir label",
    });
    if (!confirmed) return;
    await execute(
      () => boardsApi.deleteLabel(board.board.boardId, labelId),
      "Label excluída",
    );
  }

  function openColumnModal(editing?: {
    readonly columnId: string;
    readonly name: string;
    readonly color: BoardColumnColor;
  }): void {
    setError(null);
    if (editing === undefined) {
      setEditingColumnId(null);
      setColumnName("");
      setColumnColor("slate");
      setNewColumn("");
      setNewColumnColor("slate");
    } else {
      setEditingColumnId(editing.columnId);
      setColumnName(editing.name);
      setColumnColor(editing.color);
    }
    setColumnModalOpen(true);
  }

  function closeColumnModal(): void {
    setColumnModalOpen(false);
    setEditingColumnId(null);
    setColumnName("");
    setColumnColor("slate");
    setNewColumn("");
    setNewColumnColor("slate");
    setError(null);
  }

  function columnDraftName(): string {
    return editingColumnId === null ? newColumn : columnName;
  }

  function columnDraftColor(): BoardColumnColor {
    return editingColumnId === null ? newColumnColor : columnColor;
  }

  function setColumnDraftName(value: string): void {
    if (editingColumnId === null) setNewColumn(value);
    else setColumnName(value);
  }

  function setColumnDraftColor(color: BoardColumnColor): void {
    if (editingColumnId === null) setNewColumnColor(color);
    else setColumnColor(color);
  }

  async function submitColumn(): Promise<void> {
    const name = columnDraftName().trim();
    const color = columnDraftColor();
    if (name.length === 0) return;
    await execute(
      async () => {
        if (editingColumnId === null) {
          await boardsApi.createColumn(board.board.boardId, { name, color });
        } else {
          await boardsApi.updateColumn(board.board.boardId, editingColumnId, {
            name,
            color,
          });
        }
        closeColumnModal();
      },
      editingColumnId === null ? "Coluna criada" : "Coluna atualizada",
    );
  }

  async function moveColumn(
    columnId: string,
    direction: -1 | 1,
  ): Promise<void> {
    const current = board.columns.findIndex(
      (column) => column.columnId === columnId,
    );
    const next = current + direction;
    if (current < 0 || next < 0 || next >= board.columns.length) return;
    await execute(
      () =>
        boardsApi.updateColumn(board.board.boardId, columnId, {
          position: next,
        }),
      "Colunas reordenadas",
    );
  }

  async function deleteColumn(columnId: string): Promise<void> {
    const confirmed = await confirm({
      title: "Excluir coluna",
      description: "Excluir esta coluna? Ela precisa estar vazia.",
      confirmLabel: "Excluir coluna",
    });
    if (!confirmed) return;
    await execute(
      () => boardsApi.deleteColumn(board.board.boardId, columnId),
      "Coluna excluída",
    );
  }

  async function restoreColumn(columnId: string): Promise<void> {
    await execute(
      () => boardsApi.unarchiveColumn(board.board.boardId, columnId),
      "Coluna restaurada",
    );
  }

  function updateDraftField(index: number, patch: Partial<FieldDraft>): void {
    setTemplateDraft((prev) => {
      if (prev === null) return prev;
      const fields = prev.fields.map((field, current) =>
        current === index ? { ...field, ...patch } : field,
      );
      return { ...prev, fields };
    });
  }

  async function saveTemplate(): Promise<void> {
    if (templateDraft === null) return;
    if (templateDraft.name.trim().length === 0) {
      setError("Informe o nome do template");
      return;
    }
    if (
      templateDraft.fields.length === 0 ||
      templateDraft.fields.some((field) => field.label.trim().length === 0)
    ) {
      setError("Informe o nome de todos os campos");
      return;
    }
    const fields: TemplateFieldInput[] = templateDraft.fields.map(
      (field, position) => ({
        ...(field.fieldId !== undefined ? { fieldId: field.fieldId } : {}),
        label: field.label.trim(),
        type: field.type,
        required: field.required,
        position,
        ...(field.type === "select"
          ? {
              options: field.options
                .split(",")
                .map((option) => option.trim())
                .filter((option) => option.length > 0),
            }
          : {}),
      }),
    );
    if (
      fields.some(
        (field) =>
          field.type === "select" && (field.options ?? []).length === 0,
      )
    ) {
      setError("Campos de seleção precisam de opções");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (templateDraft.templateId !== undefined) {
        await boardsApi.updateTemplate(
          board.board.boardId,
          templateDraft.templateId,
          { name: templateDraft.name.trim(), fields },
        );
      } else {
        await boardsApi.createTemplate(board.board.boardId, {
          name: templateDraft.name.trim(),
          fields,
        });
      }
      clearTemplate();
      await onSaved();
      addToast({ type: "success", title: "Template salvo" });
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function deleteTemplate(templateId: string): Promise<void> {
    const confirmed = await confirm({
      title: "Excluir template",
      description:
        "Excluir este template? Ele não pode estar em uso por nenhum card.",
      confirmLabel: "Excluir template",
    });
    if (!confirmed) return;
    await execute(
      () => boardsApi.deleteTemplate(board.board.boardId, templateId),
      "Template excluído",
    );
  }

  const participants = boardParticipants(board);

  function openNotificationModal(): void {
    setError(null);
    setNotificationDraft({
      event: "CARD_CREATED",
      columnId: board.columns[0]?.columnId ?? "",
      recipientEmails: [],
      enabled: true,
    });
    setNotificationModalOpen(true);
  }

  function closeNotificationModal(): void {
    setNotificationModalOpen(false);
    setError(null);
  }

  function toggleDraftRecipient(email: string, checked: boolean): void {
    setNotificationDraft((current) => {
      if (checked && current.recipientEmails.length >= 20) {
        setError("Limite de 20 destinatários por regra");
        return current;
      }
      return {
        ...current,
        recipientEmails: checked
          ? [...current.recipientEmails, email]
          : current.recipientEmails.filter((item) => item !== email),
      };
    });
  }

  function submitNotificationRule(): void {
    if (notificationRules.length >= 30) return;
    if (notificationDraft.recipientEmails.length === 0) {
      setError("Selecione ao menos um destinatário");
      return;
    }
    if (
      notificationDraft.event === "CARD_MOVED_TO_COLUMN" &&
      notificationDraft.columnId.length === 0
    ) {
      setError("Selecione uma coluna");
      return;
    }
    setNotificationRules((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        event: notificationDraft.event,
        ...(notificationDraft.event === "CARD_MOVED_TO_COLUMN"
          ? { columnId: notificationDraft.columnId }
          : {}),
        recipientEmails: [...notificationDraft.recipientEmails],
        enabled: notificationDraft.enabled,
      },
    ]);
    setNotificationModalOpen(false);
    setError(null);
  }

  function updateNotificationRule(
    id: string,
    patch: Partial<BoardNotificationRule>,
  ): void {
    setNotificationRules((prev) =>
      prev.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)),
    );
  }

  function removeNotificationRule(id: string): void {
    setNotificationRules((prev) => prev.filter((rule) => rule.id !== id));
  }

  function toggleNotificationRecipient(
    rule: BoardNotificationRule,
    email: string,
    checked: boolean,
  ): void {
    if (checked && rule.recipientEmails.length >= 20) {
      setError("Limite de 20 destinatários por regra");
      return;
    }
    updateNotificationRule(rule.id, {
      recipientEmails: checked
        ? [...rule.recipientEmails, email]
        : rule.recipientEmails.filter((item) => item !== email),
    });
  }

  async function saveNotifications(): Promise<void> {
    if (notificationRules.length > 30) {
      setError("Limite de 30 regras por quadro");
      return;
    }
    const eventRules = new Set<string>();
    const movedColumns = new Set<string>();
    for (const rule of notificationRules) {
      if (rule.recipientEmails.length === 0) {
        setError("Toda regra precisa de ao menos um destinatário");
        return;
      }
      if (rule.recipientEmails.length > 20) {
        setError("Limite de 20 destinatários por regra");
        return;
      }
      if (rule.event === "CARD_MOVED_TO_COLUMN") {
        if (rule.columnId === undefined || rule.columnId.length === 0) {
          setError("Toda regra de movimentação precisa de uma coluna");
          return;
        }
        if (movedColumns.has(rule.columnId)) {
          setError("Existe mais de uma regra para a mesma coluna");
          return;
        }
        movedColumns.add(rule.columnId);
      } else {
        if (eventRules.has(rule.event)) {
          setError("Existe mais de uma regra para o mesmo evento");
          return;
        }
        eventRules.add(rule.event);
      }
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await boardsApi.update(board.board.boardId, {
        notificationRules,
        expectedNotificationRulesVersion,
      });
      setNotificationRules([...(saved.notificationRules ?? [])]);
      setExpectedNotificationRulesVersion(
        saved.notificationRulesVersion ?? expectedNotificationRulesVersion + 1,
      );
      await onSaved();
      addToast({ type: "success", title: "Notificações atualizadas" });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "CONFLICT") {
        setError(
          "As regras de notificação foram alteradas por outro administrador. O quadro foi recarregado. Revise as regras antes de salvar novamente.",
        );
        try {
          const fresh = await boardsApi.get(board.board.boardId);
          setNotificationRules([...(fresh.board.notificationRules ?? [])]);
          setExpectedNotificationRulesVersion(
            fresh.board.notificationRulesVersion ?? 0,
          );
          await onSaved();
        } catch (reloadErr) {
          setError(getApiErrorMessage(reloadErr));
        }
      } else {
        setError(getApiErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) void requestClose();
      }}
      title="Configurar quadro"
      size="3xl"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-5 flex shrink-0 gap-1 overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(
            [
              ["general", "Geral"],
              ["labels", "Labels"],
              ["columns", "Colunas"],
              ["templates", "Templates"],
              ["notifications", "Notificações"],
              ["integrations", "Integrações"],
              ["automations", "Automação"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={cn(
                "shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                tab === value
                  ? "border-navy text-navy"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {error !== null && (
          <p className="mb-4 shrink-0 text-sm text-status-danger">{error}</p>
        )}

        <div
          className="min-h-0 overflow-hidden transition-[height] duration-300 ease-out"
          style={{
            height: bodyHeight === undefined ? undefined : `${bodyHeight}px`,
            maxHeight: BODY_MAX_HEIGHT_CSS,
          }}
        >
          <div className="h-full overflow-y-auto pr-1">
            <div ref={setBodyContent} className="flow-root">
              {tab === "general" && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="form-group gap-1.5">
                      <label className="form-label" htmlFor="board-name-config">
                        Nome do quadro
                      </label>
                      <input
                        id="board-name-config"
                        className="input-base h-9"
                        value={boardName}
                        onChange={(event) => setBoardName(event.target.value)}
                        maxLength={80}
                        autoFocus
                      />
                    </div>
                    <div className="form-group gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <label
                          className="form-label"
                          htmlFor="board-description-config"
                        >
                          Descrição
                        </label>
                        <span className="text-[10px] tabular-nums text-muted-foreground">
                          {boardDescription.length}/300
                        </span>
                      </div>
                      <textarea
                        id="board-description-config"
                        className="input-base !h-[74px] !min-h-[74px] resize-y py-2 text-sm"
                        value={boardDescription}
                        onChange={(event) =>
                          setBoardDescription(event.target.value)
                        }
                        maxLength={300}
                        rows={3}
                        placeholder="Objetivo e contexto deste quadro"
                      />
                    </div>
                  </div>

                  <div className="border-t border-border pt-3">
                    <p className="text-xs font-semibold text-foreground">
                      Exibição das labels
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Como os nomes das labels aparecem nos cards.
                    </p>
                    <div
                      className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2"
                      role="radiogroup"
                      aria-label="Exibição das labels"
                    >
                      {(
                        [
                          [
                            "hover",
                            "Expandir ao passar o mouse",
                            "O card fica compacto e mostra os nomes no hover.",
                          ],
                          [
                            "expanded",
                            "Sempre expandidas",
                            "Os nomes das labels ficam visíveis o tempo todo.",
                          ],
                        ] as const
                      ).map(([value, title, description]) => (
                        <label
                          key={value}
                          className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground"
                        >
                          <input
                            type="radio"
                            name="label-display-mode"
                            className="sr-only"
                            checked={labelDisplayMode === value}
                            onChange={() => setLabelDisplayMode(value)}
                          />
                          <span
                            className={cn(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                              labelDisplayMode === value
                                ? "border-navy bg-navy"
                                : "border-border bg-card",
                            )}
                          >
                            {labelDisplayMode === value && (
                              <span className="h-1.5 w-1.5 rounded-full bg-white" />
                            )}
                          </span>
                          <span>{title}</span>
                          <span className="sr-only">{description}</span>
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {labelDisplayMode === "hover"
                        ? "O card fica compacto e mostra os nomes no hover."
                        : "Os nomes das labels ficam visíveis o tempo todo."}
                    </p>
                  </div>

                  <div className="flex justify-end border-t border-border pt-3">
                    <Button
                      variant="primary"
                      size="sm"
                      isLoading={busy}
                      onClick={() => void saveGeneral()}
                      disabled={!generalDirty}
                    >
                      Salvar configurações
                    </Button>
                  </div>
                </div>
              )}

              {tab === "labels" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Labels
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Organize e destaque os cards com labels coloridas.
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openLabelModal()}
                      disabled={busy}
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                    >
                      Nova label
                    </Button>
                  </div>

                  <div className="divide-y divide-border rounded-[8px] border border-border">
                    {board.labels.map((label) => {
                      const usage = board.cards.filter((card) =>
                        card.labelIds.includes(label.labelId),
                      ).length;
                      return (
                        <div
                          key={label.labelId}
                          className="flex items-center gap-2 p-3"
                        >
                          <span
                            className={cn(
                              "h-3 w-3 shrink-0 rounded-full border",
                              LABEL_COLOR_CLASSES[label.color],
                            )}
                          />
                          <span className="flex-1 font-medium text-foreground">
                            {label.name}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {usage} card{usage === 1 ? "" : "s"}
                          </span>
                          <IconButton
                            label={`Editar label ${label.name}`}
                            variant="outline"
                            onClick={() =>
                              openLabelModal({
                                labelId: label.labelId,
                                name: label.name,
                                color: label.color,
                              })
                            }
                            disabled={busy}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </IconButton>
                          <IconButton
                            label={`Excluir label ${label.name}`}
                            variant="outline"
                            className="text-status-danger"
                            onClick={() => void deleteLabel(label.labelId)}
                            disabled={busy}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>
                      );
                    })}
                    {board.labels.length === 0 && (
                      <p className="p-4 text-sm text-muted-foreground">
                        Nenhuma label criada.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {tab === "columns" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Colunas
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Defina as etapas do fluxo e a ordem em que aparecem no
                        quadro.
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openColumnModal()}
                      disabled={busy}
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                    >
                      Nova coluna
                    </Button>
                  </div>

                  <div className="divide-y divide-border rounded-[8px] border border-border">
                    {board.columns.map((column, index) => (
                      <div
                        key={column.columnId}
                        className="flex items-center gap-2 p-3"
                      >
                        <span
                          className={cn(
                            "h-3 w-3 shrink-0 rounded-full border",
                            COLUMN_COLOR_CLASSES[column.color ?? "slate"],
                          )}
                        />
                        <span className="flex-1 font-medium text-foreground">
                          {column.name}
                        </span>
                        <IconButton
                          label={`Editar coluna ${column.name}`}
                          variant="outline"
                          onClick={() =>
                            openColumnModal({
                              columnId: column.columnId,
                              name: column.name,
                              color: column.color ?? "slate",
                            })
                          }
                          disabled={busy}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton
                          label={`Mover coluna ${column.name} para cima`}
                          variant="outline"
                          onClick={() => void moveColumn(column.columnId, -1)}
                          disabled={busy || index === 0}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton
                          label={`Mover coluna ${column.name} para baixo`}
                          variant="outline"
                          onClick={() => void moveColumn(column.columnId, 1)}
                          disabled={busy || index === board.columns.length - 1}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton
                          label={`Excluir coluna ${column.name}`}
                          variant="outline"
                          className="text-status-danger"
                          onClick={() => void deleteColumn(column.columnId)}
                          disabled={busy}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    ))}
                  </div>
                  {(board.archivedColumns ?? []).length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-foreground">
                        Colunas arquivadas
                      </p>
                      <div className="divide-y divide-border rounded-[8px] border border-border">
                        {(board.archivedColumns ?? []).map((column) => (
                          <div
                            key={column.columnId}
                            className="flex items-center gap-2 p-3"
                          >
                            <span
                              className={cn(
                                "h-3 w-3 shrink-0 rounded-full border",
                                COLUMN_COLOR_CLASSES[column.color ?? "slate"],
                              )}
                            />
                            <span className="flex-1 font-medium text-foreground">
                              {column.name}
                            </span>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void restoreColumn(column.columnId)
                              }
                              disabled={busy}
                              leftIcon={
                                <ArchiveRestore className="h-3.5 w-3.5" />
                              }
                            >
                              Restaurar
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === "templates" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Templates de card
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Configure os campos personalizados usados nos cards.
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        startTemplate({ name: "", fields: [emptyField()] })
                      }
                      disabled={busy}
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                    >
                      Novo template
                    </Button>
                  </div>
                  <div className="divide-y divide-border rounded-[8px] border border-border">
                    {board.templates.map((template) => (
                      <div
                        key={template.templateId}
                        className="flex items-center gap-2 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground">
                            {template.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {template.fields.length} campo(s)
                          </p>
                        </div>
                        <IconButton
                          label={`Editar template ${template.name}`}
                          variant="outline"
                          onClick={() => startTemplate(draftFrom(template))}
                          disabled={busy}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton
                          label={`Excluir template ${template.name}`}
                          variant="outline"
                          className="text-status-danger"
                          onClick={() =>
                            void deleteTemplate(template.templateId)
                          }
                          disabled={busy}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    ))}
                    {board.templates.length === 0 && (
                      <p className="p-4 text-sm text-muted-foreground">
                        Nenhum template criado.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {tab === "notifications" && (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Notificações por e-mail
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Envie um e-mail quando um card for criado, movido,
                        alterado, arquivado ou removido. Os destinatários são
                        participantes do quadro.
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      className="shrink-0"
                      onClick={openNotificationModal}
                      disabled={busy || notificationRules.length >= 30}
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                    >
                      Nova notificação
                    </Button>
                  </div>

                  {notificationRules.length === 0 && (
                    <div className="rounded-[8px] border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                      Nenhuma notificação configurada.
                    </div>
                  )}

                  {notificationRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-[8px] border border-border p-3"
                    >
                      <div className="flex flex-wrap items-start gap-2">
                        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label
                              className="mb-1 block text-[11px] font-medium text-muted-foreground"
                              htmlFor={`event-${rule.id}`}
                            >
                              Evento
                            </label>
                            <Select
                              id={`event-${rule.id}`}
                              value={rule.event}
                              onValueChange={(value) => {
                                const event =
                                  value as BoardNotificationRule["event"];
                                updateNotificationRule(
                                  rule.id,
                                  event === "CARD_MOVED_TO_COLUMN"
                                    ? {
                                        event,
                                        columnId:
                                          rule.columnId ??
                                          board.columns[0]?.columnId ??
                                          "",
                                      }
                                    : { event, columnId: undefined },
                                );
                              }}
                              options={[
                                { value: "CARD_CREATED", label: "Card criado" },
                                {
                                  value: "CARD_MOVED_TO_COLUMN",
                                  label: "Card movido para uma coluna",
                                },
                                {
                                  value: "CARD_UPDATED",
                                  label: "Card alterado",
                                },
                                {
                                  value: "CARD_ARCHIVED",
                                  label: "Card arquivado",
                                },
                                {
                                  value: "CARD_REMOVED",
                                  label: "Card removido",
                                },
                              ]}
                            />
                          </div>
                          {rule.event === "CARD_MOVED_TO_COLUMN" && (
                            <div>
                              <label
                                className="mb-1 block text-[11px] font-medium text-muted-foreground"
                                htmlFor={`column-${rule.id}`}
                              >
                                Coluna
                              </label>
                              <Select
                                id={`column-${rule.id}`}
                                value={rule.columnId ?? ""}
                                onValueChange={(value) =>
                                  updateNotificationRule(rule.id, {
                                    columnId: value,
                                  })
                                }
                                options={[
                                  ...board.columns.map((column) => ({
                                    value: column.columnId,
                                    label: column.name,
                                  })),
                                  ...(board.archivedColumns ?? []).map(
                                    (column) => ({
                                      value: column.columnId,
                                      label: `${column.name} (arquivada)`,
                                      disabled: true,
                                    }),
                                  ),
                                ]}
                                placeholder="Selecione uma coluna"
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 pt-5 sm:pt-6">
                          <Checkbox
                            checked={rule.enabled}
                            onChange={(checked) =>
                              updateNotificationRule(rule.id, {
                                enabled: checked,
                              })
                            }
                            label="Ativa"
                            className="items-center whitespace-nowrap text-xs text-muted-foreground"
                          />
                          <button
                            type="button"
                            className="btn btn-outline btn-sm text-status-danger"
                            onClick={() => removeNotificationRule(rule.id)}
                            disabled={busy}
                            aria-label="Excluir notificação"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 border-t border-border pt-3">
                        <p className="mb-1 text-[11px] font-medium text-muted-foreground">
                          Destinatários
                        </p>
                        <BoardNotificationRecipients
                          participants={participants}
                          selectedEmails={rule.recipientEmails}
                          onChange={(email, checked) =>
                            toggleNotificationRecipient(rule, email, checked)
                          }
                          disabled={busy}
                        />
                      </div>
                    </div>
                  ))}

                  <div className="flex justify-end border-t border-border pt-3">
                    <Button
                      variant="primary"
                      size="sm"
                      isLoading={busy}
                      onClick={() => void saveNotifications()}
                      disabled={!notificationsDirty}
                    >
                      Salvar notificações
                    </Button>
                  </div>
                </div>
              )}

              {tab === "integrations" && <BoardIntegrations board={board} />}
              {tab === "automations" && <BoardAutomationPanel board={board} />}
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={labelModalOpen}
        onOpenChange={(next) => {
          if (!next) closeLabelModal();
        }}
        title={editingLabelId === null ? "Nova label" : "Editar label"}
        size="md"
      >
        <div className="space-y-4">
          {error !== null && <Alert tone="danger">{error}</Alert>}
          <Field label="Nome" htmlFor="label-name" required>
            <Input
              id="label-name"
              value={labelDraftName()}
              onChange={(event) => setLabelDraftName(event.target.value)}
              maxLength={40}
              placeholder="Nome da label"
              autoFocus
            />
          </Field>
          <div>
            <p className="form-label">Cor</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {BOARD_LABEL_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Cor ${LABEL_COLOR_LABELS[color]}`}
                  title={LABEL_COLOR_LABELS[color]}
                  onClick={() => setLabelDraftColor(color)}
                  className={cn(
                    "h-6 w-6 rounded-full border transition-transform",
                    LABEL_COLOR_CLASSES[color],
                    labelDraftColor() === color
                      ? "ring-2 ring-navy ring-offset-2"
                      : "hover:scale-110",
                  )}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button
              variant="outline"
              size="md"
              onClick={closeLabelModal}
              disabled={busy}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="md"
              isLoading={busy}
              disabled={labelDraftName().trim().length === 0}
              onClick={() => void submitLabel()}
            >
              {editingLabelId === null ? "Criar label" : "Salvar label"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={columnModalOpen}
        onOpenChange={(next) => {
          if (!next) closeColumnModal();
        }}
        title={editingColumnId === null ? "Nova coluna" : "Editar coluna"}
        size="md"
      >
        <div className="space-y-4">
          {error !== null && <Alert tone="danger">{error}</Alert>}
          <Field label="Nome" htmlFor="column-name" required>
            <Input
              id="column-name"
              value={columnDraftName()}
              onChange={(event) => setColumnDraftName(event.target.value)}
              maxLength={80}
              placeholder="Nova coluna"
              autoFocus
            />
          </Field>
          <div>
            <p className="form-label">Cor</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {BOARD_COLUMN_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Cor ${COLUMN_COLOR_LABELS[color]}`}
                  title={COLUMN_COLOR_LABELS[color]}
                  onClick={() => setColumnDraftColor(color)}
                  className={cn(
                    "h-6 w-6 rounded-[4px] border transition-transform",
                    COLUMN_COLOR_CLASSES[color],
                    columnDraftColor() === color
                      ? "ring-2 ring-navy ring-offset-2"
                      : "hover:scale-110",
                  )}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button
              variant="outline"
              size="md"
              onClick={closeColumnModal}
              disabled={busy}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="md"
              isLoading={busy}
              disabled={columnDraftName().trim().length === 0}
              onClick={() => void submitColumn()}
            >
              {editingColumnId === null ? "Criar coluna" : "Salvar coluna"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={templateDraft !== null}
        onOpenChange={(next) => {
          if (!next && !busy) void requestCloseTemplate();
        }}
        title={
          templateDraft?.templateId === undefined
            ? "Novo template"
            : "Editar template"
        }
        size="2xl"
      >
        {templateDraft !== null && (
          <div className="space-y-4">
            {error !== null && <Alert tone="danger">{error}</Alert>}
            <Field label="Nome do template" htmlFor="template-name" required>
              <Input
                id="template-name"
                value={templateDraft.name}
                onChange={(event) =>
                  setTemplateDraft({
                    ...templateDraft,
                    name: event.target.value,
                  })
                }
                maxLength={80}
                autoFocus
              />
            </Field>
            <div className="space-y-3">
              {templateDraft.fields.map((field, index) => (
                <div
                  key={field.fieldId ?? `field-${String(index)}`}
                  className="rounded-[8px] border border-border p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-[1fr_150px_auto_auto]">
                    <Input
                      placeholder="Nome do campo"
                      value={field.label}
                      onChange={(event) =>
                        updateDraftField(index, { label: event.target.value })
                      }
                      maxLength={80}
                    />
                    <Select
                      value={field.type}
                      onValueChange={(value) =>
                        updateDraftField(index, {
                          type: value as BoardFieldType,
                        })
                      }
                      options={(
                        [
                          "text",
                          "longText",
                          "number",
                          "date",
                          "checkbox",
                          "select",
                          "phone",
                          "email",
                          "url",
                          "file",
                          "files",
                        ] as const
                      ).map((type) => ({
                        value: type,
                        label:
                          type === "file"
                            ? "Arquivo"
                            : type === "files"
                              ? "Arquivos"
                              : type,
                      }))}
                    />
                    <Checkbox
                      checked={field.required}
                      onChange={(checked) =>
                        updateDraftField(index, { required: checked })
                      }
                      label="Obrigatório"
                      className="items-center whitespace-nowrap text-xs text-muted-foreground"
                    />
                    <IconButton
                      label="Remover campo"
                      variant="outline"
                      className="text-status-danger"
                      onClick={() =>
                        setTemplateDraft({
                          ...templateDraft,
                          fields: templateDraft.fields.filter(
                            (_, current) => current !== index,
                          ),
                        })
                      }
                      disabled={templateDraft.fields.length === 1}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                  {field.type === "select" && (
                    <Input
                      className="mt-2"
                      placeholder="Opções separadas por vírgula"
                      value={field.options}
                      onChange={(event) =>
                        updateDraftField(index, { options: event.target.value })
                      }
                    />
                  )}
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setTemplateDraft({
                  ...templateDraft,
                  fields: [...templateDraft.fields, emptyField()],
                })
              }
              disabled={busy}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
            >
              Adicionar campo
            </Button>
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button
                variant="outline"
                size="md"
                onClick={() => void requestCloseTemplate()}
                disabled={busy}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="md"
                isLoading={busy}
                onClick={() => void saveTemplate()}
              >
                Salvar template
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={notificationModalOpen}
        onOpenChange={(next) => {
          if (!next) closeNotificationModal();
        }}
        title="Nova notificação"
        description="Escolha o evento, a coluna quando aplicável e os destinatários."
        size="lg"
      >
        <div className="space-y-4">
          {error !== null && <Alert tone="danger">{error}</Alert>}
          <Field label="Evento" htmlFor="new-notification-event" required>
            <Select
              id="new-notification-event"
              value={notificationDraft.event}
              onValueChange={(value) => {
                const event = value as BoardNotificationRule["event"];
                setNotificationDraft((current) => ({
                  ...current,
                  event,
                  columnId:
                    event === "CARD_MOVED_TO_COLUMN"
                      ? current.columnId || board.columns[0]?.columnId || ""
                      : "",
                }));
              }}
              options={[
                { value: "CARD_CREATED", label: "Card criado" },
                {
                  value: "CARD_MOVED_TO_COLUMN",
                  label: "Card movido para uma coluna",
                },
                { value: "CARD_UPDATED", label: "Card alterado" },
                { value: "CARD_ARCHIVED", label: "Card arquivado" },
                { value: "CARD_REMOVED", label: "Card removido" },
              ]}
            />
          </Field>
          {notificationDraft.event === "CARD_MOVED_TO_COLUMN" && (
            <Field label="Coluna" htmlFor="new-notification-column" required>
              <Select
                id="new-notification-column"
                value={notificationDraft.columnId}
                onValueChange={(value) =>
                  setNotificationDraft((current) => ({
                    ...current,
                    columnId: value,
                  }))
                }
                options={[
                  ...board.columns.map((column) => ({
                    value: column.columnId,
                    label: column.name,
                  })),
                  ...(board.archivedColumns ?? []).map((column) => ({
                    value: column.columnId,
                    label: `${column.name} (arquivada)`,
                    disabled: true,
                  })),
                ]}
                placeholder="Selecione uma coluna"
              />
            </Field>
          )}
          <Field
            label="Destinatários"
            hint="Somente participantes do quadro podem receber notificações."
            required
          >
            <BoardNotificationRecipients
              participants={participants}
              selectedEmails={notificationDraft.recipientEmails}
              onChange={toggleDraftRecipient}
              disabled={busy}
            />
          </Field>
          <Checkbox
            checked={notificationDraft.enabled}
            onChange={(checked) =>
              setNotificationDraft((current) => ({
                ...current,
                enabled: checked,
              }))
            }
            label="Notificação ativa"
            className="items-center text-sm text-foreground"
          />
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button
              variant="outline"
              size="md"
              onClick={closeNotificationModal}
              disabled={busy}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={submitNotificationRule}
              disabled={notificationDraft.recipientEmails.length === 0}
            >
              Adicionar notificação
            </Button>
          </div>
        </div>
      </Modal>
    </Modal>
  );
}
