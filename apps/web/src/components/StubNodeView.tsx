// An option the menu offered that the call did not take: a faint stitched
// outline with its short label, ending on a whole word. The options fan out
// one by one when their menu is first heard. Drawing only; kept out of the
// accessible map.
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { CSSProperties } from 'react';
import type { StubFlowNode } from '../map/stubs.ts';
import { STUB_SIZE } from '../map/stubs.ts';
import { useFirstDraw } from './first-draw.ts';
import { useReducedMotion } from './use-reduced-motion.ts';

export function StubNodeView({ id, data }: NodeProps<StubFlowNode>) {
  const reducedMotion = useReducedMotion();
  const first = useFirstDraw(`node:${id}`);
  const fan = first && !reducedMotion;
  return (
    <div
      className="stub"
      data-stub-key={data.key}
      data-chosen={data.chosen ? 'yes' : 'no'}
      data-motion={fan ? 'on' : 'off'}
      title={data.fullLabel}
      style={{ width: STUB_SIZE.width, height: STUB_SIZE.height, '--n': data.index } as CSSProperties}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="mnode__handle" />
      <span className="stub__label">{data.label}</span>
    </div>
  );
}
