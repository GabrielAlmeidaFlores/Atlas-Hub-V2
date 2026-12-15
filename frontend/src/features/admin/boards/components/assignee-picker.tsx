import { useState, type ReactNode } from "react";
import { Check, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BoardParticipant } from "../participants";
import { participantDisplayName, participantInitials } from "../participants";
import { Popover } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

interface AssigneePickerProps {
  readonly participants: readonly BoardParticipant[];
  readonly selectedEmails: readonly string[];
  readonly onChange: (emails: readonly string[]) => void;
  readonly disabled?: boolean;
}

export function AssigneePicker({
  participants,
  selectedEmails,
  onChange,
  disabled = false,
}: AssigneePickerProps): ReactNode {
  const [open, setOpen] = useState(false);
  const selected = participants.filter((participant) =>
    selectedEmails.includes(participant.email),
  );

  function toggle(email: string): void {
    onChange(
      selectedEmails.includes(email)
        ? selectedEmails.filter((item) => item !== email)
        : [...selectedEmails, email],
    );
  }

  const trigger = (
    <button
      type="button"
      className={cn(
        "field flex h-auto min-h-[2.75rem] w-full flex-wrap items-center gap-2 px-2.5 py-2 text-left",
        disabled && "cursor-not-allowed opacity-60",
      )}
      aria-haspopup="listbox"
      aria-expanded={open}
      disabled={disabled}
    >
      {selected.length === 0 && (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <UserRound className="h-4 w-4" /> Nenhum responsável
        </span>
      )}
      {selected.map((participant) => (
        <span
          key={participant.email}
          className="inline-flex max-w-full shrink-0 items-center gap-1 rounded-full border border-border bg-muted/40 py-0.5 pl-1 pr-1.5 text-xs text-foreground"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-navy-100 text-[9px] font-bold text-navy">
            {participantInitials(participant.name)}
          </span>
          <span className="max-w-[150px] truncate">
            {participantDisplayName(participant.name)}
          </span>
          {!disabled && (
            <span
              role="button"
              tabIndex={0}
              aria-label={`Remover ${participant.name}`}
              onClick={(event) => {
                event.stopPropagation();
                toggle(participant.email);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  event.stopPropagation();
                  toggle(participant.email);
                }
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </span>
          )}
        </span>
      ))}
      {selected.length > 0 && !disabled && (
        <span className="ml-auto text-[10px] text-muted-foreground">+</span>
      )}
    </button>
  );

  return (
    <Popover
      open={open && !disabled}
      onOpenChange={setOpen}
      trigger={trigger}
      ariaLabel="Participantes"
      className="w-[var(--radix-popover-trigger-width)] overflow-hidden p-0"
    >
      <div
        className="max-h-56 overflow-y-auto p-1"
        role="listbox"
        aria-label="Participantes"
      >
        {participants.length === 0 && (
          <p className="px-2.5 py-3 text-xs text-muted-foreground">
            Nenhum participante no quadro.
          </p>
        )}
        {participants.map((participant) => {
          const isSelected = selectedEmails.includes(participant.email);
          return (
            <Button
              key={participant.email}
              variant="ghost"
              size="sm"
              isLoading={false}
              role="option"
              aria-selected={isSelected}
              fullWidth
              onClick={() => toggle(participant.email)}
              className={cn(
                "h-auto justify-start gap-2 rounded-sm px-2.5 py-2 text-left text-sm font-normal",
                isSelected
                  ? "bg-navy-50 text-navy hover:bg-navy-50"
                  : "text-foreground hover:bg-muted",
              )}
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-bold text-foreground">
                {participantInitials(participant.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {participantDisplayName(participant.name)}
                </span>
                {participant.email !== participant.name && (
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {participant.email}
                  </span>
                )}
              </span>
              {isSelected && <Check className="h-4 w-4 shrink-0 text-navy" />}
            </Button>
          );
        })}
      </div>
    </Popover>
  );
}
