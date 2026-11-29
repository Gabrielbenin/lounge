# Lounge para Windows

App de Windows do Lounge, feito em Tauri 2 (Rust). A janela abre o próprio site (https://sala.vitrinii.com.br), então toda publicação do site já chega no app. Só mudança no app em si (esta pasta) pede instalador novo.

## O que o app faz

- **Atalhos globais** de mutar, ensurdecer e apertar para falar, que funcionam dentro do jogo. Usa os ganchos de baixo nível do Windows (teclado e mouse) e compara a tecla física (scan code), então vale igual em qualquer layout. Nunca engole a tecla: o jogo recebe normalmente. Código em `src-tauri/src/hotkeys.rs`.
- **Ícone na bandeja** com menu: Abrir Lounge, Silenciar microfone, Parar de ouvir, Sair do Lounge. A dica do ícone mostra o estado da chamada.
- **Fechar a janela só esconde**: a chamada continua. Para sair de vez, use "Sair do Lounge" na bandeja.
- **Uma instância só**: abrir de novo mostra a janela que já existe.
- **Iniciar com o Windows** (opcional, em Configurações > Aplicativo): abre escondido (`--hidden`).
- Microfone, câmera, notificações e leitura da área de transferência são liberados sozinhos, só para o endereço do site (`src-tauri/src/webview.rs`).
- Links para fora do site abrem no navegador padrão.

O site reconhece o app por `window.__LOUNGE_DESKTOP__` (a versão do app). A ponte fica em `lib/desktop.ts`: comandos `set_keys`, `set_state`, `get_autostart`, `set_autostart` e o evento `lounge:hotkey`. Só o site pode chamar esses comandos (`src-tauri/capabilities/site.json`). A versão de teste também libera `localhost:3000` e os comandos `test_*` (`src-tauri/capabilities-dev/dev.json`, carregado só no build de teste).

## Preparar o PC

Usa o compilador GNU (MinGW), porque as ferramentas C++ da Microsoft não instalaram no PC do dono (`src-tauri/rust-toolchain.toml`).

- Rust (rustup) e o MinGW do winget: `winget install BrechtSanders.WinLibs.POSIX.UCRT`.
- O `PATH` precisa ter `%USERPROFILE%\.cargo\bin` e a pasta `mingw64\bin` do WinLibs.

## Gerar o instalador

Nesta pasta (`desktop/`):

```powershell
npm install
```

```powershell
npx tauri build
```

O instalador sai em `src-tauri/target/release/bundle/nsis/Lounge_<versão>_x64-setup.exe`.

## Testar

Testes dos atalhos (em `src-tauri/`):

```powershell
cargo test --lib
```

A versão de teste (`npx tauri dev` ou `npx tauri build --debug`) aceita estas variáveis; a versão final ignora todas:

- `LOUNGE_URL`: abre outro endereço, por exemplo `http://localhost:3000`.
- `LOUNGE_TEST_SCRIPT`: arquivo JS injetado em toda página carregada.
- `LOUNGE_TEST_OUT`: arquivo onde o comando `test_report` acrescenta linhas.
- `LOUNGE_TEST_DIR`: pasta onde o comando `test_snapshot` salva imagens PNG da janela.

Teste de atalho com tecla simulada: deixe o foco fora da janela do Lounge (veja `docs/ARMADILHAS.md`).

## Publicar versão nova

1. Suba a versão nos quatro lugares: `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `package.json` e `DESKTOP_LATEST` em `lib/desktop.ts`.
2. Gere o instalador (`npx tauri build`).
3. Crie um release no GitHub em `Gabrielbenin/lounge` e anexe o instalador com o nome exato `Lounge-Setup.exe`. O link do saguão aponta para `releases/latest/download/Lounge-Setup.exe`.
4. Publique o site. Quem tem o app antigo passa a ver no saguão o link para atualizar.

O instalador não é assinado. O Windows mostra "O Windows protegeu o computador": clique em "Mais informações" e depois em "Executar assim mesmo".
