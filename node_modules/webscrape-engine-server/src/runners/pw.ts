import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

/**
 * Lightweight Playwright helper.
 *
 * We keep a single shared browser instance to avoid re-launch overhead across jobs.
 * Each job still gets an isolated BrowserContext.
 */

let sharedBrowser: Browser | null = null;

export async function getBrowser(): Promise<Browser> {
  if (sharedBrowser) return sharedBrowser;

  sharedBrowser = await chromium.launch({
    headless: true,
    args: [
      "--disable-dev-shm-usage",
      "--no-sandbox",
      "--disable-setuid-sandbox",
      // Helpful defaults for many sites (not stealth, just stability).
      "--disable-gpu",
    ],
  });

  return sharedBrowser;
}

export async function newContext(): Promise<BrowserContext> {
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: { width: 1365, height: 768 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    locale: "en-US",
    timezoneId: "Asia/Kolkata",
  });
  return context;
}

export async function withPage<T>(
  url: string,
  fn: (page: Page, ctx: BrowserContext) => Promise<T>
): Promise<T> {
  const ctx = await newContext();
  const page = await ctx.newPage();

  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    // Give client-side apps a moment to hydrate.
    await page.waitForTimeout(1_250);
    return await fn(page, ctx);
  } finally {
    await page.close().catch(() => undefined);
    await ctx.close().catch(() => undefined);
  }
}

/**
 * Safer navigation helper used by multiple runners.
 *
 * - Waits for DOMContentLoaded (works for most list pages)
 * - Adds a short settle delay for client-side hydration
 */
export async function safeGoto(page: Page, url: string) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1_250);
}

/**
 * Optional: close the shared browser (useful for graceful shutdown).
 */
export async function closeSharedBrowser() {
  if (!sharedBrowser) return;
  const b = sharedBrowser;
  sharedBrowser = null;
  await b.close().catch(() => undefined);
}
