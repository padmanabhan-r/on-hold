// The Privacy page: what On Hold keeps, why, for how long, and who handles it.
// Read mode inside the app's own look. Retention values come from the
// call-engine spec: transcript lines 7 days (Retention_Period, at most 30);
// the spec sets no period for the rest, and the page says so.
import { CONTACT_EMAIL } from '../components/AppShell.tsx';
import { LandingFrame } from '../components/LandingFrame.tsx';
import { followLink } from '../router.ts';

export const PRIVACY_TITLE = 'Privacy';
export const DELETION_EMAIL = CONTACT_EMAIL;
export const PROCESSORS = [
  { name: 'Twilio', job: 'places and carries the phone calls' },
  { name: 'ElevenLabs', job: 'turns call speech into text and makes the assistant’s voice' },
  { name: 'Anthropic', job: 'runs the model that chooses which key to press and writes call summaries' },
  { name: 'AWS', job: 'hosts the server and stores data' },
  { name: 'Cloudflare', job: 'serves this website' },
] as const;

const KEPT = [
  {
    what: 'Your phone number',
    why: 'Only for real calls, to ring you when a person answers. It is never read out in a call. The demo needs no sign-up, so On Hold holds no number today.',
    long: 'Sign-in is not built yet, and no period is set yet. This page will say how long before sign-in opens.',
  },
  {
    what: 'The reason you type',
    why: 'To tell the model what the call is about. It is also saved with the call so you can read it later.',
    long: 'On the server it stays with the call record, and no period is set yet. In the demo it stays in your browser until you forget it.',
  },
  {
    what: 'Call events',
    why: 'Dialling, key presses and “a person answered” are sent to your page while the call runs, to draw the map and the timer.',
    long: 'They are not stored as a log. The call record keeps the final result and the hold time, and no period is set yet.',
  },
  {
    what: 'Transcripts',
    why: 'So you can read what was said while you waited, and so the summary can be written.',
    long: '7 days, then the lines are deleted. Transcription stops when you join the call.',
  },
  {
    what: 'Menu maps',
    why: 'Each phone menu On Hold works through is saved, so the next call to that company goes straight to the right department.',
    long: 'Kept until deleted. No period is set. A map holds menu wording and key presses, not your details.',
  },
] as const;

export function PrivacyScreen() {
  return (
    <LandingFrame>
      <main className="page doc" id="main">
        <h1 className="page-title">{PRIVACY_TITLE}</h1>
        <p className="lede">
          On Hold keeps as little as it can. It keeps no call audio itself. It shows no ads and sells nothing.
        </p>

        <section className="doc__section" aria-labelledby="privacy-today">
          <h2 className="doc__heading" id="privacy-today">
            What it does today
          </h2>
          <p>
            The live site plays a recorded demo call in your browser. It places no phone call, and the company and agent
            in it are fictional and simulated. What the demo keeps, saved menus and past calls, stays in your browser’s
            own storage on this device. The demo sends none of it anywhere. The Forget saved data button on{' '}
            <a className="text-link" href="/app/saved" onClick={followLink('/app/saved')}>
              Saved menus
            </a>{' '}
            or Past calls clears it.
          </p>
          <p>
            Real calls and sign-in are coming with the call engine. The rest of this page says what those will keep.
            On Hold calls customer-service lines in the US and Canada.
          </p>
        </section>

        <section className="doc__section" aria-labelledby="privacy-kept">
          <h2 className="doc__heading" id="privacy-kept">
            What is kept, why, and for how long
          </h2>
          <dl className="doc__list">
            {KEPT.map((item) => (
              <div className="doc__row" key={item.what}>
                <dt>{item.what}</dt>
                <dd>
                  <span className="doc__why">{item.why}</span>
                  <span className="doc__long">{item.long}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p>
            Where no period is set yet, none has been decided. It will be set, and this page updated, before that data is collected.
          </p>
        </section>

        <section className="doc__section" aria-labelledby="privacy-audio">
          <h2 className="doc__heading" id="privacy-audio">
            Audio and phone numbers
          </h2>
          <p>
            On Hold keeps no call audio. In real calls, speech is turned into text as the call goes, and On Hold stores
            the text, never the sound. That speech to text runs on ElevenLabs, which may keep the audio it is sent under
            its own terms.
          </p>
          <p>Real calls will not write a full phone number to a log, and the call record holds none.</p>
        </section>

        <section className="doc__section" aria-labelledby="privacy-who">
          <h2 className="doc__heading" id="privacy-who">
            Who handles your data
          </h2>
          <ul className="doc__people">
            {PROCESSORS.map((processor) => (
              <li key={processor.name}>
                <strong>{processor.name}</strong> {processor.job}.
              </li>
            ))}
          </ul>
        </section>

        <section className="doc__section" aria-labelledby="privacy-delete">
          <h2 className="doc__heading" id="privacy-delete">
            Have your data deleted
          </h2>
          <p>
            Email{' '}
            <a className="text-link" href={`mailto:${DELETION_EMAIL}`}>
              {DELETION_EMAIL}
            </a>{' '}
            and say what to delete. Data in your own browser you can clear yourself with Forget saved data.
          </p>
        </section>
      </main>
    </LandingFrame>
  );
}
