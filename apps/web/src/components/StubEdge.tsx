// The faint stitched edge to an option not taken, with the key that would
// take it. When that key has just been pressed (the next menu not heard yet)
// it is the chosen line: its key flashes and ripples, and the signal runs
// down it toward the option.
import { EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { StubFlowEdge } from '../map/stubs.ts';
import { approxLength, SignalArrows } from './SignalArrows.tsx';
import { useReducedMotion } from './use-reduced-motion.ts';

export function StubEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<StubFlowEdge>) {
  const reducedMotion = useReducedMotion();
  const [path, , labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 10,
  });
  // The key sits where the line turns down into its option, right above that option's box. At the path's
  // midpoint (labelX), the keys of a wide menu bunched toward the parent and none sat over its own option.
  const keyX = targetX;
  const keyY = labelY;
  if (data === undefined) return null;
  const chosen = data.chosen ? 'yes' : 'no';
  const moving = data.chosen && !reducedMotion;
  return (
    <>
      <path d={path} fill="none" id={id} className="react-flow__edge-path stub-edge" data-chosen={chosen} />
      {moving && (
        <SignalArrows
          path={path}
          length={approxLength(sourceX, sourceY, targetX, targetY)}
          current={{ tone: 'amber', speed: 64 }}
        />
      )}
      <EdgeLabelRenderer>
        <div
          className="stub-edge__label nodrag nopan"
          aria-hidden="true"
          style={{ transform: `translate(-50%, -50%) translate(${String(keyX)}px, ${String(keyY)}px)` }}
        >
          <span className="stub-edge__key" data-chosen={chosen} data-motion={moving ? 'on' : 'off'}>
            {data.key}
          </span>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
