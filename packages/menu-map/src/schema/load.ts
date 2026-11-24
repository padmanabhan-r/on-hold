// The Loader (Req 10; design.md, "Loader stages"). Stages, in the order of
// Req 10.15, each returning a Load_Error value and never throwing:
// 1. JSON.parse fails: `invalid_json`;
// 2. not an object, no `schemaVersion`, or not a whole number: `missing_version`;
// 3. a version below 1 or above CURRENT_SCHEMA_VERSION: `unsupported_version`;
// 4. the reader for that version checks the shape: `invalid_shape`;
// 5. structure checks: `invalid_tree`;
// 6. Limit checks: `limit_exceeded`;
// 7. canonical order and deep freeze.
// A Load_Error comes with no tree, not even a partial one (Req 10.8).
//
// Known gap of using JSON.parse (task 18.3 of the menu-map spec moves this
// onto the hand-written readJson): the `invalid_json` offset is only as exact
// as the engine's error message. It is the number after "at position" when
// the message has one, and 0 otherwise (V8 gives no position for
// "Unexpected end of JSON input" or for some unexpected tokens). The empty
// string, trailing text and a leading byte order mark all fail JSON.parse, as
// Req 10.4 asks. See schema/v1.ts for the gaps in field order and repeated
// fields.
import { CURRENT_SCHEMA_VERSION } from '../limits.ts';
import type { Result } from '../result.ts';
import { canonicalTree } from '../tree/canonical.ts';
import type { LoadError, MenuTree } from '../types.ts';
import { checkLimits, checkStructure } from './structure.ts';
import { isJsonObject, readV1, type JsonObject, type ReadTree, type ShapeError } from './v1.ts';

type Reader = (document: JsonObject) => Result<ReadTree, ShapeError>;

// One reader for every Schema_Version released (Req 10.11).
const READERS: Readonly<Record<number, Reader>> = Object.freeze({ 1: readV1 });

const POSITION = /at position (\d+)/;

function failed(error: LoadError): Result<MenuTree, LoadError> {
  return Object.freeze({ ok: false, error: Object.freeze(error) });
}

function offsetOf(error: unknown): number {
  const match = error instanceof Error ? POSITION.exec(error.message) : null;
  const offset = match === null ? 0 : Number(match[1]);
  return Number.isSafeInteger(offset) ? offset : 0;
}

function parse(text: string): Result<unknown, number> {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error: offsetOf(error) };
  }
}

export function loadTree(text: string): Result<MenuTree, LoadError> {
  const parsed = parse(text);
  if (!parsed.ok) return failed({ code: 'invalid_json', offset: parsed.error });
  const document = parsed.value;
  if (!isJsonObject(document) || !Object.hasOwn(document, 'schemaVersion')) return failed({ code: 'missing_version' });
  const version = document['schemaVersion'];
  // A string such as "1" is not a whole number (Req 10.2).
  if (typeof version !== 'number' || !Number.isInteger(version)) return failed({ code: 'missing_version' });
  const reader = version >= 1 && version <= CURRENT_SCHEMA_VERSION ? READERS[version] : undefined;
  if (reader === undefined) return failed({ code: 'unsupported_version', version: version === 0 ? 0 : version });
  const read = reader(document);
  if (!read.ok) {
    return failed({ code: 'invalid_shape', path: Object.freeze([...read.error.path]), reason: read.error.reason });
  }
  const problem = checkStructure(read.value) ?? checkLimits(read.value);
  if (problem !== null) return failed(problem);
  const { companyId, nodes, edges } = read.value;
  return Object.freeze({ ok: true, value: canonicalTree(companyId, nodes, edges) });
}
