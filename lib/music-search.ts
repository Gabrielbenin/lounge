// Acha música sem chave de API: lê a página pública de busca do YouTube e a página pública
// de incorporação do Spotify (só nomes de faixas; o áudio sempre toca pelo player do YouTube).
// shortcut: depende do HTML desses sites; se parar de achar, trocar pela YouTube Data API
// (precisa de chave do Google) e pela Web API do Spotify.
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Accept-Language": "pt-BR,pt;q=0.9",
  Cookie: "CONSENT=YES+1",
};

const page = (url: string) =>
  fetch(url, { headers: HEADERS })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");

export async function searchYouTube(query: string): Promise<{ id: string; title: string } | null> {
  const html = await page(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
  );
  const json = /var ytInitialData = (\{[\s\S]*?\});<\/script>/.exec(html)?.[1];
  if (!json) return null;

  let found: { id: string; title: string } | null = null;
  // Procura o primeiro vídeo em qualquer ponto da resposta (o caminho exato muda com o tempo).
  const walk = (node: unknown) => {
    if (found || !node || typeof node !== "object") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const video = (node as any).videoRenderer;
    const title = video?.title?.runs?.[0]?.text;
    // lengthText ausente = transmissão ao vivo; pula.
    if (/^[\w-]{11}$/.test(video?.videoId ?? "") && title && video.lengthText) {
      found = { id: video.videoId, title: String(title).slice(0, 100) };
      return;
    }
    for (const child of Object.values(node)) walk(child);
  };
  try {
    walk(JSON.parse(json));
  } catch {
    return null;
  }
  return found;
}

// Link de música, álbum ou playlist do Spotify -> lista de "título artista".
// Devolve null se o texto não é link do Spotify e [] se não deu para ler (ex.: playlist privada).
export async function spotifyTracks(link: string): Promise<string[] | null> {
  const match =
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|playlist|album)\/([A-Za-z0-9]{22})/.exec(link);
  if (!match) return null;
  const html = await page(`https://open.spotify.com/embed/${match[1]}/${match[2]}`);
  const json = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html)?.[1];
  try {
    const entity = JSON.parse(json ?? "").props.pageProps.state.data.entity;
    const name = (title: unknown, artist: unknown) => `${title ?? ""} ${artist ?? ""}`.trim();
    if (Array.isArray(entity.trackList))
      return entity.trackList
        .map((t: { title?: string; subtitle?: string }) => name(t.title, t.subtitle))
        .filter(Boolean);
    const artists = (entity.artists ?? []).map((a: { name?: string }) => a.name).join(" ");
    return [name(entity.title ?? entity.name, artists)].filter(Boolean);
  } catch {
    return [];
  }
}
