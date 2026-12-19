// Finds which paper a PDF is, without a PDF library: the DOI in its XMP packet, or the DOI link most
// publishers print on page one. Enough to look the paper up; pure and unit-tested.
import { authorList, cleanText, compact, findDoi } from "./text.js";

// A few kilobytes can unpack to gigabytes: stop long before that.
const MAX_INFLATED_STREAM = 2 * 1024 * 1024;
const MAX_INFLATED = 16 * 1024 * 1024;

const latin1 = (bytes) => new TextDecoder("latin1").decode(bytes);

export function isPdf(bytes) {
  return latin1(bytes.subarray(0, 1024)).includes("%PDF-");
}

export async function readPdf(bytes) {
  const raw = latin1(bytes);
  const texts = [raw, ...(await inflateSome(bytes, raw))];
  const xmp = readXmp(bytes, raw);
  // In order of trust: the packet's own DOI, then a link to doi.org, then a printed "doi:".
  let doi = xmp.doi;
  for (const text of texts) doi ||= findDoi(text.match(/\(?https?:\/\/(?:dx\.)?doi\.org\/(10\.[^)\s>]+)/i)?.[1]);
  for (const text of texts) doi ||= findDoi(text.match(/\bdoi:?\s{0,2}(10\.\d{4,9}\/[^)\s>]+)/i)?.[1]);
  // Only the DOI is trusted blindly. Titles and authors in PDFs are often a template's ("Entire
  // document", "tvc-su17"), so they're a fallback, and only from the XMP packet with both present.
  const named = !doi && xmp.title.length > 8 && xmp.authors.length > 0;
  return compact({ doi, title: named ? xmp.title : "", authors: named ? xmp.authors : [] });
}

function readXmp(bytes, raw) {
  const start = raw.indexOf("<x:xmpmeta");
  const end = raw.indexOf("</x:xmpmeta>", start);
  if (start < 0 || end < 0) return { doi: "", title: "", authors: [] };
  const xml = new TextDecoder().decode(bytes.subarray(start, end));
  const items = (tag) => [...(xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] || "").matchAll(/<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/g)].map((match) => match[1]);
  return {
    doi: findDoi(xml.match(/<(?:prism|pdfx|crossmark):doi>([^<]+)</i)?.[1] || xml.match(/<dc:identifier>([^<]+)</)?.[1]),
    title: cleanText(items("dc:title")[0] || ""),
    authors: authorList(items("dc:creator")),
  };
}

/** The first compressed streams, where newer PDFs keep their link addresses. Bounded: this runs on every PDF tab. */
async function inflateSome(bytes, raw, limit = 60) {
  const found = [];
  let room = MAX_INFLATED;
  const pattern = /\/FlateDecode[^]{0,200}?stream\r?\n/g;
  for (let match; found.length < limit && (match = pattern.exec(raw));) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    pattern.lastIndex = end;
    if (end - start > 400_000) continue;
    const text = await inflate(bytes.subarray(start, end), Math.min(room, MAX_INFLATED_STREAM));
    if (text) found.push(text);
    room -= text.length;
    if (room <= 0) break;
  }
  return found;
}

async function inflate(bytes, limit) {
  const stream = new DecompressionStream("deflate");
  const writer = stream.writable.getWriter();
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  const chunks = [];
  const reader = stream.readable.getReader();
  try {
    let size = 0;
    for (let part; size < limit && !(part = await reader.read()).done; size += part.value.length) chunks.push(latin1(part.value.subarray(0, limit - size)));
    if (size >= limit) await reader.cancel();
  } catch { /* trailing bytes after the stream, or not zlib: keep what came out */ }
  return chunks.join("");
}
