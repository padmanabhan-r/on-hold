// The tab's title: each page sets its own, and the person-answered alert
// flips it and then puts the page's title back, not a fixed one.
export const APP_NAME = 'On Hold';
let base = APP_NAME;

export function setPageTitle(title: string): void {
  base = title;
  if (typeof document !== 'undefined') document.title = title;
}

export function pageTitle(): string {
  return base;
}
