// The latest transcript line and who said it (Req 5.4), or "Transcription
// stopped" once the user joined (Req 5.5). The sample's agent is labelled
// simulated (Req 3.7); on a real call the agent is a real person, so just "Agent".
import type { Speaker } from '@on-hold/protocol';
import type { TranscriptLine as Line } from '../calls/call-state.ts';

export const SPEAKER_LABEL: Readonly<Record<Speaker, string>> = Object.freeze({
  menu: 'Menu',
  assistant: 'Assistant',
  agent: 'Simulated agent',
});

export interface TranscriptLineProps {
  readonly line: Line | null;
  readonly stopped: boolean;
  readonly simulated?: boolean; // the sample call, whose agent is a recording
}

export function TranscriptLine({ line, stopped, simulated = true }: TranscriptLineProps) {
  let content;
  if (stopped) content = <span className="transcript__quiet">Transcription stopped</span>;
  else if (line === null) content = <span className="transcript__quiet">Nothing said yet</span>;
  else
    content = (
      <>
        <span className="transcript__speaker">{line.speaker === 'agent' && !simulated ? 'Agent' : SPEAKER_LABEL[line.speaker]}:</span>{' '}
        <q className="transcript__text">{line.text}</q>
      </>
    );
  return (
    <p className="transcript" data-testid="transcript">
      {content}
    </p>
  );
}
