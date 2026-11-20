/** Logo ufficiale VSC Training Program (SVG in public/brand). */
export function BrandLogo({ variant = "full", className = "", width }: { variant?: "full" | "mark"; className?: string; width?: number }) {
  const src = variant === "full" ? "/brand/vsc-logo.svg" : "/brand/vsc-mark.svg";
  const ratio = variant === "full" ? 730 / 1290 : 570 / 760;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`brand-logo ${variant} ${className}`.trim()}
      src={src}
      alt="VSC Training Program"
      width={width}
      height={width ? Math.round(width * ratio) : undefined}
    />
  );
}
