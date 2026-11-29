//! Atalhos globais: funcionam com qualquer janela em primeiro plano, inclusive jogos.
//!
//! Usa os ganchos de baixo nível do Windows (WH_KEYBOARD_LL / WH_MOUSE_LL), o mesmo jeito do
//! Discord. A tecla nunca é "roubada": o evento sempre segue para o jogo ou programa em foco.
//! A tecla é comparada pela posição física (scan code), então funciona igual em teclado ABNT
//! e americano, e bate com o `KeyboardEvent.code` que a página grava.

use std::collections::HashSet;
use std::sync::mpsc::Sender;
use std::sync::{Mutex, OnceLock, RwLock};

/// Atalhos no formato da página: "Control+Shift+KeyM", "Mouse4", "CapsLock". Vazio = desligado.
#[derive(Clone, Default, serde::Deserialize, Debug, PartialEq)]
pub struct Keys {
    pub mute: String,
    pub deafen: String,
    pub ptt: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Mute,
    Deafen,
    PttDown,
    PttUp,
}

impl Action {
    pub fn name(self) -> &'static str {
        match self {
            Action::Mute => "mute",
            Action::Deafen => "deafen",
            Action::PttDown => "ptt-down",
            Action::PttUp => "ptt-up",
        }
    }
}

/// Tecla física: scan code + se é "estendida" (setas, Ctrl direito...), ou botão do mouse.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Input {
    Key { scan: u32, extended: bool },
    Mouse(u8), // 3 = meio, 4 e 5 = botões laterais
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Mods {
    pub ctrl: bool,
    pub shift: bool,
    pub alt: bool,
    pub meta: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Combo {
    pub mods: Mods,
    pub input: Input,
}

/// "Control+Shift+KeyM" -> Combo. None se vazio ou tecla desconhecida.
pub fn parse(text: &str) -> Option<Combo> {
    let mut mods = Mods::default();
    let mut input = None;
    for part in text.split('+').map(str::trim).filter(|p| !p.is_empty()) {
        match part {
            "Control" => mods.ctrl = true,
            "Shift" => mods.shift = true,
            "Alt" => mods.alt = true,
            "Meta" => mods.meta = true,
            "Mouse3" => input = Some(Input::Mouse(3)),
            "Mouse4" => input = Some(Input::Mouse(4)),
            "Mouse5" => input = Some(Input::Mouse(5)),
            code => {
                let (scan, extended) = scan_of(code)?;
                input = Some(Input::Key { scan, extended });
            }
        }
    }
    Some(Combo { mods, input: input? })
}

/// `KeyboardEvent.code` -> scan code do Windows (conjunto 1) e se é estendida.
fn scan_of(code: &str) -> Option<(u32, bool)> {
    const LETTERS_ROW1: &str = "QWERTYUIOP";
    const LETTERS_ROW2: &str = "ASDFGHJKL";
    const LETTERS_ROW3: &str = "ZXCVBNM";
    if let Some(letter) = code.strip_prefix("Key") {
        let c = letter.chars().next()?;
        for (row, start) in [(LETTERS_ROW1, 0x10), (LETTERS_ROW2, 0x1E), (LETTERS_ROW3, 0x2C)] {
            if let Some(i) = row.find(c) {
                return Some((start + i as u32, false));
            }
        }
        return None;
    }
    if let Some(d) = code.strip_prefix("Digit") {
        let n: u32 = d.parse().ok()?;
        return Some((if n == 0 { 0x0B } else { 0x01 + n }, false));
    }
    if let Some(f) = code.strip_prefix('F').and_then(|n| n.parse::<u32>().ok()) {
        return match f {
            1..=10 => Some((0x3A + f, false)),
            11 => Some((0x57, false)),
            12 => Some((0x58, false)),
            13..=23 => Some((0x64 + (f - 13), false)),
            24 => Some((0x76, false)),
            _ => None,
        };
    }
    let plain = |s| Some((s, false));
    let ext = |s| Some((s, true));
    match code {
        "Escape" => plain(0x01),
        "Minus" => plain(0x0C),
        "Equal" => plain(0x0D),
        "Backspace" => plain(0x0E),
        "Tab" => plain(0x0F),
        "BracketLeft" => plain(0x1A),
        "BracketRight" => plain(0x1B),
        "Enter" => plain(0x1C),
        "Semicolon" => plain(0x27),
        "Quote" => plain(0x28),
        "Backquote" => plain(0x29),
        "Backslash" => plain(0x2B),
        "Comma" => plain(0x33),
        "Period" => plain(0x34),
        "Slash" => plain(0x35),
        "NumpadMultiply" => plain(0x37),
        "Space" => plain(0x39),
        "CapsLock" => plain(0x3A),
        "ScrollLock" => plain(0x46),
        "Numpad7" => plain(0x47),
        "Numpad8" => plain(0x48),
        "Numpad9" => plain(0x49),
        "NumpadSubtract" => plain(0x4A),
        "Numpad4" => plain(0x4B),
        "Numpad5" => plain(0x4C),
        "Numpad6" => plain(0x4D),
        "NumpadAdd" => plain(0x4E),
        "Numpad1" => plain(0x4F),
        "Numpad2" => plain(0x50),
        "Numpad3" => plain(0x51),
        "Numpad0" => plain(0x52),
        "NumpadDecimal" => plain(0x53),
        "IntlBackslash" => plain(0x56),
        "IntlRo" => plain(0x73),
        "NumpadComma" => plain(0x7E),
        "Pause" => plain(0x45),
        "NumLock" => ext(0x45),
        "NumpadEnter" => ext(0x1C),
        "NumpadDivide" => ext(0x35),
        "PrintScreen" => ext(0x37),
        "Home" => ext(0x47),
        "ArrowUp" => ext(0x48),
        "PageUp" => ext(0x49),
        "ArrowLeft" => ext(0x4B),
        "ArrowRight" => ext(0x4D),
        "End" => ext(0x4F),
        "ArrowDown" => ext(0x50),
        "PageDown" => ext(0x51),
        "Insert" => ext(0x52),
        "Delete" => ext(0x53),
        "ContextMenu" => ext(0x5D),
        _ => None,
    }
}

/// Decide o que fazer com cada evento. Separado do Windows para poder ser testado.
#[derive(Default)]
pub struct Matcher {
    mute: Option<Combo>,
    deafen: Option<Combo>,
    ptt: Option<Combo>,
    held: HashSet<Input>, // para ignorar a repetição automática de tecla segurada
    ptt_active: bool,
}

impl Matcher {
    /// Troca os atalhos. Se a tecla de falar mudar enquanto está segurada, fecha o microfone.
    pub fn set(&mut self, keys: &Keys) -> Vec<Action> {
        self.mute = parse(&keys.mute);
        self.deafen = parse(&keys.deafen);
        let ptt = parse(&keys.ptt);
        let mut out = Vec::new();
        if self.ptt_active && ptt.map(|c| c.input) != self.ptt.map(|c| c.input) {
            self.ptt_active = false;
            out.push(Action::PttUp);
        }
        self.ptt = ptt;
        out
    }

    /// Teclas que o Windows não avisou que foram soltas (tela de bloqueio, Ctrl+Alt+Del,
    /// janela de administrador em foco): confere o estado real e solta o que já não está apertado.
    pub fn release_stale(&mut self, is_down: impl Fn(Input) -> bool) -> Vec<Action> {
        let stale: Vec<Input> = self.held.iter().copied().filter(|&i| !is_down(i)).collect();
        let mut out = Vec::new();
        for input in stale {
            out.extend(self.event(input, false, Mods::default()));
        }
        out
    }

    /// `mods` = modificadores segurados no momento (sem contar a própria tecla).
    pub fn event(&mut self, input: Input, down: bool, mods: Mods) -> Vec<Action> {
        let mut out = Vec::new();
        if down {
            if !self.held.insert(input) {
                return out; // repetição de tecla segurada
            }
            // Silenciar e parar de ouvir: modificadores exatos, para Ctrl+M não disparar com Ctrl+Shift+M.
            if self.mute.is_some_and(|c| c.input == input && c.mods == mods) {
                out.push(Action::Mute);
            }
            if self.deafen.is_some_and(|c| c.input == input && c.mods == mods) {
                out.push(Action::Deafen);
            }
            // Apertar para falar: basta ter os modificadores pedidos (dá para falar correndo com Shift).
            if let Some(c) = self.ptt {
                let has = (!c.mods.ctrl || mods.ctrl)
                    && (!c.mods.shift || mods.shift)
                    && (!c.mods.alt || mods.alt)
                    && (!c.mods.meta || mods.meta);
                if c.input == input && has && !self.ptt_active {
                    self.ptt_active = true;
                    out.push(Action::PttDown);
                }
            }
        } else {
            self.held.remove(&input);
            if self.ptt_active && self.ptt.is_some_and(|c| c.input == input) {
                self.ptt_active = false;
                out.push(Action::PttUp);
            }
        }
        out
    }
}

static MATCHER: OnceLock<Mutex<Matcher>> = OnceLock::new();
static SINK: RwLock<Option<Sender<Action>>> = RwLock::new(None);

fn matcher() -> &'static Mutex<Matcher> {
    MATCHER.get_or_init(Default::default)
}

pub fn set(keys: &Keys) {
    let actions = match matcher().lock() {
        Ok(mut m) => m.set(keys),
        Err(_) => return,
    };
    send(actions);
}

fn feed(input: Input, down: bool, mods: Mods) {
    #[cfg(debug_assertions)]
    if std::env::var_os("LOUNGE_TEST_OUT").is_some() {
        eprintln!("lounge: tecla {input:?} down={down} {mods:?}");
    }
    let actions = match matcher().lock() {
        Ok(mut m) => m.event(input, down, mods),
        Err(_) => return,
    };
    send(actions);
}

fn send(actions: Vec<Action>) {
    if actions.is_empty() {
        return;
    }
    if let Ok(sink) = SINK.read() {
        if let Some(tx) = sink.as_ref() {
            for a in actions {
                let _ = tx.send(a);
            }
        }
    }
}

/// Liga os ganchos numa thread própria; as ações chegam por `tx`.
#[cfg(windows)]
pub fn start(tx: Sender<Action>) {
    *SINK.write().unwrap() = Some(tx);
    std::thread::Builder::new()
        .name("lounge-hotkeys".into())
        .spawn(win::run)
        .expect("thread dos atalhos");
}

#[cfg(not(windows))]
pub fn start(tx: Sender<Action>) {
    *SINK.write().unwrap() = Some(tx);
}

#[cfg(windows)]
mod win {
    use super::{feed, Input, Mods};
    use windows::Win32::Foundation::{HINSTANCE, LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_TIME_CRITICAL};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, MapVirtualKeyW, MAPVK_VK_TO_VSC, MAPVK_VSC_TO_VK_EX, VIRTUAL_KEY, VK_CONTROL,
        VK_LWIN, VK_MBUTTON, VK_MENU, VK_RWIN, VK_SHIFT, VK_XBUTTON1, VK_XBUTTON2,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GetMessageW, SetTimer, SetWindowsHookExW, TranslateMessage,
        UnhookWindowsHookEx, HHOOK, KBDLLHOOKSTRUCT, LLKHF_EXTENDED, MSG, MSLLHOOKSTRUCT,
        WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_KEYUP, WM_MBUTTONDOWN, WM_MBUTTONUP,
        WM_SYSKEYDOWN, WM_SYSKEYUP, WM_TIMER, WM_XBUTTONDOWN, WM_XBUTTONUP,
    };

    fn down(vk: windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY) -> bool {
        unsafe { GetAsyncKeyState(vk.0 as i32) as u16 & 0x8000 != 0 }
    }

    fn mods() -> Mods {
        Mods {
            ctrl: down(VK_CONTROL),
            shift: down(VK_SHIFT),
            alt: down(VK_MENU),
            meta: down(VK_LWIN) || down(VK_RWIN),
        }
    }

    // Scan codes dos modificadores: não viram tecla principal de atalho.
    fn is_modifier(scan: u32) -> bool {
        matches!(scan, 0x1D | 0x2A | 0x36 | 0x38 | 0x5B | 0x5C)
    }

    unsafe extern "system" fn keyboard(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let info = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
            let msg = wparam.0 as u32;
            let is_down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
            let is_up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
            // Teclas simuladas (macros) às vezes vêm sem scan code: deduz pela tecla virtual.
            let scan = if info.scanCode != 0 {
                info.scanCode
            } else {
                unsafe { MapVirtualKeyW(info.vkCode, MAPVK_VK_TO_VSC) }
            };
            if (is_down || is_up) && scan != 0 && !is_modifier(scan) {
                let extended = info.flags.contains(LLKHF_EXTENDED);
                feed(Input::Key { scan, extended }, is_down, mods());
            }
        }
        unsafe { CallNextHookEx(None, code, wparam, lparam) }
    }

    unsafe extern "system" fn mouse(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let info = unsafe { &*(lparam.0 as *const MSLLHOOKSTRUCT) };
            let msg = wparam.0 as u32;
            let button = match msg {
                WM_MBUTTONDOWN | WM_MBUTTONUP => Some(3),
                WM_XBUTTONDOWN | WM_XBUTTONUP => match (info.mouseData >> 16) & 0xFFFF {
                    1 => Some(4),
                    2 => Some(5),
                    _ => None,
                },
                _ => None,
            };
            if let Some(b) = button {
                let is_down = msg == WM_MBUTTONDOWN || msg == WM_XBUTTONDOWN;
                feed(Input::Mouse(b), is_down, mods());
            }
        }
        unsafe { CallNextHookEx(None, code, wparam, lparam) }
    }

    /// A tecla está fisicamente apertada agora? (na dúvida, diz que sim e não solta nada)
    fn physically_down(input: Input) -> bool {
        let vk = match input {
            Input::Key { scan, extended } => unsafe {
                MapVirtualKeyW(scan | if extended { 0xE000 } else { 0 }, MAPVK_VSC_TO_VK_EX)
            },
            Input::Mouse(3) => VK_MBUTTON.0 as u32,
            Input::Mouse(4) => VK_XBUTTON1.0 as u32,
            Input::Mouse(5) => VK_XBUTTON2.0 as u32,
            Input::Mouse(_) => 0,
        };
        vk == 0 || down(VIRTUAL_KEY(vk as u16))
    }

    unsafe fn install() -> (Option<HHOOK>, Option<HHOOK>) {
        // Módulo do programa, como no exemplo da Microsoft para ganchos globais.
        let module = unsafe { GetModuleHandleW(None) }.ok().map(|m| HINSTANCE(m.0));
        let kb = unsafe { SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard), module, 0) };
        let ms = unsafe { SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), module, 0) };
        if let Err(e) = &kb {
            eprintln!("lounge: gancho do teclado falhou: {e}");
        }
        if let Err(e) = &ms {
            eprintln!("lounge: gancho do mouse falhou: {e}");
        }
        (kb.ok(), ms.ok())
    }

    pub fn run() {
        unsafe {
            // Prioridade alta: com o jogo usando todo o processador, o Windows desliga em
            // silêncio o gancho que demora a responder.
            let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
            let mut hooks = install();
            // A cada 250 ms: solta teclas que o Windows não avisou (tela de bloqueio etc.).
            // A cada ~2 min: religa os ganchos, caso o Windows tenha desligado algum.
            let _ = SetTimer(None, 0, 250, None);
            let mut ticks = 0u32;
            // Os ganchos de baixo nível precisam de uma fila de mensagens viva nesta thread.
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                if msg.message == WM_TIMER {
                    let actions = match super::matcher().lock() {
                        Ok(mut m) => m.release_stale(physically_down),
                        Err(_) => Vec::new(),
                    };
                    super::send(actions);
                    ticks += 1;
                    if ticks % 480 == 0 {
                        for h in [hooks.0, hooks.1].into_iter().flatten() {
                            let _ = UnhookWindowsHookEx(h);
                        }
                        hooks = install();
                    }
                    continue;
                }
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(code: &str) -> Input {
        parse(code).unwrap().input
    }
    const NONE: Mods = Mods { ctrl: false, shift: false, alt: false, meta: false };
    const CTRL_SHIFT: Mods = Mods { ctrl: true, shift: true, alt: false, meta: false };

    #[test]
    fn parses_codes() {
        assert_eq!(key("KeyM"), Input::Key { scan: 0x32, extended: false });
        assert_eq!(key("KeyQ"), Input::Key { scan: 0x10, extended: false });
        assert_eq!(key("KeyA"), Input::Key { scan: 0x1E, extended: false });
        assert_eq!(key("Digit1"), Input::Key { scan: 0x02, extended: false });
        assert_eq!(key("Digit0"), Input::Key { scan: 0x0B, extended: false });
        assert_eq!(key("F1"), Input::Key { scan: 0x3B, extended: false });
        assert_eq!(key("F12"), Input::Key { scan: 0x58, extended: false });
        assert_eq!(key("ArrowUp"), Input::Key { scan: 0x48, extended: true });
        assert_eq!(key("Mouse4"), Input::Mouse(4));
        let c = parse("Control+Shift+KeyM").unwrap();
        assert_eq!(c.mods, CTRL_SHIFT);
        assert!(parse("").is_none());
        assert!(parse("Control").is_none());
        assert!(parse("Banana").is_none());
    }

    #[test]
    fn toggles_need_exact_modifiers_and_ignore_repeat() {
        let mut m = Matcher::default();
        m.set(&Keys { mute: "Control+Shift+KeyM".into(), deafen: "".into(), ptt: "".into() });
        let k = key("KeyM");
        assert!(m.event(k, true, NONE).is_empty());
        m.event(k, false, NONE);
        assert_eq!(m.event(k, true, CTRL_SHIFT), vec![Action::Mute]);
        assert!(m.event(k, true, CTRL_SHIFT).is_empty(), "repetição não conta");
        m.event(k, false, CTRL_SHIFT);
        assert_eq!(m.event(k, true, CTRL_SHIFT), vec![Action::Mute]);
    }

    #[test]
    fn stale_keys_release_push_to_talk() {
        let mut m = Matcher::default();
        m.set(&Keys { mute: "".into(), deafen: "".into(), ptt: "KeyV".into() });
        let v = key("KeyV");
        assert_eq!(m.event(v, true, NONE), vec![Action::PttDown]);
        assert!(m.release_stale(|_| true).is_empty(), "ainda apertada: nada muda");
        assert_eq!(m.release_stale(|_| false), vec![Action::PttUp], "soltou sem o Windows avisar");
        assert_eq!(m.event(v, true, NONE), vec![Action::PttDown], "próxima apertada funciona");
    }

    #[test]
    fn changing_ptt_key_while_held_closes_mic() {
        let mut m = Matcher::default();
        m.set(&Keys { mute: "".into(), deafen: "".into(), ptt: "KeyV".into() });
        m.event(key("KeyV"), true, NONE);
        assert_eq!(m.set(&Keys { mute: "".into(), deafen: "".into(), ptt: "".into() }), vec![Action::PttUp]);
        assert!(m.set(&Keys { mute: "KeyM".into(), deafen: "".into(), ptt: "".into() }).is_empty());
    }

    #[test]
    fn push_to_talk_holds_and_releases() {
        let mut m = Matcher::default();
        m.set(&Keys { mute: "".into(), deafen: "".into(), ptt: "Mouse4".into() });
        let shift = Mods { shift: true, ..NONE };
        assert_eq!(m.event(Input::Mouse(4), true, shift), vec![Action::PttDown]);
        assert!(m.event(Input::Mouse(4), true, shift).is_empty());
        assert_eq!(m.event(Input::Mouse(4), false, NONE), vec![Action::PttUp]);
        assert!(m.event(Input::Mouse(4), false, NONE).is_empty());
    }
}
