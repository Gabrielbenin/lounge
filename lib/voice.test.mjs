// Testa o portão do microfone (o código que roda na linha de áudio, dentro de lib/voice.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const code = fs.readFileSync(new URL("./voice.ts", import.meta.url), "utf8").match(/const WORKLET = `([\s\S]*?)`;/)[1];
let Gate;
globalThis.AudioWorkletProcessor = class {
  port = { postMessage() {} };
};
globalThis.registerProcessor = (_name, cls) => (Gate = cls);
new Function(code)();

// Toca `seconds` de seno com amplitude `amp` (0 = silêncio); devolve o pico da saída no fim.
function run(gate, amp, seconds) {
  const blocks = Math.round((seconds * 48000) / 128);
  let peak = 0;
  for (let b = 0; b < blocks; b++) {
    const input = Float32Array.from({ length: 128 }, (_, i) => amp * Math.sin(((b * 128 + i) * 2 * Math.PI * 300) / 48000));
    const output = new Float32Array(128);
    gate.process([[input]], [[output]]);
    if (b >= blocks - 40) peak = Math.max(peak, ...output.map(Math.abs));
  }
  return peak;
}

test("automático: fala passa, ruído baixo constante fica fechado", () => {
  const gate = new Gate();
  assert.ok(run(gate, 0.003, 3) < 1e-6); // -53 dBFS de fundo (som de jogo vazando)
  assert.ok(run(gate, 0.1, 0.5) > 0.09); // fala
  assert.ok(run(gate, 0.003, 1) < 0.0005); // volta a fechar
});

test("manual: limite em dB vale", () => {
  const gate = new Gate();
  Object.assign(gate, { auto: false, threshold: -20 });
  assert.ok(run(gate, 0.05, 0.5) < 0.001); // -29 dBFS < -20: fechado
  assert.ok(run(gate, 0.3, 0.5) > 0.29); // -13 dBFS: aberto
});
