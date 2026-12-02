import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BarChart3, Plus, Settings2, Users } from "lucide-react";
import type { BoardView } from "@/types";

interface BoardHeaderProps {
  readonly board: BoardView;
  readonly canWrite: boolean;
  readonly canManage: boolean;
  readonly onNewCard: () => void;
  readonly onMembers: () => void;
  readonly onSettings: () => void;
}

export function BoardHeader({ board, canWrite, canManage, onNewCard, onMembers, onSettings }: BoardHeaderProps): ReactNode {
  return (
    <div className="page-header">
      <div className="page-rail py-5">
        <div className="min-w-0 space-y-1">
          <h1 className="page-title truncate">{board.board.name}</h1>
          {board.board.description !== undefined && (
            <p className="page-subtitle hidden sm:block">{board.board.description}</p>
          )}
        </div>
        <nav aria-label="Ações do quadro" className="mt-4 flex flex-wrap items-center gap-1.5">
          {canWrite && (
            <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={onNewCard}>
              <Plus className="h-4 w-4" /> Novo card
            </button>
          )}
          {canWrite && <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-border" />}
          <Link to="/admin/boards" className="btn btn-outline btn-sm shrink-0"><ArrowLeft className="h-4 w-4" /> Quadros</Link>
          <Link to={`/admin/boards/${board.board.boardId}/metrics`} className="btn btn-outline btn-sm shrink-0"><BarChart3 className="h-4 w-4" /> Métricas</Link>
          {canManage && (
            <button type="button" className="btn btn-outline btn-sm shrink-0" onClick={onMembers}>
              <Users className="h-4 w-4" /> Participantes
            </button>
          )}
          {canManage && (
            <button type="button" className="btn btn-outline btn-sm shrink-0" onClick={onSettings}>
              <Settings2 className="h-4 w-4" /> Configurar
            </button>
          )}
        </nav>
      </div>
    </div>
  );
}
