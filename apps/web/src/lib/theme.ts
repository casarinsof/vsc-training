export type ThemeChoice = "auto" | "light" | "dark";
export const THEME_KEY = "vsc-theme";

export function readThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function resolveTheme(choice: ThemeChoice): "light" | "dark" {
  if (choice !== "auto") return choice;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyTheme(choice: ThemeChoice) {
  document.documentElement.dataset.theme = resolveTheme(choice);
}

export function saveThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "auto") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {}
  applyTheme(choice);
}

/** Script eseguito prima del primo paint per evitare il lampo del tema sbagliato.
 *  In "Automatico" (nessuna scelta salvata) segue anche i cambi del tema di sistema, su qualunque pagina. */
export const themeInitScript = `(function(){try{var k="${THEME_KEY}",m=window.matchMedia("(prefers-color-scheme: light)");function a(){var s=localStorage.getItem(k);document.documentElement.dataset.theme=s==="light"||s==="dark"?s:(m.matches?"light":"dark")}a();m.addEventListener("change",a)}catch(e){}})()`;
