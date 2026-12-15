import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export type SpinnerSize = "sm" | "md" | "lg";
export type SpinnerTone = "default" | "inverse";

interface SpinnerProps {
  readonly size?: SpinnerSize;
  readonly tone?: SpinnerTone;
  readonly className?: string;
}

const SIZE_CLASSES: Record<SpinnerSize, string> = {
  sm: "h-4 w-4 border-2",
  md: "h-7 w-7 border-2",
  lg: "h-10 w-10 border-[3px]",
};

const TONE_CLASSES: Record<SpinnerTone, string> = {
  default: "border-navy-200 border-t-navy",
  inverse: "border-white/30 border-t-white",
};

export function Spinner({
  size = "md",
  tone = "default",
  className,
}: SpinnerProps): ReactNode {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block shrink-0 animate-spin rounded-[2px] border-solid",
        SIZE_CLASSES[size],
        TONE_CLASSES[tone],
        className,
      )}
    />
  );
}

export function PageSpinner(): ReactNode {
  return (
    <div
      role="status"
      aria-label="Carregando"
      className="flex h-full min-h-[200px] w-full items-center justify-center sm:min-h-[300px]"
    >
      <Spinner size="lg" />
    </div>
  );
}
