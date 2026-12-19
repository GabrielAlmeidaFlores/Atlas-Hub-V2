declare global {
  interface Window {
    lintrk?: ((...args: unknown[]) => void) & { q?: unknown[][] };
    _linkedin_partner_id?: string;
    _linkedin_data_partner_ids?: string[];
  }
}

function readEnv(key: string): string {
  const value = import.meta.env[key] as string | undefined;
  return value?.trim() ?? "";
}

export function initLinkedInInsight(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.lintrk !== undefined) return;
  const partnerId = readEnv("VITE_LINKEDIN_PARTNER_ID");
  if (partnerId.length === 0) return;

  window._linkedin_partner_id = partnerId;
  const partnerIds = window._linkedin_data_partner_ids ?? [];
  window._linkedin_data_partner_ids = partnerIds.includes(partnerId)
    ? partnerIds
    : [...partnerIds, partnerId];

  const queue: unknown[][] = [];
  const lintrk = ((...args: unknown[]) => {
    queue.push(args);
  }) as ((...args: unknown[]) => void) & { q?: unknown[][] };
  lintrk.q = queue;
  window.lintrk = lintrk;

  const script = document.createElement("script");
  script.type = "text/javascript";
  script.async = true;
  script.src = "https://snap.licdn.com/li.lms-analytics/insight.min.js";
  const firstScript = document.getElementsByTagName("script")[0];
  if (
    firstScript?.parentNode !== null &&
    firstScript?.parentNode !== undefined
  ) {
    firstScript.parentNode.insertBefore(script, firstScript);
  } else {
    document.head.appendChild(script);
  }
}

type LinkedInConversionKind = "lead" | "qualification";

const CONVERSION_ENV: Readonly<Record<LinkedInConversionKind, string>> = {
  lead: "VITE_LINKEDIN_CONVERSION_ID",
  qualification: "VITE_LINKEDIN_QUALIFICATION_CONVERSION_ID",
};

export function trackLinkedInConversion(
  kind: LinkedInConversionKind = "lead",
): void {
  if (typeof window === "undefined" || typeof window.lintrk !== "function")
    return;
  const raw = readEnv(CONVERSION_ENV[kind]);
  if (raw.length === 0) return;
  const numeric = Number(raw);
  window.lintrk("track", {
    conversion_id: Number.isFinite(numeric) ? numeric : raw,
  });
}
