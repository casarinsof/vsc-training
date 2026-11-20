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

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radii = { sm: 8, md: 14, lg: 22, pill: 999 } as const;
export const typography = {
  display: { fontSize: 40, lineHeight: 44, fontWeight: "800" },
  heading: { fontSize: 24, lineHeight: 30, fontWeight: "700" },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "400" },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "500" }
} as const;

export * from "./brand";

