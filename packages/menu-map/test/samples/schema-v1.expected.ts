// The Menu_Tree that samples/schema-v1.json must load as (Req 10.10). Kept
// for as long as Schema_Version 1 can be loaded (Req 10.11).
//
// The tree covers every Node kind, every Outcome_Kind, every Action kind, a
// Superseded_Branch (the `queue` after key 1, heard before the `person` after
// key 1), Goal_Labels and non-English text. Its Node_Ids come from the Node_Id
// record of design.md for the fictional Company_Id below.
import type { MenuTree } from '../../src/index.ts';

const START = 'b595f28c8fe477452d658670096c622b';
const WELCOME = '45b18d58499d6c0e248cf0e195d87928';
const AGENT = '8b7e48aada32a53c0e7a729210515045';
const OLD_QUEUE = 'b3aea784903fd9b1500ea8fba9c6afe4';
const BILLING = 'd7eae235522e2abb92a8e3c8b11dbbc5';
const UNKNOWN = '05fa3ff583000ae0e510ddb64580f05e';
const CUT_OFF = '697971ef1772a3a3558c57f3f21f5766';
const MESSAGE = 'd0d72a643e3a577b2d98557627634926';
const PERSON = 'e77b2c63fb124505f6c4ba7f75ccecad';

export const expectedSchemaV1Tree: MenuTree = {
  companyId: 'demo-haunted-helpline',
  nodes: [
    { id: START, kind: 'start' },
    {
      id: WELCOME,
      kind: 'prompt',
      text: 'Welcome to the Haunted Helpline. Press 1 for refunds, press 2 for billing, or say agent.',
      confidence: 0.93,
      heardAt: 6000,
      labels: [],
    },
    { id: AGENT, kind: 'outcome', outcome: 'person', confidence: 0.88, heardAt: 6020, labels: ['agent'] },
    { id: OLD_QUEUE, kind: 'outcome', outcome: 'queue', confidence: 0.8, heardAt: 1020, labels: ['refunds'] },
    {
      id: BILLING,
      kind: 'prompt',
      text: 'Para facturación, pulse uno. Für Rechnungen drücken Sie die Eins. 請按一。',
      confidence: 0.86,
      heardAt: 5015,
      labels: ['billing', 'facturación'],
    },
    { id: UNKNOWN, kind: 'outcome', outcome: 'unknown', confidence: 0.4, heardAt: 5035, labels: [] },
    { id: CUT_OFF, kind: 'outcome', outcome: 'cut_off', confidence: 0.5, heardAt: 4030, labels: [] },
    {
      id: MESSAGE,
      kind: 'outcome',
      outcome: 'message',
      text: 'Bitte rufen Sie später an. Ευχαριστούμε!',
      confidence: 0.75,
      heardAt: 3040,
      labels: [],
    },
    { id: PERSON, kind: 'outcome', outcome: 'person', confidence: 0.97, heardAt: 2030, labels: ['refunds'] },
  ],
  edges: [
    { parent: START, child: WELCOME, action: { kind: 'connect' }, firstHeard: 1000, lastConfirmed: 6000 },
    { parent: WELCOME, child: AGENT, action: { kind: 'speech', phrase: 'Agent, please' }, firstHeard: 6010, lastConfirmed: 6010 },
    { parent: WELCOME, child: OLD_QUEUE, action: { kind: 'key', keys: '1' }, firstHeard: 1010, lastConfirmed: 1010 },
    { parent: WELCOME, child: BILLING, action: { kind: 'key', keys: '2' }, firstHeard: 3010, lastConfirmed: 5010 },
    { parent: BILLING, child: UNKNOWN, action: { kind: 'key', keys: '*' }, firstHeard: 5030, lastConfirmed: 5030 },
    { parent: BILLING, child: CUT_OFF, action: { kind: 'key', keys: '#' }, firstHeard: 4030, lastConfirmed: 4030 },
    { parent: BILLING, child: MESSAGE, action: { kind: 'wait' }, firstHeard: 3030, lastConfirmed: 3030 },
    { parent: WELCOME, child: PERSON, action: { kind: 'key', keys: '1' }, firstHeard: 2010, lastConfirmed: 2010 },
  ],
};
