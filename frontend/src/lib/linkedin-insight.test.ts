import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  initLinkedInInsight,
  trackLinkedInConversion,
} from "./linkedin-insight";

describe("linkedin-insight", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_LINKEDIN_PARTNER_ID", "11503505");
    vi.stubEnv("VITE_LINKEDIN_CONVERSION_ID", "999");
    vi.stubEnv("VITE_LINKEDIN_QUALIFICATION_CONVERSION_ID", "");
    delete window.lintrk;
    delete window._linkedin_partner_id;
    delete window._linkedin_data_partner_ids;
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.lintrk;
    delete window._linkedin_partner_id;
    delete window._linkedin_data_partner_ids;
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  test("carrega a Insight Tag uma única vez com o partner id configurado", () => {
    initLinkedInInsight();
    initLinkedInInsight();
    expect(window._linkedin_partner_id).toBe("11503505");
    expect(window._linkedin_data_partner_ids).toEqual(["11503505"]);
    expect(window.lintrk).toBeTypeOf("function");
    expect(
      document.querySelectorAll(
        'script[src="https://snap.licdn.com/li.lms-analytics/insight.min.js"]',
      ),
    ).toHaveLength(1);
  });

  test("não carrega sem partner id", () => {
    vi.stubEnv("VITE_LINKEDIN_PARTNER_ID", "");
    initLinkedInInsight();
    expect(window.lintrk).toBeUndefined();
    expect(
      document.querySelector(
        'script[src="https://snap.licdn.com/li.lms-analytics/insight.min.js"]',
      ),
    ).toBeNull();
  });

  test("enfileira conversão somente quando o conversion id está configurado", () => {
    initLinkedInInsight();
    trackLinkedInConversion("lead");
    trackLinkedInConversion("qualification");
    expect(window.lintrk?.q).toEqual([["track", { conversion_id: 999 }]]);
  });
});
