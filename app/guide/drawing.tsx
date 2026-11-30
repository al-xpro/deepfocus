// What the guide's line drawings share: words laid over the SVG at one size
// (they read the same at 320 px and at 54rem), and the sea's surface, fading
// out at both ends like the page's dividers.

type Anchor = "start" | "middle" | "end";

/** A label over a drawing of `width` × `height` units, at a point in its units, centered on it vertically. */
export function Label({
  x,
  y,
  width,
  height,
  anchor = "middle",
  className = "text-[0.8125rem] font-light text-white/80 md:text-[0.9375rem]",
  children,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  anchor?: Anchor;
  className?: string;
  children: string;
}) {
  const shift = anchor === "start" ? "0" : anchor === "end" ? "-100%" : "-50%";
  return (
    <span
      className={`absolute whitespace-nowrap leading-none ${className}`}
      style={{ left: `${((x / width) * 100).toFixed(2)}%`, top: `${((y / height) * 100).toFixed(2)}%`, transform: `translate(${shift}, -50%)` }}
    >
      {children}
    </span>
  );
}

/** The sea's surface across a drawing, fading out at both ends, and a few swells nearer. */
export function Sea({ id, width, y, swells = true }: { id: string; width: number; y: number; swells?: boolean }) {
  return (
    <>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={width} y1={y} y2={y}>
          <stop offset="0" stopColor="currentColor" stopOpacity={0} />
          <stop offset="0.15" stopColor="currentColor" stopOpacity={0.45} />
          <stop offset="0.85" stopColor="currentColor" stopOpacity={0.45} />
          <stop offset="1" stopColor="currentColor" stopOpacity={0} />
        </linearGradient>
      </defs>
      <line x1={0} y1={y} x2={width} y2={y} stroke={`url(#${id})`} strokeWidth={1} />
      {swells
        ? [
            { dy: 40, inset: 0.2, opacity: 0.18 },
            { dy: 60, inset: 0.3, opacity: 0.12 },
            { dy: 76, inset: 0.4, opacity: 0.08 },
          ].map((swell) => (
            <line
              key={swell.dy}
              x1={width * swell.inset}
              y1={y + swell.dy}
              x2={width * (1 - swell.inset)}
              y2={y + swell.dy}
              stroke="currentColor"
              strokeOpacity={swell.opacity}
              strokeWidth={0.75}
              vectorEffect="non-scaling-stroke"
            />
          ))
        : null}
    </>
  );
}

/** A bottlenose in profile, nose to the right, about 55 units long: a slim body, the beak, a hooked fin. */
export function DolphinShape({ x, y, angle, scale = 0.92 }: { x: number; y: number; angle: number; scale?: number }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)}) scale(${scale})`} fill="currentColor">
      <path d="M-26 0.5C-19-5-2-7.5 12-5C16-4.3 19-3.4 22-3.2C25-3 27-2.6 28-2C26.5-1.2 24-0.6 21-0.3C12 3.5-6 4.8-26 0.5Z" />
      <path d="M-4-6.2C-2.5-10.5 0-13 3.5-13.8C2.5-10.2 3-7.8 4.5-6.2Z" />
      <path d="M-24.5 0.4L-32-5.4C-31-2.2-29.8-0.6-28.6 0.4C-29.8 1.4-31 3-32 6Z" />
      <path d="M6 2.2L2 8L10 2.8Z" />
    </g>
  );
}

/** A gull in flight, wings in a soft M. */
export function GullInFlight({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <path
      d="M-10 2C-7-3-3-3 0 1C3-3 7-3 10 2"
      transform={`translate(${x} ${y}) scale(${size})`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
  );
}
