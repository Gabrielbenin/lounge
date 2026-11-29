//! Atualização automática do app: quando sai versão nova no GitHub, baixa, reinstala e reabre.
//!
//! Confere ao abrir e a cada 10 minutos e baixa na hora, mas só reinstala fora de chamada: quem
//! está na sala é atualizado quando sai (reinstalar leva ~6 s, e ninguém cai no meio do jogo).
//! Se mesmo assim reinstalar com a página na sala, ela guarda o estado e volta sozinha.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

/// A página avisa por `set_state` se está numa chamada.
pub static BUSY: AtomicBool = AtomicBool::new(false);

pub fn start(app: AppHandle) {
    std::thread::Builder::new()
        .name("lounge-updates".into())
        .spawn(move || loop {
            if let Err(e) = tauri::async_runtime::block_on(check(&app)) {
                eprintln!("lounge: atualização falhou: {e}");
            }
            std::thread::sleep(Duration::from_secs(600));
        })
        .expect("thread das atualizações");
}

async fn check(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let Some(update) = app.updater()?.check().await? else { return Ok(()) };
    let bytes = update.download(|_, _| {}, || {}).await?;
    while BUSY.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_secs(15));
    }
    if let Some(w) = app.get_webview_window("main") {
        // A página guarda o estado da chamada para voltar igual depois de reabrir.
        let _ = w.eval("window.__loungeBeforeUpdate && window.__loungeBeforeUpdate()");
        std::thread::sleep(Duration::from_millis(800));
    }
    // No Windows o instalador roda em modo silencioso, fecha o app e reabre a versão nova.
    update.install(bytes)?;
    app.restart();
}
