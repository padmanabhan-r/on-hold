// One node of the menu map: a prompt as a rounded rectangle holding what the
// menu said, an outcome as a disc, the start as a small pill. The node the
// call is at now is filled and wears the pager ring.
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { formatDate } from '../format.ts';
import { nodeSize } from '../map/grid-layout.ts';
import type { MenuFlowNode } from '../map/to-flow.ts';
import { OUTCOME_WORDS } from '../map/words.ts';
import { PagerRing } from './PagerRing.tsx';
import { useReducedMotion } from './use-reduced-motion.ts';

const RADIUS = { start: 16, prompt: 6, outcome: 36 } as const;

export function MenuNodeView({ data }: NodeProps<MenuFlowNode>) {
  const { node, ring, confirmed } = data;
  const reducedMotion = useReducedMotion();
  const size = nodeSize(node.kind);
  const state = node.here ? 'here' : node.active ? 'active' : 'known';
  let body;
  if (node.kind === 'start') body = <span className="mnode__label">Call start</span>;
  else if (node.kind === 'prompt') body = <span className="mnode__text">“{node.text}”</span>;
  else body = <span className="mnode__label">{node.outcome === null ? '' : OUTCOME_WORDS[node.outcome]}</span>;
  return (
    <div
      className="mnode"
      data-kind={node.kind}
      data-state={state}
      data-motion={reducedMotion ? 'off' : 'on'}
      data-node-id={node.id}
      style={{ width: size.width, height: size.height }}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="mnode__handle" />
      {ring !== null && (
        <PagerRing
          mode={ring}
          width={size.width}
          height={size.height}
          radius={RADIUS[node.kind]}
          reducedMotion={reducedMotion}
        />
      )}
      <span className="mnode__body">
        {body}
        {confirmed !== null && <span className="mnode__date">
            {node.kind === 'outcome' ? formatDate(confirmed) : `Confirmed ${formatDate(confirmed)}`}
          </span>}
      </span>
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="mnode__handle" />
    </div>
  );
}
