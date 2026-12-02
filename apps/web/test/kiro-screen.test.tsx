// How Kiro helped shape On Hold (call-engine task 26): the page at /app/kiro,
// its numbers from the counts the build makes, its GitHub links, the two
// quiet ways to it, and the words it must never use.
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_COMPANY_ID } from '@on-hold/protocol';
import { act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import buildCounts from 'virtual:kiro-counts';
import { afterEach, describe, expect, it } from 'vitest';
import { titleFor } from '../src/App.tsx';
import { SAMPLE_BUTTON } from '../src/components/SampleSticker.tsx';
import { KIRO_COUNTS } from '../src/kiro/counts.ts';
import type { KiroPageCounts } from '../src/kiro/kiro-types.ts';
import { parseRoute, routePath } from '../src/router.ts';
import {
  formatCount,
  KIRO_LINK_TEXT,
  KIRO_PAGE_PATH,
  KIRO_PAGE_TITLE,
  kiroParts,
  overview,
  REPO_URL,
  repoUrl,
} from '../src/routes/KiroScreen.tsx';
import { countRepository, readSnapshot } from '../vite/kiro-counts.ts';
import { FakeEventSource } from './support/fake-source.ts';
import { renderApp } from './support/render-app.tsx';

const repoRoot = join(import.meta.dirname, '..', '..', '..');

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function main(): HTMLElement {
  return screen.getByRole('main');
}

// Every count raised by the same amount, to show the page's numbers follow the data.
function raised(counts: KiroPageCounts, by: number): KiroPageCounts {
  const up = (value: number) => value + by;
  return {
    ...counts,
    specs: counts.specs.map((spec) => ({
      ...spec,
      requirements: up(spec.requirements),
      acceptanceCriteria: up(spec.acceptanceCriteria),
      properties: up(spec.properties),
    })),
    requirements: up(counts.requirements),
    acceptanceCriteria: up(counts.acceptanceCriteria),
    properties: up(counts.properties),
    tests: up(counts.tests),
    hooks: up(counts.hooks),
    steering: up(counts.steering),
    agents: up(counts.agents),
    mcpTools: up(counts.mcpTools),
    ledger: {
      hookRuns: up(counts.ledger.hookRuns),
      passes: up(counts.ledger.passes),
      findings: up(counts.ledger.findings),
      blocks: up(counts.ledger.blocks),
      reviews: up(counts.ledger.reviews),
    },
  };
}

describe('the Kiro page', () => {
  it('has a route at /app/kiro with its own tab title', () => {
    expect(parseRoute('/app/kiro')).toEqual({ name: 'kiro' });
    expect(parseRoute('/app/kiro/')).toEqual({ name: 'kiro' });
    expect(routePath({ name: 'kiro' })).toBe(KIRO_PAGE_PATH);
    expect(titleFor('kiro')).toBe(`${KIRO_PAGE_TITLE} · On Hold`);
  });

  it('renders in the app at /app/kiro', () => {
    renderApp({ path: KIRO_PAGE_PATH });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(KIRO_PAGE_TITLE);
    expect(screen.getByRole('navigation', { name: 'App' })).toBeTruthy();
    for (const part of kiroParts(KIRO_COUNTS)) {
      expect(within(main()).getByRole('heading', { level: 3, name: part.title })).toBeTruthy();
    }
  });
});

describe('its numbers come from the counts the build makes', () => {
  it('the build counts the repository itself, through scripts/kiro-counts.ts', async () => {
    const counted = await countRepository(repoRoot);
    expect(counted).not.toBeNull();
    expect(buildCounts).toEqual(counted);
    expect(KIRO_COUNTS).toBe(buildCounts);
    expect(buildCounts.specs.map((spec) => spec.name)).toEqual(expect.arrayContaining(['menu-map', 'call-engine', 'pwa']));
  });

  it('where there is no repository to count (the call server’s image), the build falls back to the snapshot', async () => {
    expect(await countRepository(join(repoRoot, 'apps', 'web', 'src'))).toBeNull();
  });

  it('the snapshot the call server builds from has the same shape', () => {
    const snapshot = readSnapshot();
    expect(Object.keys(snapshot).sort()).toEqual(Object.keys(buildCounts).sort());
    expect(Object.keys(snapshot.ledger).sort()).toEqual(Object.keys(buildCounts.ledger).sort());
    expect(snapshot.specs.map((spec) => spec.name)).toEqual(buildCounts.specs.map((spec) => spec.name));
  });

  it('shows the overview and each part’s figure from those counts', () => {
    renderApp({ path: KIRO_PAGE_PATH });
    const facts = [...document.querySelectorAll('.kiro-counts__fact')].map((fact) => [
      fact.querySelector('dt')?.textContent,
      fact.querySelector('dd')?.textContent,
    ]);
    expect(facts).toEqual(overview(buildCounts).map((fact) => [fact.unit, formatCount(fact.value)]));
    const figures = [...document.querySelectorAll('.kiro-part .kiro-figure')].map((figure) => figure.textContent);
    expect(figures).toEqual(kiroParts(buildCounts).map((part) => `${formatCount(part.figure.value)} ${part.figure.unit}`));
    const menuMap = buildCounts.specs.find((spec) => spec.name === 'menu-map');
    expect(main().textContent).toContain(`${formatCount(menuMap?.acceptanceCriteria ?? -1)} acceptance criteria`);
  });

  it('types no number by hand: every figure moves with the data', () => {
    const before = kiroParts(buildCounts);
    const after = kiroParts(raised(buildCounts, 1000));
    expect(after.map((part) => part.figure.value)).toEqual(before.map((part) => part.figure.value + 1000));
    const up = raised(buildCounts, 1000);
    expect(overview(up).map((fact) => fact.value)).toEqual([
      up.steering,
      up.specs.length,
      up.requirements,
      up.acceptanceCriteria,
      up.properties,
      up.tests,
    ]);
    // Numbers in the words come from the data too.
    const words = (parts: ReturnType<typeof kiroParts>) => parts.flatMap((part) => [...part.kiro, ...(part.after ?? [])]).join(' ');
    expect(words(after)).not.toBe(words(before));
  });
});

describe('every item links to its file or folder on GitHub', () => {
  it('each part has at least one link, and each link is a path that exists in the repository', () => {
    renderApp({ path: KIRO_PAGE_PATH });
    const parts = [...document.querySelectorAll('.kiro-part')];
    expect(parts).toHaveLength(kiroParts(buildCounts).length);
    for (const part of parts) {
      expect(part.querySelectorAll('a.kiro-file').length, part.getAttribute('data-part') ?? '').toBeGreaterThan(0);
    }
    const links = [...main().querySelectorAll('a')];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const href = link.getAttribute('href') ?? '';
      const match = /^https:\/\/github\.com\/padmanabhan-r\/on-hold\/(tree|blob)\/main\/(.+)$/.exec(href);
      expect(match, href).not.toBeNull();
      const [, kind, path] = match ?? [];
      expect(existsSync(join(repoRoot, path ?? '')), href).toBe(true);
      // A folder opens as a tree, a file as a blob.
      expect(kind, href).toBe(statSync(join(repoRoot, path ?? '')).isDirectory() ? 'tree' : 'blob');
      expect(link.getAttribute('rel')).toBe('noreferrer');
    }
  });

  it('builds folder links as tree and file links as blob', () => {
    expect(repoUrl('.kiro/specs/menu-map/')).toBe(`${REPO_URL}/tree/main/.kiro/specs/menu-map`);
    expect(repoUrl('.kiro/steering/safety.md')).toBe(`${REPO_URL}/blob/main/.kiro/steering/safety.md`);
  });
});

describe('the quiet ways to it', () => {
  it('New call links to it, and the link opens the page', async () => {
    renderApp({ path: '/app' });
    const link = screen.getByRole('link', { name: KIRO_LINK_TEXT });
    expect(link.getAttribute('href')).toBe(KIRO_PAGE_PATH);
    await userEvent.click(link);
    expect(window.location.pathname).toBe(KIRO_PAGE_PATH);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(KIRO_PAGE_TITLE);
  });

  it('the sample call’s end card links to it', async () => {
    const user = userEvent.setup();
    const source = new FakeEventSource();
    renderApp({ source });
    await user.click(screen.getByRole('button', { name: SAMPLE_BUTTON }));
    act(() => {
      source.emit({ type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: 'refunds' });
      source.emit({ type: 'on_hold' });
    });
    expect(screen.queryByRole('link', { name: KIRO_LINK_TEXT })).toBeNull();
    act(() => {
      source.emit({ type: 'call_ended', status: 'ended' });
      source.emit({ type: 'summary', text: 'On Hold pressed 2, then 1, and waited on hold.' });
    });
    const ended = screen.getByRole('heading', { name: 'Summary' }).closest('section');
    if (ended === null) throw new Error('no end card');
    const link = within(ended).getByRole('link', { name: KIRO_LINK_TEXT });
    await user.click(link);
    expect(window.location.pathname).toBe(KIRO_PAGE_PATH);
  });
});

describe('its words', () => {
  // Plain words about the app and Kiro's part in shaping it: nobody named who
  // doesn't belong, no claim of who built what or when anything stopped, no
  // contact address, no pictures, no sales talk.
  const BANNED: readonly [RegExp, string][] = [
    [/judge/i, 'judges'],
    [/claude|anthropic|openai|gpt|copilot|cursor/i, 'another tool or model'],
    [/\bAI\b|assistant/i, 'an assistant'],
    [/kiro (built|wrote|made|coded|generated|created)|built (it|by)|written by|made by/i, 'a claim of who built what'],
    [/credit|ran out|stopp|stops\b|until it|no longer/i, 'Kiro stopping'],
    [/\b(19|20)\d{2}\b/, 'a year'],
    [/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d/i, 'a date'],
    [/@|mailto/i, 'a contact address'],
    [/seamless|powerful|revolution|effortless|cutting.edge|magic|supercharg|game.chang|unleash|blazing/i, 'marketing words'],
    [/screenshot/i, 'screenshots'],
  ];

  it('holds none of the words it must never use', () => {
    renderApp({ path: KIRO_PAGE_PATH });
    const text = `${main().textContent ?? ''} ${document.title}`;
    for (const [pattern, what] of BANNED) expect(text, what).not.toMatch(pattern);
    const hrefs = [...main().querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '').join(' ');
    expect(hrefs).not.toMatch(/mailto|tel:/);
    expect(main().querySelector('img, picture, video')).toBeNull();
  });

  it('the same holds for every count, not only today’s', () => {
    const text = kiroParts(raised(buildCounts, 1990))
      .flatMap((part) => [part.title, part.what, ...part.kiro, ...(part.list ?? []), ...(part.after ?? [])])
      .join(' ');
    for (const [pattern, what] of BANNED.filter(([, what]) => what !== 'a year')) expect(text, what).not.toMatch(pattern);
  });
});
