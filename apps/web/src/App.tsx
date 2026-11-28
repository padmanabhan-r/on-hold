import type { MouseEvent } from 'react';
import { navigate, useRoute } from './router.ts';
import { LiveCallScreen } from './routes/LiveCallScreen.tsx';
import { SavedScreen } from './routes/SavedScreen.tsx';
import { StartScreen } from './routes/StartScreen.tsx';

function goHome(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  navigate('/');
}

export function App() {
  const route = useRoute();
  switch (route.name) {
    case 'start':
      return <StartScreen />;
    case 'call':
      return <LiveCallScreen />;
    case 'saved':
      return <SavedScreen companyId={null} />;
    case 'saved-company':
      return <SavedScreen companyId={route.companyId} />;
    case 'not-found':
      return (
        <main>
          <h1>Page not found</h1>
          <p>
            <a href="/" onClick={goHome}>
              Go to the start
            </a>
          </p>
        </main>
      );
  }
}
