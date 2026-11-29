//! Tempo de abertura do app, gravado em %LOCALAPPDATA%\br.com.vitrinii.lounge\abertura.log
//! (uma linha por abertura, guarda as últimas 50).

use std::sync::{Mutex, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager};

static START: OnceLock<Instant> = OnceLock::new();
static MARKS: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Chamado no começo do programa: tudo é medido a partir daqui.
pub fn begin() {
    START.get_or_init(Instant::now);
}

/// Marca um passo da abertura ("tela de abertura 180 ms").
pub fn mark(label: &str) {
    let ms = START.get().map(|s| s.elapsed().as_millis()).unwrap_or(0);
    if let Ok(mut marks) = MARKS.lock() {
        marks.push(format!("{label} {ms} ms"));
    }
}

/// Última marca: grava a linha da abertura no arquivo.
pub fn finish(app: &AppHandle, label: &str) {
    mark(label);
    let line = match MARKS.lock() {
        Ok(mut marks) if !marks.is_empty() => std::mem::take(&mut *marks).join(" | "),
        _ => return,
    };
    let Ok(dir) = app.path().app_local_data_dir() else { return };
    let path = dir.join("abertura.log");
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let old = std::fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<&str> = old.lines().collect();
    let new = format!("{secs} | {line}");
    lines.push(&new);
    let keep = lines.len().saturating_sub(50);
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&path, lines[keep..].join("\n") + "\n");
}
