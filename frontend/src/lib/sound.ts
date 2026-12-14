// Feedback sounds made with WebAudio (no audio files to ship) and spoken prompts.

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, duration: number, volume = 0.2) {
  ctx ??= new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  const t = ctx.currentTime + start;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration);
}

/** Short happy "ding-ding" for a ticked step. */
export function playStar() {
  tone(880, 0, 0.25);
  tone(1320, 0.1, 0.35);
}

/** Little fanfare for a finished routine. */
export function playFanfare() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.15, 0.4, 0.25));
  tone(1047, 0.6, 0.8, 0.2);
}

let currentAudio: HTMLAudioElement | null = null;

/** Play a parent-recorded clip if there is one, otherwise read the text aloud. */
export function speak(text: string, lang: string, audioUrl?: string | null) {
  currentAudio?.pause();
  window.speechSynthesis?.cancel();
  if (audioUrl) {
    currentAudio = new Audio(audioUrl);
    currentAudio.play().catch(() => undefined);
    return;
  }
  if (!("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang === "nl" ? "nl-NL" : "en-US";
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}
