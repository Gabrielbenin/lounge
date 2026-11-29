// Na versão de teste o app não se atualiza; as funções ficam sem uso.
#![cfg_attr(debug_assertions, allow(dead_code))]

//! Atualização automática do app: quando sai versão nova no GitHub, baixa, reinstala e reabre.
//!
//! O jeito principal é ao abrir: a tela de abertura (dist/splash.html) pergunta `startup`, que
//! confere se há versão nova (no máximo 4 s) antes de mostrar o saguão. Se houver, reinstala ali
//! mesmo, em uns 6 s, e o app reabre já atualizado. Ninguém está em chamada nessa hora.
//! Com o app aberto, confere de novo a cada 10 minutos, mas só reinstala fora de chamada.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Once;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

/// A página avisa por `set_state` se está numa chamada (ou transmitindo).
pub static BUSY: AtomicBool = AtomicBool::new(false);

/// Versão nova publicada, ou None (sem internet, sem versão nova ou demorou mais de 4 s).
pub async fn check_now(app: &AppHandle) -> Option<Update> {
    let updater = app.updater_builder().timeout(Duration::from_secs(4)).build().ok()?;
    updater.check().await.ok().flatten()
}

/// Baixa, espera sair da chamada, reinstala em silêncio e reabre.
pub async fn install(app: AppHandle, update: Update) -> Result<(), Box<dyn std::error::Error>> {
    let bytes = update.download(|_, _| {}, || {}).await?;
    while BUSY.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_secs(15));
    }
    if let Some(w) = app.get_webview_window("main") {
        // Se estiver na sala, a página guarda o estado e volta para a chamada depois de reabrir.
        let _ = w.eval("window.__loungeBeforeUpdate && window.__loungeBeforeUpdate()");
        std::thread::sleep(Duration::from_millis(500));
    }
    update.install(bytes)?;
    app.restart();
}

/// Confere a cada 10 minutos enquanto o app está aberto (liga uma vez só).
pub fn start_loop(app: AppHandle) {
    static STARTED: Once = Once::new();
    STARTED.call_once(|| {
        std::thread::Builder::new()
            .name("lounge-updates".into())
            .spawn(move || loop {
                std::thread::sleep(Duration::from_secs(600));
                if let Some(update) = tauri::async_runtime::block_on(check_now(&app)) {
                    if let Err(e) = tauri::async_runtime::block_on(install(app.clone(), update)) {
                        eprintln!("lounge: atualização falhou: {e}");
                    }
                }
            })
            .expect("thread das atualizações");
    });
}
