export const colors = {
  background: "#070707",
  surface: "#111112",
  surfaceRaised: "#19191b",
  border: "#2b2b2e",
  primary: "#e0261d",
  primaryMuted: "#3b0f0c",
  primaryBright: "#ff4a3d",
  onPrimary: "#ffffff",
  text: "#f5f5f5",
  textMuted: "#9b9ba1",
  success: "#3fcf7f",
  warning: "#ffb020",
  danger: "#ff6b5e"
} as const;

/** Palette tema chiaro (stesse chiavi di `colors`). Testo e stati rispettano il contrasto WCAG AA. */
export const lightColors = {
  background: "#f4f4f6",
  surface: "#ffffff",
  surfaceRaised: "#eeeef1",
  border: "#d9d9de",
  primary: "#e0261d",
  primaryMuted: "#fde3e1",
  primaryBright: "#c71f17",
  onPrimary: "#ffffff",
  text: "#16161a",
  textMuted: "#5c5c66",
  success: "#12803f",
  warning: "#a85d00",
  danger: "#c62d21"
} as const;

export const themes = { dark: colors, light: lightColors } as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radii = { sm: 8, md: 14, lg: 22, pill: 999 } as const;
export const typography = {
  display: { fontSize: 40, lineHeight: 44, fontWeight: "800" },
  heading: { fontSize: 24, lineHeight: 30, fontWeight: "700" },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "400" },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "500" }
} as const;

export * from "./brand";

