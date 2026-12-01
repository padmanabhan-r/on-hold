// The demo helpline's two menu levels (call-engine Req 2.2), with the text
// from the protocol's Demo_Company constants. Key 2 in the main menu leads to
// the billing menu; key 1 in the billing menu leads to a spoken step, the
// refund's reason in the caller's own words (owner, 1 Dec 2026), and then the
// refunds queue.
// Every other offered key is a dead end, "closed in this demo" (Req 2.6).
import { DEMO_BILLING_MENU, DEMO_MAIN_MENU, type DemoMenu } from '@on-hold/protocol';

export type MenuName = 'main' | 'billing';
export type MenuTarget = MenuName | 'reason';

export const DEMO_MENUS: Readonly<Record<MenuName, { menu: DemoMenu; next: Readonly<Record<string, MenuTarget>> }>> = {
  main: { menu: DEMO_MAIN_MENU, next: { '2': 'billing' } },
  billing: { menu: DEMO_BILLING_MENU, next: { '1': 'reason' } },
};

export function isMenuName(value: string): value is MenuName {
  return value === 'main' || value === 'billing';
}
