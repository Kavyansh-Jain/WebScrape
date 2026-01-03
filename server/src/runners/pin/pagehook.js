(() => {
  if (window.__MPS_PAGE_HOOK__) return;
  window.__MPS_PAGE_HOOK__ = true;

  const STATE = (window.__MPS_PAGE_STATE__ = {
    mapbox: { hooked: false, maps: [], activeIndex: 0 }, // also used for MapLibre
    leaflet: { hooked: false, maps: [], markers: [], clusterGroups: [], activeIndex: 0 },
    net: { hooked: false, points: [], seen: new Set(), maxPoints: 20000 },
    logs: []
  });

  function log(msg) {
    try {
      STATE.logs.push({ ts: Date.now(), msg: String(msg) });
      if (STATE.logs.length > 400) STATE.logs.shift();
    } catch {}
  }

  // ---------- Helpers ----------
  function inRect(r, x, y) {
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function pickMapIndexByPoint(maps, rectFn, clientX, clientY) {
    try {
      for (let i = 0; i < maps.length; i++) {
        const m = maps[i];
        if (!m) continue;
        let r;
        try { r = rectFn(m); } catch { r = null; }
        if (r && inRect(r, clientX, clientY)) return i;
      }
    } catch {}
    return -1;
  }

  function getMapbox(mapIndex) {
    const maps = STATE.mapbox.maps || [];
    if (!maps.length) return null;
    let idx = (typeof mapIndex === "number") ? mapIndex : (STATE.mapbox.activeIndex || 0);
    if (idx < 0 || idx >= maps.length) idx = 0;
    return maps[idx] || null;
  }

  function getLeafletMap(mapIndex) {
    const maps = STATE.leaflet.maps || [];
    if (!maps.length) return null;
    let idx = (typeof mapIndex === "number") ? mapIndex : (STATE.leaflet.activeIndex || 0);
    if (idx < 0 || idx >= maps.length) idx = 0;
    return maps[idx] || null;
  }

  // ==========================================================
  // Network capture (JSON/GeoJSON sniff) - works when pins are canvas-only
  // ==========================================================
  function isNum(x) {
    return typeof x === "number" && Number.isFinite(x);
  }

  function pickPropsShallow(obj) {
    try {
      if (!obj || typeof obj !== "object") return null;
      const out = {};
      const keys = [
        "id","name","title","label","address","addr","street","city","state","zip","postcode","country",
        "phone","email","website","url"
      ];
      for (const k of keys) {
        const v = obj[k];
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = v;
      }
      // also allow obj.properties (common in GeoJSON-ish structures)
      if (obj.properties && typeof obj.properties === "object") {
        const p = obj.properties;
        for (const k of Object.keys(p).slice(0, 40)) {
          const v = p[k];
          if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[`properties.${k}`] = v;
        }
      }
      return Object.keys(out).length ? out : null;
    } catch {
      return null;
    }
  }

  function pushNetPoint(lat, lng, properties, sourceUrl) {
    try {
      if (!isNum(lat) || !isNum(lng)) return;

      // basic sanity
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return;

      const key =
        `${lng.toFixed(6)},${lat.toFixed(6)}|` +
        (properties ? JSON.stringify(properties).slice(0, 200) : "");

      if (STATE.net.seen.has(key)) return;
      STATE.net.seen.add(key);

      STATE.net.points.push({
        ts: Date.now(),
        lat,
        lng,
        properties: properties || null,
        sourceUrl: sourceUrl || null
      });

      if (STATE.net.points.length > STATE.net.maxPoints) {
        STATE.net.points.shift();
      }
    } catch {}
  }

  function extractPointsFromJson(root, sourceUrl) {
    // Iterative walk with limits to avoid freezing pages
    const maxNodes = 25000;
    const maxDepth = 10;
    let nodes = 0;

    const stack = [{ v: root, d: 0 }];
    const seenObj = new Set();

    while (stack.length) {
      const { v, d } = stack.pop();
      nodes++;
      if (nodes > maxNodes) break;
      if (d > maxDepth) continue;
      if (v == null) continue;

      if (typeof v === "object") {
        if (seenObj.has(v)) continue;
        seenObj.add(v);

        // GeoJSON FeatureCollection
        if (v.type === "FeatureCollection" && Array.isArray(v.features)) {
          for (const f of v.features) stack.push({ v: f, d: d + 1 });
          continue;
        }

        // GeoJSON Feature (or similar)
        if (v.type === "Feature" && v.geometry && v.geometry.type === "Point" && Array.isArray(v.geometry.coordinates)) {
          const c = v.geometry.coordinates;
          if (isNum(c[0]) && isNum(c[1])) pushNetPoint(c[1], c[0], v.properties || null, sourceUrl);
        }

        // Any object with geometry Point coordinates
        if (v.geometry && v.geometry.type === "Point" && Array.isArray(v.geometry.coordinates)) {
          const c = v.geometry.coordinates;
          if (isNum(c[0]) && isNum(c[1])) pushNetPoint(c[1], c[0], v.properties || null, sourceUrl);
        }

        // Lat/Lng object patterns
        const latKeys = ["lat", "latitude"];
        const lngKeys = ["lng", "lon", "long", "longitude"];

        let lat = null, lng = null;
        for (const lk of latKeys) if (isNum(v[lk])) { lat = v[lk]; break; }
        for (const gk of lngKeys) if (isNum(v[gk])) { lng = v[gk]; break; }

        if (lat != null && lng != null) {
          pushNetPoint(lat, lng, pickPropsShallow(v), sourceUrl);
        }

        // Walk children
        if (Array.isArray(v)) {
          for (let i = 0; i < v.length; i++) stack.push({ v: v[i], d: d + 1 });
        } else {
          for (const k of Object.keys(v)) stack.push({ v: v[k], d: d + 1 });
        }
      }
    }
  }

  function hookNetworkSnifferOnce() {
    if (STATE.net.hooked) return;
    STATE.net.hooked = true;

    // fetch
    try {
      const origFetch = window.fetch;
      if (typeof origFetch === "function") {
        window.fetch = async (...args) => {
          const res = await origFetch(...args);
          try {
            const clone = res.clone();
            const ct = (clone.headers.get("content-type") || "").toLowerCase();
            const url = (args && args[0] && (typeof args[0] === "string" ? args[0] : args[0].url)) || "";

            if (ct.includes("application/json") || ct.includes("geo+json") || /\.json(\?|$)/i.test(url) || /\.geojson(\?|$)/i.test(url)) {
              const text = await clone.text();
              if (text && text.length <= 5_000_000) {
                try {
                  const json = JSON.parse(text);
                  extractPointsFromJson(json, url);
                } catch {}
              }
            }
          } catch {}
          return res;
        };
        log("Network sniffer: fetch patched");
      }
    } catch (e) {
      log("Network sniffer fetch patch error: " + e);
    }

    // XHR
    try {
      const OrigXHR = window.XMLHttpRequest;
      if (OrigXHR && OrigXHR.prototype && !OrigXHR.prototype.__mps_xhr_patched) {
        OrigXHR.prototype.__mps_xhr_patched = true;

        const origOpen = OrigXHR.prototype.open;
        const origSend = OrigXHR.prototype.send;

        OrigXHR.prototype.open = function (method, url, ...rest) {
          try { this.__mps_url = url; } catch {}
          return origOpen.call(this, method, url, ...rest);
        };

        OrigXHR.prototype.send = function (...args) {
          try {
            this.addEventListener("load", () => {
              try {
                const url = this.__mps_url || "";
                const ct = (this.getResponseHeader("content-type") || "").toLowerCase();

                if (ct.includes("application/json") || ct.includes("geo+json") || /\.json(\?|$)/i.test(url) || /\.geojson(\?|$)/i.test(url)) {
                  const text = this.responseType && this.responseType !== "text" ? null : this.responseText;
                  if (text && text.length <= 5_000_000) {
                    try {
                      const json = JSON.parse(text);
                      extractPointsFromJson(json, url);
                    } catch {}
                  }
                }
              } catch {}
            });
          } catch {}
          return origSend.call(this, ...args);
        };

        log("Network sniffer: XHR patched");
      }
    } catch (e) {
      log("Network sniffer XHR patch error: " + e);
    }
  }

  hookNetworkSnifferOnce();

  // ==========================================================
  // Mapbox / MapLibre Hook
  // ==========================================================
  function hookMapboxLikeIfPresent() {
    try {
      const libs = [];
      if (window.mapboxgl && window.mapboxgl.Map) libs.push({ name: "mapboxgl", lib: window.mapboxgl });
      if (window.maplibregl && window.maplibregl.Map) libs.push({ name: "maplibregl", lib: window.maplibregl });
      if (!libs.length) return;

      for (const { name, lib } of libs) {
        if (lib.Map && lib.Map.prototype && lib.Map.prototype.__mps_hooked) continue;

        const OrigMap = lib.Map;
        if (!OrigMap) continue;

        try { OrigMap.prototype.__mps_hooked = true; } catch {}
        STATE.mapbox.hooked = true;

        lib.Map = class MPS_Map extends OrigMap {
          constructor(...args) {
            super(...args);
            try {
              this.__mps_lib = name;
              STATE.mapbox.maps.push(this);
            } catch {}
          }
        };

        // keep prototype chain stable
        lib.Map.prototype = OrigMap.prototype;
        Object.setPrototypeOf(lib.Map, OrigMap);

        log(`${name} hook installed`);
      }
    } catch (e) {
      log("Mapbox/MapLibre hook error: " + e);
    }
  }

  // ==========================================================
  // Leaflet Hook
  // ==========================================================
  function hookLeafletIfPresent() {
    try {
      const L = window.L;
      if (!L || STATE.leaflet.hooked) return;

      STATE.leaflet.hooked = true;
      log("Leaflet hook installing");

      if (typeof L.map === "function") {
        const origMap = L.map;
        L.map = function (...args) {
          const m = origMap.apply(this, args);
          try { STATE.leaflet.maps.push(m); } catch {}
          return m;
        };
      }

      const markerSet = new Set();

      function patchMarkerObj(m) {
        try {
          if (!m || markerSet.has(m)) return;
          markerSet.add(m);

          if (typeof m.bindPopup === "function") {
            const origBind = m.bindPopup;
            m.bindPopup = function (content, opts) {
              try {
                m.__mps = m.__mps || {};
                if (typeof content === "string") m.__mps.boundPopupHtml = content;
                else if (content?.outerHTML) m.__mps.boundPopupHtml = content.outerHTML;
                else if (content?.innerHTML) m.__mps.boundPopupHtml = content.innerHTML;
                else m.__mps.boundPopupHtml = String(content);
              } catch {}
              return origBind.call(this, content, opts);
            };
          }

          if (typeof m.bindTooltip === "function") {
            const origTooltip = m.bindTooltip;
            m.bindTooltip = function (content, opts) {
              try {
                m.__mps = m.__mps || {};
                if (typeof content === "string") m.__mps.boundTooltipHtml = content;
                else if (content?.outerHTML) m.__mps.boundTooltipHtml = content.outerHTML;
                else if (content?.innerHTML) m.__mps.boundTooltipHtml = content.innerHTML;
                else m.__mps.boundTooltipHtml = String(content);
              } catch {}
              return origTooltip.call(this, content, opts);
            };
          }

          STATE.leaflet.markers.push(m);
        } catch {}
      }

      if (typeof L.marker === "function") {
        const origMarker = L.marker;
        L.marker = function (latlng, options) {
          const m = origMarker.call(this, latlng, options);
          patchMarkerObj(m);
          return m;
        };
      }

      if (typeof L.circleMarker === "function") {
        const origCircle = L.circleMarker;
        L.circleMarker = function (latlng, options) {
          const m = origCircle.call(this, latlng, options);
          patchMarkerObj(m);
          return m;
        };
      }

      if (L.Map && L.Map.prototype && !L.Map.prototype.__mps_addLayerPatched) {
        L.Map.prototype.__mps_addLayerPatched = true;
        const origAddLayer = L.Map.prototype.addLayer;
        L.Map.prototype.addLayer = function (layer) {
          try {
            if (layer && typeof layer.getLatLng === "function") patchMarkerObj(layer);
            if (layer && typeof layer.getLayers === "function") {
              try { layer.getLayers().forEach(patchMarkerObj); } catch {}
            }
            if (layer && typeof layer.getAllChildMarkers === "function") {
              try { STATE.leaflet.clusterGroups.push(layer); } catch {}
            }
          } catch {}
          return origAddLayer.call(this, layer);
        };
      }

      log("Leaflet hook installed");
    } catch (e) {
      log("Leaflet hook error: " + e);
    }
  }

  // Poll for libs (Mapbox/MapLibre/Leaflet may load later)
  setInterval(() => {
    hookMapboxLikeIfPresent();
    hookLeafletIfPresent();
  }, 800);

  // ==========================================================
  // Mapbox-like RPC methods
  // ==========================================================
  function simplifyMapboxFeature(f) {
    try {
      return {
        id: f.id ?? null,
        layerId: f.layer?.id ?? null,
        source: f.source ?? null,
        sourceLayer: f.sourceLayer ?? null,
        geometry: f.geometry ?? null,
        properties: f.properties ?? null
      };
    } catch {
      return {};
    }
  }

  async function mb_pick({ clientX, clientY, mapIndex }) {
    const maps = STATE.mapbox.maps || [];
    if (!maps.length) return { ok: false, reason: "No Mapbox/MapLibre maps." };

    let idx =
      typeof mapIndex === "number"
        ? mapIndex
        : pickMapIndexByPoint(maps, (m) => m.getCanvasContainer().getBoundingClientRect(), clientX, clientY);

    if (idx < 0) idx = STATE.mapbox.activeIndex || 0;
    if (idx < 0 || idx >= maps.length) idx = 0;

    STATE.mapbox.activeIndex = idx;
    const map = getMapbox(idx);
    if (!map) return { ok: false, reason: "No active map." };

    const rect = map.getCanvasContainer().getBoundingClientRect();
    const point = [clientX - rect.left, clientY - rect.top];

    const feats = map.queryRenderedFeatures(point) || [];
    if (!feats.length) return { ok: false, reason: "No feature at click." };

    const preferred = feats.filter((f) => {
      const lt = f.layer?.type;
      return (lt === "symbol" || lt === "circle") && f.geometry?.type === "Point";
    });

    const chosen = (preferred.length ? preferred : feats)[0];
    const layers = Array.from(new Set((preferred.length ? preferred : feats).map((f) => f.layer?.id).filter(Boolean)));

    return { ok: true, mapIndex: idx, point, layers, pickedFeature: simplifyMapboxFeature(chosen) };
  }

  function mb_get_state({ mapIndex } = {}) {
    if (typeof mapIndex === "number") STATE.mapbox.activeIndex = mapIndex;
    const map = getMapbox(mapIndex);
    if (!map) return { ok: false, reason: "No map." };

    const z = map.getZoom();
    const minZoom = map.getMinZoom ? map.getMinZoom() : 0;
    const maxZoom = map.getMaxZoom ? map.getMaxZoom() : 22;

    const b = map.getBounds();
    const bounds = { sw: [b.getWest(), b.getSouth()], ne: [b.getEast(), b.getNorth()] };

    const mb = map.getMaxBounds ? map.getMaxBounds() : null;
    const maxBounds = mb ? { sw: [mb.getWest(), mb.getSouth()], ne: [mb.getEast(), mb.getNorth()] } : null;

    const c = map.getCenter();
    const center = [c.lng, c.lat];

    return { ok: true, mapIndex: STATE.mapbox.activeIndex || 0, zoom: z, minZoom, maxZoom, center, bounds, maxBounds };
  }

  function mb_list_maps() {
    const maps = STATE.mapbox.maps || [];
    const out = [];
    for (let i = 0; i < maps.length; i++) {
      const m = maps[i];
      if (!m) continue;
      let center = null, zoom = null, size = null, styleName = null;
      try { const c = m.getCenter(); center = [c.lng, c.lat]; } catch {}
      try { zoom = m.getZoom(); } catch {}
      try {
        const r = m.getCanvasContainer().getBoundingClientRect();
        size = { width: r.width, height: r.height, left: r.left, top: r.top };
      } catch {}
      try { const s = m.getStyle(); styleName = s?.name || s?.sprite || null; } catch {}
      out.push({ index: i, center, zoom, size, style: styleName, lib: m.__mps_lib || null });
    }
    return { ok: true, activeIndex: STATE.mapbox.activeIndex || 0, mapCount: maps.length, maps: out };
  }

  function mb_set_active_map({ mapIndex }) {
    const maps = STATE.mapbox.maps || [];
    if (!maps.length) return { ok: false, reason: "No maps" };
    let idx = Number(mapIndex);
    if (!Number.isFinite(idx) || idx < 0 || idx >= maps.length) idx = 0;
    STATE.mapbox.activeIndex = idx;
    return { ok: true, activeIndex: idx, mapCount: maps.length };
  }

  async function mb_set_view({ center, zoom, mapIndex }) {
    if (typeof mapIndex === "number") STATE.mapbox.activeIndex = mapIndex;
    const map = getMapbox(mapIndex);
    if (!map) return { ok: false, reason: "No map." };
    try { map.jumpTo({ center, zoom }); } catch (e) { return { ok: false, reason: String(e) }; }
    return { ok: true };
  }

  async function mb_pan_by_px({ dx, dy, mapIndex }) {
    if (typeof mapIndex === "number") STATE.mapbox.activeIndex = mapIndex;
    const map = getMapbox(mapIndex);
    if (!map) return { ok: false, reason: "No map." };
    try { map.panBy([dx, dy], { duration: 0 }); } catch (e) { return { ok: false, reason: String(e) }; }
    return { ok: true };
  }

  function mb_get_visible_features({ layers, excludeClusters, mapIndex }) {
    if (typeof mapIndex === "number") STATE.mapbox.activeIndex = mapIndex;
    const map = getMapbox(mapIndex);
    if (!map) return { ok: false, reason: "No map." };

    const c = map.getCanvas();
    const w = c.width || c.clientWidth || 0;
    const h = c.height || c.clientHeight || 0;
    const bbox = [[0, 0], [w, h]];
    const opts = layers?.length ? { layers } : undefined;

    const feats = map.queryRenderedFeatures(bbox, opts) || [];
    const out = [];
    const seen = new Set();

    for (const f of feats) {
      if (!f?.geometry || f.geometry.type !== "Point") continue;
      if (excludeClusters && f.properties && (f.properties.cluster || f.properties.point_count)) continue;

      const id = f.id ?? null;
      const coords = f.geometry.coordinates;
      const key = `${id ?? ""}:${coords?.[0] ?? ""}:${coords?.[1] ?? ""}:${f.layer?.id ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);

      out.push({
        id,
        layerId: f.layer?.id ?? null,
        source: f.source ?? null,
        coords: Array.isArray(coords) ? coords.slice(0, 2) : null,
        properties: f.properties ?? {}
      });
    }
    return { ok: true, count: out.length, features: out };
  }

  async function mb_extract_all_sources({ mapIndex } = {}) {
    if (typeof mapIndex === "number") STATE.mapbox.activeIndex = mapIndex;
    const map = getMapbox(mapIndex);
    if (!map) return { ok: false, reason: "No map found" };

    let style;
    try { style = map.getStyle(); } catch { style = null; }
    if (!style?.sources) return { ok: false, reason: "No style sources" };

    const out = [];
    for (const [id, src] of Object.entries(style.sources)) {
      try {
        if (src?.type === "geojson" && src.data) {
          const data = src.data;
          const features =
            data?.type === "FeatureCollection" ? data.features : (data?.type === "Feature" ? [data] : []);
          for (const f of features) {
            if (!f?.geometry) continue;
            out.push({ sourceId: id, geometry: f.geometry, properties: f.properties || {} });
          }
        }
      } catch {}
    }
    return { ok: true, count: out.length, data: out };
  }

  // ==========================================================
  // Leaflet RPC methods
  // ==========================================================
  function lf_detect({ mapIndex, clientX, clientY } = {}) {
    if (typeof mapIndex === "number") STATE.leaflet.activeIndex = mapIndex;

    if (typeof clientX === "number" && typeof clientY === "number") {
      const maps = STATE.leaflet.maps || [];
      const idx = pickMapIndexByPoint(maps, (m) => m.getContainer().getBoundingClientRect(), clientX, clientY);
      if (idx >= 0) STATE.leaflet.activeIndex = idx;
    }

    const map = getLeafletMap();
    return {
      ok: true,
      hooked: STATE.leaflet.hooked,
      mapCount: STATE.leaflet.maps.length,
      activeIndex: STATE.leaflet.activeIndex || 0,
      markerCount: STATE.leaflet.markers.length,
      clusterCount: STATE.leaflet.clusterGroups.length,
      hasMap: !!map
    };
  }

  function lf_list_maps() {
    const maps = STATE.leaflet.maps || [];
    const out = [];
    for (let i = 0; i < maps.length; i++) {
      const m = maps[i];
      if (!m) continue;
      let center = null, zoom = null, size = null;
      try { const c = m.getCenter(); center = [c.lng, c.lat]; } catch {}
      try { zoom = m.getZoom(); } catch {}
      try {
        const r = m.getContainer().getBoundingClientRect();
        size = { width: r.width, height: r.height, left: r.left, top: r.top };
      } catch {}
      out.push({ index: i, center, zoom, size });
    }
    return { ok: true, activeIndex: STATE.leaflet.activeIndex || 0, mapCount: maps.length, maps: out };
  }

  function lf_set_active_map({ mapIndex }) {
    const maps = STATE.leaflet.maps || [];
    if (!maps.length) return { ok: false, reason: "No Leaflet maps" };
    let idx = Number(mapIndex);
    if (!Number.isFinite(idx) || idx < 0 || idx >= maps.length) idx = 0;
    STATE.leaflet.activeIndex = idx;
    return { ok: true, activeIndex: idx, mapCount: maps.length };
  }

  function collectMarkersFromLayer(layer, set) {
    try {
      if (!layer) return;
      if (typeof layer.getLatLng === "function") set.add(layer);
      if (typeof layer.getAllChildMarkers === "function") {
        try { layer.getAllChildMarkers().forEach((m) => set.add(m)); } catch {}
      }
      if (typeof layer.getLayers === "function") {
        try { layer.getLayers().forEach((l) => collectMarkersFromLayer(l, set)); } catch {}
      }
    } catch {}
  }

  function lf_get_markers({ mapIndex } = {}) {
    if (typeof mapIndex === "number") STATE.leaflet.activeIndex = mapIndex;
    const map = getLeafletMap(mapIndex);
    if (!map) return { ok: false, reason: "No Leaflet map" };

    const markerSet = new Set();

    try {
      (STATE.leaflet.markers || []).forEach((m) => {
        try { if (m && m._map && m._map !== map) return; } catch {}
        markerSet.add(m);
      });
    } catch {}

    try {
      (STATE.leaflet.clusterGroups || []).forEach((g) => {
        try { if (g && g._map && g._map !== map) return; } catch {}
        collectMarkersFromLayer(g, markerSet);
      });
    } catch {}

    try {
      if (typeof map.eachLayer === "function") map.eachLayer((l) => collectMarkersFromLayer(l, markerSet));
    } catch {}

    const out = [];
    Array.from(markerSet).forEach((m, i) => {
      if (!m || typeof m.getLatLng !== "function") return;
      let ll = null;
      try { ll = m.getLatLng(); } catch {}
      const title = m?.options?.title || m?.options?.alt || null;
      let tooltipLive = null;
      try {
        const t = m.getTooltip?.();
        tooltipLive = t?.getContent?.() ?? null;
      } catch {}
      out.push({
        index: i,
        lat: ll?.lat ?? null,
        lng: ll?.lng ?? null,
        title: title ? String(title) : null,
        boundPopupHtml: m.__mps?.boundPopupHtml ?? null,
        boundTooltipHtml: m.__mps?.boundTooltipHtml ?? null,
        tooltipContent: tooltipLive != null ? String(tooltipLive) : null
      });
    });

    STATE.leaflet.__mps_lastMarkersByMapIndex = STATE.leaflet.__mps_lastMarkersByMapIndex || {};
    STATE.leaflet.__mps_lastMarkersByMapIndex[String(STATE.leaflet.activeIndex || 0)] = Array.from(markerSet);

    return { ok: true, activeIndex: STATE.leaflet.activeIndex || 0, markers: out, markerCount: out.length };
  }

  async function lf_click_marker({ index, mapIndex }) {
    if (typeof mapIndex === "number") STATE.leaflet.activeIndex = mapIndex;
    const map = getLeafletMap(mapIndex);
    const idx = STATE.leaflet.activeIndex || 0;
    const stash = STATE.leaflet.__mps_lastMarkersByMapIndex || {};
    const arr = stash[String(idx)] || [];
    const m = arr[index];
    if (!m) return { ok: false, reason: "Marker not found" };

    try { map?.panTo?.(m.getLatLng(), { animate: false }); } catch {}
    try { m.fire?.("click"); } catch {}
    try { m.openPopup?.(); } catch {}

    return { ok: true };
  }

  async function lf_pan_by_px({ dx, dy, mapIndex }) {
    if (typeof mapIndex === "number") STATE.leaflet.activeIndex = mapIndex;
    const map = getLeafletMap(mapIndex);
    if (!map) return { ok: false, reason: "No Leaflet map" };
    try { map.panBy([dx, dy], { animate: false }); } catch (e) { return { ok: false, reason: String(e) }; }
    return { ok: true };
  }

  // ==========================================================
  // Network RPC methods
  // ==========================================================
  function net_get_points() {
    return { ok: true, count: STATE.net.points.length, points: STATE.net.points.slice(-20000) };
  }

  function net_clear_points() {
    try {
      STATE.net.points = [];
      STATE.net.seen = new Set();
    } catch {}
    return { ok: true };
  }

  // ==========================================================
  // RPC Listener
  // ==========================================================
  window.addEventListener("message", async (ev) => {
    if (ev.source !== window) return;
    const msg = ev.data;
    if (!msg || msg.__mps_rpc_req !== true) return;

    const { id, method, params } = msg;
    const respond = (ok, result, error) => window.postMessage({ __mps_rpc_res: true, id, ok, result, error }, "*");

    try {
      if (method === "detect") {
        respond(true, {
          mapboxHooked: STATE.mapbox.hooked,
          mapCount: STATE.mapbox.maps.length,
          mapboxActiveIndex: STATE.mapbox.activeIndex || 0,
          leafletHooked: STATE.leaflet.hooked,
          leafletMaps: STATE.leaflet.maps.length,
          leafletActiveIndex: STATE.leaflet.activeIndex || 0,
          leafletMarkers: STATE.leaflet.markers.length,
          netPoints: STATE.net.points.length,
          logs: STATE.logs.slice(-25)
        }, null);
        return;
      }

      // Mapbox-like
      if (method === "mb_pick") return respond(true, await mb_pick(params), null);
      if (method === "mb_get_state") return respond(true, mb_get_state(params), null);
      if (method === "mb_list_maps") return respond(true, mb_list_maps(), null);
      if (method === "mb_set_active_map") return respond(true, mb_set_active_map(params), null);
      if (method === "mb_set_view") return respond(true, await mb_set_view(params), null);
      if (method === "mb_pan_by_px") return respond(true, await mb_pan_by_px(params), null);
      if (method === "mb_get_visible_features") return respond(true, mb_get_visible_features(params), null);
      if (method === "mb_extract_all_sources") return respond(true, await mb_extract_all_sources(params), null);

      // Leaflet
      if (method === "lf_detect") return respond(true, lf_detect(params), null);
      if (method === "lf_list_maps") return respond(true, lf_list_maps(), null);
      if (method === "lf_set_active_map") return respond(true, lf_set_active_map(params), null);
      if (method === "lf_get_markers") return respond(true, lf_get_markers(params), null);
      if (method === "lf_click_marker") return respond(true, await lf_click_marker(params), null);
      if (method === "lf_pan_by_px") return respond(true, await lf_pan_by_px(params), null);

      // Network
      if (method === "net_get_points") return respond(true, net_get_points(), null);
      if (method === "net_clear_points") return respond(true, net_clear_points(), null);

      respond(false, null, "Unknown method: " + method);
    } catch (e) {
      respond(false, null, String(e));
    }
  });
})();
