// Limits on tree growth (Req 11.1). design.md, "Limits and the size budget",
// gives the reason for each value.
export const MAX_DEPTH = 12;
export const MAX_CHILDREN = 16;
export const MAX_TEXT_LENGTH = 160; // Unicode code points
export const MAX_LABELS = 4;
export const MAX_NODES = 50; // including the Start_Node

// The saved shape's version (Req 10.13).
export const CURRENT_SCHEMA_VERSION = 1;

// H in the Trust_Score c × H / (H + age): 30 days in milliseconds (Req 7).
export const TRUST_HALF_AGE_MS = 2_592_000_000;
