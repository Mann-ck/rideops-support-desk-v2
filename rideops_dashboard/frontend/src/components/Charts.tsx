import { useState } from "react";

interface Point {
  label: string;
  value: number;
  sub?: number;
  muted?: boolean;
}

interface Props {
  points: Point[];
  height?: number;
  kind: "bar" | "line";
  target?: number;
  targetLabel?: string;
  valueLabel: string;
  subLabel?: string;
  width?: number;
}

/** Small hand-rolled SVG chart: weekly bars or a line, with an optional stacked sub-series and target line. */
export function WeekChart({ points, height = 190, kind, target, targetLabel, valueLabel, subLabel, width = 640 }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const W = width;
  const H = height;
  const pad = { l: 34, r: 10, t: 12, b: 26 };
  const max = Math.max(1, ...points.map((p) => p.value), target ?? 0) * 1.1;
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const step = iw / Math.max(points.length, 1);
  const x = (i: number) => pad.l + step * i + step / 2;
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = niceTicks(max);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  const subLine = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.sub ?? 0)}`).join(" ");
  const h = hover !== null ? points[hover] : null;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={valueLabel} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="grid" />
            <text x={pad.l - 6} y={y(t) + 3} className="axis" textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        {target !== undefined && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} className="target" />
            <text x={W - pad.r} y={y(target) - 4} className="axis target-label" textAnchor="end">
              {targetLabel ?? `target ${target}`}
            </text>
          </g>
        )}
        {kind === "bar" &&
          points.map((p, i) => (
            <g key={i}>
              <rect
                x={x(i) - step * 0.34}
                y={y(p.value)}
                width={step * 0.68}
                height={Math.max(0, pad.t + ih - y(p.value))}
                className={p.muted ? "bar muted" : "bar"}
              />
              {p.sub !== undefined && (
                <rect
                  x={x(i) - step * 0.34}
                  y={y(p.sub)}
                  width={step * 0.68}
                  height={Math.max(0, pad.t + ih - y(p.sub))}
                  className="bar sub"
                />
              )}
            </g>
          ))}
        {kind === "line" && (
          <>
            {points.some((p) => p.sub !== undefined) && <path d={subLine} className="line sub" />}
            <path d={line} className="line" />
            {points.map((p, i) => (
              <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 4 : 2.5} className={p.muted ? "dot muted" : "dot"} />
            ))}
          </>
        )}
        {points.map((p, i) =>
          i % Math.ceil(points.length / 7) === 0 || i === points.length - 1 ? (
            <text key={`l${i}`} x={x(i)} y={H - 8} className="axis" textAnchor="middle">
              {p.label}
            </text>
          ) : null,
        )}
        {points.map((_, i) => (
          <rect key={`h${i}`} x={x(i) - step / 2} y={pad.t} width={step} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      <div className="chart-readout">
        {h ? (
          <>
            <b>Week of {h.label}</b>
            <span>
              {valueLabel}: <b>{h.value}</b>
            </span>
            {h.sub !== undefined && subLabel && (
              <span>
                {subLabel}: <b>{h.sub}</b>
              </span>
            )}
            {h.muted && <span className="muted-text">partial week</span>}
          </>
        ) : (
          <span className="muted-text">Hover a week for its numbers</span>
        )}
      </div>
    </div>
  );
}

function niceTicks(max: number): number[] {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max; v += step) out.push(Math.round(v));
  return out;
}

export function HBar({ value, max, tone = "ink" }: { value: number; max: number; tone?: "ink" | "warn" | "ok" | "soft" }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <span className="hbar">
      <span className={`hbar-fill ${tone}`} style={{ width: `${w}%` }} />
    </span>
  );
}
