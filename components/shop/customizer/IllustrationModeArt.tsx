const CAR_BODY =
  'M70 124 L74 108 Q78 100 92 98 L128 94 Q146 74 176 72 L206 72 Q224 74 238 92 L250 98 Q256 102 256 112 L256 124 Z'
const CAR_WINDOW = 'M138 94 Q152 81 175 80 L200 80 Q214 81 224 93 Z'

function Car({ stroke, wheelFill }: { stroke: string; wheelFill: string }) {
  return (
    <>
      <path d={CAR_BODY} fill="none" stroke={stroke} strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <path d={CAR_WINDOW} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={104} cy={124} r={15} fill={wheelFill} stroke={stroke} strokeWidth={3} vectorEffect="non-scaling-stroke" />
      <circle cx={222} cy={124} r={15} fill={wheelFill} stroke={stroke} strokeWidth={3} vectorEffect="non-scaling-stroke" />
      <circle cx={104} cy={124} r={5} fill={stroke} />
      <circle cx={222} cy={124} r={5} fill={stroke} />
    </>
  )
}

export function InstantArt() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" aria-hidden>
      <rect width={320} height={180} fill="#0f0f10" />
      <g stroke="#DC2626" strokeWidth={3} strokeLinecap="round" opacity={0.9}>
        <line x1={18} y1={100} x2={58} y2={100} />
        <line x1={30} y1={112} x2={62} y2={112} />
        <line x1={12} y1={124} x2={56} y2={124} />
      </g>
      <line x1={40} y1={140} x2={290} y2={140} stroke="#ffffff" strokeOpacity={0.15} strokeWidth={2} />
      <Car stroke="#ffffff" wheelFill="#0f0f10" />
      <path d="M284 16 L262 52 L277 52 L266 82 L298 40 L283 40 L294 16 Z" fill="#DC2626" />
    </svg>
  )
}

export function DesignerArt() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" aria-hidden>
      <rect width={320} height={180} fill="#0f0f10" />
      <rect x={60} y={18} width={200} height={144} rx={12} fill="#18181b" stroke="#ffffff" strokeOpacity={0.5} strokeWidth={3} />
      <rect x={72} y={30} width={176} height={104} rx={4} fill="#0f0f10" />
      <g transform="translate(62 27) scale(0.6)" strokeDasharray="10 6">
        <Car stroke="#ffffff" wheelFill="#0f0f10" />
      </g>
      <circle cx={92} cy={148} r={5} fill="#DC2626" />
      <circle cx={108} cy={148} r={5} fill="#ffffff" />
      <circle cx={124} cy={148} r={5} fill="#71717a" />
      <line x1={292} y1={172} x2={222} y2={108} stroke="#a1a1aa" strokeWidth={9} strokeLinecap="round" />
      <line x1={222} y1={108} x2={213} y2={99} stroke="#DC2626" strokeWidth={4} strokeLinecap="round" />
    </svg>
  )
}
