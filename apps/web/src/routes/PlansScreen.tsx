// The Plans page: what calls will cost once payments open, from
// docs/business-model.md. Every plan is marked Coming soon and there is no
// way to pay. Calls are prepaid; a credit covers up to 60 minutes on hold and
// 30 minutes talking, and comes back if no person answers.
import { followLink } from '../router.ts';

export const PLANS_TITLE = 'Plans';

export const PLANS = [
  {
    name: 'First call',
    price: 'Free',
    per: null,
    detail: 'One real call, up to 30 minutes on hold and 10 minutes talking. Once per verified phone number.',
  },
  {
    name: 'One call',
    price: '$3.99',
    per: null,
    detail: 'One call credit: up to 60 minutes on hold and 30 minutes talking.',
  },
  {
    name: '3 calls',
    price: '$9.99',
    per: null,
    detail: 'Three call credits that don’t expire.',
  },
  {
    name: '10 calls',
    price: '$29.99',
    per: null,
    detail: 'Ten call credits that don’t expire.',
  },
  {
    name: 'Plus',
    price: '$8.99',
    per: 'a month',
    detail: '3 calls a month, your call history and saved routes. Or $79 a year.',
  },
] as const;

export function PlansScreen() {
  return (
      <main className="page plans__main" id="main">
        <h1 className="page-title">{PLANS_TITLE}</h1>
        <p className="lede">
          Calls are prepaid: a call starts only when a credit is set aside, and there is never a bill afterwards. A
          credit covers up to 60 minutes on hold and 30 minutes talking, and you’re asked before a second one is used.
          If no person answers, the credit comes back.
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
            The sample call stays free
          </h2>
          <p>
            Calling Cobweb Lane, the fictional company, needs no sign-up and no credit.{' '}
            <a className="text-link" href="/app" onClick={followLink('/app')}>
              Try a sample call
            </a>
          </p>
        </section>
      </main>
  );
}
