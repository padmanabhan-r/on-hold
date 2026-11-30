// Phone_Number_Check (Req 17): fails if any file tracked by git holds
// something shaped like a phone number. Run from the repository root with
// `node scripts/check-phone-numbers.ts` (or `pnpm check:phones`).
//
// There is no allow-list and no skip comment (Req 17.7). A committed example
// of the format is written with X in place of the digits, as in +1XXXXXXXXXX
// (Req 17.8).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
// Patterns A and B (Req 17.3, 17.4) live in phone-patterns.ts, shared with the Commit_Guard.
import { phoneMatchesInLine as matchesInLine } from './phone-patterns.ts';

// Replaces every digit except the last two with X (Req 17.6).
function maskDigits(text: string): string {
  let digitsLeft = (text.match(/\d/g) ?? []).length;
  return text.replace(/\d/g, (digit) => (digitsLeft-- > 2 ? 'X' : digit));
}

function trackedFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.split('\0').filter((path) => path !== '');
}

function main(): number {
  const files = trackedFiles();
  let scanned = 0;
  let skipped = 0;
  let matchCount = 0;
  const filesWithMatches = new Set<string>();

  for (const path of files) {
    const bytes = readFileSync(path);
    // A NUL byte marks a binary file, which is not scanned (Req 17.2).
    if (bytes.includes(0)) {
      skipped++;
      continue;
    }
    scanned++;
    const lines = bytes.toString('utf8').split('\n');
    lines.forEach((line, index) => {
      for (const match of matchesInLine(line)) {
        matchCount++;
        filesWithMatches.add(path);
        console.log(`${path}:${index + 1}: ${maskDigits(match.text)}`);
      }
    });
  }

  if (matchCount > 0) {
    console.error(
      `Phone number check failed: ${matchCount} match(es) in ${filesWithMatches.size} file(s). ` +
        'Write examples as +1XXXXXXXXXX. There is no allow-list.',
    );
    return 1;
  }
  console.log(`Phone number check passed: ${scanned} file(s) scanned, ${skipped} skipped as binary.`);
  return 0;
}

process.exitCode = main();
