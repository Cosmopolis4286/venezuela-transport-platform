/**
 * The sign-in panel's drawing: a route across the country with its stops, a dashed line that
 * flows and a bus that drives along it. Decorative only (hidden from screen readers); when the
 * visitor asks for less motion everything stays still.
 */
const PATH = 'M20 250 C 90 250, 90 170, 160 170 S 250 90, 320 90 S 400 40, 440 40';
const STOPS = [
  { x: 20, y: 250, label: 'Origen' },
  { x: 160, y: 170, label: '' },
  { x: 320, y: 90, label: '' },
  { x: 440, y: 40, label: 'Destino' },
];

export function RouteArt() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md select-none">
      <svg viewBox="0 0 460 290" className="h-auto w-full overflow-visible">
        <defs>
          <linearGradient id="route-gradient" x1="0" x2="1" y1="1" y2="0">
            <stop offset="0%" stopColor="#2aaa9f" />
            <stop offset="100%" stopColor="#60a5fa" />
          </linearGradient>
        </defs>
        <path
          d={PATH}
          fill="none"
          stroke="white"
          strokeOpacity="0.08"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d={PATH}
          fill="none"
          stroke="url(#route-gradient)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="6 18"
          className="motion-safe:animate-route"
        />
        {STOPS.map((stop, index) => (
          <g key={index}>
            <circle
              cx={stop.x}
              cy={stop.y}
              r="7"
              className="fill-teal-300/60 origin-center motion-safe:animate-ping-slow"
              style={{ transformBox: 'fill-box', animationDelay: `${index * 0.7}s` }}
            />
            <circle cx={stop.x} cy={stop.y} r="6" fill="#0e1728" stroke="#54bdb6" strokeWidth="3" />
            {stop.label ? (
              <text
                x={stop.x}
                y={stop.y + (index === 0 ? 26 : -16)}
                textAnchor={index === 0 ? 'start' : 'end'}
                className="fill-white/60 text-[11px] font-medium tracking-wider uppercase"
              >
                {stop.label}
              </text>
            ) : null}
          </g>
        ))}
        {/* The bus: a bright dot that drives the route (SMIL, so it scales with the drawing). */}
        <g className="motion-reduce:hidden">
          <circle r="11" fill="#54bdb6" opacity="0.25">
            <animateMotion dur="14s" repeatCount="indefinite" path={PATH} />
          </circle>
          <circle r="5.5" fill="white">
            <animateMotion dur="14s" repeatCount="indefinite" path={PATH} />
          </circle>
        </g>
      </svg>
    </div>
  );
}
