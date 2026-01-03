import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { newContext, safeGoto } from "./pw.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PAGEHOOK_SCRIPT = fs.readFileSync(path.join(__dirname, "pin", "pagehook.js"), "utf8");
export const PinExtractRunner = {
    id: "pin-extract",
    label: "Map Pin Extraction",
    description: "Extracts pins/points from Leaflet/Mapbox (and some network-fed maps). Output columns match the extension.",
    async run(ctx) {
        const context = await newContext();
        await context.addInitScript({ content: PAGEHOOK_SCRIPT });
        const page = await context.newPage();
        try {
            ctx.emit({ type: "progress", data: { message: "Opening page…", pct: 5 } });
            await safeGoto(page, ctx.url);
            // Give map scripts a moment to finish initial rendering.
            await page.waitForTimeout(1500);
            ctx.emit({ type: "progress", data: { message: "Detecting map engine…", pct: 15 } });
            const rows = await page.evaluate(async ({ maxResults }) => {
                const PHONE_RE = /(?:(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{4})/g;
                function toTextLines(html) {
                    try {
                        const doc = new DOMParser().parseFromString(html, "text/html");
                        const text = (doc.body?.innerText || "").replace(/\r/g, "\n");
                        return text
                            .split(/\n+/)
                            .map((s) => s.trim())
                            .filter(Boolean);
                    }
                    catch {
                        return [];
                    }
                }
                function firstHref(html) {
                    try {
                        const doc = new DOMParser().parseFromString(html, "text/html");
                        const a = doc.querySelector("a[href]");
                        return a?.href || undefined;
                    }
                    catch {
                        return undefined;
                    }
                }
                // --- Address parsing (adapted from the extension) ---
                const INDIA_STATES = [
                    "andhra pradesh",
                    "arunachal pradesh",
                    "assam",
                    "bihar",
                    "chhattisgarh",
                    "goa",
                    "gujarat",
                    "haryana",
                    "himachal pradesh",
                    "jharkhand",
                    "karnataka",
                    "kerala",
                    "madhya pradesh",
                    "maharashtra",
                    "manipur",
                    "meghalaya",
                    "mizoram",
                    "nagaland",
                    "odisha",
                    "punjab",
                    "rajasthan",
                    "sikkim",
                    "tamil nadu",
                    "telangana",
                    "tripura",
                    "uttar pradesh",
                    "uttarakhand",
                    "west bengal",
                    "delhi",
                    "new delhi",
                    "jammu and kashmir",
                    "ladakh",
                    "puducherry",
                ];
                function parseAddressParts(complete) {
                    const parts = complete
                        .split(/\s*,\s*/)
                        .map((p) => p.trim())
                        .filter(Boolean);
                    let street = "";
                    let pincode = "";
                    let state = "";
                    let country = "";
                    let other = "";
                    // Detect pincode (India 6-digit) or generic ZIP (5-6, optionally +4)
                    const pinMatch = complete.match(/\b\d{6}\b/) || complete.match(/\b\d{5}(?:-\d{4})?\b/);
                    if (pinMatch)
                        pincode = pinMatch[0];
                    // Guess country
                    const last = parts[parts.length - 1]?.toLowerCase();
                    if (last && (last === "india" || last === "usa" || last === "united states" || last === "uk" || last === "united kingdom")) {
                        country = parts[parts.length - 1];
                    }
                    else if (parts.length >= 3) {
                        // fallback: last part might still be a country
                        const maybeCountry = parts[parts.length - 1];
                        if (/^[A-Za-z .]{3,}$/.test(maybeCountry) && maybeCountry.length <= 30)
                            country = maybeCountry;
                    }
                    // Guess state
                    const stateIdx = parts.findIndex((p) => INDIA_STATES.includes(p.toLowerCase()));
                    if (stateIdx >= 0)
                        state = parts[stateIdx];
                    else {
                        // US style: "CA 94105" in same token
                        const usStateZip = complete.match(/\b([A-Z]{2})\s+(\d{5}(?:-\d{4})?)\b/);
                        if (usStateZip)
                            state = usStateZip[1];
                    }
                    // Street: everything up to (state/country)
                    const cutIdx = Math.max(stateIdx >= 0 ? stateIdx : -1, country ? parts.findIndex((p) => p === country) : -1);
                    const streetParts = cutIdx > 0 ? parts.slice(0, cutIdx) : parts;
                    street = streetParts.join(", ");
                    // Other: leftover tokens that aren't obviously street/state/country
                    const leftovers = parts.slice(cutIdx + 1).filter((p) => p !== country && p !== state);
                    other = leftovers.join(", ");
                    return { street, pincode, state, country, other };
                }
                function normalizeRow(input) {
                    const complete = (input.address || "").trim();
                    const { street, pincode, state, country, other } = complete ? parseAddressParts(complete) : { street: "", pincode: "", state: "", country: "", other: "" };
                    return {
                        Name: input.name || "",
                        Phone: input.phone || "",
                        "Complete Address": complete,
                        "Street Address": street,
                        "Pin Code": pincode,
                        State: state,
                        Country: country,
                        Other: other,
                        Hyperlink: input.html ? firstHref(input.html) || "" : "",
                        Lat: input.lat ?? "",
                        Long: input.lng ?? "",
                    };
                }
                async function rpc(method, args = {}) {
                    const id = Math.random().toString(36).slice(2);
                    return new Promise((resolve, reject) => {
                        const handler = (e) => {
                            const d = e.data;
                            if (!d || !d.__mps_rpc_res)
                                return;
                            if (d.id !== id)
                                return;
                            window.removeEventListener("message", handler);
                            if (d.ok)
                                resolve(d.result);
                            else
                                reject(new Error(d.error || "RPC failed"));
                        };
                        window.addEventListener("message", handler);
                        window.postMessage({ __mps_rpc_req: true, id, method, args }, "*");
                        setTimeout(() => {
                            window.removeEventListener("message", handler);
                            reject(new Error("RPC timeout"));
                        }, 10_000);
                    });
                }
                function uniqKey(row) {
                    const lat = row.Lat ?? "";
                    const lng = row.Long ?? "";
                    const name = (row.Name || "").toLowerCase();
                    const addr = (row["Complete Address"] || "").toLowerCase();
                    return `${name}|${addr}|${lat}|${lng}`;
                }
                const out = [];
                const seen = new Set();
                const det = await rpc("detect", {});
                // --- Leaflet ---
                if (det.leafletHooked) {
                    const maps = await rpc("lf_list_maps", {});
                    for (let mapIndex = 0; mapIndex < Math.max(1, maps.length); mapIndex++) {
                        const markers = (await rpc("lf_get_markers", { mapIndex })) || [];
                        for (const m of markers) {
                            if (out.length >= maxResults)
                                break;
                            const html = m.boundPopupHtml || m.tooltipHtml || "";
                            const lines = html ? toTextLines(html) : [];
                            const title = (m.titleText || "").trim();
                            const name = title || lines[0] || "";
                            const joined = lines.join("\n");
                            const phone = (joined.match(PHONE_RE) || [""])[0] || "";
                            const addressLine = lines.find((l) => /\d/.test(l) && l.length > 8) || "";
                            const address = addressLine || lines.slice(1).join(", ");
                            const row = normalizeRow({
                                name,
                                phone,
                                address,
                                html,
                                lat: m.latlng?.lat,
                                lng: m.latlng?.lng,
                            });
                            const key = uniqKey(row);
                            if (!seen.has(key)) {
                                seen.add(key);
                                out.push(row);
                            }
                        }
                    }
                }
                // --- Mapbox GL ---
                if (out.length < maxResults && det.mapboxHooked) {
                    const maps = await rpc("mb_list_maps", {});
                    for (let mapIndex = 0; mapIndex < Math.max(1, maps.length); mapIndex++) {
                        // Grab currently visible features.
                        const feats = (await rpc("mb_get_visible_features", {
                            mapIndex,
                            excludeClusters: true,
                            limit: Math.max(500, Math.min(5000, maxResults)),
                        }));
                        for (const f of feats || []) {
                            if (out.length >= maxResults)
                                break;
                            const props = f.properties || {};
                            const name = props.name || props.title || props.label || "";
                            const phone = (String(props.phone || props.telephone || "").match(PHONE_RE) || [""])[0] || "";
                            const address = props.address || props.addr || props.location || "";
                            const row = normalizeRow({
                                name,
                                phone,
                                address,
                                html: "",
                                lat: f.lat,
                                lng: f.lng,
                                props,
                            });
                            const key = uniqKey(row);
                            if (!seen.has(key)) {
                                seen.add(key);
                                out.push(row);
                            }
                        }
                    }
                }
                // --- Network-fed points (fallback) ---
                if (out.length < maxResults && det.netHooked) {
                    const pts = (await rpc("net_get_points", {}));
                    for (const p of pts || []) {
                        if (out.length >= maxResults)
                            break;
                        const props = p.properties || {};
                        const name = props.name || props.title || props.label || "";
                        const phone = (String(props.phone || props.telephone || "").match(PHONE_RE) || [""])[0] || "";
                        const address = props.address || props.addr || props.location || "";
                        const row = normalizeRow({
                            name,
                            phone,
                            address,
                            html: "",
                            lat: p.lat,
                            lng: p.lng,
                            props,
                        });
                        const key = uniqKey(row);
                        if (!seen.has(key)) {
                            seen.add(key);
                            out.push(row);
                        }
                    }
                }
                return out.slice(0, maxResults);
            }, { maxResults: Math.max(1, ctx.limits.maxResults || 3000) });
            ctx.emit({ type: "progress", data: { message: `Extracted ${rows.length} pins. Streaming rows…`, pct: 85 } });
            for (const r of rows)
                ctx.emit({ type: "row", data: r });
            ctx.emit({ type: "done", data: { message: "Done" } });
        }
        finally {
            await page.close().catch(() => void 0);
            await context.close().catch(() => void 0);
        }
    },
};
