export type CodeLanguage = "json" | "bash" | "text";

export type CodeTokenType =
  | "plain"
  | "punctuation"
  | "key"
  | "string"
  | "number"
  | "literal"
  | "comment"
  | "variable"
  | "flag"
  | "command"
  | "url"
  | "method"
  | "operator";

export interface CodeToken {
  readonly type: CodeTokenType;
  readonly value: string;
}

const JSON_LITERALS = new Set(["true", "false", "null"]);
const BASH_METHODS = new Set([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);

function tokenizeJson(code: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  const pattern =
    /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}[\],:]|\s+|[^\s{}[\],:"]+/g;
  let match = pattern.exec(code);
  let lastIndex = 0;
  while (match !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "plain", value: code.slice(lastIndex, match.index) });
    }
    const value = match[0];
    let type: CodeTokenType = "plain";
    if (value.startsWith('"')) {
      const rest = code.slice(match.index + value.length);
      type = /^\s*:/.test(rest) ? "key" : "string";
    } else if (/^-?\d/.test(value)) {
      type = "number";
    } else if (JSON_LITERALS.has(value)) {
      type = "literal";
    } else if (/^[{}[\],:]$/.test(value)) {
      type = "punctuation";
    }
    tokens.push({ type, value });
    lastIndex = match.index + value.length;
    match = pattern.exec(code);
  }
  if (lastIndex < code.length) {
    tokens.push({ type: "plain", value: code.slice(lastIndex) });
  }
  return tokens;
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_./:@%+=,-]/.test(char);
}

function tokenizeBash(code: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  const lines = code.split("\n");
  lines.forEach((line, lineIndex) => {
    let position = 0;
    let expectsCommand = true;
    let previousWasWhitespace = true;
    while (position < line.length) {
      const rest = line.slice(position);
      const char = line[position] ?? "";

      if (
        char === "#" &&
        (position === 0 || /\s/.test(line[position - 1] ?? ""))
      ) {
        tokens.push({ type: "comment", value: rest });
        position = line.length;
        continue;
      }

      const whitespace = /^\s+/.exec(rest);
      if (whitespace !== null) {
        tokens.push({ type: "plain", value: whitespace[0] });
        previousWasWhitespace = true;
        position += whitespace[0].length;
        continue;
      }

      if (char === '"' || char === "'") {
        let end = position + 1;
        while (end < line.length) {
          if (char === '"' && line[end] === "\\") {
            end += 2;
            continue;
          }
          if (line[end] === char) {
            end += 1;
            break;
          }
          end += 1;
        }
        tokens.push({ type: "string", value: line.slice(position, end) });
        expectsCommand = false;
        previousWasWhitespace = false;
        position = end;
        continue;
      }

      const variable = /^\$\{[^}]+\}|^\$[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
      if (variable !== null) {
        tokens.push({ type: "variable", value: variable[0] });
        expectsCommand = false;
        previousWasWhitespace = false;
        position += variable[0].length;
        continue;
      }

      const url = /^https?:\/\/[^\s"'\\]+/.exec(rest);
      if (url !== null) {
        tokens.push({ type: "url", value: url[0] });
        expectsCommand = false;
        previousWasWhitespace = false;
        position += url[0].length;
        continue;
      }

      const flag = /^--?[A-Za-z][A-Za-z0-9-]*/.exec(rest);
      if (flag !== null && previousWasWhitespace) {
        tokens.push({ type: "flag", value: flag[0] });
        previousWasWhitespace = false;
        position += flag[0].length;
        continue;
      }

      if (char === "\\" && line[position + 1] === undefined) {
        tokens.push({ type: "operator", value: "\\" });
        previousWasWhitespace = false;
        position += 1;
        continue;
      }

      const operator = /^(?:&&|\|\||\||;|>|>>|<)/.exec(rest);
      if (operator !== null) {
        tokens.push({ type: "operator", value: operator[0] });
        expectsCommand = true;
        previousWasWhitespace = false;
        position += operator[0].length;
        continue;
      }

      if (char === "(" || char === ")" || char === "{") {
        tokens.push({ type: "punctuation", value: char });
        previousWasWhitespace = false;
        position += 1;
        continue;
      }

      let end = position;
      while (
        end < line.length &&
        isWordChar(line[end]) &&
        !/^[\s"'$]/.test(line[end] ?? "")
      ) {
        end += 1;
      }
      if (end === position) {
        tokens.push({ type: "plain", value: char });
        position += 1;
        previousWasWhitespace = false;
        continue;
      }
      const word = line.slice(position, end);
      let type: CodeTokenType = "plain";
      if (BASH_METHODS.has(word) && previousWasWhitespace) {
        type = "method";
      } else if (expectsCommand) {
        type = "command";
        expectsCommand = false;
      }
      tokens.push({ type, value: word });
      previousWasWhitespace = false;
      position = end;
    }
    if (lineIndex < lines.length - 1) {
      tokens.push({ type: "plain", value: "\n" });
    }
  });
  return tokens;
}

export function tokenizeCode(
  code: string,
  language: CodeLanguage,
): CodeToken[] {
  if (language === "json") return tokenizeJson(code);
  if (language === "bash") return tokenizeBash(code);
  return [{ type: "plain", value: code }];
}

export function tokensToLines(tokens: readonly CodeToken[]): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  for (const token of tokens) {
    const parts = token.value.split("\n");
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part.length > 0) {
        const current = lines[lines.length - 1];
        if (current !== undefined)
          current.push({ type: token.type, value: part });
      }
    });
  }
  return lines;
}

export const CODE_TOKEN_CLASSES: Record<CodeTokenType, string> = {
  plain: "text-slate-200",
  punctuation: "text-slate-500",
  key: "text-sky-300",
  string: "text-emerald-300",
  number: "text-amber-300",
  literal: "text-violet-300",
  comment: "text-slate-500 italic",
  variable: "text-fuchsia-300",
  flag: "text-cyan-300",
  command: "text-gold-light",
  url: "text-sky-300 underline decoration-sky-500/40 underline-offset-2",
  method: "text-violet-300 font-semibold",
  operator: "text-slate-400",
};
