// Drawn marks for the start screen's three steps, in one 2 px stroke: the
// keypad with the key pressed lit, the hold music's waveform, and the pager
// ring fully lit for a person answering. Decorative; the step text says it all.
const SIZE = 48;

export function KeypadMark() {
  const keys = Array.from({ length: 12 }, (_, i) => ({ x: 6 + (i % 3) * 13, y: 2 + Math.floor(i / 3) * 11.5, lit: i === 1 }));
  return (
    <svg className="step-mark" width={SIZE} height={SIZE} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {keys.map((key, i) => (
        <rect
          key={i}
          x={key.x}
          y={key.y}
          width="10"
          height="8.5"
          rx="2.5"
          className={key.lit ? 'step-mark__lit' : 'step-mark__line'}
        />
      ))}
    </svg>
  );
}

const WAVE = [10, 18, 28, 16, 34, 22, 12, 26, 18, 8];

export function WaveMark() {
  return (
    <svg className="step-mark" width={SIZE} height={SIZE} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {WAVE.map((height, i) => (
        <line key={i} x1={4 + i * 4.4} x2={4 + i * 4.4} y1={24 - height / 2} y2={24 + height / 2} className="step-mark__amber" />
      ))}
    </svg>
  );
}

export function RingMark() {
  const dots = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    return { x: 24 + 18 * Math.cos(angle), y: 24 + 18 * Math.sin(angle) };
  });
  return (
    <svg className="step-mark" width={SIZE} height={SIZE} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {dots.map((dot, i) => (
        <circle key={i} cx={dot.x} cy={dot.y} r="3" className="step-mark__green" />
      ))}
      <circle cx="24" cy="24" r="8" className="step-mark__line" />
    </svg>
  );
}
