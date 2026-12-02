// How Kiro helped shape On Hold (call-engine task 26): each part of the app
// beside the Kiro work behind it, with a link to its file or folder on
// GitHub. It draws only on docs/kiro.md, and every number comes from
// scripts/kiro-counts.ts at build time (virtual:kiro-counts), never typed
// here. The owner approves its wording.
import type { ReactNode } from 'react';
import { KIRO_COUNTS, specCount, type KiroPageCounts } from '../kiro/counts.ts';

export const KIRO_PAGE_TITLE = 'How Kiro helped shape On Hold';
export const KIRO_PAGE_PATH = '/app/kiro';
// The quiet link to this page, on New call and after the sample call.
export const KIRO_LINK_TEXT = 'How Kiro helped shape On Hold';
export const REPO_URL = 'https://github.com/padmanabhan-r/on-hold';

// A repository path as a GitHub link: a folder ends in "/".
export function repoUrl(path: string): string {
  return path.endsWith('/') ? `${REPO_URL}/tree/main/${path.slice(0, -1)}` : `${REPO_URL}/blob/main/${path}`;
}

const NUMBER = new Intl.NumberFormat('en-US');
export const formatCount = (value: number): string => NUMBER.format(value);
function counted(value: number, one: string, many: string): string {
  return `${formatCount(value)} ${value === 1 ? one : many}`;
}

export interface KiroFigure {
  readonly value: number;
  readonly unit: string;
}

export interface KiroPart {
  readonly id: string;
  readonly title: string; // the part of the app
  readonly what: string; // what that part does, for anyone using it
  readonly figure: KiroFigure; // one number from the counts
  readonly kiro: readonly string[]; // the Kiro work behind it, a sentence or two each
  readonly list?: readonly string[];
  readonly after?: readonly string[]; // more about the Kiro work, after the list
  readonly files: readonly string[]; // repository paths; folders end in "/"
}

// The overview: the counts across every spec.
export function overview(counts: KiroPageCounts): readonly KiroFigure[] {
  return [
    { value: counts.steering, unit: counts.steering === 1 ? 'Steering file' : 'Steering files' },
    { value: counts.specs.length, unit: counts.specs.length === 1 ? 'Spec' : 'Specs' },
    { value: counts.requirements, unit: counts.requirements === 1 ? 'Requirement' : 'Requirements' },
    { value: counts.acceptanceCriteria, unit: counts.acceptanceCriteria === 1 ? 'Acceptance criterion' : 'Acceptance criteria' },
    { value: counts.properties, unit: counts.properties === 1 ? 'Correctness property' : 'Correctness properties' },
    { value: counts.tests, unit: counts.tests === 1 ? 'Test' : 'Tests' },
  ];
}

export function kiroParts(counts: KiroPageCounts): readonly KiroPart[] {
  const menuMap = specCount(counts, 'menu-map');
  const engine = specCount(counts, 'call-engine');
  const pwa = specCount(counts, 'pwa');
  const { ledger } = counts;
  return [
    {
      id: 'steering',
      title: 'What On Hold is, and what it must never do',
      what: 'Who it is for, what it does and doesn’t do, the stack, and how the work is tested.',
      figure: { value: counts.steering, unit: counts.steering === 1 ? 'steering file' : 'steering files' },
      kiro: ['Steering files hold the rules every Kiro session starts from: the product, safety, the tech, the structure, testing, design and the workflow.'],
      files: ['.kiro/steering/'],
    },
    {
      id: 'menu-map',
      title: 'The menu map',
      what: 'Each call draws the company’s phone menu as it goes, branch by branch.',
      figure: { value: menuMap.properties, unit: menuMap.properties === 1 ? 'correctness property' : 'correctness properties' },
      kiro: [
        `The menu-map spec has ${counted(menuMap.requirements, 'requirement', 'requirements')} and ${counted(menuMap.acceptanceCriteria, 'acceptance criterion', 'acceptance criteria')}.`,
        'Each correctness property runs as a fast-check test, and every counterexample it shrinks to is kept as a regression test.',
      ],
      files: ['.kiro/specs/menu-map/', 'packages/menu-map/test/'],
    },
    {
      id: 'safety',
      title: 'Who can be called, and what is kept',
      what: 'Only listed business numbers are called. The person who answers hears a notice before you join. No call audio is kept.',
      figure: { value: engine.properties, unit: engine.properties === 1 ? 'safety property' : 'safety properties' },
      kiro: [
        'The safety steering file starts: “These rules outrank features, demos and deadlines.” The call-engine spec turns its rules into properties that run against the real call engine:',
      ],
      list: [
        'A number off the list is never dialled.',
        'The notice always plays before you are connected.',
        'Nothing is transcribed after you join.',
        'No call outlives its cap.',
        'You never have two live calls.',
        'No full phone number reaches a log.',
        'Your phone is rung only at your own verified number.',
        'Listen in reaches only you, and only before you join.',
        'While you have the line, On Hold leaves it alone.',
      ],
      after: [
        'The safety reviewer is a Kiro agent that reads a change against every rule and names each break by rule, file and line, or says “none”. It can only read: it can’t write files or run commands.',
      ],
      files: ['.kiro/steering/safety.md', 'apps/server/test/', '.kiro/agents/safety-reviewer.md'],
    },
    {
      id: 'call',
      title: 'The call',
      what: 'Placing the call, pressing the menu keys, waiting on hold, telling a recording from a person, and handing over to you.',
      figure: { value: engine.acceptanceCriteria, unit: engine.acceptanceCriteria === 1 ? 'acceptance criterion' : 'acceptance criteria' },
      kiro: [
        `The call-engine spec has ${counted(engine.requirements, 'requirement', 'requirements')}, each written as acceptance criteria.`,
        'The replay and safety gate is a hook that runs when Kiro finishes its turn. If the call server changed, it replays recorded demo calls and runs the safety properties. If either fails, Kiro gets another turn with the failing tests named.',
      ],
      files: ['.kiro/specs/call-engine/', '.kiro/hooks/replay-stop.json', 'apps/server/test/fixtures/'],
    },
    {
      id: 'screens',
      title: 'These screens',
      what: 'The live map, the hold timer, and the moment a person answers and you join.',
      figure: { value: pwa.acceptanceCriteria, unit: pwa.acceptanceCriteria === 1 ? 'acceptance criterion' : 'acceptance criteria' },
      kiro: [
        `The pwa spec has ${counted(pwa.requirements, 'requirement', 'requirements')}. The design steering file sets the steps every screen goes through.`,
        'Design-check hooks scan a screen’s file when it is saved, before a task starts and when Kiro finishes its turn.',
      ],
      files: ['.kiro/specs/pwa/', '.kiro/steering/ui-design.md', '.kiro/hooks/design-check.json'],
    },
    {
      id: 'commit-guard',
      title: 'No phone numbers or keys in the code',
      what: 'Phone numbers and keys never appear in the code, the tests or the docs.',
      figure: { value: counts.hooks, unit: counts.hooks === 1 ? 'hook' : 'hooks' },
      kiro: [
        'The commit guard is a hook that runs before every commit. It blocks a commit that holds a .env file, an unmasked phone number or anything shaped like a key. It names the file, never the value.',
      ],
      files: ['.kiro/hooks/commit-guard.json', '.kiro/hooks/'],
    },
    {
      id: 'mcp',
      title: 'Phone menus Kiro can read',
      what: 'The calls and the menus they mapped, as an outline anyone can read.',
      figure: { value: counts.mcpTools, unit: counts.mcpTools === 1 ? 'MCP tool' : 'MCP tools' },
      kiro: [
        'A read-only MCP server lets Kiro list the calls, read their events and draw a company’s menu as an outline.',
        `The phone-menu-maps power packages the same server with a short skill on reading a menu map. Any Kiro user can install it from its folder. It needs only Node.`,
      ],
      files: ['tools/mcp-on-hold-calls/', '.kiro/settings/mcp.json', ...counts.powers.map((power) => `powers/${power}/`)],
    },
    {
      id: 'ledger',
      title: 'A record of the checks',
      what: 'Every hook run and every safety review leaves one line behind.',
      figure: { value: ledger.hookRuns, unit: ledger.hookRuns === 1 ? 'hook run recorded' : 'hook runs recorded' },
      kiro: [
        `The ledger so far: ${counted(ledger.passes, 'pass', 'passes')}, ${counted(ledger.findings, 'finding', 'findings')}, ${formatCount(ledger.blocks)} blocked.`,
        'Every field is a closed value, so no line can hold a phone number, a key or a file’s contents. A test checks every line.',
      ],
      files: ['.kiro/ledger/'],
    },
  ];
}

function FileLink({ path }: { readonly path: string }) {
  return (
    <a className="kiro-file" href={repoUrl(path)} target="_blank" rel="noreferrer">
      <span className="kiro-file__path">{path}</span>
      <span className="sr-only"> on GitHub</span>
      <svg className="kiro-file__out" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
        <path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  );
}

function Figure({ figure, className }: { readonly figure: KiroFigure; readonly className: string }): ReactNode {
  return (
    <p className={className}>
      <span className="kiro-figure__value">{formatCount(figure.value)}</span>{' '}
      <span className="kiro-figure__unit">{figure.unit}</span>
    </p>
  );
}

export function KiroScreen() {
  const counts = KIRO_COUNTS;
  return (
    <main className="page kiro" id="main">
      <h1 className="page-title">{KIRO_PAGE_TITLE}</h1>
      <p className="lede">
        On Hold places real phone calls to real companies, so the rules came before the code. Kiro is where those rules
        live. Here is each part of the app beside the Kiro work behind it, with a link to every file.
      </p>

      <section className="kiro-counts" aria-labelledby="kiro-counts">
        <h2 className="sr-only" id="kiro-counts">
          In numbers
        </h2>
        <dl className="kiro-counts__list">
          {overview(counts).map((fact) => (
            <div className="kiro-counts__fact" key={fact.unit}>
              <dt>{fact.unit}</dt>
              <dd>{formatCount(fact.value)}</dd>
            </div>
          ))}
        </dl>
        <p className="kiro-counts__note">Every number on this page is counted from the repository.</p>
      </section>

      <section className="kiro-parts" aria-labelledby="kiro-parts">
        <h2 className="kiro__heading" id="kiro-parts">
          Each part, and the Kiro work behind it
        </h2>
        <ul className="kiro-parts__list">
          {kiroParts(counts).map((part) => (
            <li className="kiro-part" key={part.id} data-part={part.id}>
              <div className="kiro-part__app">
                <p className="kiro-part__label">In the app</p>
                <h3 className="kiro-part__title">{part.title}</h3>
                <p className="kiro-part__what">{part.what}</p>
              </div>
              <div className="kiro-part__kiro">
                <p className="kiro-part__label">Behind it in Kiro</p>
                <Figure figure={part.figure} className="kiro-figure" />
                {part.kiro.map((line) => (
                  <p className="kiro-part__text" key={line}>
                    {line}
                  </p>
                ))}
                {part.list !== undefined && (
                  <ul className="kiro-part__list">
                    {part.list.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
                {part.after?.map((line) => (
                  <p className="kiro-part__text" key={line}>
                    {line}
                  </p>
                ))}
                <ul className="kiro-part__files" aria-label="Files">
                  {part.files.map((path) => (
                    <li key={path}>
                      <FileLink path={path} />
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="kiro-more" aria-labelledby="kiro-more">
        <h2 className="kiro__heading" id="kiro-more">
          Read it all
        </h2>
        <p className="kiro-more__text">The full write-up, and every Kiro file in one folder.</p>
        <ul className="kiro-part__files">
          <li>
            <FileLink path="docs/kiro.md" />
          </li>
          <li>
            <FileLink path=".kiro/" />
          </li>
        </ul>
      </section>
    </main>
  );
}
