fn main() {
    // Comandos do app: só os listados na capability (capabilities/site.json) podem ser chamados.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "set_keys",
            "set_state",
            "get_autostart",
            "set_autostart",
            "test_report",
            "test_snapshot",
            "startup",
            "window_action",
            "press_space",
            "overlay",
            "overlay_state",
            "overlay_people",
        ]),
    ))
    .expect("tauri-build");
}
