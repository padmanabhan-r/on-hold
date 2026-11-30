// The one interface the screens use for a call (Req 2.1). ReplaySource plays a
// recorded demo call in the browser; LiveSource (call-engine Req 4.9) runs a
// real one over the App_Socket. The screens don't change between them.
import type { CallEvent, StartRequest, StartResult } from '@on-hold/protocol';

export type ConnectionState = 'connected' | 'lost';
// Whether this page is registered to take a live call's Browser_Leg.
export type RingState = 'preparing' | 'ready' | 'failed';

export interface EventSource {
  // The request holds a Company_Id and a reason, never a number to dial.
  start(request: StartRequest): Promise<StartResult>;
  // Each returns a function that unsubscribes the listener.
  onEvent(listener: (event: CallEvent) => void): () => void;
  onConnection(listener: (state: ConnectionState) => void): () => void;
  // Live calls only: whether the page can ring. The replay has no such state.
  onRingState?(listener: (state: RingState) => void): () => void;
  // True when Join brings the call to this page (LiveSource, tech.md step 7);
  // false for the recorded demo, whose join is simulated.
  readonly joinsInBrowser: boolean;
  join(): void;
  end(): void;
}
