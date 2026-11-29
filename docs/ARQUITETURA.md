# Arquitetura

## Pilha

- Next.js 16 (App Router, Turbopack, `cacheComponents: true`), React 19. Leia `node_modules/next/dist/docs/` antes de escrever código Next. `tsconfig` em ES2017 (sem flag `s` em regex; use `[\s\S]`).
- LiveKit Cloud: `livekit-client`, `@livekit/components-react`, `livekit-server-sdk`, `@livekit/krisp-noise-filter`. Sala `sala` em produção, `teste` local.
- Supabase: projeto existente "Vitrinii". Tabela `public.sala_users`. O app usa um papel isolado `sala_app` (JWT próprio em `SUPABASE_APP_JWT` + chave anon); RLS só libera esse papel, e ele não enxerga as tabelas do site.
- Hospedagem: Vercel, projeto `sala`, escopo `vitrinii`.

## Arquivos

| Arquivo | O que tem |
|---|---|
| `lib/crypto.ts` | senha (scrypt), cookie de sessão assinado (`sala_session`). Teste: `npm test`. |
| `lib/server.ts` | `db()`, `currentUser()`, sessão, `ROOM`, `rooms()` (RoomServiceClient). |
| `lib/settings.ts` | configurações por aparelho (`localStorage` `sala.settings`), `useSettings`, `setSettings`, `deviceId`, `isMobile`, estado para retomar após recarregar. |
| `lib/voice.ts` | tratamento do microfone antes de enviar: Krisp, portão de sensibilidade (AudioWorklet), limitador de grito. Teste: `npm test`. |
| `lib/sounds.ts` | sons de aviso. |
| `lib/music-search.ts` | busca no YouTube e leitura de link do Spotify (raspagem). |
| `lib/changelog.ts` | novidades mostradas no saguão. |
| `app/api/*` | `auth`, `me`, `avatar/[username]`, `admin`, `token`, `version`, `moderate`, `music`. |
| `app/page.tsx` | login, tela de espera, saguão, entrada na sala, checagem de versão. |
| `components/Room.tsx` | a sala: barra de botões, pessoas, palco (até 4 transmissões), chat, diálogo de compartilhar. |
| `components/Music.tsx` | painel e player de música. |
| `components/Panels.tsx` | Configurações, Administração, Novidades. |
| `components/ui.tsx` | `api`, `Icon`, `Volume`, `Avatar`, `Modal`, `Choice`, `Toggle`. |
| `app/globals.css` | todo o estilo. |
| `supabase/schema.sql` | tabela, papel e políticas. |
| `lib/desktop.ts` | ponte com o app de Windows: detecção, atalhos, estado da bandeja, iniciar com o Windows, `DESKTOP_LATEST`. |
| `desktop/` | app de Windows (Tauri 2, Rust). Veja `desktop/README.md`. |

## Como funciona

- **Contas**: sem email. Primeira conta vira administrador; as outras esperam aprovação. Bloqueio após 10 erros de senha em 15 min; no máximo 20 contas pendentes.
- **Identidade na sala**: `usuario#aparelho`. `userOf(identity)` devolve o usuário. Atributos do participante: `device`, `deaf`, `watching`.
- **Mesma conta em dois aparelhos**: opcional (`kick_others`). Um aparelho controla o microfone do outro por RPC `set-mic`, só entre aparelhos do mesmo usuário.
- **Moderação**: ordens do administrador saem do servidor (`sendData`, tópico `mod`). O cliente só obedece dados sem remetente.
- **Música**: estado na metadata da sala `{queue:[{k,id,title,by}],playing,pos,at}`. Cada cliente toca num player do YouTube escondido e acerta o ponto pelo relógio do servidor (tolerância 0,5 s, checagem a cada 3 s).
- **Atualização automática**: `NEXT_PUBLIC_BUILD` = `VERCEL_URL`; o cliente consulta `/api/version` a cada 60 s, recarrega e volta para a sala como estava. Quem transmite tela só recarrega ao parar.
- **Celular**: `webAudioMix` desligado (volume até 100%), chamada continua em segundo plano, som e microfone são retomados ao voltar para o site.
- **Microfone (só PC)**: `VoiceProcessor` encadeia Krisp, portão (abre só quando a pessoa fala; automático ou em dB) e limitador em -14 dBFS com ganho descontado: fala normal sai igual, grito sai no máximo ~-10 dBFS. Quem ouve também tem um limitador por voz (`limit` em `Room.tsx`).
- **Tela**: taxa em `shareBitrate` (1080p60 ≈ 9 Mbps), versão leve fixa em 720p, `degradationPreference` balanced para jogo.
- **App de Windows**: janela que abre o site no ar, então a interface atualiza a cada publicação; só mudança em `desktop/` pede instalador novo. Atalhos globais (mutar, ensurdecer, apertar para falar) por ganchos de baixo nível, comparando a tecla física, sem engolir a tecla. Bandeja, fechar só esconde, uma instância, iniciar com o Windows. O site detecta o app por `window.__LOUNGE_DESKTOP__`: seção "Aplicativo" nas Configurações só no app, link de download no saguão no navegador do PC e link de atualizar quando `DESKTOP_LATEST` é maior que a versão do app.
- **Câmera**: VP8, 720p padrão. A própria câmera frontal aparece espelhada só para quem a liga (CSS em `globals.css`).
