let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playCue(
  kind: 'board' | 'full' | 'timer_start' | 'timer_warn' | 'timer_done' | 'depart',
  enabled: boolean
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const tone = (
    freq: number,
    start: number,
    dur: number,
    gainVal: number,
    type: OscillatorType = 'sine'
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + start);
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.02);
  };

  switch (kind) {
    case 'board':
      tone(660, 0, 0.09, 0.05, 'triangle');
      break;
    case 'full':
      tone(587.33, 0, 0.12, 0.07, 'triangle');
      tone(880, 0.1, 0.18, 0.07, 'triangle');
      break;
    case 'timer_start':
      tone(523.25, 0, 0.08, 0.045, 'sine');
      break;
    case 'timer_warn':
      tone(440, 0, 0.08, 0.045, 'square');
      break;
    case 'timer_done':
      tone(392, 0, 0.15, 0.06, 'triangle');
      tone(329.63, 0.14, 0.24, 0.06, 'triangle');
      break;
    case 'depart':
      tone(440, 0, 0.1, 0.05, 'sine');
      tone(659.25, 0.09, 0.18, 0.05, 'sine');
      break;
  }
}

/**
 * Low-literacy friendly Web Speech API read-aloud helper.
 * Speaks short calm prompts like "Your code is 4 8 2 9" or "Bus arriving in 2 minutes".
 */
export function speakMessage(text: string, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.94;
    utterance.pitch = 1;
    utterance.volume = 0.95;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully skip if speech synthesis is unavailable
  }
}
