import { extractAllPages } from "./domExtract.js";
import { newContext, safeGoto } from "./pw.js";
async function findTabSet(page) {
    const tabs = await page.evaluate(() => {
        const isVis = (el) => {
            const r = el.getBoundingClientRect();
            if (r.width < 10 || r.height < 10)
                return false;
            const st = getComputedStyle(el);
            if (st.visibility === "hidden" || st.display === "none")
                return false;
            return true;
        };
        const candidates = [];
        const els = Array.from(document.querySelectorAll("button, a[role='tab'], a[aria-controls], button[aria-controls], [role='tab']"));
        for (const el of els) {
            if (!isVis(el))
                continue;
            const label = (el.textContent || "").trim();
            if (!label || label.length > 60)
                continue;
            candidates.push({ el, label });
        }
        // Try to find a cluster: same parent with 2+.
        const byParent = new Map();
        for (const c of candidates) {
            const p = c.el.parentElement;
            if (!p)
                continue;
            const arr = byParent.get(p) || [];
            arr.push(c);
            byParent.set(p, arr);
        }
        const groups = Array.from(byParent.values())
            .filter((g) => g.length >= 2)
            .sort((a, b) => b.length - a.length);
        const group = groups[0];
        if (!group)
            return null;
        // Create stable selectors.
        return group.slice(0, 12).map((c, idx) => {
            const el = c.el;
            const id = el.id ? `#${CSS.escape(el.id)}` : null;
            const dataTest = el.getAttribute("data-testid");
            const dt = dataTest ? `[data-testid='${CSS.escape(dataTest)}']` : null;
            const nth = `:nth-child(${idx + 1})`;
            const selector = id || dt || `button${nth}, a${nth}`;
            return { selector, label: c.label };
        });
    });
    if (!tabs || !tabs.length)
        return null;
    return tabs;
}
export const ButtonsRunner = {
    id: "buttons",
    label: "Buttons / Tabs",
    async run(ctx) {
        const context = await newContext();
        const page = await context.newPage();
        try {
            await safeGoto(page, ctx.url);
            const configuredTabs = Array.isArray(ctx.config?.buttonSelectors)
                ? ctx.config.buttonSelectors.filter(Boolean)
                : null;
            const tabs = configuredTabs
                ? configuredTabs.map((sel, i) => ({ selector: sel, label: `button_${i + 1}` }))
                : await findTabSet(page);
            if (!tabs) {
                ctx.emit({ type: "progress", data: { message: "No tabs/buttons found — extracting current page", pct: 15 } });
                const base = await extractAllPages(page, ctx.limits.maxResults, ctx.url, (msg, pct) => ctx.emit({ type: "progress", data: { message: msg, pct } }));
                base.forEach((r) => ctx.emit({ type: "row", data: r }));
                return;
            }
            let emitted = 0;
            const max = ctx.limits.maxResults;
            for (let i = 0; i < tabs.length; i++) {
                if (emitted >= max)
                    break;
                const tab = tabs[i];
                ctx.emit({
                    type: "progress",
                    data: { message: `Clicking tab ${i + 1}/${tabs.length}: ${tab.label}`, pct: Math.min(90, 10 + i * 5) },
                });
                // Click carefully: selector might be rough; fallback to text.
                try {
                    const loc = page.locator(tab.selector).first();
                    await loc.click({ timeout: 6000 });
                }
                catch {
                    await page.getByText(tab.label, { exact: false }).first().click({ timeout: 6000 }).catch(() => { });
                }
                await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => { });
                await page.waitForTimeout(600);
                const records = await extractAllPages(page, max - emitted, ctx.url, (msg, pct) => ctx.emit({ type: "progress", data: { message: msg, pct: 20 + pct * 0.7 } }));
                for (const r of records) {
                    if (emitted >= max)
                        break;
                    ctx.emit({ type: "row", data: { ...r, tab: tab.label } });
                    emitted++;
                }
            }
            ctx.emit({ type: "progress", data: { message: `Done — emitted ${emitted} rows`, pct: 100 } });
        }
        finally {
            await page.close().catch(() => { });
            await context.close().catch(() => { });
        }
    },
};
