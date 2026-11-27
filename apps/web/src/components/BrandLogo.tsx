/** Logo ufficiale VSC Training Program (SVG in public/brand). Il lockup completo ha una versione per tema chiaro. */
export function BrandLogo({ variant = "full", className = "", width }: { variant?: "full" | "mark"; className?: string; width?: number }) {
  const ratio = variant === "full" ? 730 / 1290 : 570 / 760;
  const height = width ? Math.round(width * ratio) : undefined;
  const img = (src: string, extra: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={`brand-logo ${variant} ${extra} ${className}`.trim()} src={src} alt={extra === "for-light" ? "" : "VSC Training Program"} aria-hidden={extra === "for-light" ? true : undefined} width={width} height={height} />
  );
  if (variant === "mark") return img("/brand/vsc-mark.svg", "");
  return (
    <>
      {img("/brand/vsc-logo.svg", "for-dark")}
      {img("/brand/vsc-logo-light.svg", "for-light")}
    </>
  );
}
