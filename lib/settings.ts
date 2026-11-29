"use client";

import { useSyncExternalStore } from "react";

export type Share = {
  mode: "auto" | "manual";
  height: number; // 0 = resolução original da tela
  fps: number;
  hint: "motion" | "detail";
  audio: boolean;
};

export type Settings = {
  accent: string;
  motion: boolean;
  receive: "auto" | "medium" | "low";
  simulcast: boolean;
  codec: "h264" | "vp9";
  noise: "krisp" | "browser" | "off";
  echo: boolean;
  gain: boolean;
  keys: { mute: string; deafen: string; ptt: string }; // atalhos globais do app de Windows
  gateAuto: boolean; // sensibilidade do microfone automática
  gate: number; // dB em que o microfone abre, quando não é automática (-100 a 0)
  sounds: boolean;
  camera: 480 | 720 | 1080;
  v: number; // versão das preferências salvas
  leaveHidden: boolean; // celular: sair da sala ao fechar ou minimizar o navegador
  music: number; // % do volume da música, só neste aparelho
  hideBars: boolean; // esconde a faixa de transmissões e a barra de botões
  master: number; // % do volume geral da chamada (100 = normal, até 300)
  volumes: Record<string, number>; // % da voz de cada amigo (100 = normal, até 300)
  screenVolumes: Record<string, number>; // % do som da tela de cada amigo
  share: Share;
};

export const DEFAULTS: Settings = {
  accent: "#6ea8ff",
  motion: true,
  receive: "auto",
  simulcast: true,
  codec: "h264",
  noise: "krisp",
  echo: true,
  gain: true,
  keys: { mute: "Control+Shift+KeyM", deafen: "Control+Shift+KeyD", ptt: "" },
  gateAuto: true,
  gate: -50,
  sounds: true,
  camera: 720,
  v: 3,
  leaveHidden: false,
  music: 50,
  hideBars: false,
  master: 100,
  volumes: {},
  screenVolumes: {},
  share: { mode: "auto", height: 1080, fps: 30, hint: "motion", audio: true },
};

const KEY = "sala.settings";
const listeners = new Set<() => void>();
let current = DEFAULTS;

if (typeof window !== "undefined") {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    current = {
      ...DEFAULTS,
      ...saved,
      share: { ...DEFAULTS.share, ...saved.share },
      keys: { ...DEFAULTS.keys, ...saved.keys },
    };
    // v2: câmera volta para 720p em todo mundo (1080p pesava e atrasava)
    if ((saved.v ?? 1) < 2) current = { ...current, camera: 720 };
    // v3: minimizar o navegador no celular não sai mais da sala por padrão
    if ((saved.v ?? 1) < 3) current = { ...current, leaveHidden: false };
    current.v = 3;
    // versão antiga guardava "noise" como ligado/desligado
    if (typeof current.noise !== "string") current.noise = current.noise ? "krisp" : "off";
  } catch {
    // armazenamento bloqueado ou corrompido: segue com o padrão
  }
}

export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {}
  listeners.forEach((notify) => notify());
}

export function useSettings() {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
    () => DEFAULTS,
  );
}

// Estado ao vivo que não é preferência: a sala avisa aqui se a pessoa está transmitindo.
export const live = { sharing: false, camera: false, muted: false, deaf: false, inCall: false };

// Antes de recarregar por causa de versão nova: guarda como a pessoa estava na sala,
// para voltar igual (câmera ligada, microfone mudo, sem ouvir). Tela não dá para retomar.
export function saveResume() {
  try {
    sessionStorage.setItem("sala.rejoin", "1");
    sessionStorage.setItem(
      "sala.resume",
      JSON.stringify({ camera: live.camera, muted: live.muted, deaf: live.deaf }),
    );
  } catch {}
}

// App de Windows atualizando: guarda "volta para a sala" e como a pessoa estava.
if (typeof window !== "undefined") {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).__loungeBeforeUpdate = () => {
    if (!live.inCall) return;
    saveResume();
    try {
      localStorage.setItem(
        "sala.appUpdate",
        JSON.stringify({ at: Date.now(), resume: sessionStorage.getItem("sala.resume") }),
      );
    } catch {}
  };
  try {
    const saved = JSON.parse(localStorage.getItem("sala.appUpdate") ?? "null");
    localStorage.removeItem("sala.appUpdate");
    // Só vale logo depois da atualização (3 min), para não entrar sozinho num outro dia.
    if (saved && Date.now() - saved.at < 180_000) {
      sessionStorage.setItem("sala.rejoin", "1");
      if (saved.resume) sessionStorage.setItem("sala.resume", saved.resume);
    }
  } catch {}
}

export function takeResume(): { camera?: boolean; muted?: boolean; deaf?: boolean } {
  try {
    const saved = JSON.parse(sessionStorage.getItem("sala.resume") ?? "{}");
    return saved; // quem apaga é a sala, depois de restaurar (o React pode ler duas vezes)
  } catch {
    return {};
  }
}

// Código fixo deste navegador: cada aparelho entra na sala com identidade própria.
export function deviceId() {
  try {
    let id = localStorage.getItem("sala.device");
    if (!id) {
      id = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
      localStorage.setItem("sala.device", id);
    }
    return id;
  } catch {
    return "web";
  }
}

export const isMobile = () => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

// Escolhe a transmissão pelo que o navegador informa do aparelho.
// shortcut: usa a velocidade de download como pista da de upload (o navegador não mede upload);
// se a escolha errar muito, medir de verdade com um teste curto antes de transmitir.
export function autoShare() {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { downlink?: number };
  };
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 8;
  const mbps = nav.connection?.downlink ?? 10;
  if (cores >= 8 && memory >= 8 && mbps >= 5) return { height: 1080, fps: 60 };
  if (cores >= 6 && memory >= 4 && mbps >= 3) return { height: 1080, fps: 30 };
  if (cores >= 4 && mbps >= 1.5) return { height: 720, fps: 30 };
  return { height: 480, fps: 15 };
}

// Taxas da câmera: acima disso ela atrasa em internet comum.
export const CAMERA = {
  480: { width: 854, height: 480, maxBitrate: 800_000 },
  720: { width: 1280, height: 720, maxBitrate: 1_700_000 },
  1080: { width: 1920, height: 1080, maxBitrate: 3_000_000 },
};

export function shareBitrate(height: number, fps: number) {
  const base =
    height === 0 ? 12e6 : height >= 1440 ? 10e6 : height >= 1080 ? 6e6 : height >= 720 ? 3e6 : 1.2e6;
  return Math.round(base * (fps >= 60 ? 1.5 : fps >= 30 ? 1 : 0.6));
}
