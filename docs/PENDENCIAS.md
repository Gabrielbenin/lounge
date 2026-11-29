# Pendências

Atualizado em 29/11/2026, versão 1.24, app 0.1.3.

- **Token pessoal do Supabase**: o dono precisa apagar em supabase.com/dashboard/account/tokens; depois tirar a linha `SUPABASE_ACCESS_TOKEN` do `.env.local`.
- **Amigo ouvindo tudo baixo**: só ele. Suspeita no computador dele (volume do app, mixer do Windows, redução automática de "Comunicações", saída errada). Falta saber se usa PC ou celular e se outros sites soam normais.
- **Microfone**: Krisp confirmado pelo dono na 1.19 (teclado some). Grito confirmado também. Som de jogo vazando do fone do amigo ainda sem confirmação.
- **Transmissão 1.18**: taxas quase dobradas. Confirmar com os amigos se melhorou.
- **Atraso da câmera**: mudou para VP8, 720p e taxa menor. Efeito não medido.
- **App de Windows sem teste do dono**: atalhos testados só com teclas simuladas e outra janela em foco (silenciar, sem ouvir e apertar para falar funcionaram). Falta: teclado de verdade, dentro de um jogo e com a própria janela do Lounge em foco (tecla simulada não chegava nesse caso); compartilhar tela pelo app (WebView2).
- **Instalador sem assinatura**: o Windows mostra aviso de proteção na instalação.
- **Sem teste em aparelho real**: celular (layout, setinha de esconder barras, espelho da câmera), retomada da câmera após atualização automática.
- **Backup da chave do atualizador**: copiar `%USERPROFILE%\.tauri\lounge-updater.key` e a senha (`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` no `.env.local`) para um lugar seguro. Sem ela, não sai atualização automática.
- **Amigos com app 0.1.0 ou 0.1.1**: precisam instalar uma vez pelo link do saguão; da 0.1.2 em diante atualiza sozinho.
