// A saved menu in miniature for its company card: the same grid as the full
// map, nodes as small lit cards, options not taken as faint stitched outlines.
// Plain SVG, no React Flow; each node carries its short name, and the card
// lists the branches in words.
import type { MapView } from '@on-hold/menu-map';
import { useMemo } from 'react';
import { CELL_HEIGHT, CELL_WIDTH, nodePosition, nodeSize, placeNew } from '../map/grid-layout.ts';
import { nodeNames } from '../map/node-names.ts';
import { STUB_SIZE, stubsFor } from '../map/stubs.ts';

interface Box {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: 'start' | 'prompt' | 'outcome' | 'stub';
  readonly name: string;
}

// A name in at most two lines of about `width` characters, whole words only.
function lines(name: string, width: number): string[] {
  const out: string[] = [];
  for (const word of name.split(' ')) {
    const last = out.at(-1);
    if (last !== undefined && (last + ' ' + word).length <= width) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  if (out.length <= 2) return out;
  return [out[0] ?? '', `${out.slice(1).join(' ').slice(0, width - 1)}…`];
}

const PAD = 12;

function link(from: Box, to: Box): string {
  const x1 = from.x + from.width / 2;
  const y1 = from.y + from.height;
  const x2 = to.x + to.width / 2;
  const y2 = to.y;
  const mid = y1 + Math.min(20, (y2 - y1) / 2);
  return `M${String(x1)} ${String(y1)}V${String(mid)}H${String(x2)}V${String(y2)}`;
}

export function MapMiniature({ view }: { readonly view: MapView }) {
  const drawing = useMemo(() => {
    const layout = placeNew(new Map(), view);
    const names = nodeNames(view);
    const boxes = new Map<string, Box>();
    for (const node of view.nodes) {
      const cell = layout.get(node.id);
      if (cell === undefined) continue;
      const size = nodeSize(node.kind);
      boxes.set(node.id, { id: node.id, ...nodePosition(cell, node.kind), ...size, kind: node.kind, name: names.get(node.id) ?? '' });
    }
    const stubs = stubsFor(view, layout);
    for (const stub of stubs.nodes) {
      boxes.set(stub.id, { id: stub.id, ...stub.position, ...STUB_SIZE, kind: 'stub', name: '' });
    }
    const lines = [
      ...view.edges.map((edge) => ({ from: edge.parentId, to: edge.childId, stub: false })),
      ...stubs.edges.map((edge) => ({ from: edge.source, to: edge.target, stub: true })),
    ].flatMap((line) => {
      const from = boxes.get(line.from);
      const to = boxes.get(line.to);
      return from === undefined || to === undefined ? [] : [{ d: link(from, to), stub: line.stub, key: line.to }];
    });
    const all = [...boxes.values()];
    const left = Math.min(...all.map((box) => box.x)) - PAD;
    const top = Math.min(...all.map((box) => box.y)) - PAD;
    const right = Math.max(...all.map((box) => box.x + box.width), left + CELL_WIDTH) + PAD;
    const bottom = Math.max(...all.map((box) => box.y + box.height), top + CELL_HEIGHT) + PAD;
    return { boxes: all, lines, viewBox: `${String(left)} ${String(top)} ${String(right - left)} ${String(bottom - top)}` };
  }, [view]);
  return (
    <svg className="mini-map" viewBox={drawing.viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      {drawing.lines.map((line) => (
        <path key={line.key} d={line.d} className={line.stub ? 'mini-map__stub-line' : 'mini-map__line'} fill="none" />
      ))}
      {drawing.boxes.map((box) =>
        box.kind === 'outcome' ? (
          <circle
            key={box.id}
            cx={box.x + box.width / 2}
            cy={box.y + box.height / 2}
            r={box.width / 2}
            className="mini-map__node"
          />
        ) : (
          <rect
            key={box.id}
            x={box.x}
            y={box.y}
            width={box.width}
            height={box.height}
            rx={box.kind === 'start' ? box.height / 2 : 10}
            className={box.kind === 'stub' ? 'mini-map__stub' : box.kind === 'start' ? 'mini-map__start' : 'mini-map__node'}
          />
        ),
      )}
      {drawing.boxes.map((box) =>
        box.name === '' ? null : (
          <text
            key={`${box.id}:name`}
            className={`mini-map__label${box.kind === 'start' ? ' mini-map__label--start' : box.kind === 'outcome' ? ' mini-map__label--outcome' : ''}`}
            x={box.x + box.width / 2}
            y={box.y + box.height / 2}
            textAnchor="middle"
          >
            {lines(box.kind === 'outcome' ? box.name.toUpperCase() : box.name, box.kind === 'outcome' ? 7 : 11).map(
              (line, i, all) => (
                <tspan key={i} x={box.x + box.width / 2} dy={i === 0 ? `${String(0.36 - (all.length - 1) * 0.55)}em` : '1.1em'}>
                  {line}
                </tspan>
              ),
            )}
          </text>
        ),
      )}
    </svg>
  );
}
