// Dark unless the reader chose light, as in the refhub app. A plain script in <head>, so the page never flashes the other theme.
(() => {
  const KEY = "refhub-theme";
  const read = () => { try { return localStorage.getItem(KEY) === "light" ? "light" : "dark"; } catch { return "dark"; } };
  document.documentElement.dataset.theme = read();
  addEventListener("DOMContentLoaded", () => {
    const button = document.querySelector("#theme-toggle");
    if (!button) return;
    const label = () => { const next = read() === "dark" ? "light" : "dark"; button.title = `switch to ${next} mode`; button.setAttribute("aria-label", button.title); };
    label();
    button.addEventListener("click", () => {
      const next = read() === "dark" ? "light" : "dark";
      try { localStorage.setItem(KEY, next); } catch { /* private window: this page only */ }
      document.documentElement.dataset.theme = next;
      label();
    });
  });
})();
