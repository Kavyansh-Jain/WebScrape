import { newContext, safeGoto } from "./pw.js";
import { extractAllPages } from "./domExtract.js";
export const ManualSelectRunner = {
    id: "select",
    async run(ctx) {
        const context = await newContext();
        const page = await context.newPage();
        try {
            ctx.emit({ type: "progress", data: { message: "Opening page…", pct: 10 } });
            await safeGoto(page, ctx.url);
            ctx.emit({ type: "progress", data: { message: "Extracting records…", pct: 40 } });
            const containerSelector = ctx.config?.containerSelector;
            const rows = await extractAllPages(page, {
                maxResults: ctx.limits.maxResults,
                onProgress: (m, pct) => ctx.emit({ type: "progress", data: { message: m, pct } }),
                shouldStop: ctx.shouldStop,
                containerSelector: containerSelector || "",
            });
            for (const r of rows) {
                if (ctx.shouldStop())
                    break;
                ctx.emit({ type: "row", data: r });
            }
            ctx.emit({ type: "done", data: { message: `Extracted ${rows.length} records.` } });
        }
        finally {
            await page.close().catch(() => { });
            await context.close().catch(() => { });
        }
    }
};
