// Unit tests for the territory case model, publication gate, adapter and filters.
// Run: npm test   (node --test with built-in TypeScript type stripping, Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { checkPublicationGate, toPublicCase } from "../src/lib/territory/gate.ts";
import { loadTerritoryData, loadLocalFixture, buildCaseIndex, SYNTHETIC_FIXTURE, LOCAL_FIXTURE } from "../src/lib/territory/adapter.ts";
import { matchCase, EMPTY_CRITERIA } from "../src/lib/territory/filter.ts";
import type { TerritoryCase } from "../src/lib/territory/types.ts";

const ROOT = process.cwd();
const synthetic = (yaml.load(fs.readFileSync(path.join(ROOT, SYNTHETIC_FIXTURE), "utf8")) as any).cases as TerritoryCase[];
const approvedShaped = () => structuredClone(synthetic.find((c) => c.id === "syn-quarry-vilaficta")!);
/** A fully passing NON-synthetic case built from the approved-shaped synthetic one. */
const passing = (): TerritoryCase => ({ ...approvedShaped(), id: "test-pass", synthetic: false });

function withEnv<T>(env: string, fn: () => T): T {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = env;
    try { return fn(); } finally { process.env.NODE_ENV = prev; }
}
function tempRoot(localCases?: TerritoryCase[]): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "terr-"));
    fs.mkdirSync(path.join(root, "src/data/territory"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, SYNTHETIC_FIXTURE), path.join(root, SYNTHETIC_FIXTURE));
    if (localCases) {
        fs.mkdirSync(path.join(root, "local"));
        fs.writeFileSync(path.join(root, LOCAL_FIXTURE), yaml.dump({ cases: localCases }));
    }
    return root;
}

// ------------------------------------------------------------------ gate
test("gate: a fully evidenced, approved, non-synthetic case passes", () => {
    const r = checkPublicationGate(passing());
    assert.deepEqual(r.reasons, []);
    assert.equal(r.ok, true);
});

test("gate: publicationApproved must be literally true", () => {
    for (const v of [false, "true", "yes", 1, undefined] as any[]) {
        const c = passing();
        (c as any).publicationApproved = v;
        assert.equal(checkPublicationGate(c).ok, false, `value ${String(v)}`);
    }
});

test("gate: the CRM tag territorial-pressures (or CATBIS) can never satisfy the gate", () => {
    const c = passing();
    c.publicationApproved = false;
    c.review = { status: "needs-evidence" };
    c.actors = c.actors.map((a) => ({ ...a, crmTags: ["territorial-pressures", "CATBIS"] }));
    assert.equal(checkPublicationGate(c).ok, false);
    // …and tags do not change the outcome of a passing case either way.
    const p = passing();
    const before = checkPublicationGate(p);
    p.actors = p.actors.map((a) => ({ ...a, crmTags: ["territorial-pressures"] }));
    assert.deepEqual(checkPublicationGate(p), before);
    (p as any).secondTags = ["territorial-pressures"];
    (p as any).tags = ["territorial-pressures"];
    assert.deepEqual(checkPublicationGate(p), before);
});

test("gate: synthetic cases only pass when explicitly allowed (demo)", () => {
    const c = approvedShaped();
    assert.equal(checkPublicationGate(c).ok, false);
    assert.equal(checkPublicationGate(c, { allowSynthetic: true }).ok, true);
    const missing = passing();
    delete (missing as any).synthetic;
    assert.equal(checkPublicationGate(missing).ok, false, "missing synthetic flag fails closed");
});

test("gate: internal-only or undated sources do not count as evidence", () => {
    const c = passing();
    c.sources = c.sources.map((s) => ({ ...s, internalOnly: true }));
    assert.equal(checkPublicationGate(c).ok, false);
    const d = passing();
    d.sources = d.sources.map((s) => ({ ...s, date: null }));
    assert.equal(checkPublicationGate(d).ok, false);
});

test("gate: unresolved defenders, to-verify roles and unsourced coordinates fail", () => {
    const a = passing();
    a.defenders[0].relationshipStatus = "unresolved";
    assert.equal(checkPublicationGate(a).ok, false);
    const b = passing();
    b.actors[0].roleConfidence = "to-verify";
    assert.equal(checkPublicationGate(b).ok, false);
    const c = passing();
    c.locations[0].locationSource = null;
    assert.equal(checkPublicationGate(c).ok, false);
    const d = passing();
    d.locations[0].precision = "unknown";
    assert.equal(checkPublicationGate(d).ok, false);
    const e = passing();
    e.claims[0].claimType = "judicial-finding";
    e.claims[0].scopeNote = null;
    assert.equal(checkPublicationGate(e).ok, false, "finding needs exact scope");
});

test("toPublicCase strips internal sources, CRM tags and review notes", () => {
    const c = passing();
    c.sources.push({ id: "int", title: "private note", sourceType: "internal-research", internalOnly: true, date: "2026-01-01" });
    c.claims[0].sources.push("int");
    c.actors[0].crmTags = ["territorial-pressures"];
    c.review.note = "internal reviewer note";
    const p = toPublicCase(c);
    assert.ok(!p.sources.some((s) => s.internalOnly));
    assert.ok(!p.claims[0].sources.includes("int"));
    assert.equal(p.actors[0].crmTags, undefined);
    assert.equal(p.review.note, undefined);
    assert.ok(!JSON.stringify(p).includes("private note"));
});

// ------------------------------------------------------------------ adapter
test("adapter (build): never reads the local fixture, even if it holds an approved-shaped case", () => {
    const root = tempRoot([passing()]);
    const data = withEnv("production", () => loadTerritoryData({ dev: false, root }));
    assert.equal(data.mode, "production");
    assert.deepEqual(data.cases, []);
    assert.equal(data.localFixturePresent, false);
    // dev:true but NODE_ENV=production (e.g. a misconfigured build) still fails closed
    const data2 = withEnv("production", () => loadTerritoryData({ dev: true, root }));
    assert.equal(data2.mode, "production");
    assert.deepEqual(data2.cases, []);
});

test("adapter: loadLocalFixture refuses outside the dev server", () => {
    const root = tempRoot([passing()]);
    assert.throws(() => withEnv("production", () => loadLocalFixture({ dev: false, root })), /refusing/);
    assert.throws(() => withEnv("production", () => loadLocalFixture({ dev: true, root })), /refusing/);
    assert.throws(() => withEnv("development", () => loadLocalFixture({ dev: false, root })), /refusing/);
});

test("adapter (build, default): synthetic content is excluded", () => {
    const data = withEnv("production", () => loadTerritoryData({ dev: false, root: tempRoot() }));
    assert.equal(data.cases.length, 0);
    assert.equal(data.regen.length, 0);
});

test("adapter (build, demo flag): only gate-passing synthetic cases, all flagged synthetic", () => {
    const data = withEnv("production", () => loadTerritoryData({ dev: false, syntheticDemo: true, root: tempRoot() }));
    assert.deepEqual(data.cases.map((p) => p.case.id), ["syn-quarry-vilaficta"]);
    assert.ok(data.cases.every((p) => p.case.synthetic === true && p.case.title.startsWith("SYNTHETIC")));
    assert.equal(data.excludedCount, 2);
});

test("adapter: entries in the synthetic file are forced to synthetic:true", () => {
    const root = tempRoot();
    const f = path.join(root, SYNTHETIC_FIXTURE);
    const d = yaml.load(fs.readFileSync(f, "utf8")) as any;
    d.cases[0].synthetic = false;
    fs.writeFileSync(f, yaml.dump(d));
    const data = withEnv("development", () => loadTerritoryData({ dev: true, root }));
    assert.ok(data.cases.every((p) => p.case.synthetic === true));
});

test("adapter (dev): local fixture is shown as preview with gate results", () => {
    const local = { ...passing(), id: "local-x", publicationApproved: false };
    const data = withEnv("development", () => loadTerritoryData({ dev: true, root: tempRoot([local]) }));
    assert.equal(data.mode, "dev-preview");
    const p = data.cases.find((x) => x.case.id === "local-x")!;
    assert.equal(p.origin, "local-fixture");
    assert.equal(p.gate.ok, false);
});

// ------------------------------------------------------------------ filter
test("filter: search, sector, area, activity and evidence", () => {
    const idx = buildCaseIndex(synthetic);
    const ids = (crit: Partial<typeof EMPTY_CRITERIA>) =>
        idx.filter((e) => matchCase(e, { ...EMPTY_CRITERIA, ...crit })).map((e) => e.id);
    assert.equal(ids({}).length, 3);
    assert.deepEqual(ids({ q: "QUARRY" }), ["syn-quarry-vilaficta"]);
    assert.deepEqual(ids({ q: "logistica imaginaria" }), ["syn-logistics-riuimaginari"], "accent-insensitive actor search");
    assert.deepEqual(ids({ sector: "agri-food" }), ["syn-stream-lead"]);
    assert.deepEqual(ids({ area: "Exemple Sud" }), ["syn-logistics-riuimaginari"]);
    assert.deepEqual(ids({ activity: "proposed" }), ["syn-quarry-vilaficta"]);
    assert.deepEqual(ids({ evidence: "lead" }), ["syn-stream-lead"]);
    assert.deepEqual(ids({ q: "nothing-matches" }), []);
});

// ------------------------------------------------------------------ current local preview cases
const localPath = path.join(ROOT, LOCAL_FIXTURE);
test("local preview fixture (if present): handling of the three research cases", { skip: !fs.existsSync(localPath) && "local fixture absent" }, () => {
    const cases = (yaml.load(fs.readFileSync(localPath, "utf8")) as any).cases as TerritoryCase[];
    const byId = new Map(cases.map((c) => [c.id, c]));
    for (const c of cases) {
        assert.equal(c.publicationApproved, false, `${c.id} must not be approved`);
        assert.equal(c.synthetic, false);
        assert.equal(checkPublicationGate(c).ok, false, `${c.id} must fail the gate`);
    }
    const icl = byId.get("bages-potash-icl")!;
    assert.ok(icl.locations.every((l) => !l.coordinates), "ICL: no coordinate under current evidence");
    const pat = byId.get("sant-marti-patel-lead")!;
    assert.ok(pat.locations.every((l) => !l.coordinates && l.precision === "unknown"), "Patel: no pin");
    const pan = byId.get("parc-alba-panattoni")!;
    const pins = pan.locations.filter((l) => l.coordinates);
    assert.equal(pins.length, 1);
    assert.equal(pins[0].precision, "municipality");
    assert.deepEqual(pins[0].coordinates, { lat: 41.4915, lng: 2.1405 });
});
