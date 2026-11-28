// Browser behaviour for TerritoryLayer: mode switching, filters (shared with
// the tests via filter.ts), MapLibre markers and case selection. Reads only
// the JSON the page embedded — no network requests besides basemap tiles.
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { CATALUNYA_OUTLINE } from "../../data/catalunya-outline";
import { matchCase, matchRegen, type CaseIndexEntry, type Criteria } from "./filter";

type Mode = "regen" | "pressures" | "both";
const MODES: Mode[] = ["regen", "pressures", "both"];
const STORE_KEY = "rc2-territory-mode";

interface CaseMarker {
    caseId: string;
    locId: string;
    title: string;
    label: string;
    lat: number;
    lng: number;
    precision: "exact" | "approximate" | "municipality";
    synthetic: boolean;
}
interface RegenMarker {
    id: string;
    name: string;
    lat: number;
    lng: number;
    place: string;
    comarca: string;
    text: string;
    synthetic: boolean;
}

const tr = (key: string, vars?: Record<string, string | number>) =>
    (window as any).rc2I18n?.t?.(key, vars) || key;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function readMode(): Mode {
    const fromUrl = new URLSearchParams(location.search).get("mode") as Mode | null;
    if (fromUrl && MODES.includes(fromUrl)) return fromUrl;
    try {
        const s = localStorage.getItem(STORE_KEY) as Mode | null;
        if (s && MODES.includes(s)) return s;
    } catch {}
    return "both";
}

export function initTerritory() {
    const root = document.querySelector<HTMLElement>(".terr");
    if (!root) return;
    const mapEl = document.getElementById("terr-map")!;
    const listEl = root.querySelector<HTMLElement>("[data-terr-index]")!;
    const form = root.querySelector<HTMLFormElement>("[data-terr-filters]")!;
    const countEl = root.querySelector<HTMLElement>("[data-terr-count]")!;
    const emptyEl = root.querySelector<HTMLElement>("[data-terr-empty]")!;
    const index: CaseIndexEntry[] = JSON.parse(listEl.dataset.terrIndex || "[]");
    const caseMarkers: CaseMarker[] = JSON.parse(mapEl.dataset.cases || "[]");
    const regenMarkers: RegenMarker[] = JSON.parse(mapEl.dataset.regen || "[]");
    const total = index.length;

    let mode: Mode = readMode();
    let map: maplibregl.Map | null = null;
    const caseEls = new Map<string, HTMLElement[]>();
    const caseMlMarkers = new Map<string, maplibregl.Marker[]>();
    const regenEls = new Map<string, HTMLElement>();
    let criteria: Criteria = { q: "", sector: "", area: "", activity: "", evidence: "" };

    // ---------- mode ----------
    const radios = Array.from(root.querySelectorAll<HTMLInputElement>('input[name="terr-mode"]'));
    const applyBasemapTone = () => {
        if (!map || !map.getLayer("osm")) return;
        const dark = mode !== "regen";
        map.setPaintProperty("osm", "raster-saturation", dark ? -0.85 : 0);
        map.setPaintProperty("osm", "raster-brightness-max", dark ? 0.42 : 1);
        map.setPaintProperty("osm", "raster-contrast", dark ? 0.1 : 0);
        if (map.getLayer("catalunya-outline"))
            map.setPaintProperty("catalunya-outline", "line-color", dark ? "rgba(236,231,222,0.55)" : "rgba(34,26,18,0.5)");
    };
    const setMode = (next: Mode, persist = true) => {
        mode = next;
        document.documentElement.dataset.territoryMode = next;
        radios.forEach((r) => (r.checked = r.value === next));
        if (persist) {
            try { localStorage.setItem(STORE_KEY, next); } catch {}
            const u = new URL(location.href);
            u.searchParams.set("mode", next);
            history.replaceState(null, "", u);
        }
        applyBasemapTone();
        applyFilters();
    };
    radios.forEach((r) => r.addEventListener("change", () => r.checked && setMode(r.value as Mode)));

    // ---------- filters ----------
    const readCriteria = (): Criteria => {
        const fd = new FormData(form);
        return {
            q: String(fd.get("q") ?? ""),
            sector: String(fd.get("sector") ?? ""),
            area: String(fd.get("area") ?? ""),
            activity: String(fd.get("activity") ?? ""),
            evidence: String(fd.get("evidence") ?? ""),
        };
    };
    function applyFilters() {
        let shown = 0;
        for (const e of index) {
            const ok = matchCase(e, criteria);
            if (ok) shown++;
            const li = listEl.querySelector<HTMLElement>(`[data-case-id="${CSS.escape(e.id)}"]`);
            if (li) li.hidden = !ok;
            for (const el of caseEls.get(e.id) ?? []) el.hidden = !ok || mode === "regen";
        }
        for (const r of regenMarkers) {
            const ok = matchRegen(r, criteria);
            const el = regenEls.get(r.id);
            if (el) el.hidden = !ok || mode === "pressures";
            const li = root!.querySelector<HTMLElement>(`[data-regen-id="${CSS.escape(r.id)}"]`);
            if (li) li.hidden = !ok;
        }
        countEl.textContent = tr("terr.filter.count", { shown, total });
        emptyEl.hidden = !(total > 0 && shown === 0);
    }
    form.addEventListener("input", () => { criteria = readCriteria(); applyFilters(); });
    form.addEventListener("change", () => { criteria = readCriteria(); applyFilters(); });
    form.addEventListener("reset", () => setTimeout(() => { criteria = readCriteria(); applyFilters(); }, 0));

    // ---------- selection ----------
    const selectCase = (id: string, opts: { fromMap?: boolean } = {}) => {
        listEl.querySelectorAll(".terr-case.is-selected").forEach((el) => el.classList.remove("is-selected"));
        const li = listEl.querySelector<HTMLElement>(`[data-case-id="${CSS.escape(id)}"]`);
        if (!li || li.hidden) return;
        li.classList.add("is-selected");
        const det = li.querySelector("details");
        if (det) det.open = true;
        if (opts.fromMap) {
            li.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
            li.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
        }
    };
    root.addEventListener("click", (ev) => {
        const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-show-on-map]");
        if (!btn || !map) return;
        const id = btn.dataset.showOnMap!;
        const ms = caseMlMarkers.get(id) ?? [];
        if (!ms.length) return;
        const ll = ms[0].getLngLat();
        const opts = { center: ll, zoom: Math.max(map.getZoom(), 10) };
        reducedMotion() ? map.jumpTo(opts) : map.flyTo(opts);
        if (mode === "regen") setMode("both");
        ms[0].togglePopup();
        mapEl.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
        caseEls.get(id)?.[0]?.focus({ preventScroll: true });
    });

    // ---------- map ----------
    const failed = document.getElementById("terr-map-failed")!;
    let failShown = false;
    const showFail = () => {
        if (failShown) return;
        failShown = true;
        failed.hidden = false;
    };
    try {
        map = new maplibregl.Map({
            container: mapEl,
            style: {
                version: 8,
                sources: {
                    osm: {
                        type: "raster",
                        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
                        tileSize: 256,
                        attribution: "&copy; OpenStreetMap contributors",
                    },
                },
                layers: [{ id: "osm", type: "raster", source: "osm" }],
            },
            center: [1.75, 41.6],
            zoom: 7,
            dragRotate: false,
            attributionControl: { compact: true },
            fadeDuration: reducedMotion() ? 0 : 300,
        });
    } catch (e) {
        // e.g. WebGL unavailable — the list stays fully usable.
        showFail();
        mapEl.hidden = true;
        map = null;
    }

    if (map) {
        const m = map;
        m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-left");
        m.on("error", (e: any) => {
            // Tile/network errors: tell the user once; markers and list still work.
            if (e?.sourceId === "osm" || /tile|fetch|network/i.test(String(e?.error?.message ?? ""))) showFail();
        });
        m.once("load", () => {
            m.addSource("catalunya-outline", { type: "geojson", data: CATALUNYA_OUTLINE as any });
            m.addLayer({ id: "catalunya-outline", type: "line", source: "catalunya-outline", paint: { "line-color": "rgba(34,26,18,0.5)", "line-width": 1.4 } });
            applyBasemapTone();
        });

        for (const r of regenMarkers) {
            const el = document.createElement("button");
            el.type = "button";
            el.className = "terr-marker-regen";
            el.setAttribute("aria-label", `${r.name} — ${tr("terr.legend.regen")}`);
            el.style.cssText = "width:16px;height:16px;padding:0;border-radius:50%;cursor:pointer;background:var(--terr-regen);border:2px solid var(--paper);box-shadow:0 0 0 1px var(--terr-regen),0 1px 4px rgba(0,0,0,.4)";
            const popup = new maplibregl.Popup({ offset: 12, closeButton: true, maxWidth: "280px" }).setHTML(
                `<div style="padding:.6rem .8rem;font-family:var(--sans)"><div style="font-family:var(--serif);font-size:1rem">${esc(r.name)}</div><div style="font-size:.8rem;color:var(--text-muted)">${esc(r.place)}</div></div>`,
            );
            new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([r.lng, r.lat]).setPopup(popup).addTo(m);
            regenEls.set(r.id, el);
        }

        for (const c of caseMarkers) {
            const approx = c.precision !== "exact";
            const el = document.createElement("button");
            el.type = "button";
            el.className = "terr-marker-case";
            el.dataset.caseId = c.caseId;
            el.dataset.precision = c.precision;
            el.setAttribute("aria-label", `${c.title} — ${tr(`terr.precision.${c.precision}`)}`);
            el.style.cssText = "width:24px;height:24px;padding:0;background:transparent;border:0;cursor:pointer;position:relative";
            const d = document.createElement("span");
            d.style.cssText = [
                "position:absolute;inset:4px;transform:rotate(45deg);display:block",
                approx
                    ? "background:var(--paper);border:2px solid var(--terr-case)"
                    : "background:var(--terr-case);border:2px solid var(--paper);box-shadow:0 0 0 1px var(--terr-case),0 1px 5px rgba(0,0,0,.5)",
            ].join(";");
            if (!approx) {
                const f = document.createElement("span");
                f.style.cssText = "position:absolute;left:50%;top:-2px;bottom:-2px;width:2px;background:var(--paper);transform:translateX(-50%) rotate(-25deg)";
                d.appendChild(f);
            }
            el.appendChild(d);
            if (approx) {
                // a dashed halo marks "somewhere around here", not a point
                const halo = document.createElement("span");
                halo.style.cssText = "position:absolute;inset:-9px;border-radius:50%;border:1.5px dashed var(--terr-case);pointer-events:none";
                el.appendChild(halo);
            }
            const warn = c.precision === "municipality" ? `<p style="margin:.35rem 0 0;font-size:.78rem;border:1px dashed var(--terr-case);padding:.25rem .4rem">${esc(tr("terr.case.pinWarning"))}</p>` : "";
            const popup = new maplibregl.Popup({ offset: 16, closeButton: true, maxWidth: "300px" }).setHTML(
                `<div style="padding:.6rem .8rem;font-family:var(--sans)">
                    ${c.synthetic ? `<div style="font-family:var(--mono);font-size:.6rem;text-transform:uppercase">${esc(tr("terr.badge.synthetic"))}</div>` : ""}
                    <div style="font-family:var(--serif);font-size:1rem;line-height:1.25">${esc(c.title)}</div>
                    <div style="font-size:.78rem;color:var(--text-muted)">${esc(c.label)} · ${esc(tr(`terr.precision.${c.precision}`))}</div>${warn}
                </div>`,
            );
            const mk = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([c.lng, c.lat]).setPopup(popup).addTo(m);
            el.addEventListener("click", () => selectCase(c.caseId, { fromMap: true }));
            caseEls.set(c.caseId, [...(caseEls.get(c.caseId) ?? []), el]);
            caseMlMarkers.set(c.caseId, [...(caseMlMarkers.get(c.caseId) ?? []), mk]);
        }
    }

    // Re-translate dynamic strings when the language switcher is used.
    document.addEventListener("click", (e) => {
        if (!(e.target as HTMLElement).closest?.("[data-lang-btn]")) return;
        setTimeout(() => {
            mapEl.setAttribute("aria-label", tr("terr.map.label"));
            const lo = root.querySelector<HTMLElement>("[data-terr-listonly]");
            if (lo) lo.textContent = tr("terr.map.listOnlyCount", { n: lo.dataset.terrListonly! });
            for (const [id, els] of caseEls) {
                const cm = caseMarkers.find((c) => c.caseId === id)!;
                els.forEach((el) => el.setAttribute("aria-label", `${cm.title} — ${tr(`terr.precision.${el.dataset.precision}`)}`));
            }
            applyFilters();
        }, 0);
    });

    setMode(mode, false);
    (window as any).__terr = { setMode, getMode: () => mode };
}
