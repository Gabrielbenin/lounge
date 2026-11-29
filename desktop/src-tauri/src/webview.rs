//! Ajustes no WebView2 (o "navegador" dentro da janela do app).

use tauri::WebviewWindow;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
    COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS, COREWEBVIEW2_PERMISSION_STATE_ALLOW, ICoreWebView2Settings3,
};
use webview2_com::{take_pwstr, PermissionRequestedEventHandler};
use windows::core::{Interface, PWSTR};

/// Microfone, câmera, notificações e área de transferência liberados sem perguntar,
/// mas só para o site do Lounge (no navegador o site pedia toda vez).
pub fn setup(window: &WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else { return };
        let handler = PermissionRequestedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut uri = PWSTR::null();
            args.Uri(&mut uri)?;
            let uri = take_pwstr(uri);
            let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
            args.PermissionKind(&mut kind)?;
            let ours = uri.parse::<tauri::Url>().map(|u| crate::same_origin(&u)).unwrap_or(false);
            let wanted = [
                COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
                COREWEBVIEW2_PERMISSION_KIND_CAMERA,
                COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS,
                COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ,
            ]
            .contains(&kind);
            if ours && wanted {
                args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?;
            }
            Ok(())
        }));
        let mut token = 0i64;
        let _ = core.add_PermissionRequested(&handler, &mut token);
        // Sem atalhos de navegador (F5, Ctrl+R, Alt+Seta, F12...): recarregar ou voltar
        // derrubaria a chamada. Copiar e colar continuam funcionando.
        if let Ok(settings) = core.Settings().and_then(|s| s.cast::<ICoreWebView2Settings3>()) {
            let _ = settings.SetAreBrowserAcceleratorKeysEnabled(false);
        }
    });
}

/// Só para testes: salva uma imagem PNG do que a janela mostra.
#[cfg(debug_assertions)]
pub fn snapshot(window: &WebviewWindow, path: String) {
    use webview2_com::CapturePreviewCompletedHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG;
    use windows::core::HSTRING;
    use windows::Win32::System::Com::{STGM_CREATE, STGM_READWRITE};
    use windows::Win32::UI::Shell::SHCreateStreamOnFileEx;

    let _ = window.with_webview(move |webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else { return };
        let Ok(stream) =
            SHCreateStreamOnFileEx(&HSTRING::from(path), (STGM_CREATE | STGM_READWRITE).0, 0x80, true, None)
        else {
            return;
        };
        let keep = stream.clone();
        let done = CapturePreviewCompletedHandler::create(Box::new(move |_| {
            drop(keep); // fecha o arquivo quando a imagem termina de ser gravada
            Ok(())
        }));
        let _ = core.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &done);
    });
}
