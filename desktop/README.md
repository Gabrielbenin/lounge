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

Um comando só (na pasta `desktop/`):

```powershell
node --env-file=../.env.local release.mjs 0.1.4 "O que mudou"
```

Ele troca a versão em `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` e `package.json`, compila o instalador assinado e cria o release `desktop-v<versão>` no GitHub com `Lounge-Setup.exe` e `latest.json`. Depois faça o commit da troca de versão.

**Abertura:** a janela abre na tela local `dist/splash.html` (barquinho no mar). Ela chama o comando `startup`, que confere versão nova (no máximo 4 s). Sem versão nova, uma onda cobre a tela com a cor do site e abre o saguão. Com versão nova, mostra "Atualizando…", reinstala em silêncio (`installMode: quiet`) e reabre já atualizado.

**Tempo de abertura** (medido no PC do dono, versão final): barquinho aparece em 0,6 s, atualização conferida em 1,1 s, saguão carregado em 2,4 s. Abrindo com atualização: 5,9 s até o saguão da versão nova. Cada abertura grava uma linha em `%LOCALAPPDATA%r.com.vitrinii.loungeabertura.log` (`src/metrics.rs`).

**Instalar (para os amigos):** no PowerShell, `irm https://sala.vitrinii.com.br/instalar.ps1 | iex` (arquivo `public/instalar.ps1` do site). Baixa, instala em silêncio, abre e cria atalho no Iniciar, sem o aviso do Windows. O saguão mostra esse comando com botão de copiar.

**Atualização automática:** o app instalado lê `releases/latest/download/latest.json` ao abrir e a cada 10 minutos. O principal é na abertura (acima). Com o app aberto, confere a cada 10 minutos e só reinstala quando a pessoa não está em chamada. Reinstalar leva uns 6 segundos e reabre sozinho; se acontecer com a página na sala, ela volta para a chamada como estava (`__loungeBeforeUpdate` em `lib/settings.ts`). O `release.mjs` também só publica com a sala vazia (`--agora` pula a espera), porque a 0.1.2 e a 0.1.3 reinstalam na hora, mesmo em chamada. Só a versão final procura atualização; a de teste não.

**Backup da chave:** cópia do arquivo da chave no OneDrive (pasta "Lounge backup"); a senha fica no repositório privado `Gabrielbenin/lounge-backup`. Separados de propósito.

**Assinatura:** cada versão é assinada com a chave `%USERPROFILE%.taurilounge-updater.key` (senha `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` no `.env.local`). A chave pública fica em `tauri.conf.json`. **Sem essa chave não dá para publicar atualização**: guarde uma cópia do arquivo e da senha num lugar seguro. Se perder, gere outra e todo mundo reinstala uma vez pelo link.

`DESKTOP_LATEST` em `lib/desktop.ts` é a primeira versão com atualização automática (0.1.2). Só mude se uma versão nova exigir reinstalar à mão.

O instalador não é assinado. O Windows mostra "O Windows protegeu o computador": clique em "Mais informações" e depois em "Executar assim mesmo".
