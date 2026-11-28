// Territorial pressures & struggles — case model.
//
// A CASE is a specific activity, site or decision. It is NOT an organization:
// actors (companies, public bodies, campaigns, community groups) are referenced
// from a case with a case-specific role and supporting evidence. One actor can
// appear in several cases with different roles.
//
// The CRM tag `territorial-pressures` (2NDTAG) is an internal actor-discovery
// marker. It is carried here only as informational metadata (`crmTags`) and is
// deliberately ignored by the publication gate (see gate.ts).

export type LocationPrecision =
  | "exact" // a verified site (parcel, facility, outfall…)
  | "approximate" // near a site, within a stated tolerance
  | "municipality" // municipality centroid — NOT the site
  | "territory" // comarca / basin level — never pinned
  | "unknown"; // no supported location — list only

export type SourceType =
  | "primary-official"
  | "judicial"
  | "regulatory"
  | "campaign"
  | "press"
  | "academic"
  | "company"
  | "internal-research"
  | "other";

export interface SourceRef {
  id: string;
  title: string;
  url?: string | null;
  publisher?: string | null;
  /** Publication date of the source (ISO yyyy-mm-dd or yyyy-mm or yyyy). */
  date?: string | null;
  sourceType: SourceType;
  /** Internal workspace notes (e.g. private Notion pages). Never published. */
  internalOnly?: boolean;
}

export interface CaseLocation {
  id: string;
  label: string;
  municipality?: string | null;
  comarca?: string | null;
  coordinates?: { lat: number; lng: number } | null;
  precision: LocationPrecision;
  /** Source id supporting this location/coordinate. */
  locationSource?: string | null;
  note?: string | null;
}

export type ActorKind =
  | "company"
  | "public-body"
  | "campaign"
  | "civil-society"
  | "community"
  | "other";

export type ActorRole =
  | "operator"
  | "former-operator"
  | "promoter"
  | "parent-company"
  | "regulator"
  | "permit-issuer"
  | "transport-provider"
  | "financier"
  | "supplier"
  | "other";

export interface CaseActor {
  /** CRM page id or a local slug. */
  actorId: string;
  name: string;
  kind: ActorKind;
  role: ActorRole;
  roleNote?: string | null;
  roleConfidence: "documented" | "reported" | "to-verify";
  evidence: string[]; // source ids
  /** Informational only. Never consulted by the publication gate. */
  crmTags?: string[];
}

export type ClaimType =
  | "reported-impact" // alleged / reported by a party
  | "forecast-impact" // projected or proposed
  | "measured-observation" // independently measured
  | "judicial-finding"
  | "regulatory-finding"
  | "project-status"
  | "editorial-note";

export interface CaseClaim {
  id: string;
  text: string;
  claimType: ClaimType;
  /** Who makes the claim (campaign, company, court…). */
  attributedTo: string;
  sources: string[]; // source ids
  date?: string | null;
  uncertainty: "low" | "medium" | "high" | "unresolved";
  /** For findings: exact scope (court, case number, what was / wasn't decided). */
  scopeNote?: string | null;
}

export interface CaseDefender {
  actorId: string;
  name: string;
  relationship:
    | "litigant"
    | "popular-prosecution"
    | "campaign"
    | "protest-support"
    | "restoration"
    | "alternative"
    | "monitoring"
    | "other";
  relationshipNote?: string | null;
  relationshipStatus: "documented" | "reported" | "unresolved";
  evidence: string[]; // source ids
  /** Only where the relationship is documented: a way to learn more or join. */
  constructivePath?: { label: string; url: string } | null;
}

export type ActivityStatus =
  | "proposed"
  | "permitted"
  | "under-construction"
  | "operating"
  | "former"
  | "closed"
  | "unknown";

export type EvidenceStatus = "lead" | "partial" | "sourced" | "verified";
export type ReviewStatus = "research-lead" | "needs-evidence" | "in-review" | "approved";

export interface TerritoryCase {
  /** Immutable slug. */
  id: string;
  title: string;
  summary: string;
  /** Language the case content is written in (UI strings are translated separately). */
  contentLang?: "en" | "ca" | "es";
  sectors: string[];
  pressureTypes: string[];
  area: { label: string; comarques?: string[] };
  locations: CaseLocation[];
  activityStatus: {
    value: ActivityStatus;
    note?: string | null;
    source?: string | null;
    date?: string | null;
  };
  actors: CaseActor[];
  claims: CaseClaim[];
  defenders: CaseDefender[];
  response: {
    status: "not-collected" | "requested" | "received" | "declined";
    text?: string | null;
    source?: string | null;
    date?: string | null;
  };
  openQuestions: string[];
  sources: SourceRef[];
  evidenceStatus: EvidenceStatus;
  review: {
    status: ReviewStatus;
    reviewedBy?: string | null;
    reviewDate?: string | null;
    note?: string | null;
  };
  /** Explicit, case-level editorial decision. Must be literally `true` to publish. */
  publicationApproved: boolean;
  /** Fictional test/demo content. */
  synthetic: boolean;
}

/** A regeneration-layer point (CATBIS org with coordinates, or a synthetic demo point). */
export interface RegenPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  place: string;
  comarca: string;
  url: string | null;
  synthetic: boolean;
}
