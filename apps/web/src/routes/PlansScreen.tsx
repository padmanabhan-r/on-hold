// The Plans page: what calls will cost once payments open, from
// docs/business-model.md. Every plan is marked Coming soon and there is no
// way to pay. Calls are prepaid; a credit covers up to 60 minutes on hold.
import { AppBar } from '../components/AppBar.tsx';
import { followLink } from '../router.ts';

export const PLANS_TITLE = 'Plans';

export const PLANS = [
  {
    name: 'First call',
    price: 'Free',
    per: null,
    detail: 'One real call, up to 30 minutes on hold. Once per verified phone number.',
  },
  {
    name: 'One call',
    price: '$2.99',
    per: null,
    detail: 'One call credit: up to 60 minutes on hold.',
  },
  {
    name: '5 calls',
    price: '$9.99',
    per: null,
    detail: 'Five call credits that don’t expire, each up to 60 minutes on hold.',
  },
  {
    name: 'Plus',
    price: '$5.99',
    per: 'a month',
    detail: '4 calls a month, your call history and saved routes. Or $49 a year.',
  },
] as const;

export function PlansScreen() {
  return (
    <div className="screen plans">
      <AppBar light="idle" homeLink nav />
      <main className="page plans__main" id="main">
        <h1 className="page-title">{PLANS_TITLE}</h1>
        <p className="lede">
          Calls are prepaid: a call starts only when a credit is set aside, and there is never a bill afterwards. A
          credit covers up to 60 minutes on hold, and you’re asked before a second one is used.
        </p>
        <p className="plans__soon">
          <span className="tag">Coming soon</span> Payments aren’t open yet, so nothing here can be bought today.
        </p>
        <ul className="plans__list">
          {PLANS.map((plan) => (
            <li key={plan.name} className="plan">
              <h2 className="plan__name">{plan.name}</h2>
              <p className="plan__price">
                <span className="plan__amount">{plan.price}</span>
                {plan.per !== null && <span className="plan__per"> {plan.per}</span>}
              </p>
              <p className="plan__detail">{plan.detail}</p>
              <p className="plan__status">Coming soon</p>
            </li>
          ))}
        </ul>
        <section className="plans__demo" aria-labelledby="plans-demo">
          <h2 className="plans__demo-title" id="plans-demo">
            The demo stays free
          </h2>
          <p>
            Calling Cobweb Lane, the fictional company, needs no sign-up and no credit.{' '}
            <a className="text-link" href="/" onClick={followLink('/')}>
              Try the demo
            </a>
          </p>
        </section>
      </main>
    </div>
  );
}
