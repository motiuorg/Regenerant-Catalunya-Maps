# Public fields & internal-note audit (CATBIS entities)

Audit date: 2026-12-02. Source: Motiu CRM (Notion), all 207 rows tagged `CATBIS`. Read-only: nothing was changed in Notion or in the code.

## 1. What goes on the website

The Notion → site mapping lives in `src/lib/crm.ts` (`normalizeRecord`).

### Gate (which rows appear)
- `2NDTAG` contains **CATBIS** → candidate row.
- `/organizations` (and the map) additionally require `Agency` to contain **org**. Rows with Agency `public body`, `network/ecosystem`, `space` only are dropped there.
- `/bioeconomy` = CATBIS + `Memes` contains Bioeconomy. `/fluvia/*` = CATBIS + `2NDTAG` fluvia.

### Published properties (actors)
| Notion property | Shown as | Where |
|---|---|---|
| Name | Title | all |
| Agency | Type badge (ORG, NETWORK/ECOSYSTEM…) | all |
| Description | Card summary (falls back to SAP if empty) | all; first 200 chars on map popup |
| **SAP** | **"Per què és rellevant" / Why it matters** | organizations, bioeconomy, fluvia. Also searched and used as fallback text |
| 3RDTAG | Priority chips (Food, Water…) | all; filter |
| Area2 | Territory chips | all; filter |
| Website | WEB → link | all |
| Public Email | mailto link | organizations, bioeconomy, fluvia |
| LinkedIn | link | organizations, bioeconomy |
| Climate zone | "Context climàtic" | organizations |
| Memes | "Temes" | organizations, bioeconomy, fluvia; filter |
| Ontology Tags | "Etiquetes d'ontologia" | organizations, bioeconomy; filter |
| Bioeconomy sub-category | chips | bioeconomy |
| Actor Role | filter (and fluvia card) | organizations filter, fluvia |
| Place | Map pin (lat/lng, place name) | map |
| related programs and initiatives, Projects & Areas, Events, Artifacts | "Related …" lists | organizations |

### NOT published (never read by the site)
`Entity Notes`, `Agent notes for human`, `Human notes for agent`, `Email`, `Phone number`, `Contact person`, `NewsletterScraper (CA)`, `Area1`, `Funding Opportunities`, and all `2NDTAG` values other than as a gate.

So the notes fields are safe. The leak is that **SAP and Description are used as public copy but are also being used as a working-notes field.**

## 2. Findings in the long-text fields

All 130 non-empty SAP values were read in full. Description (198 values) and Ontology Tags were keyword-scanned (Giulio, assumed, inferred, request, Area2, verify, review, ReFi, grantmaking, CRM, knowledge base, CIF, long texts…), not read line by line. Ontology Tags: no hits.

### A. Clear internal notes, fix first
| Entity | Field | What leaks |
|---|---|---|
| The Green Rebel | SAP | "supporting the requested CATBIS inclusion", "No ReFi Barcelona collaboration, grantmaking role or explicit bioregionalist identity assumed", role-tag justification |
| Centre en Resiliència Climàtica (CRC) | SAP | "Retained as a separate CRM actor from Eurecat at Giulio's explicit request…", Actor Role justification |
| Fundació BCN Port Innovation | SAP | "recorded at Giulio's request", "No ReFi collaboration or grantmaking role assumed", meme/role justifications |
| Fundació Catalunya La Pedrera | SAP | "not assumed to be a grantmaker", "Area2 is regional because…", Giulio statement "not independently confirmed in this review" |
| Vallformosa Foundation | SAP | "Giulio's report…", "remain to be verified", "No grantmaking or ReFi Barcelona collaboration status is assumed" |
| Vallformosa Foundation | Description | "farmer-facing work … was reported by Giulio" |
| Can Dolcet | SAP | "No consultancy, training-provider, funding or territorial-convening role inferred…", "future-oriented rather than confirmed" |
| Fiare Banca Etica | Description | "named in this WIP doc…", "Pitched as a natural match for ReFi BCN's GG24 quadratic-funding round" |
| The Regen Group | SAP | Only a company ID line: "THE REGEN ACADEMY, SL · CIF B09681172 · C/ Mar 5…". Not a description at all |

### B. Knowledge-base template dumps (internal framing, tag-style first line)
SAP starts with a metadata line ("Operations in…", "Bioregionalism, regeneration…") and/or says "for the knowledge base":
Associació GENS, Bioregional Weaving Labs Collective / Ashoka, CREAF, Crowdfarming, Eixarcolant, European Forest Institute, La Fundicio'.

### C. Editorial Area2 instructions inside SAP
Text like "Area2 set to Barcelonès because…", "Keep Area2 regional…":
Anigami, Arran de Terra, Artificial Nature, BAC — Barcelona Circular, Barcelona Activa (public body), BATEC, Bax Innovation, BCNUEJ, BioHubCat, Bloc4BCN, Cambium Permacultura, Canòdrom, Àrea d'Ecologia, Urbanisme i Mobilitat (public body), Justicia Alimentaria.

### D. Hedging / curation verdicts (lower priority, judgement call)
Phrases that grade the fit rather than describe the entity ("not a direct ecological actor", "indirect but acceptable", "should be reviewed per portfolio", "role should be confirmed", "closest analogue… principal gap…"):
Ship2B Foundation, ria — Regenerative Investing Academy, Simbiosy, Red de Territorios Regenerativos, Observatori del Paisatge, AnaWin / TACTIC, Coop Halal, Caixa Enginyers, Arç Cooperativa, Col·legi d'Enginyers Agrònoms, Agricultura Regenerativa Iberica ("confirmed CATBIS relevance because…"), Catalunya Clusters Ecosystem and Som Ecosystem ("should be human-reviewed"; network-only, so not shown on /organizations).

Also: many SAPs and a few Descriptions open with "Relevant to CATBIS as…" / "Strong CATBIS fit". That is the project's own acronym addressed to curators. Visitors will not know it. Decide whether to keep.

## 3. Suggested fixes
1. **Structural (recommended):** keep SAP strictly public. Move rationale ("why tagged X", "no grantmaking assumed", "per Giulio") into `Agent notes for human`, which is never published.
2. Rewrite the ~9 tier-A and 7 tier-B entries into clean visitor-facing text (can be drafted for review before writing to Notion).
3. Strip the "Area2 …" sentences (tier C) in bulk.
4. Add a build-time warning in `src/lib/crm.ts` that flags SAP/Description matching `Giulio|assumed|inferred|Area2|ReFi|request|knowledge base|verify` so this cannot regress.

## 4. Status (2026-12-02)
- SAP is no longer published by the website (commit "stop publishing the SAP field"). It remains in Notion as an internal field.
- Description fixes written to Notion: Vallformosa Foundation, Fiare Banca Etica, Ajuntament de Barcelona, Animal Latitude, Aethnic, Ecologistes en Acció de Catalunya, Observatori del Paisatge de Catalunya (internal remarks and "relevant to CATBIS" phrasing removed).
- Empty Descriptions filled: Co•Re — Re.Rural Learning Center, Biovilla, FemProComuns, Goteo, Transition Network International.
- Left empty on purpose: Sam Rossiter, Daniel Rudolph, Duncan Crowley (private individuals, not shown on the site) and the row named "?" (no identifying info; needs a human).
