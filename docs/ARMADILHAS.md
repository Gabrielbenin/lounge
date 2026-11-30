# Armadilhas

## Erros que já aconteceram

- **Efeito React sem chaves derruba a página.** `useEffect(() => el.scrollIntoView())` devolve uma Promise no Chrome novo. Sempre use corpo com chaves.
- **Objeto padrão compartilhado no servidor.** Em `app/api/music`, uma fila padrão única vazava entre requisições. Use fábrica (`empty()`).
- **Estado de retomada apagado cedo.** O React inicia duas vezes; `takeResume` só lê, e a sala apaga depois de restaurar.
- **Painel fechado cobrindo a tela no celular.** Painel escondido precisa de largura fixa e `pointer-events: none`, não `inset: 0`.
- **Player do YouTube visível dessincroniza.** Clicar no vídeo pausa só para aquela pessoa. O player fica escondido; se o navegador bloquear o som, aparece o botão "Toque aqui para ouvir a música".
- **Krisp desligado em silêncio.** Com a placa de som em 96/192 kHz o `AudioContext` nasce nessa taxa e o Krisp recusa (`NOT_SUPPORTED_SAMPLE_RATE`). A sala cria o contexto fixo em 48 kHz (`webAudioMix.audioContext`). O PC do dono é 192 kHz.
- **Som da tela do próprio PC no celular** (1.33): toca, e o microfone daquele aparelho desliga sozinho enquanto assiste (`micBeforeOwnScreen` em `Room.tsx`). Sem isso, o microfone captava o filme e virava eco sem fim na chamada.
- **Celular saía da sala ao apagar a tela.** A LiveKit sai em todo `pagehide` (`disconnectOnPageLeave`), e o iPhone dispara `pagehide` com `persisted` ao apagar a tela. Agora `disconnectOnPageLeave: false` e só sai com `pagehide` sem `persisted`. Queda sem a pessoa pedir reconecta sozinha (`rejoin` em `app/page.tsx`, no máximo 1 vez a cada 15 s).
- **Som de tela tocando sem assistir no celular.** iPhone ignora volume de áudio; quem não assiste deixa de receber a faixa (`setSubscribed`).
- **Eco ao compartilhar a tela inteira.** Resolvido com `restrictOwnAudio: true` no áudio da tela.
- **Subdomínio caía no site Vitrinii** (curinga `*.vitrinii.com.br`). O domínio precisa estar adicionado no projeto `sala`.

## App de Windows

- **App instalado não abria (código 0xC0000135, DLL não encontrada).** Com o compilador GNU, o app carrega `WebView2Loader.dll` ao lado do `.exe`. Na pasta de compilação ela existe, por isso lá funcionava. Agora vai no instalador (`bundle.resources` em `tauri.conf.json`). Sempre testar o app instalado, e com as ferramentas de compilação fora do PATH.
- **Janela cinza antes da tela de abertura**: o WebView2 demora uns 0,6 s para pintar. A janela nasce invisível e só aparece quando `splash.html` carrega (reserva: aparece em 3 s).
- **Animação sumindo**: com "efeitos de animação" desligados no Windows, o WebView2 avisa `prefers-reduced-motion`. A tela de abertura ignora isso de propósito (o dono pediu a animação).
- **Criar janela dentro de comando síncrono trava o app** (tela branca, página congelada). Comando que abre janela (`overlay`) tem que ser `async fn`.
- **Document PiP (sobreposição do Chrome) não funciona no app**: no app, a sobreposição é uma janela do próprio app (`overlay.html` em `desktop/dist`), alimentada pela página (`AppOverlayFeed` em `Room.tsx`).
- **Janela que só pisca na barra de tarefas**: o Windows não deixa um app em segundo plano tomar o foco. `show()` liga "sempre por cima" por um instante para trazer a janela.
- **Barra "está compartilhando sua tela"** do WebView2 não tem opção para desligar. `src/sharebar.rs` esconde a janela dela (só entre os processos filhos do Lounge) enquanto a página avisa que transmite (`set_state.sharing`). Confirmado pelo dono na 0.1.6.
- **Janela sem a barra do Windows** (`decorations(false)`): a barra é `src/titlebar.js`, injetada fora do `<body>` (o React não mexe). O site reserva a altura pela variável `--titlebar` (0 no navegador e em tela cheia). O estado salvo da janela não restaura decorations nem tela cheia.
- **Compilador GNU não aceita `cdylib`/`staticlib`** ("export ordinal too large"). No `Cargo.toml`, `crate-type` fica só `["rlib"]`.
- **Aviso ".rsrc merge failure: multiple non-default manifests"** do linker GNU. Até agora inofensivo.
- **Tecla simulada (`SendInput`) com a janela do Lounge em foco** pode não chegar no gancho. Teste automático de atalho deixa o foco em outra janela.
- **`test_snapshot` não mostra `<dialog>`** (camada superior): a captura do WebView2 (CapturePreview) não inclui.
- **Instalador sem assinatura**: o Windows mostra "O Windows protegeu o computador". Clique em "Mais informações" e "Executar assim mesmo".
- **Memória**: o WebView2 usa uns 300 MB; o processo do app, uns 27 MB.
- **Jogo rodando como administrador**: o Windows não entrega as teclas para o gancho de um programa comum. Os atalhos só funcionam se o Lounge também rodar como administrador. Limite do Windows.
- **Tecla solta sem aviso** (tela de bloqueio, Ctrl+Alt+Del, janela de administrador em foco): o gancho não vê a tecla subir. A cada 250 ms o app confere o estado real (`release_stale`) para o apertar para falar não ficar preso aberto.
- **O Windows desliga em silêncio gancho lento**: a thread dos atalhos roda em prioridade máxima e religa os ganchos a cada ~2 min.
- **Atalhos de navegador desligados no app** (F5, Ctrl+R, Alt+Seta, botões laterais do mouse): recarregar ou voltar derrubava a chamada.
- **Links em nova janela** (target=_blank, window.open) abrem no navegador padrão (`on_new_window`); sem isso o WebView2 os ignorava.
- **Combinações que o Windows troca** (Ctrl+Pause, Alt+PrintScreen, Shift+teclado numérico) são recusadas na gravação do atalho.

- **Teste com som vaza para a chamada**: o navegador de teste roda no PC do dono. Se ele estiver transmitindo a tela com som do sistema, qualquer som de teste (oscilador, vídeo) vai para a sala dos amigos. Antes de testar com som, conferir na sala se o PC dele transmite (`screen_share_audio`).

## Decisões do dono (não refazer)

- Sem qualidade automática na tela (o navegador informa no máximo 10 Mbps e o automático caía em 720p 30 fps). Padrão 1080p 30 fps: o padrão no máximo (original 60 fps, ~18 Mbps por pessoa assistindo) estourou os 50 GB/mês grátis da LiveKit em 29/11/2026.
- Animações não obedecem o "reduzir animações" do Windows (o PC do dono vem com isso ligado e o site ficava sem nenhuma animação). Quem quiser desliga em Configurações → Animações (`data-motion`).
- Nivelador de voz automático: testado e removido, ficou ruim.
- Sair da sala ao esconder o navegador no celular: desligado por padrão. A chamada deve continuar em segundo plano.
- Vídeo da música não aparece, só os controles.

## Limites que não dependem do código

- Outro aplicativo tocando som no celular pode cortar o áudio e o microfone do navegador; o site só consegue retomar na volta.
- Safari no iPhone pausa microfone e som em segundo plano.
- A sobreposição não cobre jogos em tela cheia exclusiva.
- Compartilhamento de tela não volta sozinho depois de recarregar (o navegador exige novo clique).

## Ambiente do Claude

- Um hook bloqueia HTTP embutido em `node -e` no Bash. Use `ctx_execute` ou um arquivo de script.
- Leia o console do navegador com limite pequeno; os rastros são enormes.
