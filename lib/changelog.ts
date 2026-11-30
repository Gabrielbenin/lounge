// Novidades mostradas no botão "Novidades" do saguão. A mais nova fica em cima.
// A cada publicação com mudança visível para os amigos, acrescente uma entrada aqui.
export const CHANGELOG: { version: string; date: string; changes: string[] }[] = [
  {
    version: "1.36",
    date: "30/11/2026",
    changes: ["Tela volta ao padrão 1080p 30 fps (o máximo gastou a franquia grátis do servidor em um fim de semana). Dá para escolher mais na janela de compartilhar."],
  },
  {
    version: "1.35",
    date: "29/11/2026",
    changes: [
      "Celular: dá para instalar o Lounge na Tela de Início (Compartilhar → Adicionar à Tela de Início). Aberto por lá, não tem barra do navegador.",
      "Celular deitado: um toque na tela mostra os botões de novo.",
    ],
  },
  {
    version: "1.34",
    date: "29/11/2026",
    changes: [
      "Celular: o som da transmissão abaixa sozinho quando alguém da chamada fala e volta depois, como no Discord. O controle de volume da tela passa a funcionar no iPhone.",
      "iPhone: tela cheia igual à do computador, com a barra de botões por cima (sem o mini player que travava).",
    ],
  },
  {
    version: "1.33",
    date: "29/11/2026",
    changes: ["Assistindo a tela do seu próprio PC pelo celular, o som toca e o microfone do celular desliga sozinho enquanto isso (sem eco)."],
  },
  {
    version: "1.32",
    date: "29/11/2026",
    changes: ["Tela cheia com a barra da chamada por cima (mutar, sem ouvir, câmera...), como no Discord. Some com o mouse parado e volta ao mexer ou tocar."],
  },
  {
    version: "1.31",
    date: "29/11/2026",
    changes: ["App 0.1.9: abre sempre visível, mesmo se foi fechado minimizado.", "Administrador: com o celular e o PC (app 0.1.8) na sala, o celular ganha um botão Espaço que aperta espaço no PC, para pausar o filme de longe."],
  },
  {
    version: "1.30",
    date: "29/11/2026",
    changes: [
      "Celular: deitar o celular assistindo uma transmissão deixa ela na tela toda, como vídeo do YouTube.",
      "Celular: o botão de tela cheia funciona e já deita a tela (no iPhone abre o player do próprio vídeo).",
    ],
  },
  {
    version: "1.29",
    date: "29/11/2026",
    changes: [
      "App 0.1.7: sem a barra de janela do Windows; barra fina do Lounge com minimizar, tela cheia, maximizar e fechar.",
      "App: tela cheia de verdade com F11 ou com o botão da barra. Em tela cheia, leve o mouse ao topo para ver a barra.",
    ],
  },
  {
    version: "1.28",
    date: "29/11/2026",
    changes: ["Tela sem qualidade automática (ela escolhia 720p 30 fps): já vem no máximo, resolução original e 60 fps. Dá para trocar na janela de compartilhar."],
  },
  {
    version: "1.27",
    date: "29/11/2026",
    changes: ["Administrador pode trocar a senha de alguém pelo Painel (botão Trocar senha); também desfaz o bloqueio de 15 minutos."],
  },
  {
    version: "1.26",
    date: "29/11/2026",
    changes: [
      "Botões com sombra: sobem de leve ao passar o mouse e afundam no clique, voltando com uma molinha.",
      "Animações ligadas mesmo com os efeitos de animação do Windows desligados. Para desligar, use Configurações → Animações.",
    ],
  },
  {
    version: "1.25",
    date: "29/11/2026",
    changes: [
      "App 0.1.4: abre com um barquinho no mar, e uma onda leva ao saguão. Leva uns 2,5 segundos.",
      "App: atualiza ao abrir, antes de entrar na sala. Com o app aberto, só atualiza fora de chamada.",
      "Instalar o app ficou mais fácil: um comando no PowerShell instala e abre, sem aviso do Windows.",
    ],
  },
  {
    version: "1.24",
    date: "29/11/2026",
    changes: [
      "App para Windows 0.1.1: a sobreposição (botão de camadas) abre uma janela pequena sempre por cima com quem está falando.",
      "App: clicar no ícone ou no atalho traz a janela para a frente, em vez de só piscar na barra de tarefas.",
      "App 0.1.2: daqui para a frente ele se atualiza sozinho e volta para a sala como você estava (quem transmite tela é atualizado ao parar).",
    ],
  },
  {
    version: "1.23",
    date: "28/11/2026",
    changes: [
      "App para Windows: atalhos de silenciar, parar de ouvir e apertar para falar que funcionam dentro do jogo.",
      "No app, fechar a janela não sai da chamada: ela fica no ícone perto do relógio.",
      "No app, o microfone e a câmera não pedem permissão toda vez.",
    ],
  },
  {
    version: "1.22",
    date: "28/11/2026",
    changes: ["Ajustes internos."],
  },
  {
    version: "1.21",
    date: "27/11/2026",
    changes: [
      "Celular: apagar a tela não tira mais você da sala.",
      "Se a conexão cair sem você sair, a página volta sozinha para a sala como você estava.",
    ],
  },
  {
    version: "1.20",
    date: "27/11/2026",
    changes: ["Correção: no celular, o som de uma transmissão tocava mesmo sem assistir a ela."],
  },
  {
    version: "1.19",
    date: "26/11/2026",
    changes: [
      "Correção: o filtro forte de ruído (o mesmo do Discord) não ligava em PCs com placa de som em 96 ou 192 kHz. Agora corta teclado mesmo no volume da voz.",
    ],
  },
  {
    version: "1.18",
    date: "26/11/2026",
    changes: [
      "Microfone igual ao Discord: grito é segurado antes de sair do seu PC, para todos, até quem ouve pelo celular.",
      "Sensibilidade do microfone (automática ou em dB, com barra ao vivo): som de jogo vazando do fone não abre mais o microfone.",
      "Transmissão de tela com quase o dobro de qualidade; a versão leve agora é 720p em vez de metade da resolução.",
    ],
  },
  {
    version: "1.17",
    date: "25/11/2026",
    changes: ["Grito e risada alta não estouram mais: o volume dos picos é segurado, a fala normal fica igual (computador)."],
  },
  {
    version: "1.16",
    date: "22/11/2026",
    changes: ["Sua própria câmera aparece como espelho para você; os outros continuam vendo a imagem real."],
  },
  {
    version: "1.15",
    date: "22/11/2026",
    changes: [
      "Setinha no fim da barra esconde a barra de botões e a faixa de transmissões; outra setinha traz de volta.",
    ],
  },
  {
    version: "1.14",
    date: "22/11/2026",
    changes: [
      "Música: o vídeo não aparece mais, só os controles. Clicar no vídeo tirava a pessoa da sincronia.",
    ],
  },
  {
    version: "1.13",
    date: "22/11/2026",
    changes: ["Correção: no celular, a sala aparecia coberta por um painel vazio."],
  },
  {
    version: "1.12",
    date: "22/11/2026",
    changes: ["Administrador pode trocar o nome de qualquer pessoa pelo painel; muda na hora na sala."],
  },
  {
    version: "1.11",
    date: "22/11/2026",
    changes: [
      "Na atualização automática você volta como estava: câmera ligada, microfone mudo ou sem ouvir.",
      "Quem transmite só a câmera também é atualizado sozinho. Tela continua esperando você parar.",
      "Administrador aprova contas novas sem sair da chamada (botão de escudo na barra, com aviso quando há alguém esperando).",
    ],
  },
  {
    version: "1.10",
    date: "22/11/2026",
    changes: [
      "Versão nova entra sozinha, também dentro da sala: a página recarrega e volta para a chamada, sem botão.",
      "Quem está transmitindo tela ou câmera só é atualizado ao parar de transmitir.",
    ],
  },
  {
    version: "1.9",
    date: "22/11/2026",
    changes: [
      "Música: barra de progresso para pular para qualquer parte, valendo para todos.",
      "Música: sincronização mais fina entre os aparelhos.",
      "Botão Novidades com o histórico de versões.",
    ],
  },
  {
    version: "1.8",
    date: "22/11/2026",
    changes: [
      "Música: peça pelo nome, sem precisar de link.",
      "Música: aceita link do Spotify (música, álbum ou playlist) e procura cada faixa no YouTube.",
      "Música: dá para tirar uma música da fila.",
    ],
  },
  {
    version: "1.7",
    date: "22/11/2026",
    changes: [
      "Música na sala: fila, pausar, pular e volume individual.",
      "Celular: ao voltar para o site, o som e o microfone são retomados sozinhos.",
    ],
  },
  {
    version: "1.6",
    date: "22/11/2026",
    changes: [
      "Administrador pode silenciar ou deixar alguém sem ouvir.",
      "Fechar a aba ou o navegador sai da sala na hora.",
      "Celular: minimizar o navegador mantém a chamada.",
    ],
  },
  {
    version: "1.5",
    date: "22/11/2026",
    changes: ["O app ganhou nome: Lounge.", "Volume geral da chamada, até 300%."],
  },
  {
    version: "1.4",
    date: "22/11/2026",
    changes: [
      "Mesma conta em dois aparelhos ao mesmo tempo (opcional, em Configurações → Perfil).",
      "Um aparelho liga e desliga o microfone do outro.",
      "Câmera com menos atraso.",
    ],
  },
  {
    version: "1.3",
    date: "22/11/2026",
    changes: [
      "Até 4 transmissões lado a lado, escolhidas com um clique.",
      "Interface adaptada para celular, em pé e deitado.",
    ],
  },
  {
    version: "1.2",
    date: "22/11/2026",
    changes: [
      "Botão para parar de assistir uma transmissão.",
      "Correção: amigos não se ouvem mais de volta quando alguém compartilha a tela inteira.",
    ],
  },
  {
    version: "1.1",
    date: "22/11/2026",
    changes: [
      "Volume por amigo (até 300%) e som da tela separado.",
      "Câmera, redução de ruído forte e sons de aviso.",
      "Ficar sem ouvir também desliga o microfone; ícones de mudo e surdo na lista.",
      "Sobreposição: janela pequena com quem está falando.",
      "O site se atualiza sozinho quando sai versão nova.",
      "Correção: abrir e fechar o chat não derruba mais a página.",
    ],
  },
  {
    version: "1.0",
    date: "22/11/2026",
    changes: [
      "Lançamento: contas sem email aprovadas pelo administrador.",
      "Sala de voz, chat e compartilhamento de tela com qualidade ajustável.",
      "Foto de perfil, cor de destaque e ajustes de desempenho.",
    ],
  },
];
