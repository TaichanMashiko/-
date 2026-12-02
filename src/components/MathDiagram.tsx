import type { MathDiagramSpec } from '../types';

interface MathDiagramProps {
  spec: MathDiagramSpec;
  compact?: boolean;
}

/**
 * Fallback helper: auto-infer a crisp math diagram from common Japanese high school
 * trig/quadratic text when an older slide doesn't yet have an explicit `diagram` spec.
 */
export function inferMathDiagramFromText(text: string): MathDiagramSpec | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, '');

  // Detect cos θ = ±√3/2, ±1/2, ±1/√2, 0
  const cosMatch = clean.match(
    /\\?cos\\?(?:theta|θ)([=<>≦≧≤≥]|\\le|\\ge|\\leq|\\geq)(-?)(?:\\frac\{\\sqrt\{3\}\}\{2\}|√3\/2|\\frac\{1\}\{2\}|1\/2|\\frac\{1\}\{\\sqrt\{2\}\}|1\/√2|\\frac\{\\sqrt\{2\}\}\{2\}|√2\/2|0)/
  );
  if (cosMatch) {
    const sign = cosMatch[2] === '-' ? -1 : 1;
    const rawVal = cosMatch[0];
    if (rawVal.includes('3')) {
      const angles = sign > 0 ? [30, 330] : [150, 210];
      const labels = sign > 0 ? ['π/6', '11π/6'] : ['5π/6', '7π/6'];
      return {
        type: 'unit_circle',
        lineType: 'cos',
        value: sign * 0.866,
        valueLabel: sign > 0 ? '√3/2' : '-√3/2',
        anglesDeg: angles,
        angleLabels: labels,
        showTriangle: true,
        caption: `単位円上で x座標 (cos θ) = ${sign > 0 ? '√3/2' : '-√3/2'} となる点と動径`,
      };
    }
    if (rawVal.includes('2') && !rawVal.includes('√2') && !rawVal.includes('sqrt{2}')) {
      const angles = sign > 0 ? [60, 300] : [120, 240];
      const labels = sign > 0 ? ['π/3', '5π/3'] : ['2π/3', '4π/3'];
      return {
        type: 'unit_circle',
        lineType: 'cos',
        value: sign * 0.5,
        valueLabel: sign > 0 ? '1/2' : '-1/2',
        anglesDeg: angles,
        angleLabels: labels,
        showTriangle: true,
        caption: `単位円上で x座標 (cos θ) = ${sign > 0 ? '1/2' : '-1/2'} となる点と動径`,
      };
    }
    if (rawVal.includes('√2') || rawVal.includes('sqrt{2}')) {
      const angles = sign > 0 ? [45, 315] : [135, 225];
      const labels = sign > 0 ? ['π/4', '7π/4'] : ['3π/4', '5π/4'];
      return {
        type: 'unit_circle',
        lineType: 'cos',
        value: sign * 0.707,
        valueLabel: sign > 0 ? '1/√2' : '-1/√2',
        anglesDeg: angles,
        angleLabels: labels,
        showTriangle: true,
        caption: `単位円上で x座標 (cos θ) = ${sign > 0 ? '1/√2' : '-1/√2'} となる点と動径`,
      };
    }
  }

  // Detect sin θ = ±√3/2, ±1/2, ±1/√2
  const sinMatch = clean.match(
    /\\?sin\\?(?:theta|θ)([=<>≦≧≤≥]|\\le|\\ge|\\leq|\\geq)(-?)(?:\\frac\{\\sqrt\{3\}\}\{2\}|√3\/2|\\frac\{1\}\{2\}|1\/2|\\frac\{1\}\{\\sqrt\{2\}\}|1\/√2|\\frac\{\\sqrt\{2\}\}\{2\}|√2\/2)/
  );
  if (sinMatch) {
    const sign = sinMatch[2] === '-' ? -1 : 1;
    const rawVal = sinMatch[0];
    if (rawVal.includes('3')) {
      const angles = sign > 0 ? [60, 120] : [240, 300];
      const labels = sign > 0 ? ['π/3', '2π/3'] : ['4π/3', '5π/3'];
      return {
        type: 'unit_circle',
        lineType: 'sin',
        value: sign * 0.866,
        valueLabel: sign > 0 ? '√3/2' : '-√3/2',
        anglesDeg: angles,
        angleLabels: labels,
        showTriangle: true,
        caption: `単位円上で y座標 (sin θ) = ${sign > 0 ? '√3/2' : '-√3/2'} となる点と動径`,
      };
    }
    if (rawVal.includes('√2') || rawVal.includes('sqrt{2}')) {
      const angles = sign > 0 ? [45, 135] : [225, 315];
      const labels = sign > 0 ? ['π/4', '3π/4'] : ['5π/4', '7π/4'];
      return {
        type: 'unit_circle',
        lineType: 'sin',
        value: sign * 0.707,
        valueLabel: sign > 0 ? '1/√2' : '-1/√2',
        anglesDeg: angles,
        angleLabels: labels,
        showTriangle: true,
        caption: `単位円上で y座標 (sin θ) = ${sign > 0 ? '1/√2' : '-1/√2'} となる点と動径`,
      };
    }
    const angles = sign > 0 ? [30, 150] : [210, 330];
    const labels = sign > 0 ? ['π/6', '5π/6'] : ['7π/6', '11π/6'];
    return {
      type: 'unit_circle',
      lineType: 'sin',
      value: sign * 0.5,
      valueLabel: sign > 0 ? '1/2' : '-1/2',
      anglesDeg: angles,
      angleLabels: labels,
      showTriangle: true,
      caption: `単位円上で y座標 (sin θ) = ${sign > 0 ? '1/2' : '-1/2'} となる点と動径`,
    };
  }

  // Generic unit circle mention
  if (text.includes('単位円')) {
    return {
      type: 'unit_circle',
      anglesDeg: [30],
      angleLabels: ['θ'],
      showTriangle: true,
      caption: '単位円（半径1）：x座標 = cos θ、y座標 = sin θ',
    };
  }

  // Special right triangle mention
  if (text.includes('1:2:') || text.includes('1：2：')) {
    return {
      type: 'right_triangle',
      angleLabel: '30° (π/6)',
      baseLabel: '√3',
      heightLabel: '1',
      hypotenuseLabel: '2',
      caption: '30°・60°・90° の直角三角形（辺の比 1 : 2 : √3）',
    };
  }

  return null;
}

function UnitCircleSvg({ spec }: { spec: MathDiagramSpec }) {
  const cx = 135;
  const cy = 112;
  const r = 74;
  const angles = spec.anglesDeg ?? [];
  const labels = spec.angleLabels ?? [];
  const val = typeof spec.value === 'number' ? Math.max(-1, Math.min(1, spec.value)) : null;

  // Build optional shaded arc path (counter-clockwise in math coords)
  let arcPath = '';
  if (spec.shadedArc && spec.shadedArc.length === 2) {
    const [startDeg, endDeg] = spec.shadedArc;
    const rad1 = (startDeg * Math.PI) / 180;
    const rad2 = (endDeg * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad1);
    const y1 = cy - r * Math.sin(rad1);
    const x2 = cx + r * Math.cos(rad2);
    const y2 = cy - r * Math.sin(rad2);
    const diff = ((endDeg - startDeg) % 360 + 360) % 360;
    const largeArc = diff > 180 ? 1 : 0;
    arcPath = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 0 ${x2} ${y2} Z`;
  }

  return (
    <svg
      viewBox="0 0 270 225"
      className="w-full max-w-[260px] h-auto mx-auto select-none"
      role="img"
      aria-label={spec.caption || '単位円の図'}
    >
      {/* Background grid & axes */}
      <line x1={22} y1={cy} x2={248} y2={cy} stroke="#94a3b8" strokeWidth="1.2" />
      <line x1={cx} y1={16} x2={cx} y2={208} stroke="#94a3b8" strokeWidth="1.2" />
      <polygon points="248,112 241,108 241,116" fill="#94a3b8" />
      <polygon points="135,16 131,23 139,23" fill="#94a3b8" />
      <text x={252} y={cy + 4} fontSize="11" fill="#475569" fontStyle="italic">x</text>
      <text x={cx + 5} y={19} fontSize="11" fill="#475569" fontStyle="italic">y</text>
      <text x={cx - 12} y={cy + 13} fontSize="10" fill="#64748b">O</text>

      {/* Unit circle */}
      <circle cx={cx} cy={cy} r={r} fill="#f8fafc" stroke="#334155" strokeWidth="1.6" />

      {/* Radius 1 ticks */}
      <text x={cx + r + 4} y={cy + 12} fontSize="10" fill="#64748b">1</text>
      <text x={cx - r - 14} y={cy + 12} fontSize="10" fill="#64748b">-1</text>
      <text x={cx + 4} y={cy - r - 4} fontSize="10" fill="#64748b">1</text>
      <text x={cx + 4} y={cy + r + 12} fontSize="10" fill="#64748b">-1</text>

      {/* Optional shaded sector */}
      {arcPath && (
        <path d={arcPath} fill="rgba(99, 102, 241, 0.18)" stroke="#4f46e5" strokeWidth="1.5" />
      )}

      {/* Threshold line for cos (vertical x=val) or sin (horizontal y=val) */}
      {spec.lineType === 'cos' && val !== null && (
        <>
          <line
            x1={cx + val * r}
            y1={24}
            x2={cx + val * r}
            y2={200}
            stroke="#e11d48"
            strokeWidth="1.6"
            strokeDasharray="4 3"
          />
          <text
            x={cx + val * r + (val >= 0 ? 4 : -34)}
            y={34}
            fontSize="10"
            fontWeight="bold"
            fill="#be123c"
          >
            x={spec.valueLabel ?? val}
          </text>
        </>
      )}
      {spec.lineType === 'sin' && val !== null && (
        <>
          <line
            x1={32}
            y1={cy - val * r}
            x2={238}
            y2={cy - val * r}
            stroke="#e11d48"
            strokeWidth="1.6"
            strokeDasharray="4 3"
          />
          <text
            x={34}
            y={cy - val * r - 5}
            fontSize="10"
            fontWeight="bold"
            fill="#be123c"
          >
            y={spec.valueLabel ?? val}
          </text>
        </>
      )}

      {/* Terminal rays, right triangle helper, and solution points */}
      {angles.map((deg, idx) => {
        const rad = (deg * Math.PI) / 180;
        const px = cx + r * Math.cos(rad);
        const py = cy - r * Math.sin(rad);
        const lx = cx + (r + 18) * Math.cos(rad);
        const ly = cy - (r + 18) * Math.sin(rad);
        const label = labels[idx] ?? `${deg}°`;
        return (
          <g key={idx}>
            {/* Drop perpendicular to show right triangle on first angle */}
            {spec.showTriangle && idx === 0 && (
              <>
                <polygon
                  points={`${cx},${cy} ${px},${cy} ${px},${py}`}
                  fill="rgba(245, 158, 11, 0.22)"
                  stroke="#d97706"
                  strokeWidth="1.2"
                />
                <line
                  x1={px}
                  y1={py}
                  x2={px}
                  y2={cy}
                  stroke="#d97706"
                  strokeWidth="1.3"
                  strokeDasharray="3 2"
                />
              </>
            )}
            <line x1={cx} y1={cy} x2={px} y2={py} stroke="#2563eb" strokeWidth="2.2" />
            <circle cx={px} cy={py} r="4.2" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
            <text
              x={lx}
              y={ly + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight="bold"
              fill="#1d4ed8"
            >
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function RightTriangleSvg({ spec }: { spec: MathDiagramSpec }) {
  return (
    <svg
      viewBox="0 0 240 160"
      className="w-full max-w-[230px] h-auto mx-auto select-none"
      role="img"
      aria-label={spec.caption || '直角三角形の図'}
    >
      <polygon
        points="36,130 196,130 196,42"
        fill="rgba(79, 70, 229, 0.1)"
        stroke="#4f46e5"
        strokeWidth="2.2"
      />
      {/* Right angle marker */}
      <polyline points="182,130 182,116 196,116" fill="none" stroke="#4f46e5" strokeWidth="1.5" />
      {/* Angle arc */}
      <path d="M 66,130 A 30,30 0 0 0 62,115" fill="none" stroke="#e11d48" strokeWidth="1.8" />
      <text x={72} y={124} fontSize="11" fontWeight="bold" fill="#be123c">
        {spec.angleLabel || 'θ'}
      </text>
      {/* Side labels */}
      <text x={116} y={148} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#1e293b">
        {spec.baseLabel || '√3'}
      </text>
      <text x={206} y={90} fontSize="12" fontWeight="bold" fill="#1e293b">
        {spec.heightLabel || '1'}
      </text>
      <text x={106} y={76} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#1d4ed8">
        {spec.hypotenuseLabel || '2'}
      </text>
    </svg>
  );
}

function ParabolaSvg({ spec }: { spec: MathDiagramSpec }) {
  const a = typeof spec.a === 'number' && spec.a !== 0 ? spec.a : 1;
  const p = typeof spec.p === 'number' ? spec.p : 0;
  const q = typeof spec.q === 'number' ? spec.q : -1;
  const cx = 130;
  const cy = 110;
  const scale = 22;

  const pts: string[] = [];
  for (let x = -4.5; x <= 4.5; x += 0.15) {
    const y = a * (x - p) * (x - p) + q;
    const sx = cx + x * scale;
    const sy = cy - y * scale;
    if (sy >= 8 && sy <= 198) {
      pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
  }

  const vx = cx + p * scale;
  const vy = cy - q * scale;

  return (
    <svg
      viewBox="0 0 260 205"
      className="w-full max-w-[240px] h-auto mx-auto select-none"
      role="img"
      aria-label={spec.caption || '2次関数のグラフ'}
    >
      <line x1={18} y1={cy} x2={242} y2={cy} stroke="#94a3b8" strokeWidth="1.2" />
      <line x1={cx} y1={14} x2={cx} y2={195} stroke="#94a3b8" strokeWidth="1.2" />
      <text x={245} y={cy + 4} fontSize="11" fill="#475569" fontStyle="italic">x</text>
      <text x={cx + 5} y={18} fontSize="11" fill="#475569" fontStyle="italic">y</text>

      {pts.length > 1 && (
        <polyline points={pts.join(' ')} fill="none" stroke="#2563eb" strokeWidth="2.3" />
      )}
      <circle cx={vx} cy={vy} r="4" fill="#e11d48" />
      {spec.vertexLabel && (
        <text x={vx + 6} y={vy + (a > 0 ? 14 : -8)} fontSize="10" fontWeight="bold" fill="#be123c">
          頂点 {spec.vertexLabel}
        </text>
      )}
      {(spec.roots ?? []).map((rv, i) => {
        const rx = cx + rv * scale;
        return (
          <g key={i}>
            <circle cx={rx} cy={cy} r="3.8" fill="#16a34a" />
            <text x={rx} y={cy + 14} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#15803d">
              {spec.rootLabels?.[i] ?? rv}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function TrigGraphSvg({ spec }: { spec: MathDiagramSpec }) {
  const fn = spec.func === 'cos' ? Math.cos : Math.sin;
  const x0 = 28;
  const width = 212;
  const cy = 95;
  const amp = 55;

  const pts: string[] = [];
  for (let i = 0; i <= 80; i++) {
    const t = (i / 80) * 2 * Math.PI;
    const x = x0 + (i / 80) * width;
    const y = cy - fn(t) * amp;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  const th = typeof spec.threshold === 'number' ? spec.threshold : null;

  return (
    <svg
      viewBox="0 0 265 185"
      className="w-full max-w-[250px] h-auto mx-auto select-none"
      role="img"
      aria-label={spec.caption || '三角関数のグラフ'}
    >
      <line x1={16} y1={cy} x2={252} y2={cy} stroke="#94a3b8" strokeWidth="1.2" />
      <line x1={x0} y1={20} x2={x0} y2={170} stroke="#94a3b8" strokeWidth="1.2" />
      <text x={x0 - 10} y={cy - amp + 4} fontSize="10" fill="#64748b">1</text>
      <text x={x0 - 14} y={cy + amp + 4} fontSize="10" fill="#64748b">-1</text>
      <text x={x0 + width / 2} y={cy + 14} textAnchor="middle" fontSize="10" fill="#475569">π</text>
      <text x={x0 + width} y={cy + 14} textAnchor="middle" fontSize="10" fill="#475569">2π</text>

      <polyline points={pts.join(' ')} fill="none" stroke="#2563eb" strokeWidth="2.2" />

      {th !== null && (
        <>
          <line
            x1={x0}
            y1={cy - th * amp}
            x2={x0 + width}
            y2={cy - th * amp}
            stroke="#e11d48"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <text x={x0 + 4} y={cy - th * amp - 4} fontSize="10" fontWeight="bold" fill="#be123c">
            y = {spec.thresholdLabel ?? th}
          </text>
        </>
      )}
    </svg>
  );
}

function NumberLineSvg({ spec }: { spec: MathDiagramSpec }) {
  const pts = spec.points ?? [];
  const allVals = [
    ...pts.map((p) => p.value),
    ...(spec.intervals ?? []).flatMap((iv) => [iv.from, iv.to]),
  ];
  const minV = allVals.length ? Math.min(...allVals) - 1 : -3;
  const maxV = allVals.length ? Math.max(...allVals) + 1 : 3;
  const span = Math.max(1, maxV - minV);
  const toX = (v: number) => 28 + ((v - minV) / span) * 204;

  return (
    <svg
      viewBox="0 0 260 85"
      className="w-full max-w-[250px] h-auto mx-auto select-none"
      role="img"
      aria-label={spec.caption || '数直線の図'}
    >
      <line x1={18} y1={52} x2={244} y2={52} stroke="#475569" strokeWidth="1.6" />
      <polygon points="246,52 238,48 238,56" fill="#475569" />

      {(spec.intervals ?? []).map((iv, i) => {
        const x1 = toX(iv.from);
        const x2 = toX(iv.to);
        return (
          <g key={i}>
            <rect x={Math.min(x1, x2)} y={30} width={Math.abs(x2 - x1)} height={22} fill="rgba(79,70,229,0.2)" />
            <line x1={x1} y1={30} x2={x2} y2={30} stroke="#4f46e5" strokeWidth="2.2" />
            <line x1={x1} y1={30} x2={x1} y2={52} stroke="#4f46e5" strokeWidth="1.6" />
            <line x1={x2} y1={30} x2={x2} y2={52} stroke="#4f46e5" strokeWidth="1.6" />
            <circle cx={x1} cy={52} r="4" fill={iv.fromClosed ? '#4f46e5' : '#ffffff'} stroke="#4f46e5" strokeWidth="1.8" />
            <circle cx={x2} cy={52} r="4" fill={iv.toClosed ? '#4f46e5' : '#ffffff'} stroke="#4f46e5" strokeWidth="1.8" />
          </g>
        );
      })}

      {pts.map((pt, i) => {
        const x = toX(pt.value);
        return (
          <g key={i}>
            <circle cx={x} cy={52} r="4" fill={pt.closed !== false ? '#2563eb' : '#ffffff'} stroke="#2563eb" strokeWidth="1.8" />
            <text x={x} y={72} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#1e293b">
              {pt.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function MathDiagram({ spec, compact = false }: MathDiagramProps) {
  return (
    <div
      className={`bg-white border border-indigo-100 rounded-xl flex flex-col items-center justify-center ${
        compact ? 'p-2' : 'p-3'
      }`}
    >
      {spec.type === 'unit_circle' && <UnitCircleSvg spec={spec} />}
      {spec.type === 'right_triangle' && <RightTriangleSvg spec={spec} />}
      {spec.type === 'parabola' && <ParabolaSvg spec={spec} />}
      {spec.type === 'trig_graph' && <TrigGraphSvg spec={spec} />}
      {spec.type === 'number_line' && <NumberLineSvg spec={spec} />}
      {spec.caption && (
        <p className="text-[11px] font-semibold text-slate-600 text-center mt-1.5 leading-snug">
          {spec.caption}
        </p>
      )}
    </div>
  );
}
