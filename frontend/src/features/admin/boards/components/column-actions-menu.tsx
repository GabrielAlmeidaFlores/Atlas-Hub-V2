import { useState, type ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Archive,
  ArrowRightLeft,
  ArrowUpDown,
  Check,
  ChevronRight,
  MoreHorizontal,
  Palette,
  Pencil,
} from "lucide-react";
import { boardsApi } from "@/services/boards";
import { getApiErrorMessage } from "@/services/api";
import { useToastStore } from "@/stores/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { BoardCard, BoardColumn, BoardColumnColor, BoardView } from "@/types";
import { BOARD_COLUMN_COLORS } from "@/types";
import { COLUMN_COLOR_CLASSES, COLUMN_COLOR_LABELS } from "../labels";

type SortKey = "name-asc" | "name-desc" | "created-asc" | "created-desc" | "position-asc" | "position-desc";

const SORT_OPTIONS: readonly { readonly key: SortKey; readonly label: string }[] = [
  { key: "name-asc", label: "Nome (A–Z)" },
  { key: "name-desc", label: "Nome (Z–A)" },
  { key: "created-asc", label: "Criação (mais antigos)" },
  { key: "created-desc", label: "Criação (mais recentes)" },
  { key: "position-asc", label: "Ordem atual" },
  { key: "position-desc", label: "Ordem inversa" },
];

const ITEM_CLASS = "flex cursor-pointer select-none items-center gap-2 rounded-[4px] px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-40";

function compareCards(cards: readonly BoardCard[], key: SortKey): BoardCard[] {
  const direction = key.endsWith("-desc") ? -1 : 1;
  const compare = (a: BoardCard, b: BoardCard): number => {
    if (key.startsWith("name")) return a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" }) * direction;
    if (key.startsWith("created")) return a.createdAt.localeCompare(b.createdAt) * direction;
    return (a.position - b.position) * direction;
  };
  return [
    ...cards.filter((card) => card.pinned === true).sort(compare),
    ...cards.filter((card) => card.pinned !== true).sort(compare),
  ];
}

interface ColumnActionsMenuProps {
  readonly board: BoardView;
  readonly column: BoardColumn;
  readonly onSaved: () => Promise<void>;
}

export function ColumnActionsMenu({ board, column, onSaved }: ColumnActionsMenuProps): ReactNode {
  const addToast = useToastStore((state) => state.addToast);
  const confirm = useConfirm();
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(column.name);
  const [colorOpen, setColorOpen] = useState(false);
  const [color, setColor] = useState<BoardColumnColor>(column.color ?? "slate");
  const [moveOpen, setMoveOpen] = useState(false);
  const [selectedCardIds, setSelectedCardIds] = useState<readonly string[]>([]);
  const [targetColumnId, setTargetColumnId] = useState("");
  const [busy, setBusy] = useState(false);

  const canWrite = board.accessRole === "owner" || board.accessRole === "admin" || board.accessRole === "write";
  const canManage = board.accessRole === "owner" || board.accessRole === "admin";
  const cards = board.cards.filter((card) => card.columnId === column.columnId);
  const otherColumns = board.columns.filter((item) => item.columnId !== column.columnId);

  if (!canWrite) return null;

  async function applySort(key: SortKey): Promise<void> {
    const ordered = compareCards(cards, key);
    if (ordered.length < 2) return;
    setBusy(true);
    try {
      await boardsApi.reorderCards(board.board.boardId, column.columnId, ordered.map((card) => card.cardId));
      addToast({ type: "success", title: "Cards ordenados" });
      await onSaved();
    } catch (err) {
      addToast({ type: "error", title: "Não foi possível ordenar os cards", description: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  function openMove(): void {
    setSelectedCardIds([]);
    setTargetColumnId(otherColumns[0]?.columnId ?? "");
    setMoveOpen(true);
  }

  function toggleCard(cardId: string): void {
    setSelectedCardIds((current) => current.includes(cardId) ? current.filter((item) => item !== cardId) : [...current, cardId]);
  }

  function toggleAllCards(): void {
    if (cards.length > 100) {
      addToast({ type: "error", title: "Selecione no máximo 100 cards por vez" });
      return;
    }
    setSelectedCardIds((current) => current.length === cards.length ? [] : cards.map((card) => card.cardId));
  }

  async function saveName(): Promise<void> {
    const name = editName.trim();
    if (name.length === 0) {
      addToast({ type: "error", title: "Informe o nome da coluna" });
      return;
    }
    setBusy(true);
    try {
      await boardsApi.updateColumn(board.board.boardId, column.columnId, { name });
      addToast({ type: "success", title: "Coluna atualizada" });
      setEditOpen(false);
      await onSaved();
    } catch (err) {
      addToast({ type: "error", title: "Não foi possível editar a coluna", description: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function saveColor(): Promise<void> {
    setBusy(true);
    try {
      await boardsApi.updateColumn(board.board.boardId, column.columnId, { color });
      addToast({ type: "success", title: "Cor da coluna atualizada" });
      setColorOpen(false);
      await onSaved();
    } catch (err) {
      addToast({ type: "error", title: "Não foi possível alterar a cor", description: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function moveCards(): Promise<void> {
    if (targetColumnId.length === 0 || selectedCardIds.length === 0) {
      addToast({ type: "error", title: "Selecione os cards e a coluna de destino" });
      return;
    }
    if (selectedCardIds.length > 100) {
      addToast({ type: "error", title: "Selecione no máximo 100 cards por vez" });
      return;
    }
    setBusy(true);
    try {
      await boardsApi.moveCards(board.board.boardId, { columnId: targetColumnId, cardIds: selectedCardIds });
      addToast({ type: "success", title: "Cards movidos" });
      setMoveOpen(false);
      await onSaved();
    } catch (err) {
      await onSaved().catch(() => undefined);
      setMoveOpen(false);
      setSelectedCardIds([]);
      addToast({ type: "error", title: "Não foi possível mover os cards", description: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function archiveColumn(): Promise<void> {
    const confirmed = await confirm({
      title: "Arquivar coluna",
      description: "A coluna e os cards dela deixarão de aparecer no quadro. Deseja continuar?",
      confirmLabel: "Arquivar coluna",
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await boardsApi.archiveColumn(board.board.boardId, column.columnId);
      addToast({ type: "success", title: "Coluna arquivada" });
      await onSaved();
    } catch (err) {
      addToast({ type: "error", title: "Não foi possível arquivar a coluna", description: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="btn btn-ghost btn-sm h-8 w-8 shrink-0 p-0"
            aria-label={`Ações da coluna ${column.name}`}
            title="Ações da coluna"
            disabled={busy}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            collisionPadding={8}
            className="z-[120] min-w-[220px] rounded-[6px] border border-border bg-card p-1 text-foreground shadow-[0_10px_30px_rgb(15_23_42/0.16)]"
          >
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger disabled={cards.length < 2} className={cn(ITEM_CLASS, "data-[state=open]:bg-muted")}>
                <ArrowUpDown className="h-4 w-4 text-muted-foreground" /> Ordenar cards
                <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent
                  sideOffset={4}
                  collisionPadding={8}
                  className="z-[120] min-w-[210px] rounded-[6px] border border-border bg-card p-1 text-foreground shadow-[0_10px_30px_rgb(15_23_42/0.16)]"
                >
                  {SORT_OPTIONS.map((option) => (
                    <DropdownMenu.Item key={option.key} className={ITEM_CLASS} onSelect={() => void applySort(option.key)}>
                      {option.label}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>

            <DropdownMenu.Item
              disabled={cards.length === 0 || otherColumns.length === 0}
              className={ITEM_CLASS}
              onSelect={openMove}
            >
              <ArrowRightLeft className="h-4 w-4 text-muted-foreground" /> Mover cards
            </DropdownMenu.Item>

            {canManage && (
              <>
                <DropdownMenu.Separator className="my-1 h-px bg-border" />
                <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => { setEditName(column.name); setEditOpen(true); }}>
                  <Pencil className="h-4 w-4 text-muted-foreground" /> Editar coluna
                </DropdownMenu.Item>
                <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => { setColor(column.color ?? "slate"); setColorOpen(true); }}>
                  <Palette className="h-4 w-4 text-muted-foreground" /> Alterar cor
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="my-1 h-px bg-border" />
                <DropdownMenu.Item className={cn(ITEM_CLASS, "text-status-danger data-[highlighted]:bg-status-danger-subtle")} onSelect={() => void archiveColumn()}>
                  <Archive className="h-4 w-4" /> Arquivar coluna
                </DropdownMenu.Item>
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <Modal open={editOpen} onOpenChange={setEditOpen} title="Editar coluna" className="max-w-md">
        <div className="space-y-4">
          <div>
            <label className="form-label" htmlFor={`column-name-${column.columnId}`}>Nome da coluna</label>
            <input
              id={`column-name-${column.columnId}`}
              className="input-base mt-1"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              maxLength={80}
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditOpen(false)} disabled={busy}>Cancelar</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveName()} disabled={busy}>Salvar</button>
          </div>
        </div>
      </Modal>

      <Modal open={colorOpen} onOpenChange={setColorOpen} title="Alterar cor da coluna" className="max-w-sm">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {BOARD_COLUMN_COLORS.map((option) => (
              <button
                key={option}
                type="button"
                aria-label={COLUMN_COLOR_LABELS[option]}
                title={COLUMN_COLOR_LABELS[option]}
                onClick={() => setColor(option)}
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-[6px] border transition-transform",
                  COLUMN_COLOR_CLASSES[option],
                  color === option ? "ring-2 ring-navy ring-offset-1" : "hover:scale-105",
                )}
              >
                {color === option && <Check className="h-4 w-4 text-navy" />}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setColorOpen(false)} disabled={busy}>Cancelar</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveColor()} disabled={busy}>Salvar cor</button>
          </div>
        </div>
      </Modal>

      <Modal open={moveOpen} onOpenChange={setMoveOpen} title={`Mover cards de ${column.name}`} className="max-w-lg">
        <div className="space-y-4">
          <div>
            <label className="form-label">Coluna de destino</label>
            <Select
              value={targetColumnId}
              onValueChange={setTargetColumnId}
              options={otherColumns.map((item) => ({ value: item.columnId, label: item.name }))}
              placeholder="Selecione uma coluna"
              className="mt-1"
            />
          </div>
          <div className="rounded-[8px] border border-border">
            <button type="button" className="flex w-full items-center justify-between border-b border-border px-3 py-2 text-left text-xs font-medium text-muted-foreground" onClick={toggleAllCards}>
              {selectedCardIds.length === cards.length && cards.length > 0 ? "Desmarcar todos" : "Selecionar todos"}
              <span>{selectedCardIds.length}/{cards.length}</span>
            </button>
            <div className="max-h-56 space-y-1 overflow-y-auto p-2">
              {cards.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-muted-foreground">Nenhum card nesta coluna.</p>
              ) : cards.map((card) => (
                <Checkbox
                  key={card.cardId}
                  checked={selectedCardIds.includes(card.cardId)}
                  onChange={() => toggleCard(card.cardId)}
                  label={<span className="line-clamp-1">{card.title}</span>}
                  className="w-full rounded-[4px] px-1.5 py-1 hover:bg-muted"
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setMoveOpen(false)} disabled={busy}>Cancelar</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void moveCards()} disabled={busy || selectedCardIds.length === 0 || targetColumnId.length === 0}>Mover cards</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
