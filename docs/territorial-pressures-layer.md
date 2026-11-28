# Territorial pressures & struggles — prototype layer

**Status:** prototype for discussion. Nothing here is approved for publication.
The default build and the GitHub Pages deploy do not include this layer.

## What it is

The `/territory/` page offers three map modes:

| Mode | Shows |
|---|---|
| **Regeneration** | The existing regenerative ecosystem: CATBIS orgs with a real `Place`, chosen exactly as `/organizations/` chooses them. Round markers, light site palette. |
| **Pressures & struggles** | Cases (specific activities, sites or decisions), their actors' case-specific roles, attributed claims and documented defenders. Diamond markers; a darker, investigative palette. |
| **Both** (default) | Both layers on the dark palette. Regeneration stays green circles and cases stay ochre diamonds, so shape alone separates them. |

A **case is not an organization.** An actor (company, public body, campaign or
group) links to a case with a role (operator, promoter, regulator, permit issuer,
transport provider, financier…), a confidence level and evidence. One actor can
appear in several cases with different roles.

### Markers

- **Case, exact site:** a solid ochre diamond with a diagonal "fracture" notch.
- **Case, municipality or approximate:** a hollow diamond inside a dashed ring.
  The popup and the case card both say *"Marker is at the municipality
  centroid — it is NOT the facility or project site."*
- **Territory-level or unknown location:** no marker. The case stays in the
  list, and the legend counts these list-only cases.
- **Regenerative actor:** a green circle.

Markers never encode severity or certainty, and the legend says so. A skull
icon was considered and rejected as the default. It implies equal culpability
for an allegation, a proposal and a documented outcome.

## Data flow (this phase)

```
Notion research page (3 case SECTIONS, not a database)
   │  manual copy by a researcher
   ▼
local/territory-cases.local.yaml   ← git-ignored, real, UNREVIEWED
src/data/territory/synthetic-cases.yaml  ← checked in, FICTIONAL
   │
   ▼  src/lib/territory/adapter.ts  loadTerritoryData({ dev })
   │    astro dev  → local + synthetic, all shown as PREVIEW with gate results
   │    astro build→ approved export (none yet) [+ synthetic if demo flag],
   │                 each case must pass checkPublicationGate()
   ▼
src/territory/TerritoryPage.astro → components/territory/TerritoryLayer.astro
   │  embeds only what the adapter returned (no fetches from the browser)
   ▼
src/lib/territory/client.ts (modes, MapLibre markers, filters via filter.ts)
```

### Future pipeline (documented, not implemented)

1. Set up a small **Notion Cases database** with relations to canonical CRM
   actors. Give it one row per case, plus child tables or relations for actor
   roles, claims, defender links and sources.
2. Make human review explicit, with a `Publication approved` checkbox,
   reviewer, review date and evidence status. Keep this independent of any
   CRM tag.
3. Add a build-time adapter to `adapter.ts`. It would map approved rows to
   `TerritoryCase` and fill the `approvedExport` array, and the gate would
   still run on every row. The UI would not need to change.

## Safeguards

- **Route gate.** `/territory/` is injected by an integration in
  `astro.config.mjs` only for `astro dev`, or when `RC2_TERRITORY_LAYER=1`.
  Without the flag the page module is not part of the build. The default
  `npm run build` output was verified to be byte-identical to `main`.
- **Data gate (fail closed).** `checkPublicationGate()` requires all of the
  following:
  - `publicationApproved === true`, `review.status: approved`, a reviewer and
    a review date;
  - an evidence status of `sourced` or `verified`;
  - at least one dated, public (not internal-only) source behind every claim,
    actor role, defender link, activity status and coordinate;
  - no unresolved claims, no `to-verify` roles and no unresolved defender
    links;
  - a scope note on every judicial or regulatory finding;
  - `synthetic === false`, unless a demo build explicitly allows synthetic
    cases.

  CRM tags are never read. `territorial-pressures` can neither pass nor fail a
  case. `toPublicCase()` then strips internal sources, CRM tags and review
  notes.
- **The local fixture never leaves the dev server.** `loadLocalFixture()`
  throws unless *both* `import.meta.env.DEV` is true and
  `NODE_ENV !== "production"`.
- **The synthetic file is always synthetic.** The loader forces
  `synthetic: true` on everything in it. Every synthetic name starts with
  `SYNTHETIC —`.
- **Artifact scan.** `scripts/scan-artifacts.mjs` greps every file in `dist/`
  (HTML, JS, CSS, JSON, sourcemaps…) for three things:
  - case IDs, subject names and Notion page IDs (a built-in list, so it also
    works in CI);
  - text derived from the local fixture, when that file is present;
  - synthetic fixture IDs and titles, and Notion token patterns.
- **Not indexed.** The page sets `noindex` and is not in the main navigation.

The dev server binds to `localhost` only. Do not run it with `--host` on an
untrusted network while the local fixture is present.

## Commands

```bash
npm ci
npm run dev                      # → http://localhost:4321/Regenerant-Catalunya-Maps/territory/
npm test                         # unit tests (gate, adapter, filters, local cases if present)
npm run test:e2e                 # browser checks; needs `npm run dev` running
npm run build && npm run check:artifacts        # default build + leak scan (no /territory/)
RC2_TERRITORY_LAYER=1 npm run build && npm run check:artifacts   # page with approved cases only (= none)
npm run build:territory-demo     # labelled SYNTHETIC demo build + scan (allows synthetic)
```

`?mode=regen|pressures|both` selects a mode by URL, and the last mode is
remembered in `localStorage`.

## Populating the local fixture from Notion

1. Copy `local/territory-cases.example.yaml` to `local/territory-cases.local.yaml`.
   The real file is git-ignored.
2. For each case section on the research page, fill in one entry:
   - `id` = the Case ID;
   - `review` and `publicationApproved: false` from the page;
   - `locations` from "Place" and "Location precision". Add `coordinates` only
     where the page gives a supported coordinate, and set `precision` to match;
   - `actors[]` from "Actors and roles", using the CRM page ID as `actorId`.
     Use `roleConfidence: to-verify` unless the role is documented;
   - `claims[]` from "Evidence and attribution". Give each a claim type, who
     makes it, and its sources;
   - `defenders[]` only where the page documents a relationship. Use
     `unresolved` where the page says the relationship is unresolved;
   - `openQuestions` from "Open questions";
   - `sources[]`. Mark private Notion pages `internalOnly: true`.
3. Run `npm test`. The local-fixture test checks that none of the three
   current cases is approved, that ICL and Patel have no coordinate, and that
   Panattoni's coordinate is municipality-level.

## Editorial rules encoded in the model

- Claims are typed: reported or alleged, forecast, independently measured,
  judicial finding, regulatory finding, project status, editorial note.
  Judicial and regulatory findings need an exact scope note.
- Uncertainty is shown on every claim. A verified project does not make its
  claims verified.
- Defenders appear with their relationship status. Proximity is not a
  relationship, and inclusion is not endorsement. A "learn more" link appears
  only when the relationship is not unresolved.
- The response of the company or institution is shown; "Not collected yet" is
  explicit.
- **Corrections:** a visible placeholder only. No mechanism is configured, and
  one must exist before any publication.

Before any publication, the following should happen:
- primary-source checking;
- human editorial review;
- consultation with affected communities and defenders where appropriate;
- an opportunity for the subject to respond;
- legal and editorial review.

## Open choices

- **Naming:** "Territory", "Pressures & struggles", the route slug.
- **Marker:** a fractured diamond (current), a warning triangle, or a skull as
  an opt-in variant for documented outcomes only.
- **Integration:** the component is self-contained. It can sit on top of the
  `/organizations/` map once there are approved cases, or move to a separate
  site.
- **Editorial ownership:** who approves, who handles corrections and right of
  reply.
- **Notion Cases database:** its schema, and its relation to CRM actors.
