// The app's navigation marks, drawn in the menu map's own grammar: keys,
// nodes on a wire, a list of calls, a credit. One stroke weight, round caps.
const common = {
  width: 22,
  height: 22,
  viewBox: '0 0 22 22',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
  className: 'nav-mark',
} as const;

// Keys of a phone menu.
export function KeysMark() {
  return (
    <svg {...common}>
      {[5, 11, 17].flatMap((y) =>
        [5, 11, 17].map((x) => <circle key={`${String(x)}-${String(y)}`} cx={x} cy={y} r="1.6" fill="currentColor" stroke="none" />),
      )}
    </svg>
  );
}

// A saved menu: one node branching to two.
export function MapMark() {
  return (
    <svg {...common}>
      <rect x="7" y="2.5" width="8" height="5" rx="1.5" />
      <path d="M11 7.5v3M5 13.5v-3h12v3" />
      <rect x="1.5" y="13.5" width="7" height="5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="5" rx="1.5" strokeDasharray="2.2 2" />
    </svg>
  );
}

// Past calls: calls in a list, newest at the top.
export function CallsMark() {
  return (
    <svg {...common}>
      <circle cx="4" cy="5" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="4" cy="11" r="1.7" />
      <circle cx="4" cy="17" r="1.7" />
      <path d="M8.5 5h11M8.5 11h11M8.5 17h8" />
    </svg>
  );
}

// A call credit.
export function CreditMark() {
  return (
    <svg {...common}>
      <path d="M2.5 6.5a1.5 1.5 0 0 1 1.5-1.5h14a1.5 1.5 0 0 1 1.5 1.5v2a2.5 2.5 0 0 0 0 5v2a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5v-2a2.5 2.5 0 0 0 0-5z" />
      <path d="M13 5v12" strokeDasharray="1.6 2.2" />
    </svg>
  );
}

// A key press leading to where it went, inside a line of text.
export function RouteArrow() {
  return (
    <svg {...common} className="route-arrow" width={14} height={10} viewBox="0 0 14 10" strokeWidth={1.8}>
      <path d="M1 5h11M8.5 1.5 12 5 8.5 8.5" />
    </svg>
  );
}

// Back to where you came from.
export function BackMark() {
  return (
    <svg {...common} width={18} height={18} viewBox="0 0 18 18" strokeWidth={2.2}>
      <path d="M11 3.5 5.5 9l5.5 5.5" />
    </svg>
  );
}
