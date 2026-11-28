#!/usr/bin/env node
// Scan built artifacts (default: dist/) for content that must never ship:
//   1. identifiers and text of the unreviewed territory cases — taken from the
//      git-ignored local fixture when present, plus a small built-in list of
//      case IDs / subject names / Notion page IDs so the check still works in CI
//      where the fixture does not exist;
//   2. SYNTHETIC fixture identifiers (unless --allow-synthetic, for demo builds);
//   3. Notion credentials (token patterns, and the NOTION_API_KEY value if set).
// Every file type is scanned (HTML, JS, CSS, JSON, sourcemaps, XML, txt…).
// Exit code 1 on any hit.
//
//   node scripts/scan-artifacts.mjs [dir] [--allow-synthetic]
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--")) ?? "dist";
const allowSynthetic = args.includes("--allow-synthetic");
const LOCAL = "local/territory-cases.local.yaml";
const SYNTH = "src/data/territory/synthetic-cases.yaml";

// Built-in: identifiers only (no allegation text lives in version control).
const BUILTIN = [
    "bages-potash-icl",
    "parc-alba-panattoni",
    "sant-marti-patel-lead",
    "Iberpotash",
    "ICL Iberia",
    "Panattoni",
    "Patel SAU",
    "Vall Companys",
    "territorial-pressures",
    // Notion pages: research page, tagged actor records, case source records
    "a861441510e1831da46a01999af462ad",
    "bda1441510e183efb01801b4867f5a79",
    "52f1441510e18355a53b018dfee67960",
    "40c1441510e181bcb676e1b5c483703b",
    "40c1441510e1815581b0ce4c111079cf",
    "40c1441510e18146a4b7c39d67169d30",
    "41a1441510e181c1a3e3f06d11f539d1",
    "3ce1441510e18173866fdc2ac4bd3343",
];

function fixtureTokens(file) {
    if (!fs.existsSync(file)) return [];
    const data = yaml.load(fs.readFileSync(file, "utf8")) ?? {};
    const out = [];
    const push = (s) => {
        if (typeof s !== "string") return;
        const t = s.trim();
        // Long free text: use a distinctive 40-char slice (robust to escaping of
        // later punctuation); short strings must be ≥ 6 chars to avoid noise.
        if (t.length >= 40) out.push(t.slice(0, 40));
        else if (t.length >= 6) out.push(t);
    };
    for (const c of data.cases ?? []) {
        push(c.id);
        push(c.title);
        push(c.summary);
        c.locations?.forEach((l) => (push(l.label), push(l.note)));
        push(c.activityStatus?.note);
        // Subject actors (companies etc.). Defender and public-body NAMES are
        // not used as tokens: they may legitimately appear in the public
        // directory. Their case-specific notes are.
        c.actors?.forEach((a) => {
            if (a.kind === "company") push(a.name);
            push(a.actorId?.length >= 32 ? a.actorId : null);
            push(a.roleNote);
        });
        c.claims?.forEach((cl) => (push(cl.text), push(cl.attributedTo)));
        c.defenders?.forEach((d) => (push(d.relationshipNote), push(d.actorId?.length >= 32 ? d.actorId : null)));
        c.openQuestions?.forEach(push);
        c.sources?.forEach((s) => s.internalOnly && push(s.title));
        push(c.review?.note);
    }
    return out;
}

function syntheticTokens(file) {
    const data = yaml.load(fs.readFileSync(file, "utf8")) ?? {};
    return [
        ...(data.cases ?? []).flatMap((c) => [c.id, c.title]),
        ...(data.regeneration ?? []).map((r) => r.name),
    ];
}

const groups = [
    { label: "unreviewed case content", tokens: [...new Set([...BUILTIN, ...fixtureTokens(LOCAL)])] },
    ...(allowSynthetic ? [] : [{ label: "synthetic fixture", tokens: syntheticTokens(SYNTH) }]),
];
const secretPatterns = [/\bsecret_[A-Za-z0-9]{20,}/, /\bntn_[A-Za-z0-9]{20,}/];
if (process.env.NOTION_API_KEY) secretPatterns.push(new RegExp(process.env.NOTION_API_KEY.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

// Text as it may appear in artifacts: raw, HTML-escaped, JSON-escaped.
const variants = (t) => {
    const html = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const json = JSON.stringify(t).slice(1, -1);
    const uni = json.replace(/[\u0080-￿]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
    return [...new Set([t, html, json, uni, t.replace(/'/g, "&#x27;"), t.replace(/'/g, "&#39;")])];
};

function walk(d) {
    return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(d, e.name);
        return e.isDirectory() ? walk(p) : [p];
    });
}

if (!fs.existsSync(dir)) {
    console.error(`[scan] ${dir} does not exist — run a build first`);
    process.exit(2);
}
const files = walk(dir);
const textExt = /\.(html?|js|mjs|cjs|css|json|map|xml|txt|svg|webmanifest|md)$/i;
let hits = 0;
let scanned = 0;
for (const f of files) {
    const buf = fs.readFileSync(f);
    // Binary files are scanned too (as latin1) — cheap and catches embedded text.
    const text = textExt.test(f) ? buf.toString("utf8") : buf.toString("latin1");
    scanned++;
    for (const g of groups) {
        for (const tok of g.tokens) {
            for (const v of variants(tok)) {
                if (text.includes(v)) {
                    hits++;
                    console.error(`[scan] HIT (${g.label}) ${JSON.stringify(tok)} in ${f}`);
                    break;
                }
            }
        }
    }
    for (const re of secretPatterns) {
        if (re.test(text)) {
            hits++;
            console.error(`[scan] HIT (credential pattern ${re.source.slice(0, 12)}…) in ${f}`);
        }
    }
}
const maps = files.filter((f) => f.endsWith(".map")).length;
const n = groups.reduce((a, g) => a + g.tokens.length, 0);
console.log(
    `[scan] ${scanned} files (${maps} sourcemaps) in ${dir}; ${n} tokens` +
        ` (local fixture ${fs.existsSync(LOCAL) ? "present" : "absent"}; synthetic ${allowSynthetic ? "allowed" : "forbidden"}); ${hits} hit(s)`,
);
process.exit(hits ? 1 : 0);
