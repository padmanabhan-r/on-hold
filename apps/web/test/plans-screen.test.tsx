// The Plans page: the prices from docs/business-model.md, all Coming soon,
// with no way to pay.
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from './support/render-app.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('Plans', () => {
  it('lists the five plans with their prices, each Coming soon, and no buttons', () => {
    renderApp({ path: '/app/plans' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Plans');
    const plans = [...document.querySelectorAll('.plan')].map((plan) => [
      plan.querySelector('.plan__name')?.textContent,
      plan.querySelector('.plan__price')?.textContent,
      plan.querySelector('.plan__status')?.textContent,
    ]);
    expect(plans).toEqual([
      ['First call', 'Free', 'Coming soon'],
      ['One call', '$3.99', 'Coming soon'],
      ['3 calls', '$9.99', 'Coming soon'],
      ['10 calls', '$29.99', 'Coming soon'],
      ['Plus', '$8.99 a month', 'Coming soon'],
    ]);
    expect(within(screen.getByRole('main')).queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByRole('main').textContent).toContain('A credit covers up to 60 minutes on hold');
    expect(screen.getByRole('main').textContent).toContain('prepaid');
    expect(screen.getByRole('main').textContent).toContain('If no person answers, the credit comes back.');
  });

  it('is a tab in the app, and a section of the landing page', () => {
    const { unmount } = renderApp({ path: '/app' });
    expect(screen.getByRole('link', { name: 'Plans' }).getAttribute('href')).toBe('/app/plans');
    unmount();
    renderApp({ path: '/' });
    const links = screen.getAllByRole('link', { name: 'Plans' });
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((link) => link.getAttribute('href') === '/#plans')).toBe(true);
    expect(document.getElementById('plans')).toBeTruthy();
  });
});
