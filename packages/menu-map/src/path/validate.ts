// Path_Error checks (Req 2.5 to 2.13), in the order of Req 2.15: empty_path,
// invalid_company_id, company_mismatch, then each step from index 0 with
// malformed_step first and then Req 2.6 to 2.12. Only the first fault is
// returned. The error holds a code, a step index and, for a bad Company_Id,
// the rule broken; never any part of a Company_Id.
import { checkCompanyId } from '../company-id.ts';
import type { CallPath, PathError, PathStep } from '../types.ts';

type StepCode = Extract<PathError, { readonly stepIndex: number }>['code'];

const EMPTY_PATH: PathError = Object.freeze({ code: 'empty_path', stepIndex: null });
const COMPANY_MISMATCH: PathError = Object.freeze({ code: 'company_mismatch', stepIndex: null });
const OUTCOMES: ReadonlySet<unknown> = new Set(['queue', 'person', 'message', 'cut_off', 'unknown']);
const ACTION_KINDS: ReadonlySet<unknown> = new Set(['connect', 'key', 'speech', 'wait']);
const KEYS = /^[0-9*#]+$/;

function stepError(code: StepCode, stepIndex: number): PathError {
  return Object.freeze({ code, stepIndex });
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

// A value a JavaScript caller can pass that is not a Path_Step at all: a
// missing field, an unknown kind, a non-string keys, text, phrase or label, or
// text on an outcome that isn't `message`. A Confidence or Time_Value of the
// wrong type is left to Req 2.10 and 2.11.
function isMalformed(step: unknown): boolean {
  if (!isObject(step) || !('at' in step) || !isObject(step.action) || !isObject(step.heard)) return true;
  const action = step.action;
  if (!ACTION_KINDS.has(action.kind)) return true;
  if (action.kind === 'key' && typeof action.keys !== 'string') return true;
  if (action.kind === 'speech' && typeof action.phrase !== 'string') return true;
  const heard = step.heard;
  if (!('heardAt' in heard) || !('confidence' in heard)) return true;
  if (!Array.isArray(heard.goalLabels) || !heard.goalLabels.every((label) => typeof label === 'string')) return true;
  if (heard.kind === 'prompt') return typeof heard.text !== 'string';
  if (heard.kind !== 'outcome' || !OUTCOMES.has(heard.outcome)) return true;
  return heard.outcome === 'message' ? typeof heard.text !== 'string' : 'text' in heard;
}

function isEmptyText(text: string): boolean {
  return text.trim() === '';
}

function hasEmptyText(step: PathStep): boolean {
  const { action, heard } = step;
  if (action.kind === 'speech' && isEmptyText(action.phrase)) return true;
  if ((heard.kind === 'prompt' || heard.outcome === 'message') && isEmptyText(heard.text)) return true;
  return heard.goalLabels.some(isEmptyText);
}

function isValidConfidence(value: unknown): boolean {
  return typeof value === 'number' && value >= 0 && value <= 1; // NaN fails both comparisons
}

export function isValidTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}

// The first fault of step i, or null. `previousHeardAt` is the Heard_Item time
// of step i - 1, already checked, or null for step 0.
function stepFault(step: PathStep, i: number, last: number, previousHeardAt: number | null): StepCode | null {
  if (isMalformed(step)) return 'malformed_step';
  if ((i === 0) !== (step.action.kind === 'connect')) return 'misplaced_connect'; // Req 2.6
  if (step.heard.kind === 'outcome' && i < last) return 'outcome_not_last'; // Req 2.7
  if (step.action.kind === 'key' && !KEYS.test(step.action.keys)) return 'invalid_keys'; // Req 2.8
  if (hasEmptyText(step)) return 'empty_text'; // Req 2.9
  if (!isValidConfidence(step.heard.confidence)) return 'invalid_confidence'; // Req 2.10
  if (!isValidTime(step.at) || !isValidTime(step.heard.heardAt)) return 'invalid_time'; // Req 2.11
  if (step.heard.heardAt < step.at || (previousHeardAt !== null && step.at < previousHeardAt)) {
    return 'time_order'; // Req 2.12
  }
  return null;
}

// The Path_Error the Merge returns for this tree's Company_Id and this path,
// or null when the path is a Valid_Call_Path for it.
export function validatePath(treeCompanyId: string, path: CallPath): PathError | null {
  if (path.steps.length === 0) return EMPTY_PATH; // Req 2.5
  const companyError = checkCompanyId(path.companyId); // Req 2.13
  if (companyError !== null) return Object.freeze({ ...companyError, stepIndex: null });
  if (path.companyId !== treeCompanyId) return COMPANY_MISMATCH;
  const last = path.steps.length - 1;
  let previousHeardAt: number | null = null;
  for (const [i, step] of path.steps.entries()) {
    const fault = stepFault(step, i, last, previousHeardAt);
    if (fault !== null) return stepError(fault, i);
    previousHeardAt = step.heard.heardAt;
  }
  return null;
}
