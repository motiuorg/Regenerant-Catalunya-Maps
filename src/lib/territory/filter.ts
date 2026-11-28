// Pure filtering shared by the browser script and the tests, so the map and
// the list always use exactly the same predicate.

export interface CaseIndexEntry {
  id: string;
  /** Lower-cased searchable text (title, summary, places, actor names). */
  text: string;
  sectors: string[];
  comarques: string[];
  activity: string;
  evidence: string;
}

export interface Criteria {
  q: string;
  sector: string;
  area: string;
  activity: string;
  evidence: string;
}

export const EMPTY_CRITERIA: Criteria = { q: "", sector: "", area: "", activity: "", evidence: "" };

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

export function matchCase(e: CaseIndexEntry, c: Criteria): boolean {
  if (c.sector && !e.sectors.includes(c.sector)) return false;
  if (c.area && !e.comarques.includes(c.area)) return false;
  if (c.activity && e.activity !== c.activity) return false;
  if (c.evidence && e.evidence !== c.evidence) return false;
  const q = normalize(c.q || "");
  if (q && !q.split(/\s+/).every((tok) => e.text.includes(tok))) return false;
  return true;
}

/** Regeneration points respond to search + area only (sector/status are case facets). */
export function matchRegen(p: { text: string; comarca: string }, c: Criteria): boolean {
  if (c.area && p.comarca !== c.area) return false;
  const q = normalize(c.q || "");
  if (q && !q.split(/\s+/).every((tok) => p.text.includes(tok))) return false;
  return true;
}

export function visibleIds(entries: CaseIndexEntry[], c: Criteria): Set<string> {
  return new Set(entries.filter((e) => matchCase(e, c)).map((e) => e.id));
}
