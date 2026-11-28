// Publication gate for territory cases — fails closed.
//
// A case reaches a production build only if EVERY check below passes. Nothing
// about an actor (CRM tags such as `territorial-pressures`, CATBIS membership,
// the existence of a CRM record) can satisfy this gate: the decision is
// case-level and evidence-level only.
import type { TerritoryCase } from "./types.ts";

export interface GateOptions {
  /** Allow clearly labelled SYNTHETIC cases (demo builds only). Default false. */
  allowSynthetic?: boolean;
}

export interface GateResult {
  ok: boolean;
  reasons: string[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function checkPublicationGate(c: TerritoryCase, opts: GateOptions = {}): GateResult {
  const reasons: string[] = [];
  const fail = (r: string) => reasons.push(r);

  if (!c || typeof c !== "object") return { ok: false, reasons: ["not a case object"] };

  // 1. Explicit, literal approval — truthy strings like "yes" do not count.
  if (c.publicationApproved !== true) fail("publicationApproved is not literally true");
  if (c.review?.status !== "approved") fail(`review.status is "${c.review?.status ?? "missing"}", not "approved"`);
  if (!c.review?.reviewedBy) fail("no reviewer recorded");
  if (!c.review?.reviewDate || !ISO_DATE.test(c.review.reviewDate)) fail("no valid review date");
  if (c.evidenceStatus !== "sourced" && c.evidenceStatus !== "verified")
    fail(`evidenceStatus is "${c.evidenceStatus}"`);

  // 2. Synthetic content only in explicitly enabled demo builds.
  if (c.synthetic !== false && !(c.synthetic === true && opts.allowSynthetic))
    fail(c.synthetic === true ? "synthetic case (demo not enabled)" : "synthetic flag missing");

  // 3. Evidence: every statement and relationship needs a citable, public source.
  const sources = new Map((c.sources ?? []).map((s) => [s.id, s]));
  const publicSource = (id: string) => {
    const s = sources.get(id);
    return !!s && !s.internalOnly && !!(s.url || s.title) && !!s.date;
  };
  const hasPublic = (ids: string[] | undefined) => (ids ?? []).some(publicSource);

  if (!c.claims?.length) fail("no claims");
  for (const cl of c.claims ?? []) {
    if (!cl.attributedTo) fail(`claim ${cl.id}: no attribution`);
    if (!hasPublic(cl.sources)) fail(`claim ${cl.id}: no dated public source`);
    if (cl.uncertainty === "unresolved") fail(`claim ${cl.id}: unresolved`);
    if ((cl.claimType === "judicial-finding" || cl.claimType === "regulatory-finding") && !cl.scopeNote)
      fail(`claim ${cl.id}: finding without scope note`);
  }
  if (!c.actors?.length) fail("no actors");
  for (const a of c.actors ?? []) {
    if (a.roleConfidence === "to-verify") fail(`actor ${a.actorId}: role to verify`);
    if (!hasPublic(a.evidence)) fail(`actor ${a.actorId}: role has no public evidence`);
  }
  for (const d of c.defenders ?? []) {
    if (d.relationshipStatus !== "documented") fail(`defender ${d.actorId}: relationship ${d.relationshipStatus}`);
    if (!hasPublic(d.evidence)) fail(`defender ${d.actorId}: no public evidence`);
  }
  if (c.activityStatus?.value !== "unknown" && !(c.activityStatus?.source && publicSource(c.activityStatus.source)))
    fail("activity status has no public source");

  // 4. Locations: a coordinate needs a supporting source and a pin-able precision.
  for (const l of c.locations ?? []) {
    if (l.coordinates) {
      if (l.precision === "unknown" || l.precision === "territory")
        fail(`location ${l.id}: coordinate with ${l.precision} precision`);
      if (!l.locationSource || !publicSource(l.locationSource))
        fail(`location ${l.id}: coordinate without public source`);
    }
  }

  return { ok: reasons.length === 0, reasons };
}

/** Strip anything never meant for a public artifact from an approved case. */
export function toPublicCase(c: TerritoryCase): TerritoryCase {
  const sources = (c.sources ?? []).filter((s) => !s.internalOnly);
  const keep = new Set(sources.map((s) => s.id));
  const f = (ids: string[]) => ids.filter((id) => keep.has(id));
  return {
    ...c,
    review: { status: c.review.status, reviewDate: c.review.reviewDate, reviewedBy: c.review.reviewedBy },
    sources,
    actors: c.actors.map(({ crmTags: _drop, ...a }) => ({ ...a, evidence: f(a.evidence) })),
    claims: c.claims.map((cl) => ({ ...cl, sources: f(cl.sources) })),
    defenders: c.defenders.map((d) => ({ ...d, evidence: f(d.evidence) })),
  };
}
