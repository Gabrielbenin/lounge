//! Lounge para Windows: abre o site numa janela própria e acrescenta o que o navegador não tem:
//! atalhos globais (dentro do jogo), ícone perto do relógio, abrir junto com o Windows e
//! microfone liberado sem perguntar. A interface continua vindo do site, então toda versão
//! nova do site chega no app sozinha.

mod hotkeys;
mod metrics;
mod sharebar;
mod updates;
#[cfg(windows)]
mod webview;

use std::sync::Mutex;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_window_state::StateFlags;

pub const SITE: &str = "https://sala.vitrinii.com.br";
const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Endereço aberto na janela. Só a versão de teste aceita outro (LOUNGE_URL), para testar
/// com o servidor local; a versão final abre sempre o site oficial.
fn site_url() -> String {
    #[cfg(debug_assertions)]
    if let Ok(url) = std::env::var("LOUNGE_URL") {
        return url;
    }
    SITE.to_string()
}

/// Tela de abertura (dist/splash.html), servida pelo próprio app.
fn is_splash(url: &tauri::Url) -> bool {
    url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri"
}

#[derive(serde::Serialize)]
struct Startup {
    action: &'static str,
    url: String,
    version: Option<String>,
}

/// A tela de abertura pergunta o que fazer: abrir o site ou esperar a atualização.
#[tauri::command]
async fn startup(app: AppHandle) -> Startup {
    #[cfg(not(debug_assertions))]
    {
        let found = updates::check_now(&app).await;
        metrics::mark("conferiu atualização");
        if let Some(update) = found {
            let version = update.version.clone();
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = updates::install(handle.clone(), update).await {
                    // Não deu para atualizar (internet caiu?): segue para o site com a versão atual.
                    eprintln!("lounge: atualização falhou: {e}");
                    if let Some(w) = handle.get_webview_window("main") {
                        let _ = w.eval(format!("location.replace({:?})", site_url()));
                    }
                }
            });
            return Startup { action: "update", url: site_url(), version: Some(version) };
        }
        updates::start_loop(app.clone());
    }
    let _ = &app;
    Startup { action: "go", url: site_url(), version: None }
}

fn same_origin(url: &tauri::Url) -> bool {
    let site: tauri::Url = site_url().parse().expect("endereço do site");
    url.origin() == site.origin()
}

#[derive(serde::Deserialize, Default, Clone, Copy)]
#[serde(rename_all = "camelCase")]
struct CallState {
    in_call: bool,
    muted: bool,
    deaf: bool,
    #[serde(default)]
    sharing: bool,
}

struct Tray {
    mute: MenuItem<Wry>,
    deafen: MenuItem<Wry>,
}

#[tauri::command]
fn set_keys(keys: hotkeys::Keys) {
    #[cfg(debug_assertions)]
    eprintln!("lounge: atalhos {keys:?}");
    hotkeys::set(&keys);
}

#[tauri::command]
fn set_state(app: AppHandle, state: CallState) {
    sharebar::sharing(state.sharing);
    updates::BUSY.store(state.in_call || state.sharing, std::sync::atomic::Ordering::Relaxed);
    let tip = if !state.in_call {
        "Lounge".to_string()
    } else if state.deaf {
        "Lounge: em chamada, sem ouvir".to_string()
    } else if state.muted {
        "Lounge: em chamada, microfone desligado".to_string()
    } else {
        "Lounge: em chamada".to_string()
    };
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(tip));
    }
    if let Some(items) = app.try_state::<Mutex<Tray>>() {
        if let Ok(items) = items.lock() {
            let _ = items.mute.set_enabled(state.in_call);
            let _ = items.deafen.set_enabled(state.in_call);
            let _ = items.mute.set_text(if state.muted { "Ativar microfone" } else { "Silenciar microfone" });
            let _ = items.deafen.set_text(if state.deaf { "Voltar a ouvir" } else { "Parar de ouvir" });
        }
    }
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, on: bool) -> Result<(), String> {
    let launcher = app.autolaunch();
    if on { launcher.enable() } else { launcher.disable() }.map_err(|e| e.to_string())
}

/// Só na versão de teste: a página de teste manda o resultado para um arquivo (LOUNGE_TEST_OUT).
#[tauri::command]
fn test_report(text: String) {
    #[cfg(debug_assertions)]
    if let Ok(path) = std::env::var("LOUNGE_TEST_OUT") {
        use std::io::Write;
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(f, "{text}");
        }
    }
    let _ = text;
}

/// Só na versão de teste: salva uma imagem da janela em LOUNGE_TEST_DIR/<nome>.png.
#[tauri::command]
fn test_snapshot(app: AppHandle, name: String) {
    #[cfg(all(debug_assertions, windows))]
    if let (Ok(dir), Some(w)) = (std::env::var("LOUNGE_TEST_DIR"), app.get_webview_window("main")) {
        let safe: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
        webview::snapshot(&w, format!("{dir}/{safe}.png"));
    }
    let _ = (app, name);
}

/// Botões da barra de título própria (src/titlebar.js). Devolve se está em tela cheia.
#[tauri::command]
fn window_action(window: tauri::WebviewWindow, action: String) -> bool {
    match action.as_str() {
        "minimize" => {
            let _ = window.minimize();
        }
        "maximize" => {
            let _ = if window.is_maximized().unwrap_or(false) { window.unmaximize() } else { window.maximize() };
        }
        // Igual ao X do Windows: esconde e a chamada continua no ícone perto do relógio.
        "close" => {
            let _ = window.hide();
        }
        "fullscreen" => {
            let full = !window.is_fullscreen().unwrap_or(false);
            let _ = window.set_fullscreen(full);
            return full;
        }
        "drag" => {
            let _ = window.start_dragging();
        }
        _ => {}
    }
    window.is_fullscreen().unwrap_or(false)
}

/// Controle remoto: aperta a barra de espaço na janela que estiver na frente (filme, player).
#[tauri::command]
fn press_space() {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::UI::Input::KeyboardAndMouse::{
            SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_SPACE,
        };
        let key = |flags| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VK_SPACE, dwFlags: flags, ..Default::default() } },
        };
        let inputs = [key(Default::default()), key(KEYEVENTF_KEYUP)];
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        // Com outro programa em foco, o Windows só pisca a barra de tarefas em vez de trazer a
        // janela. Ficar "sempre por cima" por um instante força ela para a frente.
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let _ = w.set_always_on_top(false);
    }
}

/// Última lista de pessoas mandada pela página, para a sobreposição mostrar ao abrir.
static OVERLAY_PEOPLE: Mutex<Option<serde_json::Value>> = Mutex::new(None);

/// Abre ou fecha a sobreposição: janela pequena, sempre por cima, com quem está falando.
// async: criar janela dentro de comando síncrono trava a thread principal no Windows.
#[tauri::command]
async fn overlay(app: AppHandle, open: bool) -> Result<(), String> {
    match (app.get_webview_window("overlay"), open) {
        (Some(w), false) => w.close().map_err(|e| e.to_string()),
        (None, true) => {
            let main = app.get_webview_window("main");
            let (x, y) = main
                .as_ref()
                .and_then(|w| w.outer_position().ok())
                .map(|p| (p.x as f64 + 24.0, p.y as f64 + 24.0))
                .unwrap_or((24.0, 24.0));
            WebviewWindowBuilder::new(&app, "overlay", WebviewUrl::App("overlay.html".into()))
                .title("Lounge: sobreposição")
                .inner_size(240.0, 300.0)
                .min_inner_size(180.0, 120.0)
                .position(x, y)
                .always_on_top(true)
                .decorations(false)
                .skip_taskbar(true)
                .focused(false)
                .build()
                .map(|_| ())
                .map_err(|e| e.to_string())
        }
        _ => Ok(()),
    }
}

/// A página manda a lista de pessoas a cada mudança; a sobreposição desenha.
#[tauri::command]
fn overlay_state(app: AppHandle, people: serde_json::Value) {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.eval(format!("window.render && window.render({people})"));
    }
    if let Ok(mut last) = OVERLAY_PEOPLE.lock() {
        *last = Some(people);
    }
}

/// A sobreposição pede a lista quando abre.
#[tauri::command]
fn overlay_people() -> Option<serde_json::Value> {
    OVERLAY_PEOPLE.lock().ok().and_then(|last| last.clone())
}

/// Avisa a página (o mesmo evento que os atalhos usam).
fn dispatch(app: &AppHandle, action: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(format!(
            "window.dispatchEvent(new CustomEvent('lounge:hotkey',{{detail:{action:?}}}))"
        ));
    }
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir Lounge", true, None::<&str>)?;
    let mute = MenuItem::with_id(app, "mute", "Silenciar microfone", false, None::<&str>)?;
    let deafen = MenuItem::with_id(app, "deafen", "Parar de ouvir", false, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Sair do Lounge", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &mute, &deafen, &sep, &quit])?;
    app.manage(Mutex::new(Tray { mute, deafen }));

    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().expect("ícone do app"))
        .tooltip("Lounge")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show(app),
            "mute" => dispatch(app, "mute"),
            "deafen" => dispatch(app, "deafen"),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn run() {
    metrics::begin();
    // Atalhos globais numa thread própria, ligados antes da janela abrir.
    let (tx, rx) = std::sync::mpsc::channel::<hotkeys::Action>();
    hotkeys::start(tx);
    tauri::Builder::default()
        // Abrir o app de novo só traz a janela que já existe para a frente.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show(app)))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE & !StateFlags::DECORATIONS & !StateFlags::FULLSCREEN)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![set_keys, set_state, get_autostart, set_autostart, test_report, test_snapshot, startup, window_action, press_space, overlay, overlay_state, overlay_people])
        .setup(|app| {
            let handle = app.handle().clone();
            // Versão de teste: libera o servidor local e os comandos de teste.
            #[cfg(debug_assertions)]
            app.add_capability(include_str!("../capabilities-dev/dev.json"))?;
            // Abre na tela de abertura (barquinho); ela confere atualização e leva ao site.
            let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("splash.html".into()));
            // Só na versão de teste: roteiro de teste injetado em todo carregamento de página.
            #[cfg(debug_assertions)]
            let builder = match std::env::var("LOUNGE_TEST_SCRIPT") {
                Ok(path) => builder.initialization_script(std::fs::read_to_string(path)?),
                Err(_) => builder,
            };
            let window = builder
                .title("Lounge")
                .inner_size(1280.0, 800.0)
                .min_inner_size(880.0, 600.0)
                // Cor do céu da tela de abertura: a janela já nasce azul, sem piscar cinza.
                .background_color(tauri::window::Color(10, 21, 48, 255))
                // Sem a barra do Windows: o app desenha a própria (src/titlebar.js).
                .decorations(false)
                .initialization_script(include_str!("titlebar.js"))
                .visible(false)
                // A página reconhece o app por esta marca (lib/desktop.ts no site). Os botões
                // laterais do mouse não voltam página (sairia da chamada); servem de atalho.
                .initialization_script(format!(
                    "window.__LOUNGE_DESKTOP__ = {VERSION:?}; window.__LOUNGE_SITE__ = {:?}; \
                     for (const t of ['mousedown', 'mouseup']) addEventListener(t, e => {{ if (e.button === 3 || e.button === 4) e.preventDefault(); }}, true);",
                    site_url()
                ))
                // Tempo de abertura: tela do barquinho pronta e site carregado.
                .on_page_load(|window, payload| {
                    if payload.event() != tauri::webview::PageLoadEvent::Finished {
                        return;
                    }
                    if is_splash(payload.url()) {
                        metrics::mark("tela de abertura");
                        // Só aparece com o barquinho pronto: antes disso a janela ficaria cinza.
                        if !std::env::args().any(|a| a == "--hidden") {
                            // Fechado minimizado da última vez: abre normal, senão nem aparece.
                            let _ = window.unminimize();
                            let _ = window.show();
                        }
                    } else if same_origin(payload.url()) {
                        metrics::finish(window.app_handle(), "site carregado");
                    }
                })
                // Chamada continua normal com a janela escondida no ícone do relógio.
                .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
                // Links para fora do site abrem no navegador, não dentro do app.
                .on_navigation(|url| {
                    if same_origin(url) || is_splash(url) || url.scheme() == "about" {
                        return true;
                    }
                    if matches!(url.scheme(), "http" | "https") {
                        let _ = open_in_browser(url.as_str());
                    }
                    false
                })
                // "Abrir em nova janela" (links com target=_blank, window.open) vai para o navegador.
                .on_new_window(|url, _| {
                    if matches!(url.scheme(), "http" | "https") {
                        let _ = open_in_browser(url.as_str());
                    }
                    NewWindowResponse::Deny
                })
                .build()?;

            #[cfg(windows)]
            webview::setup(&window);

            // A janela aparece quando a tela de abertura carrega (on_page_load). Reserva: se ela
            // não carregar em 3 s, mostra assim mesmo. Aberto pelo Windows (--hidden): fica escondido.
            if !std::env::args().any(|a| a == "--hidden") {
                let w = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    if !w.is_visible().unwrap_or(true) {
                        let _ = w.show();
                    }
                });
            }

            build_tray(&handle)?;



            std::thread::spawn(move || {
                for action in rx {
                    dispatch(&handle, action.name());
                }
            });
            Ok(())
        })
        // Fechar a janela só esconde: a chamada continua, como no Discord.
        .on_window_event(|window, event| {
            match (window.label(), event) {
                ("main", WindowEvent::CloseRequested { api, .. }) => {
                    api.prevent_close();
                    let _ = window.hide();
                }
                // Sobreposição fechada: o botão da página volta ao normal.
                ("overlay", WindowEvent::Destroyed) => {
                    if let Some(main) = window.app_handle().get_webview_window("main") {
                        let _ = main.eval("window.dispatchEvent(new CustomEvent('lounge:overlay',{detail:false}))");
                    }
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Lounge");
}

fn open_in_browser(url: &str) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map(|_| ())
    }
    #[cfg(not(windows))]
    {
        let _ = url;
        Ok(())
    }
}
