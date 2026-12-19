// Small text helpers shared by every capture path. Pure: no browser or extension APIs.

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", shy: "", thinsp: " ", ensp: " ", emsp: " ",
};

export function decodeEntities(value) {
  return String(value ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, name) => {
    if (name[0] === "#") {
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** One line of plain text: tags and entities resolved, whitespace (nbsp included) collapsed. */
export function cleanText(value) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value).replace(/<\/?[a-z][^<>]*>/gi, " ");
  // Some sites escape twice (&amp;amp;), or escape their tags: one more pass covers both.
  return decodeEntities(decodeEntities(text))
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/[\s\u00a0\u200b\ufeff]+/g, " ")
    .replace(/ ([,.])(?=\s|$)/g, "$1")
    .trim();
}

export function firstText(...values) {
  for (const value of values.flat()) {
    const text = cleanText(value);
    if (text) return text;
  }
  return "";
}

/** Lowercase letters and digits only, for comparing titles and names. */
export function fold(value) {
  return cleanText(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function compact(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== ""));
}

// ── DOI ─────────────────────────────────────────────────────────────────────

export function findDoi(value) {
  let text = String(value ?? "");
  try { text = decodeURIComponent(text); } catch { /* not url-encoded */ }
  const match = text.match(/\b10\.\d{4,9}\/[^\s"'<>?#&]+/);
  if (!match) return "";
  let doi = match[0].replace(/[.,;:]+$/, "");
  // "(doi:10.1/x)" ends with a bracket that isn't part of the DOI; "10.1016/S0021-9681(67)90001-4" has its own.
  while (/[)\]}]$/.test(doi) && count(doi, /[([{]/g) < count(doi, /[)\]}]/g)) doi = doi.slice(0, -1);
  // bioRxiv and medRxiv put the version in the page address, but it isn't part of the DOI.
  if (/^10\.1101\//.test(doi)) doi = doi.replace(/v\d+(\.(full|abstract).*)?$/i, "");
  return doi.replace(/\/(full|abstract|pdf|epub|summary)$/i, "").replace(/\.pdf$/i, "").toLowerCase();
}

const count = (text, pattern) => (text.match(pattern) || []).length;

/** The first value that really holds a DOI: publishers also put internal ids in dc.identifier. */
export function firstDoi(...values) {
  for (const value of values.flat()) {
    const doi = findDoi(value);
    if (doi) return doi;
  }
  return "";
}

// ── dates ───────────────────────────────────────────────────────────────────

export function firstYear(...values) {
  for (const value of values.flat()) {
    const match = String(value ?? "").match(/(?:^|\D)((?:1[5-9]|20)\d{2})(?!\d)/);
    if (match) return Number(match[1]);
  }
  return undefined;
}

// ── authors ─────────────────────────────────────────────────────────────────

const SUFFIX = /^(jr|sr|ii|iii|iv|phd|md)\.?$/i;
const NOT_A_NAME = /^(view profile|author links open overlay panel|show more|see all authors|et al\.?|authors? info.*|search for.*|orcid.*)$/i;

/** "Family, Given" → "Given Family", the order the rest of refhub uses. */
export function authorName(value) {
  const name = cleanText(value).replace(/^by\s+/i, "").replace(/[,;*†‡\s]+$/, "").trim();
  if (!name || NOT_A_NAME.test(name) || /^https?:|@/.test(name)) return "";
  const parts = name.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 2 && !SUFFIX.test(parts[1])) return `${parts[1]} ${parts[0]}`;
  if (parts.length === 3 && SUFFIX.test(parts[2])) return `${parts[1]} ${parts[0]}, ${parts[2]}`;
  return name;
}

/** Authors from one source: cleaned, in order, each once. A single "A; B; C" string is split. */
export function authorList(values) {
  let list = (Array.isArray(values) ? values : [values]).filter(Boolean);
  if (list.length === 1 && typeof list[0] === "string" && list[0].includes(";")) list = list[0].split(";");
  const seen = new Set();
  const names = [];
  for (const value of list) {
    const name = authorName(value);
    const key = fold(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/** The first source that names anyone. Sources are never merged: the same people in two spellings became twice as many authors. */
export function firstAuthors(...sources) {
  for (const source of sources) {
    const names = authorList(source);
    if (names.length) return names;
  }
  return [];
}

// ── addresses ───────────────────────────────────────────────────────────────

const TRACKING = /^(utm_[a-z]+|gclid|fbclid|mc_[a-z]+|_ga)$/i;

/** Absolute http(s) address without tracking parameters, or "". */
export function cleanUrl(value, base) {
  if (!value) return "";
  try {
    const url = new URL(decodeEntities(String(value).trim()), base || undefined);
    if (!/^https?:$/.test(url.protocol)) return "";
    const tracked = [...url.searchParams.keys()].filter((key) => TRACKING.test(key));
    // Only touch the query when there is something to remove: editing it re-encodes the rest.
    for (const key of tracked) url.searchParams.delete(key);
    return url.href;
  } catch {
    return "";
  }
}

const SECRET_PARAM = /^(hmac|sig|policy|md5|hash|jwt|auth|expires?|key-pair-id|googleaccessid|session(id)?|sid|ticket)$|(^|[-_])(token|signature|credential|secret|apikey|api[-_]key)$|[a-z](Token|Signature)$/;

/** True for links that carry a personal or short-lived credential. Those work now, but must not be saved to a vault. */
export function isSignedUrl(url) {
  try {
    return [...new URL(url).searchParams.keys()].some((key) => SECRET_PARAM.test(key) || SECRET_PARAM.test(key.toLowerCase()));
  } catch {
    return false;
  }
}

/** The address without its query when that carries a credential: for links that are kept, not followed. */
export function publicUrl(url) {
  return isSignedUrl(url) ? url.split(/[?#]/)[0] : url;
}

// ── hosts ───────────────────────────────────────────────────────────────────

/** The registrable part of a host, closely enough: example.com, example.co.uk, tuwien.ac.at. */
const siteOf = (host) => {
  const labels = host.split(".");
  return labels.slice(labels.length > 2 && labels.at(-1).length === 2 && labels.at(-2).length <= 3 ? -3 : -2).join(".");
};

export function sameSite(a, b) {
  try {
    const [left, right] = [new URL(a).hostname, new URL(b).hostname];
    return left === right || (!isPrivateHost(left) && siteOf(left) === siteOf(right));
  } catch {
    return false;
  }
}

/** This computer and its local network. A web page must not be able to point the extension there. */
export function isPrivateHost(host) {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  return !name.includes(".") && !name.includes(":")
    || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(name)
    || /^(0|10|127)\.\d+\.\d+\.\d+$/.test(name) || /^192\.168\.\d+\.\d+$/.test(name) || /^169\.254\.\d+\.\d+$/.test(name)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(name) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(name)
    || name.includes(":") && (/^(::|fe[89ab]|f[cd])/.test(name));
}
