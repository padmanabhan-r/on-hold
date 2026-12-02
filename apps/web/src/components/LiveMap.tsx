// The menu map, drawn with React Flow from the Map_View alone (Req 4.2). The
// grid layout comes from the caller, so a drawn node never moves (Req 4.3).
// The view refits as the map grows and as its box changes size, until the
// user pans or zooms. Every line is drawn from the nodes' fixed handles, so it
// is there from the first frame and stays there.
import {
  Background,
  BackgroundVariant,
  Controls,
  getViewportForBounds,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type EdgeTypes,
  type NodeTypes,
  type Rect,
} from '@xyflow/react';
import '@xyflow/react/style.css';
import type { MapView } from '@on-hold/menu-map';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CELL_HEIGHT, type Layout } from '../map/grid-layout.ts';
import type { Signal } from '../map/signal.ts';
import type { StubFlowEdge, StubFlowNode } from '../map/stubs.ts';
import { toFlow, type KeyFlowEdge, type MenuFlowNode, type RingMode } from '../map/to-flow.ts';
import { FirstDrawContext } from './first-draw.ts';
import { KeyEdge } from './KeyEdge.tsx';
import { MenuNodeView } from './MenuNodeView.tsx';
import { StubEdge } from './StubEdge.tsx';
import { StubNodeView } from './StubNodeView.tsx';
import { useReducedMotion } from './use-reduced-motion.ts';

const nodeTypes: NodeTypes = { menu: MenuNodeView, stub: StubNodeView } as NodeTypes;
const edgeTypes: EdgeTypes = { key: KeyEdge, stub: StubEdge } as EdgeTypes;

// A unitless padding is in pixels in React Flow 13.
const EDGE_PAD = 8;
const CONTROLS_BAR = 60; // a 44 px button plus its margin, down the map's right edge
const FIT_MAX_ZOOM = 1.35;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 1.4;
const RING_MARGIN = 10; // the pager ring reaches this far outside a node
const FOCUS_HEADROOM = 30; // room for the whole key badge above a menu's card, short of the card above it
// The zoom buttons sit along the map's longer side, so the fit leaves that
// strip free of nodes and takes it from the side that can spare it: down the
// right edge of a wide box, along the bottom of a tall one.
// The map is read-only: nothing on it can be selected, moved or deleted.
const READ_ONLY_LABELS = {
  'node.a11yDescription.default': 'The menu map is read-only. The same path is listed as text beside it.',
  'node.a11yDescription.keyboardDisabled': 'The menu map is read-only. The same path is listed as text beside it.',
  'edge.a11yDescription.default': 'The menu map is read-only.',
} as const;
type ControlsSide = 'right' | 'bottom';
const controlsSide = (width: number, height: number): ControlsSide => (height > width ? 'bottom' : 'right');
// On a tall (phone) map the zoom buttons run along the top edge, out of the
// thumb's way; on a wide one they stand down the right edge.
function fitOptions(controls = true, side: ControlsSide = 'right') {
  const right = controls && side === 'right' ? CONTROLS_BAR : EDGE_PAD;
  const top = controls && side === 'bottom' ? CONTROLS_BAR : EDGE_PAD;
  return {
    padding: { top, left: EDGE_PAD, right, bottom: EDGE_PAD },
    maxZoom: FIT_MAX_ZOOM,
  };
}

function gridBounds(nodes: readonly (MenuFlowNode | StubFlowNode)[]): Rect {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const node of nodes) {
    left = Math.min(left, node.position.x);
    top = Math.min(top, node.position.y);
    right = Math.max(right, node.position.x + (node.width ?? 0));
    bottom = Math.max(bottom, node.position.y + (node.height ?? 0));
  }
  if (nodes.length === 0) return { x: 0, y: 0, width: 1, height: 1 };
  return {
    x: left - RING_MARGIN,
    y: top - RING_MARGIN,
    width: right - left + 2 * RING_MARGIN,
    height: bottom - top + 2 * RING_MARGIN,
  };
}

export interface LiveMapProps {
  readonly view: MapView;
  readonly layout: Layout;
  readonly ring: RingMode | null;
  readonly showConfirmed?: boolean;
  readonly label: string; // names the map for assistive technology
  readonly signal?: Signal; // what the lines carry; 'still' when not given
  readonly pendingKey?: string | null; // keys just pressed, before the next menu is heard
  readonly hereFlag?: string | null; // a short note on the node the call is at, e.g. where the user took over
  readonly labels?: ReadonlyMap<string, string>; // step names from the call's step_labelled events
  readonly interactive?: boolean; // false for the start screen's preview: no pan, zoom or buttons
  // 'here' fits the last two rows of the path (the node the call is at, its
  // menu and that menu's options), for a small box such as the person-answered
  // moment on a phone, so the labels stay readable.
  readonly focus?: 'all' | 'here';
}

interface MapCanvasProps extends LiveMapProps {
  // Set once the person pans or zooms the map themselves.
  readonly userMoved: { current: boolean };
  readonly box: { readonly current: HTMLElement | null }; // the map's own box, to size the fit
}

function MapCanvas({
  view,
  layout,
  ring,
  showConfirmed = false,
  label,
  signal = 'still',
  pendingKey = null,
  hereFlag = null,
  labels,
  interactive = true,
  focus = 'all',
  userMoved,
  box,
}: MapCanvasProps) {
  const { setViewport } = useReactFlow<MenuFlowNode | StubFlowNode, KeyFlowEdge | StubFlowEdge>();
  const reducedMotion = useReducedMotion();
  const flow = useMemo(
    () => toFlow(view, layout, { ring, showConfirmed, signal, pendingKey, hereFlag, ...(labels === undefined ? {} : { labels }) }),
    [view, layout, ring, showConfirmed, signal, pendingKey, hereFlag, labels],
  );
  // The nodes' own grid box, ring included. It is known without measuring
  // anything, so a refit right after the map grows takes in every node.
  const bounds = useMemo(() => {
    const all = [...flow.nodes, ...flow.stubNodes];
    const here = flow.nodes.find((node) => node.data.node.here);
    if (focus === 'all' || here === undefined) return gridBounds(all);
    const from = here.position.y - CELL_HEIGHT;
    const box = gridBounds(all.filter((node) => node.position.y >= from));
    // Room above for the key badge on the line into the menu.
    return { ...box, y: box.y - FOCUS_HEADROOM, height: box.height + FOCUS_HEADROOM };
  }, [flow.nodes, flow.stubNodes, focus]);
  // fitBounds ignores the fit's own maxZoom and stops at the map's (1.4), which
  // grew the nodes past the box on a laptop. The viewport is worked out here
  // instead, so the fit never zooms in past FIT_MAX_ZOOM.
  const fit = useCallback(
    (duration: number) => {
      const width = box.current?.clientWidth ?? 0;
      const height = box.current?.clientHeight ?? 0;
      if (width === 0 || height === 0) return;
      const side = controlsSide(width, height);
      if (box.current !== null) box.current.dataset.controls = side;
      const { padding } = fitOptions(interactive, side);
      const viewport = getViewportForBounds(bounds, width, height, MIN_ZOOM, FIT_MAX_ZOOM, padding);
      // A focused view starts at the top of the box, so the crop falls between
      // two rows of the map, never through a card.
      // Below the zoom buttons when they run along the top, so the key badge stays in the frame.
      const y = focus === 'here' ? -bounds.y * viewport.zoom + padding.top : viewport.y;
      void setViewport({ ...viewport, y }, { duration });
    },
    [setViewport, box, bounds, interactive, focus],
  );
  const count = flow.nodes.length + flow.stubNodes.length;

  // Refit as the map grows, until the person moves the map themselves.
  useEffect(() => {
    if (userMoved.current) return undefined;
    const frame = requestAnimationFrame(() => {
      fit(reducedMotion ? 0 : 400);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [count, fit, reducedMotion, userMoved]);
  // Refit when the box itself changes size (a person answering shrinks it, the
  // call ending grows it), so every node stays in view, Call start included.
  useEffect(() => {
    const element = box.current;
    if (element === null || typeof ResizeObserver !== 'function') return undefined;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (userMoved.current) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        fit(0);
      });
    });
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [box, fit, userMoved]);

  const nodes = useMemo<(MenuFlowNode | StubFlowNode)[]>(() => [...flow.nodes, ...flow.stubNodes], [flow]);
  const edges = useMemo<(KeyFlowEdge | StubFlowEdge)[]>(() => [...flow.edges, ...flow.stubEdges], [flow]);
  return (
    <ReactFlow<MenuFlowNode | StubFlowNode, KeyFlowEdge | StubFlowEdge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={fitOptions(interactive)}
      minZoom={MIN_ZOOM}
      maxZoom={MAX_ZOOM}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      zoomOnScroll={false}
      zoomOnDoubleClick={false}
      zoomOnPinch={interactive}
      panOnDrag={interactive}
      preventScrolling={false}
      onMove={(event) => {
        // Only the person's own drag or pinch stops the refit; a tap, or the
        // map's own fit, does not.
        if (event !== null) userMoved.current = true;
      }}
      ariaLabelConfig={READ_ONLY_LABELS}
      forceColorMode="dark"
      proOptions={{ hideAttribution: true }}
      aria-label={label}
    >
      <Background variant={BackgroundVariant.Lines} gap={40} lineWidth={1} color="#26292d" />
      {interactive && (
        <Controls
          showInteractive={false}
          position="bottom-right"
          fitViewOptions={fitOptions()}
          aria-label="Map zoom"
          onFitView={() => {
            userMoved.current = false;
            fit(reducedMotion ? 0 : 400);
          }}
        />
      )}
    </ReactFlow>
  );
}

export function LiveMap(props: LiveMapProps) {
  const userMoved = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  // What this map has drawn so far, so each part animates in only once.
  const drawn = useRef(new Set<string>());
  const interactive = props.interactive ?? true;
  // React Flow marks its pane as an application; this map is a read-only
  // figure, so it is a named group instead.
  useEffect(() => {
    box.current?.querySelector('.react-flow')?.setAttribute('role', 'group');
  });
  return (
    <div
      className="live-map"
      ref={box}
      data-testid="live-map"
      data-signal={props.signal ?? 'still'}
      data-interactive={interactive ? 'yes' : 'no'}
    >
      <FirstDrawContext value={drawn.current}>
        <ReactFlowProvider>
          <MapCanvas {...props} userMoved={userMoved} box={box} />
        </ReactFlowProvider>
      </FirstDrawContext>
    </div>
  );
}
