// One edge of the menu map: a hairline from parent to child. The keys pressed
// sit in a small circle on the edge (Req 4.4); a phrase sits in a pill. A
// superseded branch is dashed.
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { KeyFlowEdge } from '../map/to-flow.ts';
import { useReducedMotion } from './use-reduced-motion.ts';

export function KeyEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<KeyFlowEdge>) {
  const reducedMotion = useReducedMotion();
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 8,
  });
  if (data === undefined) return null;
  const state = data.active ? 'active' : 'known';
  const action = data.action;
  const label =
    action.kind === 'key' ? (
      <span className="kedge__keys">{action.keys}</span>
    ) : action.kind === 'speech' ? (
      <span className="kedge__phrase">“{action.phrase}”</span>
    ) : null;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={0}
        className="kedge"
        data-state={state}
        data-superseded={data.superseded ? 'yes' : 'no'}
        data-motion={reducedMotion || data.superseded ? 'off' : 'on'}
        pathLength={data.superseded ? undefined : 1}
      />
      {label !== null && (
        <EdgeLabelRenderer>
          <div
            className="kedge__label nodrag nopan"
            data-state={state}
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
