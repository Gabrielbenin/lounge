"use client";

import type { AudioProcessorOptions, Room, Track, TrackProcessor } from "livekit-client";

// Tratamento do microfone antes de enviar, como o Discord:
//   Krisp (corta ruído) -> portão (só abre quando você fala) -> limitador (segura grito).
// Não nivela a voz: fala normal sai igual; o limitador só age nos picos.
// Só no computador: no celular o navegador não deixa processar o som sem quebrar o segundo plano.

// Portão: roda na linha de áudio (não é freado com a aba em segundo plano, enquanto se joga).
const WORKLET = `
class Gate extends AudioWorkletProcessor {
  constructor() {
    super();
    this.auto = true;
    this.threshold = -50;
    this.env = -100;
    this.floor = -70;
    this.gain = 0;
    this.hold = 0;
    this.n = 0;
    this.port.onmessage = (e) => Object.assign(this, e.data);
  }
  process(inputs, outputs) {
    const input = inputs[0][0];
    const output = outputs[0][0];
    if (!output) return true;
    if (!input) {
      output.fill(0);
      return true;
    }
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    const db = 10 * Math.log10(sum / input.length + 1e-10);
    // Nível: sobe na hora, desce suave.
    this.env = db > this.env ? db : this.env + (db - this.env) * 0.04;
    // Ruído de fundo: desce rápido, sobe devagar (~1 dB/s), para seguir o ambiente.
    this.floor = db < this.floor ? this.floor + (db - this.floor) * 0.05 : this.floor + 0.003;
    const threshold = this.auto ? Math.min(-35, Math.max(-60, this.floor + 15)) : this.threshold;
    if (this.env > threshold) this.hold = 75; // ~200 ms aberto depois da última sílaba
    else if (this.hold > 0) this.hold--;
    const target = this.hold > 0 ? 1 : 0;
    const rate = target > this.gain ? 0.005 : 0.0004; // abre em ~5 ms, fecha em ~60 ms
    for (let i = 0; i < input.length; i++) {
      this.gain += (target - this.gain) * rate;
      output[i] = input[i] * this.gain;
    }
    if (++this.n % 16 === 0) this.port.postMessage({ level: this.env, threshold, open: target === 1 });
    return true;
  }
}
registerProcessor("sala-gate", Gate);
`;

export type MicLevel = { level: number; threshold: number; open: boolean };
const listeners = new Set<(level: MicLevel) => void>();
export function onMicLevel(listener: (level: MicLevel) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let gate = { auto: true, threshold: -50 };
let active: VoiceProcessor | undefined;
export function setGate(auto: boolean, threshold: number) {
  gate = { auto, threshold };
  active?.gate?.port.postMessage(gate);
}

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
function loadWorklet(context: AudioContext) {
  let ready = loaded.get(context);
  if (!ready) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    ready = context.audioWorklet.addModule(url);
    loaded.set(context, ready);
  }
  return ready;
}

// Limitador: começa a segurar em -14 dBFS. O compressor do Chrome soma um ganho próprio
// (medido: 0,52 dB por dB de limite, menos 1,1, com joelho 6 e razão 8); o ganho depois desconta.
const LIMIT = -14;
const MAKEUP = 10 ** (-(0.52 * -LIMIT - 1.1) / 20);

export class VoiceProcessor implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> {
  name = "sala-voz";
  processedTrack?: MediaStreamTrack;
  gate?: AudioWorkletNode;
  private krisp?: { processedTrack?: MediaStreamTrack; destroy(): Promise<void>; onPublish(room: Room): Promise<void> };
  private nodes: AudioNode[] = [];
  private room?: Room;

  constructor(private useKrisp: boolean) {}

  init = async (opts: AudioProcessorOptions) => {
    let input = opts.track;
    if (this.useKrisp) {
      try {
        const { KrispNoiseFilter, isKrispNoiseFilterSupported } = await import("@livekit/krisp-noise-filter");
        if (isKrispNoiseFilterSupported()) {
          const krisp = KrispNoiseFilter();
          await krisp.init(opts);
          await krisp.setEnabled(true);
          this.krisp = krisp;
          if (this.room) await krisp.onPublish(this.room);
          input = krisp.processedTrack ?? input;
        } else console.warn("Krisp não funciona neste navegador");
      } catch (e) {
        // Krisp não carregou: segue com o filtro do navegador
        console.warn("Krisp não carregou", e);
        this.krisp = undefined;
      }
    }
    const context = opts.audioContext;
    try {
      if (!context) throw new Error("sem AudioContext");
      await loadWorklet(context);
      const source = context.createMediaStreamSource(new MediaStream([input]));
      const node = new AudioWorkletNode(context, "sala-gate", {
        channelCount: 1,
        channelCountMode: "explicit",
        outputChannelCount: [1],
      });
      node.port.postMessage(gate);
      node.port.onmessage = (e) => listeners.forEach((listener) => listener(e.data));
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = LIMIT;
      limiter.knee.value = 6;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;
      const makeup = context.createGain();
      makeup.gain.value = MAKEUP;
      const out = context.createMediaStreamDestination();
      source.connect(node).connect(limiter).connect(makeup).connect(out);
      this.nodes = [source, node, limiter, makeup];
      this.gate = node;
      this.processedTrack = out.stream.getAudioTracks()[0];
      active = this;
    } catch {
      // Portão ou limitador falhou: envia como vinha (com Krisp, se carregou)
      this.processedTrack = input;
    }
  };

  restart = async (opts: AudioProcessorOptions) => {
    await this.destroy();
    await this.init(opts);
  };

  onPublish = async (room: Room) => {
    this.room = room;
    await this.krisp?.onPublish(room);
  };

  destroy = async () => {
    this.nodes.forEach((node) => node.disconnect());
    this.nodes = [];
    if (this.gate) this.gate.port.onmessage = null;
    this.gate = undefined;
    await this.krisp?.destroy();
    this.krisp = undefined;
    if (active === this) active = undefined;
  };
}
