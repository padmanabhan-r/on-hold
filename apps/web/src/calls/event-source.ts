// The one interface the screens use for a call (Req 2.1). ReplaySource plays a
// recorded demo call in the browser; LiveSource (call-engine Req 4.9) runs a
// real one over the App_Socket. The screens don't change between them.
import type {
  AnyStartCap,
  CallEvent,
  DialRule,
  ListedCompany,
  ListenAudio,
  StartByNumberRequest,
  StartRequest,
  StartResult,
} from '@on-hold/protocol';

export type ConnectionState = 'connected' | 'lost';
// Whether this page is registered to take a live call's Browser_Leg.
export type RingState = 'preparing' | 'ready' | 'failed';

// Why the live server refused a start, beyond the caps every build knows:
// a cap only real calls have, a number the dial rules refuse, a real
// helpline that needs sign-in, or an account that may place demo calls only.
export type StartProblem =
  | { readonly kind: 'cap'; readonly cap: AnyStartCap; readonly resetsAt: number | null }
  | { readonly kind: 'dial_rule'; readonly rule: DialRule }
  | { readonly kind: 'sign_in_required' }
  | { readonly kind: 'demo_only' }
  | { readonly kind: 'not_listed' };

export type SourceStartResult = StartResult | { readonly ok: false; readonly problem: StartProblem };

export interface EventSource {
  // The request holds a Company_Id and a reason, never a number to dial.
  start(request: StartRequest): Promise<SourceStartResult>;
  // Live calls only: a number the user typed. The server looks it up on its
  // list and dials the list's number, never the typed one.
  startByNumber?(request: StartByNumberRequest): Promise<SourceStartResult>;
  // Live calls only: the companies the server may call, names and ids only.
  companies?(): Promise<readonly ListedCompany[]>;
  // Each returns a function that unsubscribes the listener.
  onEvent(listener: (event: CallEvent) => void): () => void;
  onConnection(listener: (state: ConnectionState) => void): () => void;
  // Live calls only: whether the page can ring. The replay has no such state.
  onRingState?(listener: (state: RingState) => void): () => void;
  // Live calls only: Listen in. The page asks for the call's audio, receive-only.
  listen?(on: boolean): void;
  onListenAudio?(listener: (audio: ListenAudio) => void): () => void;
  // True when Join brings the call to this page (LiveSource, tech.md step 7);
  // false for the recorded demo, whose join is simulated.
  readonly joinsInBrowser: boolean;
  join(): void;
  end(): void;
  // Live calls only: Take over puts the user on the line before a person
  // answers (false if it couldn't be asked for), Hand back gives it back,
  // and sendDigits plays the user's own key presses down their leg.
  takeOver?(): boolean;
  handBack?(): void;
  sendDigits?(digits: string): void;
}
