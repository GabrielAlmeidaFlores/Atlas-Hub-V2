import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/field";

export interface SelectFilterField {
  type: "select";
  key: string;
  label: string;
  width?: string;
  options: { value: string; label: string }[];
  allLabel?: string;
}

export interface TextFilterField {
  type: "text";
  key: string;
  label: string;
  placeholder?: string;
  width?: string;
  mono?: boolean;
}

export interface DateFilterField {
  type: "date";
  key: string;
  label: string;
  width?: string;
}

export type FilterField = SelectFilterField | TextFilterField | DateFilterField;

export interface FilterBarProps {
  fields: FilterField[];
  values: Record<string, string | undefined>;
  onChange: (key: string, value: string | null) => void;
  onClear?: () => void;
}

function hasActiveFilter(values: Record<string, string | undefined>): boolean {
  return Object.values(values).some((v) => v !== undefined && v.length > 0);
}

export function FilterBar({
  fields,
  values,
  onChange,
  onClear,
}: FilterBarProps): ReactNode {
  const active = hasActiveFilter(values);

  function handleClear(): void {
    if (onClear !== undefined) {
      onClear();
      return;
    }
    for (const field of fields) {
      onChange(field.key, null);
    }
  }

  return (
    <div className="filter-bar">
      <div className="flex flex-wrap items-end gap-4 px-5 py-4">
        {fields.map((field) => {
          if (field.type === "select") {
            const currentValue = values[field.key] ?? "all";
            return (
              <div key={field.key} className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium tracking-normal text-muted-foreground">
                  {field.label}
                </span>
                <Select
                  value={currentValue}
                  onValueChange={(value) => onChange(field.key, value)}
                  options={[
                    { value: "all", label: field.allLabel ?? "Todos" },
                    ...field.options,
                  ]}
                  size="sm"
                  className={field.width ?? "min-w-[130px]"}
                  ariaLabel={field.label}
                />
              </div>
            );
          }

          if (field.type === "text") {
            return (
              <div key={field.key} className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium tracking-normal text-muted-foreground">
                  {field.label}
                </span>
                <Input
                  key={`${field.key}-${values[field.key] ?? ""}`}
                  aria-label={field.label}
                  className={`h-9 py-1 text-xs ${field.width ?? "w-[200px]"} ${field.mono === true ? "font-mono" : ""}`}
                  placeholder={field.placeholder}
                  defaultValue={values[field.key] ?? ""}
                  onBlur={(e) => {
                    onChange(field.key, e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter")
                      onChange(field.key, e.currentTarget.value);
                  }}
                />
              </div>
            );
          }

          return (
            <div key={field.key} className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium tracking-normal text-muted-foreground">
                {field.label}
              </span>
              <DatePicker
                value={values[field.key] ?? ""}
                onValueChange={(value) => onChange(field.key, value)}
                className={`h-9 py-1 text-xs ${field.width ?? "w-[140px]"}`}
                ariaLabel={field.label}
              />
            </div>
          );
        })}
        {active && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex h-9 items-center gap-1 px-2 text-[11px] font-medium tracking-normal text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" />
            Limpar
          </button>
        )}
      </div>
    </div>
  );
}
