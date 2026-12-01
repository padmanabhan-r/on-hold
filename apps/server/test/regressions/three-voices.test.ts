// The owner's live call on 1 Dec 2026: the menu, the assistant and Morgan all
// spoke in one voice, so the person he joined sounded like the bot before.
// Each clip is now made in the voice of whoever says it, and a stored clip is
// keyed by its voice and settings, so a clip is never reused in the wrong one.
import { DEMO_AGENT_GOODBYE, DEMO_AGENT_GREETING, DEMO_GOODBYE, DEMO_MAIN_MENU, DEMO_NOTICE } from '@on-hold/protocol';
import { describe, expect, it } from 'vitest';
import { ClipStore, clipFileName, FIXED_CLIPS, fixedClipVoice, type SpeechMaker } from '../../src/demo-helpline/clips.ts';
import { DEFAULT_VOICE_IDS, VOICE_SETTINGS, voiceSet, type VoiceChoice } from '../../src/demo-helpline/voices.ts';
import { storedClipDir } from '../support/helpline.ts';

class RecordingMaker implements SpeechMaker {
  made: { text: string; voice: VoiceChoice }[] = [];
  async speak(text: string, voice: VoiceChoice): Promise<Uint8Array> {
    this.made.push({ text, voice });
    return Uint8Array.from([1]);
  }
}

describe('three voices', () => {
  it('uses three different voices, the menu flatter than Morgan', () => {
    expect(new Set(Object.values(DEFAULT_VOICE_IDS)).size).toBe(3);
    expect(VOICE_SETTINGS.menu.stability).toBeGreaterThan(VOICE_SETTINGS.agent.stability);
  });

  it('gives every fixed clip the voice of whoever says it', () => {
    expect(fixedClipVoice('menu-main')).toBe('menu');
    expect(fixedClipVoice('queue-intro')).toBe('menu');
    expect(fixedClipVoice('goodbye')).toBe('menu');
    expect(fixedClipVoice('closed-main-1')).toBe('menu');
    expect(fixedClipVoice('agent-greeting')).toBe('agent');
    expect(fixedClipVoice('agent-goodbye')).toBe('agent');
    expect(fixedClipVoice('engine-notice')).toBe('assistant');
    expect(fixedClipVoice('engine-apology')).toBe('assistant');
    expect(fixedClipVoice('join-prompt')).toBe('assistant');
    for (const name of Object.keys(FIXED_CLIPS)) expect(['menu', 'assistant', 'agent']).toContain(fixedClipVoice(name));
  });

  it('makes each line in its own voice and stores it under a name that carries the voice', async () => {
    const voices = voiceSet();
    const maker = new RecordingMaker();
    const store = new ClipStore({ dirs: [storedClipDir([])], voices, maker });
    const menu = await store.ensure(DEMO_MAIN_MENU.prompt, 'menu');
    const morgan = await store.ensure(DEMO_AGENT_GREETING, 'agent');
    const notice = await store.ensure(DEMO_NOTICE, 'assistant');
    expect(maker.made.map((m) => m.voice.id)).toEqual([DEFAULT_VOICE_IDS.menu, DEFAULT_VOICE_IDS.agent, DEFAULT_VOICE_IDS.assistant]);
    expect(maker.made[1]?.voice.settings).toEqual(VOICE_SETTINGS.agent);
    expect(menu).toBe(clipFileName(DEMO_MAIN_MENU.prompt, voices.menu));
    expect(morgan).toBe(clipFileName(DEMO_AGENT_GREETING, voices.agent));
    expect(notice).toBe(clipFileName(DEMO_NOTICE, voices.assistant));
  });

  it('never reuses a clip made in another voice or with other settings', () => {
    const voices = voiceSet();
    expect(clipFileName(DEMO_GOODBYE, voices.menu)).not.toBe(clipFileName(DEMO_GOODBYE, voices.agent));
    const sameVoiceOtherSettings: VoiceChoice = { id: voices.menu.id, settings: { ...voices.menu.settings, stability: 0.5 } };
    expect(clipFileName(DEMO_GOODBYE, voices.menu)).not.toBe(clipFileName(DEMO_GOODBYE, sameVoiceOtherSettings));
    expect(clipFileName(DEMO_AGENT_GOODBYE, voices.agent)).toMatch(/^[0-9a-f]{24}\.mp3$/);
  });

  it('takes a voice from config when one is set', () => {
    expect(voiceSet({ agent: 'OtherVoiceAbcdefghij' }).agent.id).toBe('OtherVoiceAbcdefghij');
    expect(voiceSet({ agent: 'OtherVoiceAbcdefghij' }).menu.id).toBe(DEFAULT_VOICE_IDS.menu);
  });
});
