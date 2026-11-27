# Brand VSC Training Program

Logo ufficiale: linea ECG rossa con estremità sfumate + "VSC" + "TRAINING PROGRAM" (bianco, corsivo sottile).

## File
- `vsc-logo.svg` — lockup completo, sfondo trasparente, testo bianco (viewBox `0 200 1290 730`). Solo su sfondi scuri.
- `vsc-logo-light.svg` — stesso lockup con testo scuro (`#16161a`) per sfondi chiari (tema chiaro).
- `vsc-mark.svg` — solo la linea ECG (viewBox `0 205 760 570`): favicon, icona app, sidebar compressa.
- `vsc-logo-original.jpg` — originale di riferimento (1290×1280).
- `../src/brand.ts` — gli stessi tracciati come costanti TS (`brand.logo`, `brand.mark`: `viewBox`, `heartbeat`, `vsc`, `training`, gradiente, spessori), esportati da `@vsc-training/design-tokens`. Il testo è fatto di tracciati (nessun font necessario).

## Palette (`colors`)
background `#070707` · surface `#111112` · surfaceRaised `#19191b` · border `#2b2b2e`
primary `#e0261d` (rosso logo) · primaryMuted `#3b0f0c` · primaryBright `#ff4a3d` (hover/focus/attivo) · onPrimary `#ffffff`
text `#f5f5f5` · textMuted `#9b9ba1`
success `#3fcf7f` (solo "completato") · warning `#ffb020` · danger `#ff6b5e` (saltato/errori)

Regole: oggi/selezione = primary; saltato ✗ = danger; completato ✓ = success. Testo su pulsanti primary = onPrimary.

## Uso
- Web: copia/importa gli SVG, oppure `<svg viewBox={brand.logo.viewBox}>` con i path di `brand.ts`. Per il favicon usa `vsc-mark.svg`.
- Mobile: componente `components/Logo.tsx` (react-native-svg) con `<Logo variant="full" | "mark" />`.
- I file SVG e `brand.ts` sono generati insieme: se modifichi uno, aggiorna anche l'altro.
