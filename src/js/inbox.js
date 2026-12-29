// Saving to the inbox instead of a vault: the paper waits there to be filed and tagged later.

/** The vault picker's value for "inbox (file later)". Vault ids are UUIDs, so it can't clash. */
export const INBOX_TARGET = "inbox";

/**
 * The POST /inbox body for a captured page. With a DOI it goes in by DOI, and the page's own fields
 * (its abstract above all) are kept rather than looked up again; without one, by its title.
 * @param {Record<string, unknown>} item the captured paper
 */
export function inboxCapture(item) {
  const fields = {};
  for (const [key, value] of Object.entries(item || {})) {
    const kept = typeof value === "string" ? value.trim() : value;
    if (kept === undefined || kept === null || kept === "" || (Array.isArray(kept) && !kept.length)) continue;
    fields[key] = kept;
  }
  if (fields.doi) return { source_type: "doi", source_ref: fields.doi, parsed_fields: fields };
  if (!fields.title) throw new Error("this page has no title to save.");
  return { source_type: "manual", parsed_fields: fields };
}
