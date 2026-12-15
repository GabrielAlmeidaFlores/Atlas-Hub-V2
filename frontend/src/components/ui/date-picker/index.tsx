import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover } from "@/components/ui/popover";

interface DatePickerProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly placeholder?: string;
  readonly id?: string;
  readonly className?: string;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly ariaLabel?: string;
  readonly min?: string;
  readonly max?: string;
}

interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

type ViewMode = "days" | "months" | "years";

const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function toIso(year: number, month: number, day: number): string {
  return `${String(year)}-${pad(month + 1)}-${pad(day)}`;
}

function parseIso(value: string): CalendarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  )
    return null;
  return { year, month, day };
}

function formatDisplay(value: string): string {
  const parsed = parseIso(value);
  if (parsed === null) return value;
  return `${pad(parsed.day)}/${pad(parsed.month + 1)}/${String(parsed.year)}`;
}

function today(): CalendarDate {
  const date = new Date();
  return {
    year: date.getFullYear(),
    month: date.getMonth(),
    day: date.getDate(),
  };
}

function dayLabel(year: number, month: number, day: number): string {
  return `${String(day)} de ${MONTHS[month]?.toLowerCase() ?? ""} de ${String(year)}`;
}

export function DatePicker({
  value,
  onValueChange,
  placeholder = "dd/mm/aaaa",
  id,
  className,
  disabled = false,
  required = false,
  ariaLabel,
  min,
  max,
}: DatePickerProps): ReactNode {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<CalendarDate>(
    () => parseIso(value) ?? today(),
  );
  const [mode, setMode] = useState<ViewMode>("days");
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dayRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingFocusRef = useRef<string | null>(null);
  const selected = parseIso(value);

  useEffect(() => {
    if (!open) return;
    setView(parseIso(value) ?? today());
    setMode("days");
  }, [open, value]);

  useEffect(() => {
    if (!open || mode !== "days") return;
    const iso = pendingFocusRef.current;
    if (iso === null) return;
    const target = dayRefs.current.get(iso);
    if (target === undefined) return;
    pendingFocusRef.current = null;
    target.focus();
  }, [open, mode, view]);

  const days = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const total = new Date(view.year, view.month + 1, 0).getDate();
    const cells: (number | null)[] = Array.from(
      { length: first.getDay() },
      () => null,
    );
    for (let day = 1; day <= total; day += 1) cells.push(day);
    return cells;
  }, [view]);

  const decadeStart = Math.floor(view.year / 12) * 12;
  const years = Array.from({ length: 12 }, (_, index) => decadeStart + index);

  function moveMonth(direction: -1 | 1): void {
    setView((current) => {
      const date = new Date(current.year, current.month + direction, 1);
      return { year: date.getFullYear(), month: date.getMonth(), day: 1 };
    });
  }

  function moveYear(direction: -1 | 1): void {
    setView((current) => ({ ...current, year: current.year + direction }));
  }

  function moveDecade(direction: -1 | 1): void {
    setView((current) => ({ ...current, year: current.year + direction * 12 }));
  }

  function moveBackward(): void {
    if (mode === "days") moveMonth(-1);
    else if (mode === "months") moveYear(-1);
    else moveDecade(-1);
  }

  function moveForward(): void {
    if (mode === "days") moveMonth(1);
    else if (mode === "months") moveYear(1);
    else moveDecade(1);
  }

  function selectDay(day: number): void {
    onValueChange(toIso(view.year, view.month, day));
    setOpen(false);
  }

  function focusDay(target: Date): void {
    const shifted = new Date(
      target.getFullYear(),
      target.getMonth(),
      target.getDate(),
    );
    const iso = toIso(
      shifted.getFullYear(),
      shifted.getMonth(),
      shifted.getDate(),
    );
    const isOutOfRange =
      (min !== undefined && iso < min) || (max !== undefined && iso > max);
    if (isOutOfRange) return;
    pendingFocusRef.current = iso;
    setView({
      year: shifted.getFullYear(),
      month: shifted.getMonth(),
      day: shifted.getDate(),
    });
  }

  function handleDayKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    day: number,
  ): void {
    const current = new Date(view.year, view.month, day);
    if (event.key === "ArrowLeft")
      focusDay(
        new Date(
          current.getFullYear(),
          current.getMonth(),
          current.getDate() - 1,
        ),
      );
    else if (event.key === "ArrowRight")
      focusDay(
        new Date(
          current.getFullYear(),
          current.getMonth(),
          current.getDate() + 1,
        ),
      );
    else if (event.key === "ArrowUp")
      focusDay(
        new Date(
          current.getFullYear(),
          current.getMonth(),
          current.getDate() - 7,
        ),
      );
    else if (event.key === "ArrowDown")
      focusDay(
        new Date(
          current.getFullYear(),
          current.getMonth(),
          current.getDate() + 7,
        ),
      );
    else if (event.key === "PageUp" || event.key === "PageDown") {
      const direction = event.key === "PageUp" ? -1 : 1;
      const targetMonth = new Date(view.year, view.month + direction, 1);
      const lastDay = new Date(
        targetMonth.getFullYear(),
        targetMonth.getMonth() + 1,
        0,
      ).getDate();
      focusDay(
        new Date(
          targetMonth.getFullYear(),
          targetMonth.getMonth(),
          Math.min(day, lastDay),
        ),
      );
    } else return;
    event.preventDefault();
  }

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      id={id}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-required={required}
      aria-expanded={open}
      aria-haspopup="dialog"
      className={cn(
        "field flex w-full items-center gap-2 text-left outline-none",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          value === "" && "text-muted-foreground",
        )}
      >
        {value === "" ? placeholder : formatDisplay(value)}
      </span>
      <ChevronDown
        className={cn(
          "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
          open && "rotate-180",
        )}
      />
    </button>
  );

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      ariaLabel="Calendário"
      className="w-[292px] max-w-[calc(100vw-1.5rem)] overflow-y-auto p-3"
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={moveBackward}
            className="flex h-8 w-8 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20"
            aria-label={
              mode === "days"
                ? "Mês anterior"
                : mode === "months"
                  ? "Ano anterior"
                  : "Década anterior"
            }
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex min-w-0 items-center justify-center gap-1">
            {mode === "days" ? (
              <>
                <button
                  type="button"
                  onClick={() => setMode("months")}
                  className="truncate rounded-sm px-1.5 py-1 text-sm font-semibold capitalize hover:bg-muted"
                >
                  {MONTHS[view.month]}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("years")}
                  className="rounded-sm px-1.5 py-1 text-sm font-semibold hover:bg-muted"
                >
                  {view.year}
                </button>
              </>
            ) : mode === "months" ? (
              <button
                type="button"
                onClick={() => setMode("years")}
                className="rounded-sm px-1.5 py-1 text-sm font-semibold hover:bg-muted"
              >
                {view.year}
              </button>
            ) : (
              <span className="px-1.5 py-1 text-sm font-semibold">
                {decadeStart}–{decadeStart + 11}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={moveForward}
            className="flex h-8 w-8 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20"
            aria-label={
              mode === "days"
                ? "Próximo mês"
                : mode === "months"
                  ? "Próximo ano"
                  : "Próxima década"
            }
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {mode === "days" && (
          <>
            <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold text-muted-foreground">
              {WEEKDAYS.map((weekday, index) => (
                <span key={`${weekday}-${String(index)}`} className="py-1">
                  {weekday}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {days.map((day, index) => {
                if (day === null)
                  return <span key={`empty-${String(index)}`} />;
                const iso = toIso(view.year, view.month, day);
                const isSelected =
                  selected !== null &&
                  selected.year === view.year &&
                  selected.month === view.month &&
                  selected.day === day;
                const isToday = (() => {
                  const current = today();
                  return (
                    current.year === view.year &&
                    current.month === view.month &&
                    current.day === day
                  );
                })();
                const isDisabled =
                  (min !== undefined && iso < min) ||
                  (max !== undefined && iso > max);
                return (
                  <button
                    key={iso}
                    ref={(element) => {
                      if (element === null) dayRefs.current.delete(iso);
                      else dayRefs.current.set(iso, element);
                    }}
                    type="button"
                    disabled={isDisabled}
                    aria-label={dayLabel(view.year, view.month, day)}
                    aria-selected={isSelected}
                    onClick={() => selectDay(day)}
                    onKeyDown={(event) => handleDayKeyDown(event, day)}
                    className={cn(
                      "flex h-8 items-center justify-center rounded-sm text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20",
                      isSelected
                        ? "bg-navy font-semibold text-white"
                        : "hover:bg-muted",
                      isToday &&
                        !isSelected &&
                        "border border-navy/40 font-semibold text-navy",
                      isDisabled && "cursor-not-allowed opacity-30",
                    )}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {mode === "months" && (
          <div className="grid grid-cols-3 gap-1">
            {MONTHS.map((month, index) => (
              <button
                key={month}
                type="button"
                onClick={() => {
                  setView((current) => ({ ...current, month: index, day: 1 }));
                  setMode("days");
                }}
                className={cn(
                  "rounded-sm px-2 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20",
                  index === view.month
                    ? "bg-navy font-semibold text-white"
                    : "hover:bg-muted",
                )}
              >
                {month.slice(0, 3)}
              </button>
            ))}
          </div>
        )}

        {mode === "years" && (
          <div className="grid grid-cols-3 gap-1">
            {years.map((year) => (
              <button
                key={year}
                type="button"
                onClick={() => {
                  setView((current) => ({ ...current, year }));
                  setMode("months");
                }}
                className={cn(
                  "rounded-sm px-2 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20",
                  year === view.year
                    ? "bg-navy font-semibold text-white"
                    : "hover:bg-muted",
                )}
              >
                {year}
              </button>
            ))}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
          <button
            type="button"
            onClick={() => {
              const current = today();
              const iso = toIso(current.year, current.month, current.day);
              if (
                (min !== undefined && iso < min) ||
                (max !== undefined && iso > max)
              )
                return;
              setView(current);
              setMode("days");
              onValueChange(iso);
              setOpen(false);
            }}
            className="rounded-sm px-1 text-xs font-medium text-navy hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => {
              onValueChange("");
              setOpen(false);
            }}
            className="rounded-sm px-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20"
          >
            Limpar
          </button>
        </div>
      </div>
    </Popover>
  );
}
