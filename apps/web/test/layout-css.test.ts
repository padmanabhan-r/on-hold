// What jsdom can check about the live screen's layout: the tokens and class names the
// CSS relies on. Measured layout is checked by screenshot (docs/runs.md is for calls).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nodeSize } from '../src/map/grid-layout.ts';
const css = readFileSync(join(import.meta.dirname, '../src/styles/app.css'), 'utf8');
const tokens = readFileSync(join(import.meta.dirname, '../src/styles/tokens.css'), 'utf8');
describe('live screen layout rules', () => {
  it('defines the map height at least 338 px at 390x844 and the end padding as tokens', () => {
    expect(tokens).toMatch(/--map-height:\s*clamp\(\s*150px,[^;]*max\(338px,\s*45dvh\)\s*\)/);
    expect(tokens).toMatch(/--end-pad:\s*var\(--space-5\)/);
  });
  it('pads the end of the scrolling content with the end token and keeps the bottom bar out of the scroll area', () => {
    expect(css).toMatch(/\.side\s*\{[^}]*padding-bottom:\s*var\(--end-pad\)/);
    expect(css).toMatch(/\.live__main\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/\.foot,\s*\.join-panel\s*\{[^}]*position:\s*static/);
    expect(css).toMatch(/\.foot\s*\{[^}]*env\(safe-area-inset-bottom\)/);
    expect(css).toMatch(/\.join-panel\s*\{[^}]*env\(safe-area-inset-bottom\)/);
  });
  it('gives the compact state a smaller map and keeps Join the largest control', () => {
    expect(css).toMatch(/\.live--compact\s*\{\s*--map-height:/);
    const join = /\.join-button\s*\{[^}]*min-height:\s*(\d+)px/.exec(css);
    expect(Number(join?.[1])).toBeGreaterThanOrEqual(72);
  });
  it('draws an outcome disc big enough for its label', () => {
    expect(nodeSize('outcome')).toEqual({ width: 68, height: 68 });
    expect(css).toMatch(/\.mnode\[data-kind='outcome'\]\s*\{[^}]*font-size:\s*13px/);
  });
});
