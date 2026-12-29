// The refhub API, as the extension uses it: one key, a handful of routes.
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createApi(config) {
  const request = async (method, path, body) => {
    let response;
    try {
      response = await fetch(`${config.apiBaseUrl}/api/v1${path}`, {
        method,
        headers: { Authorization: `Bearer ${config.apiKey}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(0, "offline", "could not reach refhub. check your connection and try again.");
    }
    const data = await response.json().catch(() => ({}));
    if (response.ok) return data;
    const message = data?.error?.message || "";
    if (response.status === 401) throw new ApiError(401, "key_rejected", "your api key was rejected. check it in settings.");
    if (response.status === 403 && data?.error?.code === "missing_scope") throw new ApiError(403, "missing_scope", "this key is read-only: saving needs a key with vaults:write. change it in settings.");
    if (response.status === 403) throw new ApiError(403, "key_forbidden", `this api key isn't allowed to do that. ${message}`.trim());
    if (response.status === 429) throw new ApiError(429, "rate_limited", "too many requests. wait a minute and try again.");
    throw new ApiError(response.status, data?.error?.code || "", message || `something went wrong at refhub (${response.status}). try again later.`);
  };

  const item = (vaultId, itemId = "") => `/vaults/${encodeURIComponent(vaultId)}/items${itemId && `/${encodeURIComponent(itemId)}`}`;
  return {
    listVaults: async () => (await request("GET", "/vaults")).data || [],
    driveStatus: async () => (await request("GET", "/extension/google-drive-status")).data || { linked: false },
    lookupDoi: async (doi) => (await request("POST", "/semantic-scholar/doi-metadata", { doi })).data || null,
    addItem: async (vaultId, paper) => (await request("POST", item(vaultId), { items: [paper] })).data?.[0],
    /**
     * Whether the key may write (vaults:write). No route reports a key's scopes, so this sends an
     * empty inbox capture: the scope is checked first (403 missing_scope for a read-only key), then
     * the body, which is refused as empty (400), so nothing is ever made.
     */
    async canWrite() {
      try {
        await request("POST", "/inbox", {});
        return true;
      } catch (error) {
        if (error.code === "missing_scope") return false;
        if (error.status === 400) return true;
        throw error;
      }
    },
    /** Puts a paper in the inbox, to be filed and tagged later. @param {object} body a POST /inbox body */
    addToInbox: async (body) => (await request("POST", "/inbox", body)).data,
    /** The copy of this paper the vault already has, by DOI, or null. */
    async findDuplicate(vaultId, paper) {
      if (!paper.doi) return null;
      // The check compares DOIs exactly, and older entries may keep the publisher's capitals.
      const spellings = [...new Set([paper.doi, paper.doi.toUpperCase(), paper.doi.replace(/^10\.48550\/arxiv/, "10.48550/arXiv")])];
      const { data } = await request("POST", `${item(vaultId)}/import-preview`, { items: spellings.map((doi) => ({ title: paper.title, doi })) });
      return data?.would_update?.[0]?.existing || null;
    },
    startPdf: async (vaultId, itemId) => (await request("POST", `${item(vaultId, itemId)}/pdf/session`)).data,
    finishPdf: async (vaultId, itemId, body) => request("POST", `${item(vaultId, itemId)}/pdf/complete`, body),
  };
}
