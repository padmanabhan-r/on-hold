// The phone-number matcher shared by the Phone_Number_Check
// (`check-phone-numbers.ts`, every tracked file) and the Commit_Guard
// (`commit-guard.ts`, the lines a commit adds).

// Pattern A (Req 17.3): `+` then 8 to 15 digits. Between two digits there may
// be nothing, one space, hyphen or dot, or a parenthesis with an optional
// space, hyphen or dot beside it. Without the `u` flag, \d is ASCII 0-9 only.
const plusNumber = /\+\d(?:(?:[ .-]|[ .-]?\(|\)[ .-]?)?\d){7,14}/g;

// Pattern B (Req 17.4): 10 digits as 3, 3 and 4, separated by a space, hyphen
// or dot, with or without parentheses around the first group. The lookarounds
// stop it matching inside a longer run of digits.
const groupedNumber = /(?<!\d)(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}(?!\d)/g;

export interface PhoneMatch {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

// Every match on one line. A pattern B match inside a pattern A match (for
// example the local part of a +1 number) is the same number, reported once.
export function phoneMatchesInLine(line: string): PhoneMatch[] {
  const found: PhoneMatch[] = [];
  for (const pattern of [plusNumber, groupedNumber]) {
    for (const m of line.matchAll(pattern)) {
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((other) => start < other.end && other.start < end)) continue;
      found.push({ start, end, text: m[0] });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}
