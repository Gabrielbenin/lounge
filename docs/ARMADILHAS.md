# Armadilhas

## Erros que já aconteceram

- **Efeito React sem chaves derruba a página.** `useEffect(() => el.scrollIntoView())` devolve uma Promise no Chrome novo. Sempre use corpo com chaves.
- **Objeto padrão compartilhado no servidor.** Em `app/api/music`, uma fila padrão única vazava entre requisições. Use fábrica (`empty()`).
- **Estado de retomada apagado cedo.** O React inicia duas vezes; `takeResume` só lê, e a sala apaga depois de restaurar.
- **Painel fechado cobrindo a tela no celular.** Painel escondido precisa de largura fixa e `pointer-events: none`, não `inset: 0`.
- **Player do YouTube visível dessincroniza.** Clicar no vídeo pausa só para aquela pessoa. O player fica escondido; se o navegador bloquear o som, aparece o botão "Toque aqui para ouvir a música".
- **Krisp desligado em silêncio.** Com a placa de som em 96/192 kHz o `AudioContext` nasce nessa taxa e o Krisp recusa (`NOT_SUPPORTED_SAMPLE_RATE`). A sala cria o contexto fixo em 48 kHz (`webAudioMix.audioContext`). O PC do dono é 192 kHz.
- **Eco ao compartilhar a tela inteira.** Resolvido com `restrictOwnAudio: true` no áudio da tela.
- **Subdomínio caía no site Vitrinii** (curinga `*.vitrinii.com.br`). O domínio precisa estar adicionado no projeto `sala`.

## Decisões do dono (não refazer)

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
