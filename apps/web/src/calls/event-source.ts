// The one interface the screens use for a call (Req 2.1). This spec has one
// implementation, ReplaySource; the call-engine spec adds a WebSocket source
// behind the same interface, so the screens don't change.
import type { CallEvent, StartRequest, StartResult } from '@on-hold/protocol';

export type ConnectionState = 'connected' | 'lost';

export interface EventSource {
  // The request holds a Company_Id and a reason, never a number to dial.
  start(request: StartRequest): Promise<StartResult>;
  // Each returns a function that unsubscribes the listener.
  onEvent(listener: (event: CallEvent) => void): () => void;
  onConnection(listener: (state: ConnectionState) => void): () => void;
  // Takes no argument: how the user joins is still open (tech.md, open decision 2).
  join(): void;
  end(): void;
}
