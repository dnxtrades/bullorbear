// Runs before the page is drawn, so the right mode shows from the start.
(() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch {}

  const label = () => document.getElementById("theme")?.setAttribute("aria-label", root.dataset.theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
  const apply = (theme) => { root.dataset.theme = theme; label(); };

  apply(saved === "dark" || saved === "light" ? saved : system.matches ? "dark" : "light");
  system.addEventListener("change", (e) => saved || apply(e.matches ? "dark" : "light"));
  document.addEventListener("DOMContentLoaded", () => {
    label();
    document.getElementById("theme").onclick = () => {
      saved = root.dataset.theme === "dark" ? "light" : "dark";
      apply(saved);
      try { localStorage.setItem("theme", saved); } catch {}
    };
  });
})();
