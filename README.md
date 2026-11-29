# Lounge

Discord particular para um grupo de amigos: sala de voz, chat, compartilhamento de tela, câmera e música sincronizada, no navegador do computador e do celular.

## O que tem

- Contas sem email, aprovadas pelo administrador (também de dentro da chamada).
- Voz com redução de ruído Krisp, sensibilidade do microfone em dB, limitador de grito e volume por amigo até 300%.
- Até 4 transmissões de tela ou câmera lado a lado, com qualidade e FPS ajustáveis.
- Música do YouTube tocando igual para todos, com fila, busca por nome e links do Spotify.
- Administrador silencia, deixa sem ouvir e renomeia pessoas na sala.
- App para Windows com atalhos globais de mutar, ensurdecer e apertar para falar que funcionam dentro do jogo ([desktop/README.md](desktop/README.md)).
- Atualização automática: versão nova entra sozinha e a pessoa volta para a chamada como estava.

O histórico de versões está em [CHANGELOG.md](CHANGELOG.md), e cada versão tem uma tag (`v1.0` a `v1.23`).

## Pilha

Next.js 16 e React 19 na Vercel, LiveKit Cloud para voz e vídeo, Supabase para as contas. Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Rodar

1. Crie `.env.local` com as variáveis listadas em [docs/OPERACAO.md](docs/OPERACAO.md).
2. Crie a tabela com [supabase/schema.sql](supabase/schema.sql).
3. Rode o servidor:

```powershell
npm install
```

```powershell
npm run dev
```

A primeira conta criada vira administrador.

## Sobre o histórico

O Git começou a ser usado na versão 1.18. O commit da 1.0 traz o código como estava na 1.18, e os commits de 1.1 a 1.17 registram as notas de cada versão. A partir da 1.18 os commits são os reais.
