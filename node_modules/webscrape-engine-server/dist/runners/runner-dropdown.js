import { extractAllPages } from "./domExtract.js";
import { newContext, safeGoto } from "./pw.js";
async function findBestSelect(page) {
    const selector = await page.evaluate(() => {
        const isVisible = (el) => {
            const r = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            return r.width > 20 && r.height > 10 && style.visibility !== "hidden" && style.display !== "none";
        };
        const selects = Array.from(document.querySelectorAll("select")).filter(isVisible);
        if (!selects.length)
            return null;
        const score = (s) => {
            const opts = Array.from(s.options)
                .map((o) => (o.textContent || "").trim())
                .filter(Boolean);
            const unique = new Set(opts).size;
            // Prefer moderate-sized dropdowns; very large ones are often irrelevant.
            if (unique < 2)
                return 0;
            let base = unique;
            if (unique > 300)
                base = 5; // deprioritize huge select lists
            // Prefer selects in main content.
            const inMain = !!s.closest("main, [role='main'], #content, .content, .container");
            return base + (inMain ? 5 : 0);
        };
        let best = null;
        let bestScore = 0;
        for (const s of selects) {
            const sc = score(s);
            if (sc > bestScore) {
                bestScore = sc;
                best = s;
            }
        }
        if (!best)
            return null;
        // Stable selector: prefer id else name else nth-of-type.
        if (best.id)
            return `#${CSS.escape(best.id)}`;
        if (best.name)
            return `select[name='${CSS.escape(best.name)}']`;
        const all = Array.from(document.querySelectorAll("select"));
        const idx = all.indexOf(best);
        return idx >= 0 ? `select:nth-of-type(${idx + 1})` : null;
    });
    return selector;
}
async function listOptions(page, selectSelector) {
    return page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el)
            return [];
        const opts = Array.from(el.options).map((o) => ({
            value: o.value,
            label: (o.textContent || "").trim(),
            disabled: o.disabled,
        }));
        return opts;
    }, selectSelector);
}
export const DropdownRunner = {
    id: "dropdown",
    label: "Dropdowns",
    async run(ctx) {
        ctx.emit({ type: "progress", data: { message: "Launching browser…", pct: 5 } });
        const context = await newContext();
        const page = await context.newPage();
        try {
            ctx.emit({ type: "progress", data: { message: "Opening page…", pct: 12 } });
            await safeGoto(page, ctx.url);
            const configuredSelect = ctx.config?.dropdownSelector;
            const configuredApply = ctx.config?.applyButtonSelector;
            const maxOptions = Number(ctx.config?.maxOptions ?? 0) || undefined;
            const selectSelector = configuredSelect || (await findBestSelect(page));
            if (!selectSelector)
                throw new Error("No dropdown <select> found on this page.");
            ctx.emit({ type: "progress", data: { message: "Enumerating dropdown options…", pct: 18 } });
            const opts = await listOptions(page, selectSelector);
            const usable = opts
                .filter((o) => !o.disabled)
                .filter((o) => o.value !== "" || (o.label && !/select|choose|all/i.test(o.label)))
                .slice(0, maxOptions ? Math.max(1, maxOptions) : 250); // safety cap
            if (usable.length === 0)
                throw new Error("Dropdown has no usable options.");
            const seen = new Set();
            let emitted = 0;
            for (let i = 0; i < usable.length && emitted < ctx.limits.maxResults; i++) {
                const o = usable[i];
                const pct = 20 + Math.round((i / usable.length) * 70);
                ctx.emit({ type: "progress", data: { message: `Selecting: ${o.label || o.value}`, pct } });
                await page.selectOption(selectSelector, o.value);
                // Give client-side apps a moment to update.
                await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => void 0);
                await page.waitForTimeout(500);
                // Some sites require an explicit "Apply" click after selecting a value.
                if (configuredApply) {
                    await page.locator(configuredApply).first().click({ timeout: 6000 }).catch(() => void 0);
                    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => void 0);
                }
                const batch = await extractAllPages(page, Math.max(50, ctx.limits.maxResults - emitted), ctx.url);
                for (const rec of batch) {
                    const key = `${rec.name || ""}||${rec.address || ""}`.toLowerCase();
                    if (seen.has(key))
                        continue;
                    seen.add(key);
                    const row = { ...rec, filter: o.label || o.value };
                    ctx.emit({ type: "row", data: row });
                    emitted++;
                    if (emitted >= ctx.limits.maxResults)
                        break;
                }
            }
            ctx.emit({ type: "progress", data: { message: `Done. Emitted ${emitted} rows.`, pct: 100 } });
        }
        finally {
            await page.close().catch(() => void 0);
            await context.close().catch(() => void 0);
        }
    },
};
