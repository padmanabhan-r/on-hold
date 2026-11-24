// The Schema_Version 1 shape reader (Req 10.5; design.md, "Shape check for
// version 1"). It reads the value JSON.parse returns and reports the first bad
// field as a path from the top-level value, such as ["nodes", 3, "confidence"],
// with its ShapeReason. A missing required field is reported when its object
// has been read, after any bad field written inside that object.
//
// Known gaps of reading JSON.parse's value instead of the text (task 18.3 of
// the menu-map spec closes both by reading the text with readJson):
// - A field written twice is not reported as `duplicate_field`: JSON.parse
//   keeps only the last one, so the reader never sees the first.
// - Fields are read in the order Object.keys gives. That is text order,
//   except that integer-like keys ("0", "17") come first in ascending order.
//   Such a key is never part of the shape, so when an object holds one, it is
//   reported as `unknown_field` even if a bad field comes before it in the text.
//
// Only the known fields are read, down to the schema's depth of 4 (top-level
// object, list, Node or Edge, labels or Action). A value of the wrong type is
// reported by its type alone and never walked, so deeply nested input costs
// no recursion here.
import { checkCompanyId } from '../company-id.ts';
import { isValidTime } from '../path/validate.ts';
import type { Result } from '../result.ts';
import type { Action, MenuEdge, MenuNode, OutcomeKind, ShapeReason } from '../types.ts';

export type FieldPath = readonly (string | number)[];
export interface ShapeError {
  readonly path: FieldPath;
  readonly reason: ShapeReason;
}
// The fields of a version 1 document, checked for shape only. Structure and
// Limits are checked after this (schema/structure.ts).
export interface ReadTree {
  readonly companyId: string;
  readonly nodes: readonly MenuNode[];
  readonly edges: readonly MenuEdge[];
}
export type JsonObject = Readonly<Record<string, unknown>>;

const NODE_KINDS: ReadonlySet<unknown> = new Set(['start', 'prompt', 'outcome']);
const OUTCOMES: ReadonlySet<unknown> = new Set(['queue', 'person', 'message', 'cut_off', 'unknown']);
const ACTION_KINDS: ReadonlySet<unknown> = new Set(['connect', 'key', 'speech', 'wait']);
const KEYS = /^[0-9*#]+$/;

function fail(path: FieldPath, reason: ShapeReason): ShapeError {
  return { path, reason };
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function own(object: JsonObject, key: string): unknown {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

// A Confidence or Time_Value of -0 loads as 0, the number the Serializer writes.
function positiveZero(value: number): number {
  return value === 0 ? 0 : value;
}

// Reads every own key in Object.keys order, then reports the first required
// key that is missing.
function walkObject(
  object: JsonObject,
  path: FieldPath,
  checkField: (key: string, value: unknown, fieldPath: FieldPath) => ShapeError | null,
  required: readonly string[],
): ShapeError | null {
  for (const key of Object.keys(object)) {
    const error = checkField(key, object[key], [...path, key]);
    if (error !== null) return error;
  }
  const missing = required.find((key) => !Object.hasOwn(object, key));
  return missing === undefined ? null : fail([...path, missing], 'missing_field');
}

function checkString(value: unknown, path: FieldPath): ShapeError | null {
  return typeof value === 'string' ? null : fail(path, 'wrong_type');
}

// A text, phrase or label must not be empty after trim() (Req 2.9).
function checkText(value: unknown, path: FieldPath): ShapeError | null {
  if (typeof value !== 'string') return fail(path, 'wrong_type');
  return value.trim() === '' ? fail(path, 'empty_text') : null;
}

function checkConfidence(value: unknown, path: FieldPath): ShapeError | null {
  if (typeof value !== 'number') return fail(path, 'wrong_type');
  return value >= 0 && value <= 1 ? null : fail(path, 'out_of_range');
}

function checkTime(value: unknown, path: FieldPath): ShapeError | null {
  if (typeof value !== 'number') return fail(path, 'wrong_type');
  return isValidTime(value) ? null : fail(path, 'out_of_range');
}

// Stored labels are trimmed and lower case, with no repeats (Req 4.5).
function checkLabels(value: unknown, path: FieldPath): ShapeError | null {
  if (!Array.isArray(value)) return fail(path, 'wrong_type');
  const seen = new Set<string>();
  for (const [j, label] of (value as readonly unknown[]).entries()) {
    const labelPath = [...path, j];
    const error = checkText(label, labelPath);
    if (error !== null) return error;
    const text = label as string;
    if (text !== text.trim().toLowerCase()) return fail(labelPath, 'label_not_clean');
    if (seen.has(text)) return fail(labelPath, 'duplicate_label');
    seen.add(text);
  }
  return null;
}

function readAction(value: unknown, path: FieldPath): Result<Action, ShapeError> {
  if (!isJsonObject(value)) return { ok: false, error: fail(path, 'wrong_type') };
  const kind = own(value, 'kind');
  const error = walkObject(
    value,
    path,
    (key, field, fieldPath) => {
      switch (key) {
        case 'kind':
          return ACTION_KINDS.has(field) ? null : fail(fieldPath, 'wrong_type');
        case 'keys':
          if (ACTION_KINDS.has(kind) && kind !== 'key') return fail(fieldPath, 'unknown_field');
          if (typeof field !== 'string') return fail(fieldPath, 'wrong_type');
          return KEYS.test(field) ? null : fail(fieldPath, 'invalid_keys');
        case 'phrase':
          if (ACTION_KINDS.has(kind) && kind !== 'speech') return fail(fieldPath, 'unknown_field');
          return checkText(field, fieldPath);
        default:
          return fail(fieldPath, 'unknown_field');
      }
    },
    kind === 'key' ? ['kind', 'keys'] : kind === 'speech' ? ['kind', 'phrase'] : ['kind'],
  );
  if (error !== null) return { ok: false, error };
  if (kind === 'key') return { ok: true, value: { kind, keys: value['keys'] as string } };
  if (kind === 'speech') return { ok: true, value: { kind, phrase: value['phrase'] as string } };
  return { ok: true, value: { kind: kind as 'connect' | 'wait' } };
}

function readNode(value: unknown, path: FieldPath): Result<MenuNode, ShapeError> {
  if (!isJsonObject(value)) return { ok: false, error: fail(path, 'wrong_type') };
  const kind = own(value, 'kind');
  const outcome = own(value, 'outcome');
  const isStart = kind === 'start';
  // `text` is allowed on a prompt and on a `message` outcome only.
  const textNotAllowed = kind === 'outcome' && OUTCOMES.has(outcome) && outcome !== 'message';
  const error = walkObject(
    value,
    path,
    (key, field, fieldPath) => {
      if (isStart && key !== 'id' && key !== 'kind') return fail(fieldPath, 'unknown_field');
      switch (key) {
        case 'id':
          return checkString(field, fieldPath);
        case 'kind':
          return NODE_KINDS.has(field) ? null : fail(fieldPath, 'wrong_type');
        case 'outcome':
          if (kind === 'prompt') return fail(fieldPath, 'unknown_field');
          if (typeof field !== 'string') return fail(fieldPath, 'wrong_type');
          return OUTCOMES.has(field) ? null : fail(fieldPath, 'unknown_outcome');
        case 'text':
          return textNotAllowed ? fail(fieldPath, 'text_not_allowed') : checkText(field, fieldPath);
        case 'confidence':
          return checkConfidence(field, fieldPath);
        case 'heardAt':
          return checkTime(field, fieldPath);
        case 'labels':
          return checkLabels(field, fieldPath);
        default:
          return fail(fieldPath, 'unknown_field');
      }
    },
    requiredNodeFields(kind, outcome),
  );
  if (error !== null) return { ok: false, error };
  const id = value['id'] as string;
  if (isStart) return { ok: true, value: { id, kind: 'start' } };
  const stored = {
    id,
    confidence: positiveZero(value['confidence'] as number),
    heardAt: positiveZero(value['heardAt'] as number),
    labels: [...(value['labels'] as readonly string[])],
  };
  if (kind === 'prompt') return { ok: true, value: { ...stored, kind: 'prompt', text: value['text'] as string } };
  if (outcome === 'message') {
    return { ok: true, value: { ...stored, kind: 'outcome', outcome: 'message', text: value['text'] as string } };
  }
  return { ok: true, value: { ...stored, kind: 'outcome', outcome: outcome as Exclude<OutcomeKind, 'message'> } };
}

function requiredNodeFields(kind: unknown, outcome: unknown): readonly string[] {
  if (kind === 'start') return ['id', 'kind'];
  if (kind === 'prompt') return ['id', 'kind', 'text', 'confidence', 'heardAt', 'labels'];
  if (kind === 'outcome') {
    return outcome === 'message'
      ? ['id', 'kind', 'outcome', 'text', 'confidence', 'heardAt', 'labels']
      : ['id', 'kind', 'outcome', 'confidence', 'heardAt', 'labels'];
  }
  return ['id', 'kind'];
}

function readEdge(value: unknown, path: FieldPath): Result<MenuEdge, ShapeError> {
  if (!isJsonObject(value)) return { ok: false, error: fail(path, 'wrong_type') };
  // Filled in by the `action` field's check below.
  const found: { action: Action | null } = { action: null };
  const error = walkObject(
    value,
    path,
    (key, field, fieldPath) => {
      switch (key) {
        case 'parent':
        case 'child':
          return checkString(field, fieldPath);
        case 'action': {
          const read = readAction(field, fieldPath);
          if (!read.ok) return read.error;
          found.action = read.value;
          return null;
        }
        case 'firstHeard':
        case 'lastConfirmed':
          return checkTime(field, fieldPath);
        default:
          return fail(fieldPath, 'unknown_field');
      }
    },
    ['parent', 'child', 'action', 'firstHeard', 'lastConfirmed'],
  );
  const { action } = found;
  if (error !== null || action === null) return { ok: false, error: error ?? fail([...path, 'action'], 'missing_field') };
  return {
    ok: true,
    value: {
      parent: value['parent'] as string,
      child: value['child'] as string,
      action,
      firstHeard: positiveZero(value['firstHeard'] as number),
      lastConfirmed: positiveZero(value['lastConfirmed'] as number),
    },
  };
}

function readList<T>(
  value: unknown,
  path: FieldPath,
  readItem: (item: unknown, itemPath: FieldPath) => Result<T, ShapeError>,
  into: T[],
): ShapeError | null {
  if (!Array.isArray(value)) return fail(path, 'wrong_type');
  for (const [i, item] of (value as readonly unknown[]).entries()) {
    const read = readItem(item, [...path, i]);
    if (!read.ok) return read.error;
    into.push(read.value);
  }
  return null;
}

// `document` is the top-level object, whose `schemaVersion` the Loader has
// already checked to be 1.
export function readV1(document: JsonObject): Result<ReadTree, ShapeError> {
  const nodes: MenuNode[] = [];
  const edges: MenuEdge[] = [];
  const error = walkObject(
    document,
    [],
    (key, field, fieldPath) => {
      switch (key) {
        case 'schemaVersion':
          return null;
        case 'companyId':
          if (typeof field !== 'string') return fail(fieldPath, 'wrong_type');
          // Req 1.12: the Loader names the field, not the rule broken.
          return checkCompanyId(field) === null ? null : fail(fieldPath, 'invalid_company_id');
        case 'nodes':
          return readList(field, fieldPath, readNode, nodes);
        case 'edges':
          return readList(field, fieldPath, readEdge, edges);
        default:
          return fail(fieldPath, 'unknown_field');
      }
    },
    ['schemaVersion', 'companyId', 'nodes', 'edges'],
  );
  if (error !== null) return { ok: false, error };
  return { ok: true, value: { companyId: document['companyId'] as string, nodes, edges } };
}
