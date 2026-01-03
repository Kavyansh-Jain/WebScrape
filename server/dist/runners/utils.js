export const US_STATES = [
    "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware",
    "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana",
    "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana",
    "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina",
    "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina",
    "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia",
    "Wisconsin", "Wyoming", "District of Columbia"
];
export function normalize(s) {
    return (s || "").toLowerCase().replace(/\s+/g, " ").trim();
}
export async function safeGoto(page, url) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
}
export async function autoScroll(page, ms = 6000) {
    const start = Date.now();
    while (Date.now() - start < ms) {
        await page.mouse.wheel(0, 1200);
        await page.waitForTimeout(350);
    }
}
export async function extractLocationCardsHeuristic(page) {
    return await page.evaluate(() => {
        const PHONE_REGEX = /\+?\d[\d\-\s().]{6,}\d/;
        const ADDRESS_HINT_REGEX = /(street|st\.|road|rd\.|ave\.|avenue|suite|blvd|lane|ln\.|zip|postal|pincode|district|sector|block)/i;
        const textOf = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();
        function looksLikeAddress(line) {
            if (!line)
                return false;
            const hasNumber = /\d{1,6}/.test(line);
            const hasHint = ADDRESS_HINT_REGEX.test(line);
            return (hasNumber && hasHint) || /\b\d{5,6}\b/.test(line);
        }
        const candidates = [];
        const all = Array.from(document.querySelectorAll("body *"));
        for (const el of all) {
            const t = textOf(el);
            if (t.length < 15 || t.length > 400)
                continue;
            if (looksLikeAddress(t))
                candidates.push(el);
        }
        function cardFrom(el) {
            let cur = el;
            for (let i = 0; i < 6 && cur; i++) {
                const t = textOf(cur);
                if (t.length > 40 && t.length < 1200) {
                    const style = window.getComputedStyle(cur);
                    if (style.display === "block" || style.display === "flex" || style.display === "grid") {
                        return cur;
                    }
                }
                cur = cur.parentElement;
            }
            return el;
        }
        const cards = new Set();
        for (const c of candidates)
            cards.add(cardFrom(c));
        const rows = [];
        for (const card of Array.from(cards)) {
            const cardText = textOf(card);
            if (cardText.length < 30)
                continue;
            const lines = cardText.split(/\n|\r/).map(s => s.trim()).filter(Boolean);
            let address = "";
            for (const line of lines) {
                if (looksLikeAddress(line)) {
                    address = line;
                    break;
                }
            }
            const phoneMatch = cardText.match(PHONE_REGEX);
            const phone = phoneMatch ? phoneMatch[0] : "";
            const nameEl = card.querySelector("h1,h2,h3,strong,b") || card.querySelector("[role=heading]");
            // Avoid using identifier `name` in page context.
            let titleText = textOf(nameEl);
            if (!titleText) {
                titleText = lines[0] || "";
                if (titleText && address && titleText === address)
                    titleText = "";
            }
            const linkEl = card.querySelector("a[href^='http']");
            const website = linkEl?.href || "";
            if (!titleText && !address)
                continue;
            rows.push({
                name: titleText || null,
                address: address || null,
                phone: phone || null,
                website: website || null
            });
        }
        const key = (r) => [r.name || "", r.address || "", r.phone || ""].join("|").toLowerCase();
        const seen = new Set();
        const out = [];
        for (const r of rows) {
            const k = key(r);
            if (seen.has(k))
                continue;
            seen.add(k);
            out.push(r);
        }
        return out;
    });
}
