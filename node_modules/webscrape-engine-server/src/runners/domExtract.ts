import type { Page } from "playwright";

export type ExtractedRecord = {
  name?: string;
  phone?: string;
  address?: string;
  website?: string;
  raw_text?: string;
  source_url?: string;
  [k: string]: any;
};

// Matches the extension's phone heuristic broadly (international + separators).
const PHONE_RE = /(?:(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{3,4})?)/g;

/**
 * Runs in the page to find a likely list of location cards and extracts
 * name / phone / address from each. Inspired by the extension logic.
 */
export async function extractRecordsOnce(
  page: Page,
  sourceUrl: string,
  opts?: { containerSelector?: string }
): Promise<ExtractedRecord[]> {
  return page.evaluate(
    ({ sourceUrl, containerSelector }) => {
      const normalize = (s: string) => (s || "").replace(/\s+/g, " ").trim();

      const getPhone = (t: string) => {
        const matches = t.match(/(?:(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{3,4})?)/g);
        if (!matches) return "";
        // pick longest plausible
        return matches.map((m) => normalize(m)).sort((a, b) => b.length - a.length)[0] || "";
      };

      const getWebsite = (el: Element) => {
        const a = el.querySelector('a[href^="http"],a[href^="//"]') as HTMLAnchorElement | null;
        return a?.href || "";
      };

      const pickLikelyCardContainer = () => {
        const containers = Array.from(document.querySelectorAll("main, [role='main'], body"));
        const scored = containers.map((c) => {
          const cards = c.querySelectorAll("article, li, [role='listitem'], .card, .location, .store");
          return { el: c, score: cards.length };
        });
        scored.sort((a, b) => b.score - a.score);
        return scored[0]?.el || document.body;
      };

      const container = (() => {
        if (containerSelector) {
          const el = document.querySelector(containerSelector);
          if (el) return el;
        }
        return pickLikelyCardContainer();
      })();
      const possibleCards = Array.from(
        container.querySelectorAll<HTMLElement>("article, li, [role='listitem'], .card, .location, .store")
      ).filter((el) => {
        const rect = el.getBoundingClientRect();
        const txt = normalize(el.innerText || "");
        return rect.height > 30 && txt.length > 40;
      });

      const cards = possibleCards.length ? possibleCards : Array.from(container.querySelectorAll<HTMLElement>("*"));
      const records: any[] = [];
      const seen = new Set<string>();

      for (const el of cards) {
        const text = normalize((el as HTMLElement).innerText || "");
        if (!text || text.length < 40) continue;

        // title/name heuristic: first non-empty line, and prefer headings.
        // NOTE: avoid using identifier `name` inside page context (some pages/polyfills treat it specially).
        let titleText = "";
        const heading = el.querySelector("h1,h2,h3,h4,[role='heading']") as HTMLElement | null;
        if (heading) titleText = normalize(heading.innerText || "");
        if (!titleText) titleText = text.split("\n").map(normalize).find(Boolean) || "";
        if (!titleText || titleText.length < 2) continue;

        const phone = getPhone(text);

        // address heuristic: try to find a line with a number + streety words.
        const lines = text.split(/\n+/).map(normalize).filter(Boolean);
        let address = "";
        for (const line of lines) {
          if (/(\d{1,6}\s+\S+\s+(Street|St\b|Road|Rd\b|Avenue|Ave\b|Lane|Ln\b|Boulevard|Blvd\b|Drive|Dr\b|Way\b|Sector|Block|Nagar|Marg))/i.test(line)) {
            address = line;
            break;
          }
        }
        if (!address) {
          // fallback: any line with a 5/6 digit postal code.
          address = lines.find((l) => /\b\d{5,6}\b/.test(l)) || "";
        }
        if (!address) {
          // last fallback: longest line that's not title/phone.
          address = lines
            .filter((l) => l !== titleText && l !== phone)
            .sort((a, b) => b.length - a.length)[0] || "";
        }

        const website = getWebsite(el);
        const key = `${titleText}__${address}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        records.push({ name: titleText, phone, address, website, raw_text: text, source_url: sourceUrl });
      }

      return records;
    },
    { sourceUrl, containerSelector: opts?.containerSelector || "" }
  );
}

async function clickNextIfPresent(page: Page): Promise<boolean> {
  // Prefer rel=next or aria-label
  const candidates = [
    "a[rel='next']",
    "button[rel='next']",
    "a[aria-label*='Next' i]",
    "button[aria-label*='Next' i]",
    "a:has-text('Next')",
    "button:has-text('Next')",
    "a:has-text('›')",
    "button:has-text('›')",
  ];

  for (const sel of candidates) {
    const loc = page.locator(sel).first();
    if (await loc.count()) {
      try {
        if (await loc.isVisible()) {
          await Promise.all([
            page.waitForLoadState("domcontentloaded", { timeout: 20000 }).catch(() => undefined),
            loc.click({ timeout: 5000 }).catch(() => undefined),
          ]);
          await page.waitForTimeout(800);
          return true;
        }
      } catch {
        // ignore
      }
    }
  }
  return false;
}

export async function extractAcrossPages(
  page: Page,
  sourceUrl: string,
  maxResults: number,
  opts?: { shouldStop?: () => boolean; containerSelector?: string }
): Promise<ExtractedRecord[]> {
  const out: ExtractedRecord[] = [];
  const seen = new Set<string>();

  for (let pageIdx = 0; pageIdx < 100 && out.length < maxResults; pageIdx++) {
    if (opts?.shouldStop?.()) break;
    const batch = await extractRecordsOnce(page, sourceUrl, { containerSelector: opts?.containerSelector });
    for (const r of batch) {
      const key = `${r.name || ""}__${r.address || ""}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(r);
      if (out.length >= maxResults) break;
    }

    const moved = await clickNextIfPresent(page);
    if (!moved) break;
  }

  return out;
}

export type ExtractAllPagesOptions = {
  maxResults: number;
  sourceUrl?: string;
  onProgress?: (message: string, pct: number) => void;
  // legacy key used in some runners
  progress?: (message: string, pct: number) => void;
  shouldStop?: () => boolean;
  containerSelector?: string;
};

/**
 * Compatibility wrapper used by all runners.
 *
 * Supported call patterns:
 * - extractAllPages(page, 3000)
 * - extractAllPages(page, 3000, sourceUrl, (msg,pct)=>...)
 * - extractAllPages(page, { maxResults, sourceUrl, onProgress, shouldStop, containerSelector })
 */
export async function extractAllPages(
  page: Page,
  maxOrOpts: number | ExtractAllPagesOptions,
  sourceUrlMaybe?: string,
  progressMaybe?: (message: string, pct: number) => void
): Promise<ExtractedRecord[]> {
  const opts: ExtractAllPagesOptions =
    typeof maxOrOpts === "number"
      ? { maxResults: maxOrOpts, sourceUrl: sourceUrlMaybe, onProgress: progressMaybe }
      : maxOrOpts;

  const maxResults = Math.max(1, Math.min(10_000, opts.maxResults || 3000));
  const sourceUrl = opts.sourceUrl || (await page.url());
  const onProgress = opts.onProgress || opts.progress;

  onProgress?.("Extracting visible records…", 10);
  const rows = await extractAcrossPages(page, sourceUrl, maxResults, {
    shouldStop: opts.shouldStop,
    containerSelector: opts.containerSelector,
  });
  onProgress?.(`Found ${rows.length} records.`, 100);
  return rows;
}

export function extractPhoneLoose(text: string): string {
  const t = (text || "").replace(/\s+/g, " ").trim();
  const matches = t.match(PHONE_RE);
  if (!matches) return "";
  return matches.map((m) => m.trim()).sort((a, b) => b.length - a.length)[0] || "";
}
