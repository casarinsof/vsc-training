import { brand } from "@vsc-training/design-tokens";
import Svg, { Defs, G, LinearGradient, Path, Stop } from "react-native-svg";

type Variant = "full" | "mark";

/** Logo VSC (tracciati vettoriali da design-tokens/brand). `width` in px; l'altezza segue le proporzioni. */
export function Logo({ variant = "full", width = 200 }: { variant?: Variant; width?: number }) {
  if (variant === "mark") {
    const m = brand.mark;
    return (
      <Svg width={width} height={(width * m.height) / m.width} viewBox={m.viewBox}>
        <Defs>
          <LinearGradient id="mk" gradientUnits="userSpaceOnUse" x1={m.gradient.x1} y1={0} x2={m.gradient.x2} y2={0}>
            {m.gradient.stops.map(([o, c]) => (
              <Stop key={o} offset={o} stopColor={c} />
            ))}
          </LinearGradient>
        </Defs>
        <Path d={m.heartbeat} stroke="url(#mk)" strokeWidth={m.heartbeatStroke} strokeLinejoin="round" fill="none" />
      </Svg>
    );
  }
  const l = brand.logo;
  return (
    <Svg width={width} height={(width * l.height) / l.width} viewBox={l.viewBox}>
      <Defs>
        <LinearGradient id="lg" gradientUnits="userSpaceOnUse" x1={l.gradient.x1} y1={0} x2={l.gradient.x2} y2={0}>
          {l.gradient.stops.map(([o, c]) => (
            <Stop key={o} offset={o} stopColor={c} />
          ))}
        </LinearGradient>
      </Defs>
      <Path d={l.heartbeat} stroke="url(#lg)" strokeWidth={l.heartbeatStroke} strokeLinejoin="round" fill="none" />
      <Path d={l.vsc} stroke="#ffffff" strokeWidth={l.vscStroke} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <G transform={`translate(${l.trainingTransform.x} ${l.trainingTransform.y}) skewX(${l.trainingTransform.skewX})`}>
        <Path d={l.training} stroke="#ffffff" strokeWidth={l.trainingStroke} strokeLinejoin="round" fill="none" />
      </G>
    </Svg>
  );
}
