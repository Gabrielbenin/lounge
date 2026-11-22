@AGENTS.md

# Lounge

Discord particular do Gabriel e dos amigos: voz, chat, tela, câmera, música. No ar em https://sala.vitrinii.com.br.

Leia só o documento que a tarefa pede:

- [docs/ARQUITETURA.md](docs/ARQUITETURA.md) — pilha, mapa de arquivos, como cada recurso funciona.
- [docs/OPERACAO.md](docs/OPERACAO.md) — publicar, variáveis, banco, testar, conta de teste.
- [docs/ARMADILHAS.md](docs/ARMADILHAS.md) — erros que já aconteceram e limites conhecidos. Leia antes de mexer em `Room.tsx`, `Music.tsx` ou em efeitos React.
- [docs/PENDENCIAS.md](docs/PENDENCIAS.md) — o que está em aberto.

## Regras do dono

- Ele delega tudo: construir, testar, publicar, mexer em Vercel e Supabase. Peça só o que faltar (chaves vão no `.env.local`, nunca no chat).
- Respostas curtas em português: o que mudou, o que foi testado, o que não foi.
- Toda publicação com mudança visível ganha uma entrada no topo de `lib/changelog.ts` (versão seguinte, data do dia).
- Teste local usa a sala `teste` (`LIVEKIT_ROOM=teste`), nunca a sala dos amigos. Contas de teste são removidas ao final.
- Interface simples, "até para qualquer burro": um clique, texto claro em português.
