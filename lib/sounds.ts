"use client";

// Sons curtos gerados na hora (sem arquivos de áudio para baixar).
const NOTES = {
  mute: [440, 330],
  unmute: [330, 440],
  deafen: [330, 247],
  undeafen: [247, 330],
  join: [392, 523, 659],
  leave: [659, 523, 392],
  shareOn: [523, 784],
  shareOff: [784, 523],
  viewerIn: [880],
  viewerOut: [587],
};

let ctx: AudioContext | undefined;
let enabled = true;

export function setSoundsEnabled(on: boolean) {
  enabled = on;
}

export function play(name: keyof typeof NOTES) {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    const start = ctx.currentTime;
    NOTES[name].forEach((freq, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      const t = start + i * 0.08;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.07, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  } catch {
    // sem áudio disponível: segue sem som
  }
}
