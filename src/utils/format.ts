import i18next from "i18next";
import { commercialUseOf } from "../services/api/utils/license-utils";
import { Domain, LicenseInfo, Model, RiskScore, SELECTABLE_DOMAINS } from "../types";

// Date formatting. One format for tables and detail panels ("7 Jun 2026"),
// written the way the app language writes it.

/**
 * Locale for dates. The app language decides; when the system uses a regional
 * form of that same language (en-GB for "en"), its order of day and month wins.
 */
export const dateLocale = (): string => {
  const language = i18next.language || 'en';
  const base = language.split('-')[0];
  const regional = typeof navigator === 'undefined'
    ? undefined
    : (navigator.languages ?? []).find(l => l.split('-')[0] === base);
  return language.includes('-') ? language : regional ?? language;
};

/** "7 Jun 2026", or null when there is no valid date. */
const formatDay = (value?: string | null): string | null => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  // A date with no time is a calendar day, parsed as UTC. Shown in local time it
  // would move to the day before anywhere west of London.
  const timeZone = /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? 'UTC' : undefined;
  return d.toLocaleDateString(dateLocale(), { year: 'numeric', month: 'short', day: 'numeric', timeZone });
};

export const fmtDate = (iso?: string | null) => (iso ? formatDay(iso) ?? iso : "—");

/** Same date with the time of day, for "last synced" style labels. */
export const fmtDateTime = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' });
};

/**
 * Release-date cell shared by all entity tables (Models, MCP servers, Skills).
 * Same format as `fmtDate`, but "Unknown" for a missing or invalid date.
 */
export const formatReleaseDateValue = (value?: string | null): string => formatDay(value) ?? "Unknown";

/** Short count ("1.2k"). Pass null for an unknown count, never 0: unknown shows a dash. */
export const kfmt = (n?: number | null) =>
  n == null ? "—" :
    n >= 1_000_000 ? (n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0) + "m" :
      n >= 1_000 ? (n / 1_000).toFixed(n % 1_000 ? 1 : 0) + "k" :
        String(n);

export const parseRelativeDate = (text: string): Date | null => {
  if (!text) return null;
  const now = new Date();

  // Clean text
  const t = text.toLowerCase().trim();

  // "updated 2 days ago" -> "2 days ago"
  const match = t.match(/(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/);

  if (!match) return null;

  const value = parseInt(match[1]);
  const unit = match[2];

  if (value === 0) return now;

  const d = new Date(now);

  switch (unit) {
    case 'second': d.setSeconds(d.getSeconds() - value); break;
    case 'minute': d.setMinutes(d.getMinutes() - value); break;
    case 'hour': d.setHours(d.getHours() - value); break;
    case 'day': d.setDate(d.getDate() - value); break;
    case 'week': d.setDate(d.getDate() - (value * 7)); break;
    case 'month': d.setMonth(d.getMonth() - value); break; // Approximate
    case 'year': d.setFullYear(d.getFullYear() - value); break;
  }

  return d;
};

export const cleanId = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, '_');

// Normalize model names for matching across small formatting differences
export function normalizeNameForMatch(name?: string | null): string {
  if (!name) return '';

  // 1. Convert to string and lowercase
  let s = String(name).toLowerCase();

  // 2. Take only the tail of any path/scoped name (e.g. "org/model" -> "model")
  if (s.includes('/')) {
    const parts = s.split('/');
    s = parts[parts.length - 1];
  }

  // 2a. Drop a "Vendor: " prefix. OpenRouter names models "Anthropic: Claude
  // Sonnet 4"; every other source says "Claude Sonnet 4". The vendor is
  // compared separately through `provider`.
  s = s.replace(/^[^:]{2,40}:\s+(?=\S)/, '');

  // 3. Remove version prefixes like 'v' if followed by a digit (e.g. "v1.5" -> "1.5")
  s = s.replace(/^v(?=\d)/, '');

  // 4. Strip EVERYTHING that is not a letter or number
  // This collapses "flux.1-pro", "Flux 1 (Pro)", and "flux1pro" to "flux1pro"
  s = s.replace(/[^a-z0-9]/g, '');

  return s.trim();
}

// CSV/TSV conversion
/** A cell starting with one of these is run as a formula by spreadsheet apps. */
export const FORMULA_START = /^[=+\-@\t\r]/;

export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown): string => {
    if (v == null) return "";
    let s = String(Array.isArray(v) ? v.join(";") : v);
    // Text from third-party sources must not run as a spreadsheet formula.
    // Real numbers are left alone so negative values stay numeric.
    if (typeof v !== 'number' && FORMULA_START.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const out = [headers.join(",")];
  for (const r of rows) {
    out.push(headers.map(h => esc(r[h])).join(","));
  }
  return out.join("\n");
}

const MAX_DELIMITED_CHARS = 10 * 1024 * 1024;

/** Quote-aware parser for delimited text. The first row holds the column names. */
function parseDelimited(text: string, separator: ',' | '\t', label: string): Record<string, string>[] {
  if (text.length > MAX_DELIMITED_CHARS) {
    throw new Error(`${label} input size exceeds limit (10MB)`);
  }
  const rows: string[][] = [];
  let cur = "", row: string[] = [];
  let q = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else {
      if (c === '"') q = true;
      else if (c === separator) {
        row.push(cur);
        cur = '';
      } else if (c === '\n') {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
      } else if (c === '\r') {
        // ignore
      } else cur += c;
    }
  }

  row.push(cur);
  rows.push(row);

  const out: Record<string, string>[] = [];
  const head = rows[0];
  for (const r of rows.slice(1)) {
    if (!r.some(x => x && x.trim().length)) continue;
    const obj: Record<string, string> = {};
    head.forEach((h, i) => obj[h.trim()] = r[i] ?? "");
    out.push(obj);
  }

  return out;
}

export const parseCSV = (text: string) => parseDelimited(text, ',', 'CSV');

export const parseTSV = (text: string) => parseDelimited(text, '\t', 'TSV');

// Data normalization for imports
export function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    const v = obj[k];
    if (v != null && String(v).trim() !== '') return v;
  }
  return undefined;
}

const domainKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Domain for free text ("text-to-image") or for a domain name in any case ("fine-tune"). */
export function mapDomain(v?: unknown, sheetName?: string): Domain {
  // The app's own names first: the word matching below would turn LoRA into
  // Other and Audio into ASR. "Vision" is a legacy name and still maps to VLM.
  const named = SELECTABLE_DOMAINS.find(domain => domainKey(domain) === domainKey(String(v ?? '')));
  if (named) return named;
  const s = String(v || sheetName || '').toLowerCase();
  if (s.includes('multimodal') || s.includes('multi-modal') || s.includes('omni')) return 'Multimodal';
  if (s.includes('decision') || s.includes('reinforcement') || s.includes('tabular') || s.includes('forecast') || s.includes('recommend') || s.includes('robot')) return 'Decision';
  if (s.includes('vlm') || s.includes('vision')) return 'VLM';
  if (s.includes('llm') || s.includes('language') || s.includes('chat')) return 'LLM';
  if (s.includes('text-to-image') || s.includes('image')) return 'ImageGen';
  if (s.includes('video')) return 'VideoGen';
  if (s.includes('audio') || s.includes('asr') || s.includes('speech') || s.includes('tts')) return s.includes('tts') ? 'TTS' : 'ASR';
  if (s.includes('detect') || s.includes('segment')) return 'VLM';
  if (s.includes('3d') || s.includes('mesh') || s.includes('nerf')) return '3D';
  if (s.includes('world') || s.includes('sim')) return 'World/Sim';
  return 'Other';
}

export function normalizeRows(rows: any[], sheetName?: string) {
  return rows.map(r => {
    const o: any = { ...r };
    if (!o.name) o.name = pick(r, ["Model Name", "name", "Model"]);
    if (!o.provider) o.provider = pick(r, ["Company/Developer", "Company", "Developer", "Author", "Provider", "Org"]);
    if (!o.domain) o.domain = pick(r, ["Model Type", "Type", "Domain"]);
    const sheet = (r.__sheetName || sheetName || '') as string;
    o.domain = o.domain || mapDomain(o.domain, sheet);
    if (!o.url) o.url = pick(r, ["Repository/URL", "URL", "Homepage", "Website", "Link"]);
    if (!o.repo) o.repo = pick(r, ["Repository", "Repo", "GitHub", "Git"]);
    if (!o.license_name) o.license_name = pick(r, ["License", "License Name"]);
    if (o.commercial == null) {
      const cu = String(pick(r, ["Commercial Use", "Commercial"]) || '').toLowerCase();
      if (cu) o.commercial = cu.includes('yes') || cu.includes('allowed');
    }
    if (!o.release_date) o.release_date = pick(r, ["Release Date", "Released", "Date"]);
    if (!o.parameters) o.parameters = pick(r, ["Parameters", "Params", "Size"]);
    if (!o.tags) {
      const kf = pick(r, ["Key Features", "Features", "Notes"]);
      if (kf != null) o.tags = String(kf).split(/[,;]|\s·\s/).map((x: any) => String(x).trim()).filter(Boolean);
    }
    return o;
  });
}

// JSON parsing
export function safeJsonFromText(s: string) {
  try {
    return JSON.parse(s);
  } catch { /* swallow — fall through to next parse strategy */ }

  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a !== -1 && b !== -1 && b > a) {
    try {
      return JSON.parse(s.slice(a, b + 1));
    } catch { /* swallow — fall through to next parse strategy */ }
  }

  const aa = s.indexOf('['), bb = s.lastIndexOf(']');
  if (aa !== -1 && bb !== -1 && bb > aa) {
    try {
      return JSON.parse(s.slice(aa, bb + 1));
    } catch { /* swallow — fall through to next parse strategy */ }
  }

  return null;
}

// Risk analysis utilities
export function riskScore(m: Model): RiskScore {
  const L = m.license;
  if (!L) return { level: "Amber", reason: "No license info" };
  if (L.type === "Non-Commercial") return { level: "Red", reason: "Non‑commercial license" };
  if (L.copyleft) return { level: "Amber", reason: "Copyleft obligations (distribution triggers)" };
  if (commercialUseOf(L) === null) return { level: "Amber", reason: "License not known" };
  if (L.type === "Proprietary" || L.type === "Custom") return L.commercial_use ?
    { level: "Amber", reason: "Proprietary/custom terms — review T&Cs" } :
    { level: "Red", reason: "No commercial rights" };
  return { level: "Green", reason: L.attribution_required ? "Commercial OK + attribution" : "Commercial OK" };
}

export function riskExplainer(m: Model): string[] {
  const L = m.license, out: string[] = [];
  const r = riskScore(m);
  out.push(`Risk level: ${r.level} — ${r.reason}`);

  if (!L) return out;

  if (L.type === "OSI") {
    if (L.attribution_required) out.push("Attribution required where practical.");
    out.push("No copyleft — private deployments unaffected.");
  }

  if (L.copyleft) out.push("Copyleft: modify+distribute ⇒ share source (AGPL covers network use).");
  if (L.type === "Custom") out.push("Custom terms: check vendor restrictions (biometric/competitive/etc).");
  if (L.type === "Proprietary") out.push("Proprietary/API terms: review indemnity & training provenance.");
  if (m.indemnity && m.indemnity !== "None") out.push(`Indemnity: ${m.indemnity} — vendor IP shield may apply.`);
  if (m.usage_restrictions?.length) out.push(`Usage restrictions: ${m.usage_restrictions.join(", ")}.`);
  if (L.url) out.push("License → " + L.url);

  return out;
}

export function cleanModelDescription(desc?: string | null): string {
  if (!desc) return '';
  // Cap length to prevent ReDoS on massive inputs
  let s = desc.slice(0, 8192);

  // 1. Remove Markdown images
  s = s.replace(/!\[([^\]]{0,500})\]\([^)]+\)/g, '');

  // 2. Replace Markdown links with text: [text](url) -> text
  // Handle cases where link text is empty or missing
  s = s.replace(/\[([^\]]{1,500})\]\([^)]+\)/g, '$1');

  // 3. Remove header markers (start of line or after newline)
  s = s.replace(/(^|\n)#+\s+/g, '$1');

  // 4. Remove bold/italic
  s = s.replace(/(\*\*|__)(.{1,100}?)\1/g, '$2');
  s = s.replace(/(\*|_)(.{1,100}?)\1/g, '$2');

  // 5. Remove code blocks
  s = s.replace(/```[\s\S]*?```/g, '');
  s = s.replace(/`([^`]{1,500})`/g, '$1');

  // 6. Fix "Key: Value" formatting if it's run-on
  // Often seen: "Subject: Photography Input Type: Images" -> "Subject: Photography\nInput Type: Images"
  // Heuristic: Look for " Key: " preceded by a word character but not a newline
  s = s.replace(/([a-zA-Z0-9])\s+([A-Z][a-zA-Z]{1,30}:)/g, '$1\n$2');

  // 7. Clean up multiple spaces/newlines
  s = s.replace(/\n{3,}/g, '\n\n');

  return s.trim();
}
