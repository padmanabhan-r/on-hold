// Text length counted in Unicode code points (Req 11.4). A lone surrogate
// counts as one code point; a surrogate pair is never split.

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

// Code units taken by the code point that starts at `index`: 2 for a valid
// surrogate pair, 1 otherwise.
function unitsAt(text: string, index: number): number {
  return isHighSurrogate(text.charCodeAt(index)) && isLowSurrogate(text.charCodeAt(index + 1)) ? 2 : 1;
}

export function codePointLength(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += unitsAt(text, i)) {
    count += 1;
  }
  return count;
}

// The first `n` code points of `text` (all of it when it is shorter).
export function cutToCodePoints(text: string, n: number): string {
  let i = 0;
  for (let count = 0; i < text.length && count < n; count += 1) {
    i += unitsAt(text, i);
  }
  return text.slice(0, i);
}
