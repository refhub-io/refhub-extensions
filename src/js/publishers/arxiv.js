// arxiv.org/abs/{id} has citation tags; /pdf/{id} is the file; /html/{id} has no metadata at all.
const ID = /arxiv\.org\/(?:abs|pdf|html)\/((?:[a-z-]+(?:\.[a-z]{2})?\/)?\d{4,7}(?:\.\d{4,5})?)(v\d+)?/i;
const idOf = (url) => String(url).match(ID)?.[1] || "";

export default {
  name: "arxiv",
  matches: (url) => /^https?:\/\/(www\.|export\.)?arxiv\.org\//i.test(url),
  isPdf: (url) => /\/pdf\//i.test(url),
  // The HTML reader is treated as a viewer: its article page knows more than it does.
  isViewer: (url) => /\/html\//i.test(url),
  landing: (url) => (idOf(url) ? `https://arxiv.org/abs/${idOf(url)}` : ""),
  pdfUrls: (url) => (idOf(url) ? [`https://arxiv.org/pdf/${idOf(url)}`] : []),
  async read({ url }) {
    const id = idOf(url);
    // Every arXiv paper has this DOI, but the page only mentions it in a script.
    return id ? { doi: `10.48550/arxiv.${id}`, journal: "arXiv", type: "article", scholarly: true, url: `https://arxiv.org/abs/${id}` } : {};
  },
};
