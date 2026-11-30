// The faint dashed edge to a stub, with the key that would take it.
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { StubFlowEdge } from '../map/stubs.ts';

export function StubEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<StubFlowEdge>) {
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
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={0} className="stub-edge" />
      <EdgeLabelRenderer>
        <div
          className="stub-edge__label nodrag nopan"
          aria-hidden="true"
          style={{ transform: `translate(-50%, -50%) translate(${String(labelX)}px, ${String(labelY)}px)` }}
        >
          <span className="stub-edge__key">{data.key}</span>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
