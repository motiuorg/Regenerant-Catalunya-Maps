// Data adapter for territory cases. The UI only ever sees the output of
// `loadTerritoryData()`, so moving from local YAML to a reviewed Notion Cases
// database later means adding a source here, not redesigning the UI.
//
// Sources, by mode:
//   dev (astro dev, NODE_ENV !== "production"):
//       synthetic fixtures (checked in) + local fixture (git-ignored) — all
//       shown as PREVIEW, nothing filtered by the gate (gate results shown).
//   build (astro build):
//       approved sources only (none exist yet → []), plus synthetic fixtures
//       ONLY when the demo flag is set. The local fixture is never read.
//       Every case must pass checkPublicationGate().
import * as fs from "node:fs";
import * as path from "node:path";
import * as yaml from "js-yaml";
import type { TerritoryCase, RegenPoint } from "./types.ts";
import { checkPublicationGate, toPublicCase, type GateResult } from "./gate.ts";
import { normalize, type CaseIndexEntry } from "./filter.ts";

export const SYNTHETIC_FIXTURE = "src/data/territory/synthetic-cases.yaml";
export const LOCAL_FIXTURE = "local/territory-cases.local.yaml";

export interface LoadOptions {
  /** true only under `astro dev`. Pass import.meta.env.DEV. */
  dev: boolean;
  /** Build-time demo flag: include SYNTHETIC cases (they still pass the gate). */
  syntheticDemo?: boolean;
  root?: string;
}

export interface PreviewCase {
  case: TerritoryCase;
  gate: GateResult;
  origin: "synthetic" | "local-fixture" | "approved-export";
}

export interface TerritoryData {
  mode: "dev-preview" | "production";
  cases: PreviewCase[];
  regen: RegenPoint[];
  /** Counts only — never names — of records held back by the gate. */
  excludedCount: number;
  localFixturePresent: boolean;
}

interface FixtureFile {
  cases?: TerritoryCase[];
  regeneration?: RegenPoint[];
}

function readYaml(file: string): FixtureFile {
  if (!fs.existsSync(file)) return {};
  const parsed = yaml.load(fs.readFileSync(file, "utf8")) as FixtureFile | null;
  return parsed ?? {};
}

/** True only for a dev server. Two independent signals must agree. */
export function isDevPreview(dev: boolean): boolean {
  return dev === true && process.env.NODE_ENV !== "production";
}

export function loadLocalFixture(opts: LoadOptions): FixtureFile {
  if (!isDevPreview(opts.dev)) {
    throw new Error("[territory] refusing to read the local unreviewed fixture outside `astro dev`");
  }
  return readYaml(path.join(opts.root ?? process.cwd(), LOCAL_FIXTURE));
}

export function loadTerritoryData(opts: LoadOptions): TerritoryData {
  const root = opts.root ?? process.cwd();
  const synthetic = readYaml(path.join(root, SYNTHETIC_FIXTURE));
  // Safety: anything in the synthetic file is synthetic, whatever it claims.
  const synthCases = (synthetic.cases ?? []).map((c) => ({ ...c, synthetic: true }));
  const synthRegen = (synthetic.regeneration ?? []).map((r) => ({ ...r, synthetic: true }));

  if (isDevPreview(opts.dev)) {
    const local = loadLocalFixture({ ...opts, root });
    const localPresent = fs.existsSync(path.join(root, LOCAL_FIXTURE));
    const cases: PreviewCase[] = [
      ...(local.cases ?? []).map((c) => ({ case: c, gate: checkPublicationGate(c), origin: "local-fixture" as const })),
      ...synthCases.map((c) => ({ case: c, gate: checkPublicationGate(c), origin: "synthetic" as const })),
    ];
    return { mode: "dev-preview", cases, regen: synthRegen, excludedCount: 0, localFixturePresent: localPresent };
  }

  // Production: fail closed. No approved export exists yet (future: Notion
  // Cases database → build-time export of approved records).
  const approvedExport: TerritoryCase[] = [];
  const candidates: PreviewCase[] = [
    ...approvedExport.map((c) => ({ case: c, gate: checkPublicationGate(c), origin: "approved-export" as const })),
    ...(opts.syntheticDemo
      ? synthCases.map((c) => ({
          case: c,
          gate: checkPublicationGate(c, { allowSynthetic: true }),
          origin: "synthetic" as const,
        }))
      : []),
  ];
  const passed = candidates.filter((p) => p.gate.ok);
  return {
    mode: "production",
    cases: passed.map((p) => ({ ...p, case: toPublicCase(p.case) })),
    regen: opts.syntheticDemo ? synthRegen : [],
    excludedCount: candidates.length - passed.length,
    localFixturePresent: false,
  };
}

export function buildCaseIndex(cases: TerritoryCase[]): CaseIndexEntry[] {
  return cases.map((c) => ({
    id: c.id,
    text: normalize(
      [
        c.title,
        c.summary,
        c.area.label,
        ...(c.area.comarques ?? []),
        ...c.sectors,
        ...c.pressureTypes,
        ...c.locations.map((l) => [l.label, l.municipality ?? ""].join(" ")),
        ...c.actors.map((a) => a.name),
        ...c.defenders.map((d) => d.name),
      ].join(" "),
    ),
    sectors: c.sectors,
    comarques: c.area.comarques ?? [],
    activity: c.activityStatus.value,
    evidence: c.evidenceStatus,
  }));
}
