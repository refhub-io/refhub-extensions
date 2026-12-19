/** The object assigned to `name` in a page's inline script (`name = {…}`), or null. Works on page text, so no page code runs. */
export function assignedJson(html, name) {
  const text = String(html || "");
  const match = new RegExp(`${name.replaceAll(".", "\\.")}\\s*=\\s*\\{`).exec(text);
  if (!match) return null;
  const start = match.index + match[0].length - 1;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) {
      try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}
