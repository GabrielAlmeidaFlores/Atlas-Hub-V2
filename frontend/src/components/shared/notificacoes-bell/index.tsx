import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { useNotificacoesStore } from "@/stores/notificacoes";
import { cn, timeAgo } from "@/lib/utils";
import { destinoNotificacao } from "@/lib/notificacoes";
import { Popover } from "@/components/ui/popover";
import { IconButton } from "@/components/ui/icon-button";
import { Button } from "@/components/ui/button";

const PREVIEW_LIMIT = 7;

export function NotificacoesBell(): ReactNode {
  const { items, naoLidas, fetchNotificacoes, marcarLida, marcarTodas } =
    useNotificacoesStore();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void fetchNotificacoes();
  }, [fetchNotificacoes]);

  const preview = [...items]
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
    .slice(0, PREVIEW_LIMIT);

  const trigger = (
    <IconButton
      label="Notificações"
      variant="ghost"
      size="icon"
      className="relative z-[60] text-muted-foreground hover:text-navy"
    >
      <span className="relative flex h-9 w-9 items-center justify-center">
        <Bell className="h-5 w-5" />
        {naoLidas > 0 && (
          <span className="absolute right-0 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white">
            {naoLidas > 9 ? "9+" : String(naoLidas)}
          </span>
        )}
      </span>
    </IconButton>
  );

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      align="end"
      ariaLabel="Notificações recentes"
      className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden p-0"
    >
      <div>
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-widest text-foreground">
            Notificações
          </p>
          {naoLidas > 0 && (
            <Button
              variant="ghost"
              size="sm"
              isLoading={false}
              onClick={() => void marcarTodas()}
              className="h-auto px-1.5 py-1 text-[11px] font-semibold"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Marcar todas como lido
            </Button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto">
          {preview.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nenhuma notificação
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {preview.map((notif) => {
                const destino = destinoNotificacao(notif);
                const rowClass = cn(
                  "w-full px-4 py-3 text-left transition-colors hover:bg-muted/60",
                  !notif.lida && "bg-navy-50/60",
                );
                const content = (
                  <>
                    <span
                      className={cn(
                        "block text-sm text-foreground",
                        !notif.lida ? "font-semibold" : "font-medium",
                      )}
                    >
                      {notif.titulo}
                    </span>
                    <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
                      {notif.mensagem}
                    </span>
                    <span className="mt-1.5 block text-[11px] text-muted-foreground">
                      {timeAgo(notif.criadoEm)}
                    </span>
                  </>
                );
                return (
                  <li key={notif.criadoEm}>
                    {destino === undefined ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        isLoading={false}
                        onClick={() => {
                          if (!notif.lida) void marcarLida(notif.criadoEm);
                        }}
                        className={cn(
                          "h-auto justify-start whitespace-normal font-normal",
                          rowClass,
                        )}
                      >
                        <span className="block min-w-0 flex-1">{content}</span>
                      </Button>
                    ) : (
                      <Link
                        to={destino}
                        onClick={() => {
                          setOpen(false);
                          if (!notif.lida) void marcarLida(notif.criadoEm);
                        }}
                        className={cn("block", rowClass)}
                      >
                        {content}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-border p-2">
          <Link
            to="/notificacoes"
            onClick={() => setOpen(false)}
            className="flex w-full items-center justify-center px-3 py-2.5 text-[11px] font-bold uppercase tracking-widest text-navy transition-colors hover:bg-navy-50"
          >
            Abrir todas
          </Link>
        </div>
      </div>
    </Popover>
  );
}
