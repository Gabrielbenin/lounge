//! Esconde a barra "sala.vitrinii.com.br está compartilhando sua tela" do Chromium.
//!
//! O WebView2 mostra essa barra por conta própria enquanto se transmite a tela; não há opção
//! oficial para desligar. Quem transmite já vê o botão de tela aceso no app (como no Discord),
//! então, enquanto a página avisa que está transmitindo, o app procura essa janela entre as do
//! próprio WebView2 do Lounge (só processos filhos dele; WhatsApp e outros ficam de fora) e esconde.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

pub static SHARING: AtomicBool = AtomicBool::new(false);
static WATCHING: AtomicBool = AtomicBool::new(false);

/// A página avisou que começou a transmitir: vigia enquanto durar.
pub fn sharing(on: bool) {
    SHARING.store(on, Ordering::Relaxed);
    if on && !WATCHING.swap(true, Ordering::Relaxed) {
        std::thread::spawn(|| {
            let mut ticks = 0u32;
            while SHARING.load(Ordering::Relaxed) {
                #[cfg(windows)]
                win::hide_bars();
                // Rápido no começo (a barra aparece logo depois de escolher a tela), depois de leve.
                ticks += 1;
                std::thread::sleep(Duration::from_millis(if ticks < 40 { 250 } else { 2000 }));
            }
            WATCHING.store(false, Ordering::Relaxed);
        });
    }
}

/// A barra: janela do Chromium com o texto do aviso, ou uma faixa baixa e larga.
pub fn is_share_bar(class: &str, title: &str, width: i32, height: i32) -> bool {
    if class != "Chrome_WidgetWin_1" {
        return false;
    }
    let t = title.to_lowercase();
    let says = ["compartilhando", "is sharing", "sharing your", "partage"].iter().any(|w| t.contains(w));
    says || (height > 0 && height <= 90 && width >= 250)
}

#[cfg(windows)]
mod win {
    use std::collections::HashSet;
    use windows::core::BOOL;
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible,
        ShowWindow, SW_HIDE,
    };

    /// Processos do WebView2 do Lounge: filhos e netos deste processo.
    fn our_processes() -> HashSet<u32> {
        let me = std::process::id();
        let mut parent_of = Vec::new();
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return HashSet::new() };
            let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            if Process32FirstW(snap, &mut entry).is_ok() {
                loop {
                    parent_of.push((entry.th32ProcessID, entry.th32ParentProcessID));
                    if Process32NextW(snap, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
        }
        let mut ours: HashSet<u32> = HashSet::from([me]);
        for _ in 0..3 {
            for &(pid, parent) in &parent_of {
                if ours.contains(&parent) {
                    ours.insert(pid);
                }
            }
        }
        ours.remove(&me);
        ours
    }

    unsafe extern "system" fn each(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ours = unsafe { &*(lparam.0 as *const HashSet<u32>) };
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        if ours.contains(&pid) && unsafe { IsWindowVisible(hwnd) }.as_bool() {
            let mut class = [0u16; 64];
            let mut title = [0u16; 256];
            let n = unsafe { GetClassNameW(hwnd, &mut class) } as usize;
            let m = unsafe { GetWindowTextW(hwnd, &mut title) } as usize;
            let mut rect = RECT::default();
            let _ = unsafe { GetWindowRect(hwnd, &mut rect) };
            let class = String::from_utf16_lossy(&class[..n]);
            let title = String::from_utf16_lossy(&title[..m]);
            if super::is_share_bar(&class, &title, rect.right - rect.left, rect.bottom - rect.top) {
                let _ = unsafe { ShowWindow(hwnd, SW_HIDE) };
            }
        }
        BOOL(1)
    }

    pub fn hide_bars() {
        let ours = our_processes();
        if ours.is_empty() {
            return;
        }
        let _ = unsafe { EnumWindows(Some(each), LPARAM(&ours as *const _ as isize)) };
    }
}

#[cfg(test)]
mod tests {
    use super::is_share_bar;

    #[test]
    fn recognizes_only_the_share_bar() {
        assert!(is_share_bar("Chrome_WidgetWin_1", "sala.vitrinii.com.br está compartilhando sua tela e seu áudio.", 640, 46));
        assert!(is_share_bar("Chrome_WidgetWin_1", "", 640, 46), "faixa baixa e larga sem título");
        assert!(!is_share_bar("Chrome_WidgetWin_1", "Escolha o que compartilhar", 610, 540), "janela de escolher a tela");
        assert!(!is_share_bar("Tauri Window", "Lounge", 1296, 839), "janela do app");
        assert!(!is_share_bar("Chrome_WidgetWin_1", "", 200, 300), "menu de clique direito");
    }
}
