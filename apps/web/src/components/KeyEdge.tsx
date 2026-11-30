// One edge of the menu map. The path taken is a lit line with an arrowhead
// into the next node, carrying the signal (arrows) while the call is live; a
// line not taken is a dim one; a superseded branch is dashed. The keys
// pressed sit in a small circle on the edge (Req 4.4), which flashes and
// ripples once when the edge first appears. A line draws itself once, when
// its edge first appears, and then stays drawn.
import { EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { CSSProperties } from 'react';
import { currentFor } from '../map/signal.ts';
import type { KeyFlowEdge } from '../map/to-flow.ts';
import { useFirstDraw } from './first-draw.ts';
import { approxLength, SignalArrows } from './SignalArrows.tsx';
import { useReducedMotion } from './use-reduced-motion.ts';

export function KeyEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<KeyFlowEdge>) {
  const reducedMotion = useReducedMotion();
  const first = useFirstDraw(`edge:${id}`);
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 10,
  });
  if (data === undefined) return null;
  const state = data.active ? 'active' : 'known';
  const length = approxLength(sourceX, sourceY, targetX, targetY);
  const draw = first && !reducedMotion && !data.superseded;
  const current = reducedMotion ? null : currentFor(data.signal, data.active, data.latest);
  const tone = data.signal === 'answered' || data.signal === 'joined' ? 'green' : 'lit';
  const action = data.action;
  const label =
    action.kind === 'key' ? (
      <span className="kedge__keys" data-fresh={draw ? 'yes' : 'no'}>
        {action.keys}
      </span>
    ) : action.kind === 'speech' ? (
      <span className="kedge__phrase" data-fresh={draw ? 'yes' : 'no'}>
        “{action.phrase}”
      </span>
    ) : null;
  return (
    <>
      <path
        d={path}
        fill="none"
        className="react-flow__edge-path kedge"
        data-state={state}
        data-tone={tone}
        data-superseded={data.superseded ? 'yes' : 'no'}
        data-motion={draw ? 'on' : 'off'}
        style={{ '--len': `${String(Math.ceil(length * 1.1 + 4))}px` } as CSSProperties}
      />
      {data.active && (
        <path
          className="kedge__head"
          data-tone={tone}
          d={`M${String(targetX - 4.5)} ${String(targetY - 10)} L${String(targetX)} ${String(targetY - 4)} L${String(targetX + 4.5)} ${String(targetY - 10)}`}
          fill="none"
          aria-hidden="true"
        />
      )}
      {current !== null && <SignalArrows path={path} length={length} current={current} />}
      {label !== null && (
        <EdgeLabelRenderer>
          <div
            className="kedge__label nodrag nopan"
            data-state={state}
            data-tone={tone}
            data-edge-id={id}
            style={{ transform: `translate(-50%, -50%) translate(${String(labelX)}px, ${String(labelY)}px)` }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
