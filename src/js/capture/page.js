// Reads the open page. Runs inside the tab (isolated world) through scripting.executeScript, so it
// must stay self-contained: no imports, no closures. It only collects; metadata.js interprets.
export function collectPage(withHtml = false) {
  const attr = (selector, name) => document.querySelector(selector)?.getAttribute(name) || "";
  const text = (element) => (element?.textContent || "").replace(/\s+/g, " ").trim();

  const metas = [];
  for (const element of document.querySelectorAll("meta[name], meta[property]")) {
    const content = element.getAttribute("content");
    if (content?.trim()) metas.push([(element.getAttribute("name") || element.getAttribute("property")).trim().toLowerCase(), content.trim()]);
  }

  const abstractBlock = [...document.querySelectorAll('#abstract, .abstract, .acl-abstract, .abstract-text, section[aria-labelledby="abstract"], [data-title="Abstract"]')]
    .map(text).find((value) => value.length > 120 && value.length < 8000) || "";

  const doiLinks = [...new Set([...document.querySelectorAll('a[href*="doi.org/10."]')].map((link) => link.href))].slice(0, 5);

  return {
    url: location.href,
    contentType: document.contentType || "",
    title: document.title || "",
    heading: text(document.querySelector("h1")),
    canonical: attr('link[rel="canonical"]', "href"),
    metas,
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((node) => node.textContent || "").slice(0, 10),
    pdfLink: findPdfLink(),
    doiLinks,
    abstractBlock,
    // Some publishers keep their data in inline scripts; their module reads it from the page text.
    html: withHtml ? document.documentElement.outerHTML : "",
  };

  function findPdfLink() {
    const isPdf = (href) => /\.pdf(\?[^#]*)?(#.*)?$/i.test(href) || /\/doi\/(e?pdf|pdfdirect)\//i.test(href) || /\/content\/pdf\/|\/pdfft\b|\/ielx?\d+\//i.test(href);
    for (const element of document.querySelectorAll("iframe[src], embed[src], object[data]")) {
      const href = element.getAttribute("src") || element.getAttribute("data") || "";
      if (isPdf(href)) return new URL(href, location.href).href;
    }
    // A link counts as this paper's PDF when its own label says so: a bare ".pdf" link may be a
    // supplement, a form, or another paper in the reference list.
    const links = [...document.querySelectorAll("a[href]")];
    const label = (link) => `${text(link)} ${link.getAttribute("title") || ""} ${link.getAttribute("aria-label") || ""}`.trim();
    const labelled = links.find((link) => /\bpdf\b/i.test(label(link)) && label(link).length < 80 && /pdf|download/i.test(link.href) && !/suppl|appendix|checklist/i.test(`${label(link)} ${link.href}`));
    return labelled?.href || "";
  }
}

/** Runs in the tab: fetches another page of the same site with the reader's own session. */
export function fetchTextInPage(url) {
  return fetch(url, { credentials: "include", headers: { accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8" } })
    .then(async (response) => ({ ok: response.ok, status: response.status, url: response.url, type: response.headers.get("content-type") || "", text: response.ok ? await response.text() : "" }))
    .catch((error) => ({ ok: false, status: 0, url, type: "", text: "", error: String(error) }));
}

/** Runs in the tab: fetches a PDF of the same site with the reader's own session, as a data: URL. */
export function fetchPdfInPage(url, maxBytes) {
  return fetch(url, { credentials: "include" })
    .then(async (response) => {
      const type = response.headers.get("content-type") || "";
      if (!response.ok) return { ok: false, status: response.status, type };
      const parts = [];
      const body = response.body.getReader();
      for (let size = 0, part; !(part = await body.read()).done;) {
        size += part.value.length;
        // Counted as it arrives: a server's own Content-Length is only a claim.
        if (size > maxBytes) { await body.cancel(); return { ok: false, status: response.status, type, tooLarge: true }; }
        parts.push(part.value);
      }
      const blob = new Blob(parts);
      const head = new TextDecoder("latin1").decode(await blob.slice(0, 1024).arrayBuffer());
      if (!head.includes("%PDF-")) return { ok: false, status: response.status, type, notPdf: true };
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      return { ok: true, status: response.status, type, data };
    })
    .catch((error) => ({ ok: false, status: 0, type: "", error: String(error) }));
}
