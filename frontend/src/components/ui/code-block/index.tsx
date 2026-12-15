import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { Check, Code2, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CODE_TOKEN_CLASSES,
  tokenizeCode,
  tokensToLines,
  type CodeLanguage,
} from "./highlight";

const MAX_HEIGHT_CLASS = {
  sm: "max-h-48",
  md: "max-h-80",
  lg: "max-h-[55vh]",
  none: "",
} as const;

export type { CodeLanguage };

export interface CodeBlockProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly maxHeight?: keyof typeof MAX_HEIGHT_CLASS;
  readonly language?: CodeLanguage;
  readonly title?: string;
  readonly description?: string;
  readonly onCopy?: () => void | boolean | Promise<void | boolean>;
  readonly copyLabel?: string;
  readonly showLineNumbers?: boolean;
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (
      typeof navigator === "undefined" ||
      navigator.clipboard?.writeText === undefined
    ) {
      return false;
    }
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function renderPlain(children: ReactNode): ReactNode {
  return (
    <pre className="overflow-auto bg-navy-dark p-3 font-mono text-xs leading-relaxed text-slate-200">
      {children}
    </pre>
  );
}

export function CodeBlock({
  children,
  className,
  maxHeight = "none",
  language,
  title,
  description,
  onCopy,
  copyLabel = "Copiar",
  showLineNumbers,
}: CodeBlockProps): ReactNode {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      if (resetTimer.current !== undefined) {
        window.clearTimeout(resetTimer.current);
      }
    },
    [],
  );

  if (language === undefined) {
    return (
      <div
        className={cn(
          "w-full overflow-auto rounded-md border border-border bg-navy-dark",
          MAX_HEIGHT_CLASS[maxHeight],
          className,
        )}
      >
        {renderPlain(children)}
      </div>
    );
  }

  const code = typeof children === "string" ? children : String(children ?? "");
  const lines = tokensToLines(tokenizeCode(code, language));
  const withNumbers = showLineNumbers ?? language !== "text";
  const hasHeader =
    title !== undefined || onCopy !== undefined || language !== "text";

  async function handleCopy(): Promise<void> {
    let success = true;
    if (onCopy !== undefined) {
      try {
        const result = await onCopy();
        success = result !== false;
      } catch {
        return;
      }
    } else {
      success = await copyText(code);
    }
    if (!success) return;
    setCopied(true);
    if (resetTimer.current !== undefined) {
      window.clearTimeout(resetTimer.current);
    }
    resetTimer.current = window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="w-full space-y-2">
      {description !== undefined && description.length > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      <div
        className={cn(
          "w-full overflow-hidden rounded-lg border border-navy-dark bg-[#0b1226] shadow-xs",
          className,
        )}
      >
        {hasHeader && (
          <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <Code2
                className="h-3.5 w-3.5 shrink-0 text-slate-400"
                aria-hidden
              />
              <span className="truncate text-[11px] font-medium text-slate-200">
                {title ??
                  (language === "text" ? "Texto" : language.toUpperCase())}
              </span>
              {title !== undefined && language !== "text" && (
                <span className="rounded-sm border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  {language}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-sm px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              aria-label={`${copyLabel} ${title ?? language}`}
            >
              {copied ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-status-success"
                    aria-hidden
                  />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                  {copyLabel}
                </>
              )}
            </button>
          </div>
        )}
        <pre
          className={cn(
            "overflow-auto p-0 font-mono text-xs leading-relaxed",
            MAX_HEIGHT_CLASS[maxHeight],
          )}
        >
          <code className="block min-w-max py-3">
            {lines.map((line, index) => (
              <span key={index} className="flex">
                {withNumbers && (
                  <span
                    aria-hidden
                    className="w-10 shrink-0 select-none pr-3 text-right text-[11px] text-slate-600"
                  >
                    {index + 1}
                  </span>
                )}
                <span
                  className={cn(
                    "flex-1 whitespace-pre pr-4",
                    !withNumbers && "pl-3",
                  )}
                >
                  {line.length === 0 ? (
                    <span className="text-slate-200"> </span>
                  ) : (
                    line.map((token, tokenIndex) => (
                      <span
                        key={tokenIndex}
                        className={CODE_TOKEN_CLASSES[token.type]}
                      >
                        {token.value}
                      </span>
                    ))
                  )}
                </span>
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}

export interface CodeInlineProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function CodeInline({
  children,
  className,
}: CodeInlineProps): ReactNode {
  return (
    <code
      className={cn(
        "rounded-sm border border-border bg-muted/40 px-1 py-0.5 font-mono text-[11px] text-foreground",
        className,
      )}
    >
      {children}
    </code>
  );
}

export interface CodeTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  readonly invalid?: boolean;
}

export function CodeTextarea({
  className,
  invalid = false,
  ...props
}: CodeTextareaProps): ReactNode {
  return (
    <textarea
      className={cn(
        "min-h-[55vh] w-full resize-y rounded-md border border-border bg-navy-dark p-4 font-mono text-[11px] leading-relaxed text-white outline-none",
        "focus:border-navy focus-visible:ring-2 focus-visible:ring-navy/20",
        invalid && "field-error",
        className,
      )}
      {...props}
    />
  );
}
