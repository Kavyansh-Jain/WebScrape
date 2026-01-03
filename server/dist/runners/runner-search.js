import { extractAllPages } from "./domExtract.js";
import { newContext, safeGoto } from "./pw.js";
async function findSearchInput(page) {
    const sel = await page.evaluate(() => {
        const isVisible = (el) => {
            const r = el.getBoundingClientRect();
            const cs = window.getComputedStyle(el);
            return r.width > 60 && r.height > 18 && cs.visibility !== "hidden" && cs.display !== "none";
        };
        const candidates = Array.from(document.querySelectorAll("input[type='search'], input[placeholder*='search' i], input[aria-label*='search' i], input[name*='search' i], input[id*='search' i]")).filter(isVisible);
        if (!candidates.length)
            return null;
        const best = candidates.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
        const id = best.getAttribute("id");
        if (id)
            return `#${CSS.escape(id)}`;
        const name = best.getAttribute("name");
        if (name)
            return `input[name='${CSS.escape(name)}']`;
        const placeholder = best.getAttribute("placeholder");
        if (placeholder)
            return `input[placeholder='${CSS.escape(placeholder)}']`;
        return null;
    });
    return sel;
}
export const SearchRunner = {
    id: "search",
    label: "Search Box",
    async run(ctx) {
        const context = await newContext();
        const page = await context.newPage();
        try {
            ctx.emit({ type: "progress", data: { message: "Opening page…", pct: 5 } });
            await safeGoto(page, ctx.url);
            ctx.emit({ type: "progress", data: { message: "Finding search input…", pct: 10 } });
            const configuredInput = ctx.config?.searchInputSelector;
            const configuredSubmit = ctx.config?.submitButtonSelector;
            const inputSel = configuredInput || (await findSearchInput(page));
            const queries = Array.isArray(ctx.config?.queries) ? ctx.config.queries : [];
            const cleanedQueries = queries.map((q) => String(q ?? "").trim()).filter(Boolean);
            // If no input or no configured queries, fall back to scraping the current page state.
            if (!inputSel || cleanedQueries.length === 0) {
                const why = !inputSel ? "No search box detected." : "No search terms provided.";
                ctx.emit({ type: "progress", data: { message: `${why} Scraping visible results…`, pct: 15 } });
                const records = await extractAllPages(page, {
                    maxResults: ctx.limits.maxResults,
                    sourceUrl: ctx.url,
                    onProgress: (m, pct) => ctx.emit({ type: "progress", data: { message: m, pct } }),
                    shouldStop: ctx.shouldStop,
                });
                for (const r of records) {
                    if (ctx.shouldStop())
                        break;
                    ctx.emit({ type: "row", data: r });
                }
                ctx.emit({ type: "done", data: { message: `Extracted ${records.length} records.` } });
                return;
            }
            let emitted = 0;
            for (let i = 0; i < cleanedQueries.length; i++) {
                if (ctx.shouldStop() || emitted >= ctx.limits.maxResults)
                    break;
                const q = cleanedQueries[i];
                const pct = 20 + Math.round((i / Math.max(1, cleanedQueries.length)) * 60);
                ctx.emit({ type: "progress", data: { message: `Searching: ${q}`, pct } });
                await page.fill(inputSel, q);
                if (configuredSubmit) {
                    await page.locator(configuredSubmit).first().click({ timeout: 6000 }).catch(() => undefined);
                }
                else {
                    // Try the most common submission patterns.
                    await Promise.race([
                        page.keyboard.press("Enter").catch(() => undefined),
                        page.locator("button[type='submit']").first().click().catch(() => undefined),
                    ]);
                }
                await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
                await page.waitForTimeout(600);
                const records = await extractAllPages(page, {
                    maxResults: Math.max(1, ctx.limits.maxResults - emitted),
                    sourceUrl: ctx.url,
                    shouldStop: ctx.shouldStop,
                });
                for (const r of records) {
                    if (ctx.shouldStop() || emitted >= ctx.limits.maxResults)
                        break;
                    ctx.emit({ type: "row", data: { ...r, query: q } });
                    emitted++;
                }
            }
            ctx.emit({ type: "done", data: { message: `Done. Extracted ${emitted} rows.` } });
        }
        finally {
            await page.close().catch(() => undefined);
            await context.close().catch(() => undefined);
        }
    },
};
