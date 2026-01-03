import { extractAllPages } from "./domExtract.js";
import { newContext, safeGoto } from "./pw.js";
const US_STATES = new Set([
    "alabama",
    "alaska",
    "arizona",
    "arkansas",
    "california",
    "colorado",
    "connecticut",
    "delaware",
    "florida",
    "georgia",
    "hawaii",
    "idaho",
    "illinois",
    "indiana",
    "iowa",
    "kansas",
    "kentucky",
    "louisiana",
    "maine",
    "maryland",
    "massachusetts",
    "michigan",
    "minnesota",
    "mississippi",
    "missouri",
    "montana",
    "nebraska",
    "nevada",
    "new hampshire",
    "new jersey",
    "new mexico",
    "new york",
    "north carolina",
    "north dakota",
    "ohio",
    "oklahoma",
    "oregon",
    "pennsylvania",
    "rhode island",
    "south carolina",
    "south dakota",
    "tennessee",
    "texas",
    "utah",
    "vermont",
    "virginia",
    "washington",
    "west virginia",
    "wisconsin",
    "wyoming",
]);
async function findStateLinks(page, url, linkSelector) {
    const origin = new URL(url).origin;
    const links = await page.evaluate(({ origin, linkSelector }) => {
        const normalize = (s) => s.replace(/\s+/g, " ").trim();
        const isVisible = (el) => {
            const r = el.getBoundingClientRect?.();
            if (!r)
                return false;
            return r.width > 3 && r.height > 3;
        };
        const collectFromSelector = () => {
            if (!linkSelector)
                return null;
            const els = Array.from(document.querySelectorAll(linkSelector));
            if (!els.length)
                return [];
            const out = [];
            for (const el of els) {
                const a = el.tagName.toLowerCase() === "a" ? el : el.querySelector("a[href]");
                if (!a)
                    continue;
                if (!isVisible(a))
                    continue;
                const text = normalize(a.innerText || a.textContent || "");
                const href = a.href || "";
                if (!text || !href)
                    continue;
                out.push({ text, href });
            }
            return out;
        };
        const explicit = collectFromSelector();
        if (explicit)
            return explicit;
        const inMain = (el) => !!el.closest("main") || !!el.closest("#main") || !!el.closest(".main");
        const all = Array.from(document.querySelectorAll("a[href]"))
            .filter(isVisible)
            .map((a) => {
            const text = normalize(a.innerText || a.textContent || "");
            const href = a.href || "";
            return { text, href, score: 0, inMain: inMain(a) };
        })
            .filter((l) => l.text.length >= 3 && l.text.length <= 24)
            .filter((l) => l.href.startsWith(origin))
            .filter((l) => !/(login|signup|privacy|terms|cookie|mailto:)/i.test(l.href));
        for (const l of all) {
            let score = 0;
            if (l.inMain)
                score += 2;
            if (/\bstate\b/i.test(l.href) || /\bstate\b/i.test(l.text))
                score += 2;
            if (/\blocations\b/i.test(l.href))
                score += 1;
            if (/\b[a-z]{2}\b/i.test(l.text))
                score += 1;
            l.score = score;
        }
        const seen = new Set();
        const uniq = [];
        for (const l of all.sort((a, b) => b.score - a.score)) {
            if (seen.has(l.href))
                continue;
            seen.add(l.href);
            uniq.push({ text: l.text, href: l.href, score: l.score });
        }
        return uniq.slice(0, 80);
    }, { origin, linkSelector: linkSelector || "" });
    // If any look like US states, keep only those.
    const usLike = links.filter((l) => US_STATES.has(l.text.toLowerCase()));
    const chosen = usLike.length >= 10 ? usLike : links;
    return chosen
        .filter((l) => l.href && l.href.startsWith(origin))
        .map((l) => ({ label: l.text, href: l.href }));
}
export const StateLinksRunner = {
    id: "stateLinks",
    label: "State Links",
    async run(ctx) {
        const context = await newContext();
        const page = await context.newPage();
        try {
            ctx.emit({ type: "progress", data: { message: "Loading page…", pct: 2 } });
            await safeGoto(page, ctx.url);
            const cfg = (ctx.config || {});
            const allowedStates = Array.isArray(cfg.allowedStates)
                ? cfg.allowedStates.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
                : null;
            const linksAll = await findStateLinks(page, ctx.url, typeof cfg.stateLinkSelector === "string" ? cfg.stateLinkSelector : undefined);
            let links = linksAll;
            if (allowedStates && allowedStates.length) {
                const allowed = new Set(allowedStates);
                links = linksAll.filter((l) => allowed.has(l.label.toLowerCase()));
            }
            if (!links.length) {
                throw new Error("Could not find state/location links on this page.");
            }
            const maxLinks = Math.min(links.length, Number(cfg.maxLinks ?? 60) || 60);
            let emitted = 0;
            for (let i = 0; i < maxLinks; i++) {
                if (ctx.shouldStop() || emitted >= ctx.limits.maxResults)
                    break;
                const link = links[i];
                const pct = 5 + Math.round((i / Math.max(1, maxLinks)) * 85);
                ctx.emit({ type: "progress", data: { message: `Opening ${link.label || "link"} (${i + 1}/${maxLinks})…`, pct } });
                await safeGoto(page, link.href);
                const records = await extractAllPages(page, {
                    maxResults: Math.max(1, ctx.limits.maxResults - emitted),
                    sourceUrl: link.href,
                    onProgress: (message, p) => ctx.emit({
                        type: "progress",
                        data: { message, pct: Math.min(95, pct + Math.round(p * 0.1)) },
                    }),
                    shouldStop: ctx.shouldStop,
                    containerSelector: typeof cfg.containerSelector === "string" ? cfg.containerSelector : undefined,
                });
                for (const r of records) {
                    if (ctx.shouldStop() || emitted >= ctx.limits.maxResults)
                        break;
                    ctx.emit({ type: "row", data: { ...r, state: link.label, source_url: r.source_url || link.href } });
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
