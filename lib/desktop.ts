"use client";

// Ponte com o app de Windows (pasta desktop/, feito em Tauri). O app abre este mesmo site
// numa janela própria e define window.__LOUNGE_DESKTOP__ = "<versão>" antes da página carregar.
// Sem o app (navegador, celular) tudo aqui vira nada.

export const DESKTOP_LATEST = "0.1.2"; // versão do instalador publicado no GitHub
export const DESKTOP_DOWNLOAD = "https://github.com/Gabrielbenin/lounge/releases/latest/download/Lounge-Setup.exe";

export function desktopVersion(): string | null {
  if (typeof window === "undefined") return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const v = (window as any).__LOUNGE_DESKTOP__;
  return typeof v === "string" ? v : null;
}
export const isDesktop = () => desktopVersion() !== null;

// Versão a.b.c menor que a publicada: o app mostra aviso para baixar a nova.
export function desktopOutdated() {
  const mine = desktopVersion();
  if (!mine) return false;
  const a = mine.split(".").map(Number);
  const b = DESKTOP_LATEST.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
function invoke(cmd: string, args?: Record<string, unknown>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tauri = (window as any).__TAURI_INTERNALS__ as { invoke?: Invoke } | undefined;
  return tauri?.invoke ? tauri.invoke(cmd, args) : Promise.resolve(undefined);
}

export type Keys = { mute: string; deafen: string; ptt: string };

// Atalhos globais (valem dentro do jogo). Formato: "Control+Shift+KeyM", "Mouse4", "CapsLock".
export const sendKeys = (keys: Keys) => invoke("set_keys", { keys }).catch(() => {});
// Mostra no ícone da bandeja se estou mudo / sem ouvir / em chamada.
export const sendState = (state: { inCall: boolean; muted: boolean; deaf: boolean; sharing: boolean }) =>
  invoke("set_state", { state }).catch(() => {});
// Aperta espaço no PC (pausar/continuar o filme). Vale para a janela que estiver na frente.
export const pressSpace = () => invoke("press_space").catch(() => {});
export const getAutostart = () => invoke("get_autostart").then(Boolean, () => false);
export const setAutostart = (on: boolean) => invoke("set_autostart", { on }).catch(() => {});

// Sobreposição do app: janela pequena sempre por cima com quem está na sala.
export type OverlayPerson = { name: string; speaking: boolean; muted: boolean; deaf: boolean; sharing: boolean };
export const setOverlay = (open: boolean) => invoke("overlay", { open }).catch(() => {});
export const sendOverlay = (people: OverlayPerson[]) => invoke("overlay_state", { people }).catch(() => {});
export function onOverlayClosed(listener: () => void) {
  window.addEventListener("lounge:overlay", listener);
  return () => window.removeEventListener("lounge:overlay", listener);
}

// Tecla apertada em qualquer lugar do Windows: o app avisa a página com este evento.
export type HotkeyAction = "mute" | "deafen" | "ptt-down" | "ptt-up";
export function onHotkey(listener: (action: HotkeyAction) => void) {
  const handler = (e: Event) => listener((e as CustomEvent<HotkeyAction>).detail);
  window.addEventListener("lounge:hotkey", handler);
  return () => window.removeEventListener("lounge:hotkey", handler);
}

// Converte o que a pessoa apertou na tela de gravação para o formato que o app entende.
const MODIFIERS: Record<string, string> = {
  ControlLeft: "Control",
  ControlRight: "Control",
  ShiftLeft: "Shift",
  ShiftRight: "Shift",
  AltLeft: "Alt",
  AltRight: "Alt",
  MetaLeft: "Meta",
  MetaRight: "Meta",
};
export function comboFrom(e: KeyboardEvent | MouseEvent): string | null {
  const mods = [e.ctrlKey && "Control", e.shiftKey && "Shift", e.altKey && "Alt", e.metaKey && "Meta"].filter(Boolean);
  let key: string;
  if ("code" in e) {
    if (MODIFIERS[e.code]) return null; // espera a tecla principal
    if (!e.code || e.code === "Unidentified") return null; // tecla sem código físico: não dá para gravar
    // O Windows entrega estas combinações como outra tecla: o atalho nunca dispararia.
    if (e.ctrlKey && e.code === "Pause") return null;
    if (e.altKey && e.code === "PrintScreen") return null;
    if (e.shiftKey && /^Numpad(\d|Decimal)$/.test(e.code)) return null;
    key = e.code;
  } else {
    // 0 esquerdo e 2 direito não viram atalho: atrapalhariam qualquer clique.
    const names: Record<number, string> = { 1: "Mouse3", 3: "Mouse4", 4: "Mouse5" };
    if (!names[e.button]) return null;
    key = names[e.button];
  }
  return [...mods, key].join("+");
}

// Nome amigável: "Control+Shift+KeyM" -> "Ctrl + Shift + M".
export function comboLabel(combo: string) {
  if (!combo) return "Nenhum";
  return combo
    .split("+")
    .map((k) =>
      k === "Control"
        ? "Ctrl"
        : k === "Meta"
          ? "Win"
          : k.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Numpad/, "Num ").replace(/^Mouse(\d)/, "Mouse $1"),
    )
    .join(" + ");
}
