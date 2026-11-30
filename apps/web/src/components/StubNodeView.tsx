// An option the menu offered that the call did not take: a small faint leaf
// with its short label, ending on a whole word; the option as the menu said
// it is its title. Drawing only; kept out of the accessible map.
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { StubFlowNode } from '../map/stubs.ts';
import { STUB_SIZE } from '../map/stubs.ts';

export function StubNodeView({ data }: NodeProps<StubFlowNode>) {
  return (
    <div className="stub" data-stub-key={data.key} title={data.fullLabel} style={{ width: STUB_SIZE.width, height: STUB_SIZE.height }}>
      <Handle type="target" position={Position.Top} isConnectable={false} className="mnode__handle" />
      <span className="stub__label">{data.label}</span>
    </div>
  );
}
