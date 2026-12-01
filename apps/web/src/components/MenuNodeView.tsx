// One node of the menu map: a prompt as a card holding its short name, an
// outcome as a disc, the start as a small pill. Cards on the path taken are
// lit; the node the call is at now wears the pager ring. A node lights up
// once, when it is first heard. While dialling, rings pulse out from Call
// start and a dotted line reaches toward the first menu. A menu's name is
// one short line; a tap on the card shows what the menu said in full.
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useState } from 'react';
import { formatDate } from '../format.ts';
import { nodeSize } from '../map/grid-layout.ts';
import { sourceFraction, sourceHandleId } from '../map/handles.ts';
import type { MenuFlowNode } from '../map/to-flow.ts';
import { useFirstDraw } from './first-draw.ts';
import { PagerRing } from './PagerRing.tsx';
import { useReducedMotion } from './use-reduced-motion.ts';

const RADIUS = { start: 16, prompt: 10, outcome: 34 } as const;

export function MenuNodeView({ data }: NodeProps<MenuFlowNode>) {
  const { node, name, ring, confirmed, signal, sources, flag } = data;
  const reducedMotion = useReducedMotion();
  const first = useFirstDraw(`node:${node.id}`);
  const size = nodeSize(node.kind);
  const state = node.here ? 'here' : node.active ? 'active' : 'known';
  const dialling = node.kind === 'start' && signal === 'dialling';
  const tone = signal === 'answered' || signal === 'joined' ? 'green' : signal === 'still' ? 'still' : 'amber';
  const [open, setOpen] = useState(false);
  const full = node.kind === 'prompt' && node.text !== null && node.text.trim() !== '' && node.text !== name ? node.text : null;
  const body = <span className={node.kind === 'prompt' ? 'mnode__text' : 'mnode__label'}>{name}</span>;
  return (
    <div
      className="mnode"
      data-kind={node.kind}
      data-state={state}
      data-tone={tone}
      data-motion={first && !reducedMotion ? 'on' : 'off'}
      data-node-id={node.id}
      data-open={open && full !== null ? 'yes' : 'no'}
      title={full ?? undefined}
      style={{ width: size.width, height: size.height }}
      onClick={full === null ? undefined : () => setOpen((was) => !was)}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="mnode__handle" />
      {dialling && (
        <span className="dial" data-motion={reducedMotion ? 'off' : 'on'} aria-hidden="true">
          <span className="dial__ring" />
          <span className="dial__ring" />
          <span className="dial__reach" />
        </span>
      )}
      {ring !== null && (
        <PagerRing
          mode={ring}
          width={size.width}
          height={size.height}
          radius={RADIUS[node.kind]}
          reducedMotion={reducedMotion}
        />
      )}
      {flag !== null && (
        <span className="mnode__flag" aria-hidden="true">
          {flag}
        </span>
      )}
      {open && full !== null && (
        <span className="mnode__full" aria-hidden="true">
          {full}
        </span>
      )}
      <span className="mnode__body">
        {body}
        {confirmed !== null && (
          <span className="mnode__date">
            {node.kind !== 'outcome' && <span className="sr-only">Confirmed </span>}
            {formatDate(confirmed)}
          </span>
        )}
      </span>
      {Array.from({ length: sources }, (_, i) => (
        <Handle
          key={i}
          id={sourceHandleId(i)}
          type="source"
          position={Position.Bottom}
          isConnectable={false}
          className="mnode__handle"
          style={{ left: `${String(sourceFraction(i, sources) * 100)}%` }}
        />
      ))}
    </div>
  );
}
