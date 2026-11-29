# Operação

## Publicar

```powershell
npx next build
```

```powershell
vercel --prod --yes
```

Domínio `sala.vitrinii.com.br` já está ligado ao projeto `sala` (escopo `vitrinii`). Nada é publicado por git; o repositório tem só o commit inicial.

Antes de publicar: entrada nova no topo de `lib/changelog.ts`. Depois de publicar, os amigos recebem a versão sozinhos em até 1 minuto.

## App de Windows

Mudanças só no site chegam no app sozinhas. Mudança em `desktop/` pede instalador novo: preparar o PC, gerar, testar e publicar estão em [desktop/README.md](../desktop/README.md).

## Variáveis

`.env.local` (fora do git): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_APP_JWT`, `SESSION_SECRET`, mais `LIVEKIT_ROOM=teste` só local. As 7 primeiras estão no ambiente de produção da Vercel. Nunca imprima os valores.

## Banco

Projeto Supabase "Vitrinii" (ref `mnswuhctaoquidpwerua`), compartilhado com o site do dono. Mexa só em `public.sala_users` e no papel `sala_app`. Esquema em `supabase/schema.sql`.

## Testar

- Servidor local: preview `sala` em `.claude/launch.json` (`npm run dev`, porta 3000).
- Conta de teste: `node --env-file=.env.local scripts/testuser.mjs criar` (admin `teste_claude` e amigo `teste_claude2`); `remover` ao final.
- Dentro da sala, `window.__room` dá acesso à sala em desenvolvimento.
- O navegador de teste não tem microfone, câmera nem captura de tela reais; Krisp, celulares de verdade e busca de música a partir da Vercel só se confirmam com o dono.
- `npm test` cobre só `lib/crypto.ts`.
