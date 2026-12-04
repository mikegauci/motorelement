const NSX_BODY =
  'M272 117 L271 122 Q269 127 263 127 L245 127 A22 22 0 0 0 201 127 L121 127 A22 22 0 0 0 77 127 L63 127 Q57 126 57 120 L56 100 L57 92 L64 93 L92 94 L130 85 Q152 81 172 84 L204 99 Q238 103 265 111 Q273 114 272 117 Z'
const NSX_WINDOW = 'M171 87 L194 99 L134 99 Q133 92 139 88 Q155 85 171 87 Z'
const NSX_INTAKE = 'M117 105 L135 102 L134 112 L119 113 Z'
const NSX_SHOULDER = 'M62 106 Q160 106 258 111'

function Nsx({ stroke, accent, wheelFill, dashed }: { stroke: string; accent: string; wheelFill: string; dashed?: boolean }) {
  const lineProps = {
    fill: 'none',
    stroke,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
    vectorEffect: 'non-scaling-stroke' as const,
    strokeDasharray: dashed ? '9 5' : undefined,
  }
  return (
    <>
      <path d={NSX_BODY} {...lineProps} strokeWidth={3} />
      <path d={NSX_WINDOW} {...lineProps} strokeWidth={2} />
      <path d={NSX_INTAKE} {...lineProps} strokeWidth={2} />
      <path d={NSX_SHOULDER} {...lineProps} strokeWidth={1.5} strokeOpacity={0.5} />
      <line x1={262} y1={114} x2={270} y2={116.5} stroke={stroke} strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <rect x={55.5} y={95} width={4} height={8} fill={accent} />
      {[99, 223].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={126} r={15} fill={wheelFill} stroke={stroke} strokeWidth={3} vectorEffect="non-scaling-stroke" />
          <circle cx={cx} cy={126} r={8} fill="none" stroke={stroke} strokeWidth={1.5} strokeOpacity={0.6} vectorEffect="non-scaling-stroke" />
          <circle cx={cx} cy={126} r={2.5} fill={stroke} />
        </g>
      ))}
    </>
  )
}

export function InstantArt() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" aria-hidden>
      <rect width={320} height={180} fill="#0f0f10" />
      <g transform="translate(320 0) scale(-1 1)">
        <g stroke="#DC2626" strokeWidth={3} strokeLinecap="round" opacity={0.9}>
          <line x1={14} y1={98} x2={46} y2={98} />
          <line x1={22} y1={110} x2={48} y2={110} />
          <line x1={8} y1={122} x2={44} y2={122} />
        </g>
        <line x1={36} y1={141} x2={296} y2={141} stroke="#ffffff" strokeOpacity={0.15} strokeWidth={2} />
        <Nsx stroke="#ffffff" accent="#DC2626" wheelFill="#0f0f10" />
        <path d="M284 14 L264 48 L278 48 L268 76 L298 38 L284 38 L294 14 Z" fill="#DC2626" />
      </g>
    </svg>
  )
}

export function DesignerArt() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" aria-hidden>
      <rect width={320} height={180} fill="#0f0f10" />
      <rect x={60} y={18} width={200} height={144} rx={12} fill="#18181b" stroke="#ffffff" strokeOpacity={0.5} strokeWidth={3} />
      <rect x={72} y={30} width={176} height={104} rx={4} fill="#0f0f10" />
      <g transform="translate(320 0) scale(-1 1)">
        <g transform="translate(45.2 4.3) scale(0.7)">
          <Nsx stroke="#ffffff" accent="#DC2626" wheelFill="#0f0f10" dashed />
        </g>
      </g>
      <circle cx={92} cy={148} r={5} fill="#DC2626" />
      <circle cx={108} cy={148} r={5} fill="#ffffff" />
      <circle cx={124} cy={148} r={5} fill="#71717a" />
      <line x1={302} y1={168} x2={244} y2={95} stroke="#a1a1aa" strokeWidth={9} strokeLinecap="round" />
      <line x1={244} y1={95} x2={237} y2={86} stroke="#DC2626" strokeWidth={4} strokeLinecap="round" />
    </svg>
  )
}
