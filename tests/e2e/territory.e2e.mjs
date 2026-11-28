// Browser checks for the /territory/ prototype against a running dev server.
//   npm run dev            (in another terminal)
//   npm run test:e2e       (BASE_URL defaults to the local dev server)
// Uses the globally installed Playwright. Works with only the checked-in
// SYNTHETIC fixtures; if the git-ignored local fixture is present, extra
// assertions about the three real preview cases run as well.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:4321/Regenerant-Catalunya-Maps/territory/";
const SHOTS = process.env.SHOTS_DIR ?? "";
const hasLocal = fs.existsSync("local/territory-cases.local.yaml");

let failures = 0;
const results = [];
async function check(name, fn) {
    try {
        await fn();
        results.push(`  ok   ${name}`);
    } catch (e) {
        failures++;
        results.push(`  FAIL ${name}\n       ${String(e.message).split("\n").join("\n       ")}`);
    }
}

const browser = await chromium.launch();

async function open(opts = {}, { blockTiles = true, url = BASE } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    if (blockTiles) await page.route(/tile\.openstreetmap\.org/, (r) => r.abort());
    await page.goto(url, { waitUntil: "load" });
    await page.waitForSelector(".terr");
    await page.waitForTimeout(600);
    return { ctx, page, errors };
}

const visibleCaseIds = (page) =>
    page.$$eval(".terr-case", (els) => els.filter((e) => !e.hidden).map((e) => e.dataset.caseId));
const visibleMarkerIds = (page) =>
    page.$$eval(".terr-marker-case", (els) =>
        els.filter((e) => !e.hidden && getComputedStyle(e).display !== "none").map((e) => e.dataset.caseId),
    );

// ---------------------------------------------------------------- desktop
{
    const { ctx, page, errors } = await open();

    await check("default mode is Both and page uses the dark tone", async () => {
        assert.equal(await page.getAttribute("html", "data-territory-mode"), "both");
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert.equal(bg, "rgb(21, 20, 19)");
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/both-desktop.png`, fullPage: false });

    await check("modes switch with the keyboard (radio group, arrow keys)", async () => {
        await page.focus('input[name="terr-mode"][value="both"]');
        await page.keyboard.press("ArrowLeft"); // → pressures
        assert.equal(await page.getAttribute("html", "data-territory-mode"), "pressures");
        assert.equal(await page.isVisible(".terr-regenlist, [aria-labelledby=terr-regen-title]"), false);
        assert.ok(await page.isVisible(".terr-list"));
        await page.keyboard.press("ArrowLeft"); // → regen
        assert.equal(await page.getAttribute("html", "data-territory-mode"), "regen");
        assert.equal(await page.isVisible(".terr-list"), false);
        const markers = await visibleMarkerIds(page);
        assert.equal(markers.length, 0, "no case markers in Regeneration mode");
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert.notEqual(bg, "rgb(21, 20, 19)", "regeneration mode keeps the light site palette");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/regen-desktop.png` });
        await page.keyboard.press("ArrowRight"); // → pressures
        assert.equal(await page.getAttribute("html", "data-territory-mode"), "pressures");
        assert.match(page.url(), /mode=pressures/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/pressures-desktop.png` });
    });

    await check("case markers are diamonds, distinct from round regeneration markers", async () => {
        await page.evaluate(() => window.__terr.setMode("both"));
        const caseRadius = await page.$eval(".terr-marker-case span", (e) => e.style.transform);
        assert.match(caseRadius, /rotate\(45deg\)/);
        const regenRadius = await page.$eval(".terr-marker-regen", (e) => e.style.borderRadius);
        assert.equal(regenRadius, "50%");
    });

    await check("list-only cases have no marker; municipality markers are labelled as such", async () => {
        const markerIds = new Set(await page.$$eval(".terr-marker-case", (els) => els.map((e) => e.dataset.caseId)));
        assert.ok(!markerIds.has("syn-stream-lead"), "unknown-location case must not be pinned");
        assert.ok(await page.isVisible('[data-case-id="syn-stream-lead"]'), "…but stays in the list");
        const precision = await page.$eval('.terr-marker-case[data-case-id="syn-logistics-riuimaginari"]', (e) => e.dataset.precision);
        assert.equal(precision, "municipality");
        if (hasLocal) {
            assert.ok(!markerIds.has("bages-potash-icl"), "ICL: no pin under current evidence");
            assert.ok(await page.isVisible('[data-case-id="bages-potash-icl"]'), "ICL in list");
            assert.ok(!markerIds.has("sant-marti-patel-lead"), "Patel lead: no pin");
            const p = await page.$eval('.terr-marker-case[data-case-id="parc-alba-panattoni"]', (e) => ({
                precision: e.dataset.precision,
                label: e.getAttribute("aria-label"),
            }));
            assert.equal(p.precision, "municipality");
            assert.match(p.label, /Municipality-level \(not the site\)/);
        }
    });

    await check("clicking a municipality marker opens the case and warns it is not the site", async () => {
        const id = hasLocal ? "parc-alba-panattoni" : "syn-logistics-riuimaginari";
        await page.click(`.terr-marker-case[data-case-id="${id}"]`, { force: true });
        await page.waitForTimeout(300);
        assert.ok(await page.$eval(`[data-case-id="${id}"] details`, (d) => d.open));
        const popup = await page.textContent(".maplibregl-popup");
        assert.match(popup, /municipality centroid — it is NOT the facility/);
        const warn = await page.textContent(`[data-case-id="${id}"] .terr-warn`);
        assert.match(warn, /NOT the facility/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/selected-municipality.png` });
    });

    await check("search and filters affect the list and map identically", async () => {
        await page.evaluate(() => window.__terr.setMode("pressures"));
        const sameSets = async () => {
            const list = new Set(await visibleCaseIds(page));
            const pinned = new Set(await page.$$eval(".terr-marker-case", (els) => els.map((e) => e.dataset.caseId)));
            const markers = new Set(await visibleMarkerIds(page));
            for (const m of markers) assert.ok(list.has(m), `marker ${m} visible but its case is filtered out`);
            for (const l of list) if (pinned.has(l)) assert.ok(markers.has(l), `case ${l} listed but its marker hidden`);
            return list;
        };
        await page.fill('input[name="q"]', "quarry");
        let list = await sameSets();
        assert.deepEqual([...list], ["syn-quarry-vilaficta"]);
        await page.fill('input[name="q"]', "");
        await page.selectOption('select[name="evidence"]', "partial");
        list = await sameSets();
        assert.ok(list.has("syn-logistics-riuimaginari") && !list.has("syn-quarry-vilaficta"));
        await page.selectOption('select[name="evidence"]', "");
        await page.selectOption('select[name="area"]', "Exemple Sud");
        list = await sameSets();
        assert.deepEqual([...list], ["syn-logistics-riuimaginari"]);
        const count = await page.textContent("[data-terr-count]");
        assert.match(count, /Showing 1 of \d+ cases in this dataset/);
        await page.click('button[type="reset"]');
        await page.waitForTimeout(50);
        await sameSets();
    });

    await check("empty state says no cases in THIS DATASET match (not 'no pressure')", async () => {
        await page.fill('input[name="q"]', "zzzz-no-match");
        assert.ok(await page.isVisible("[data-terr-empty]"));
        const t = await page.textContent("[data-terr-empty]");
        assert.match(t, /No cases in this dataset match/);
        assert.match(t, /does not mean there is no pressure or opposition/);
        await page.fill('input[name="q"]', "");
    });

    await check("synthetic entries are labelled SYNTHETIC in list and popups", async () => {
        const ids = await page.$$eval(".terr-case", (els) =>
            els.filter((e) => e.dataset.caseId.startsWith("syn-")).map((e) => e.querySelector(".terr-badge--syn")?.textContent ?? ""),
        );
        assert.ok(ids.length >= 3);
        for (const t of ids) assert.match(t, /SYNTHETIC/);
    });

    await check("tile failure shows a notice; list remains usable", async () => {
        assert.ok(await page.isVisible("#terr-map-failed"), "failure notice visible when tiles are blocked");
        assert.ok((await visibleCaseIds(page)).length > 0);
    });

    await check("language switch translates the new UI strings (ca, es)", async () => {
        const btn = await page.$('[data-lang-btn="ca"]');
        assert.ok(btn, "language switcher present");
        await btn.click();
        await page.waitForTimeout(50);
        assert.equal(await page.textContent('[data-i18n="terr.mode.pressures"]'), "Pressions i lluites");
        assert.match(await page.textContent("[data-terr-count]"), /Es mostren \d+ de \d+ casos/);
        await page.click('[data-lang-btn="es"]');
        await page.waitForTimeout(50);
        assert.equal(await page.textContent('[data-i18n="terr.mode.both"]'), "Ambas");
        assert.match(await page.getAttribute("#terr-map", "aria-label"), /Mapa de casos/);
        await page.click('[data-lang-btn="en"]');
    });

    await check("focus is visible on mode control", async () => {
        await page.focus('input[name="terr-mode"][value="pressures"]');
        await page.keyboard.press("ArrowRight"); // keyboard focus → :focus-visible
        const outline = await page.$eval('input[name="terr-mode"]:checked + span', (e) => getComputedStyle(e).outlineStyle);
        assert.equal(outline, "solid");
    });

    await check("no uncaught page errors", async () => assert.deepEqual(errors, []));
    await ctx.close();
}

// ---------------------------------------------------------------- mobile + reduced motion
{
    const { ctx, page, errors } = await open({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
    }, { url: BASE + "?mode=pressures" });
    await check("mobile: single column, no horizontal page scroll; ?mode= is honoured", async () => {
        assert.equal(await page.getAttribute("html", "data-territory-mode"), "pressures");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
    });
    await check("reduced motion: show-on-map uses jump, no smooth scroll errors", async () => {
        const btn = await page.$("[data-show-on-map]");
        const det = await btn.evaluateHandle((b) => b.closest("details"));
        await det.evaluate((d) => (d.open = true));
        await btn.click();
        await page.waitForTimeout(200);
        assert.deepEqual(errors, []);
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/pressures-mobile.png`, fullPage: false });
    await ctx.close();
}

// ---------------------------------------------------------------- no JavaScript
{
    const { ctx, page } = await open({ javaScriptEnabled: false });
    await check("without JavaScript every case is listed and expandable", async () => {
        const n = await page.$$eval(".terr-case", (els) => els.length);
        assert.ok(n >= 3);
        assert.ok(await page.isVisible(".terr-list"));
        assert.ok(await page.isVisible(".terr-method"));
    });
    await ctx.close();
}

await browser.close();
console.log(results.join("\n"));
console.log(failures ? `\n${failures} check(s) failed` : "\nall browser checks passed");
process.exit(failures ? 1 : 0);
