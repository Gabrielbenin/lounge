"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRoomInfo } from "@livekit/components-react";
import { setSettings, useSettings } from "@/lib/settings";
import { Icon, Volume, api } from "./ui";

type Item = { k: string; id: string; title: string; by: string };
type Music = { queue: Item[]; playing: boolean; pos: number; at: number };

export function parseMusic(metadata?: string): Music {
  try {
    return { queue: [], playing: false, pos: 0, at: 0, ...JSON.parse(metadata || "{}") };
  } catch {
    return { queue: [], playing: false, pos: 0, at: 0 };
  }
}

// Player oficial do YouTube, carregado só quando alguém usa a música.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let apiReady: Promise<any> | undefined;
function youtubeApi() {
  apiReady ??= new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    if (w.YT?.Player) return resolve(w.YT);
    w.onYouTubeIframeAPIReady = () => resolve(w.YT);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
  return apiReady;
}

// skew = relógio do servidor menos o deste aparelho, para todos tocarem no mesmo ponto.
export function MusicPanel({
  open,
  onClose,
  skew,
}: {
  open: boolean;
  onClose: () => void;
  skew: number;
}) {
  const s = useSettings();
  const { metadata } = useRoomInfo();
  const music = useMemo(() => parseMusic(metadata), [metadata]);
  const current = music.queue[0];
  const holder = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const player = useRef<any>(null);
  const loaded = useRef<string | undefined>(undefined); // chave da música carregada no player
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [drag, setDrag] = useState<number | null>(null); // posição enquanto arrasta a barra
  const syncRef = useRef(() => {});
  // O vídeo fica escondido (clicar nele dessincronizava). Se o navegador bloquear o som
  // automático, aparece um botão nosso para a pessoa liberar com um toque.
  const [stuck, setStuck] = useState(false);
  const stuckTicks = useRef(0);
  const playingRef = useRef(false);

  const act = useCallback(
    (action: string, extra?: object) =>
      api("/api/music", { action, ...extra }).then(
        () => setError(""),
        (e) => setError(e.message),
      ),
    [],
  );

  // Cria o player na primeira vez que há música ou que o painel abre; depois ele fica vivo
  // (mesmo com o painel fechado) para a música não parar.
  const armed = !!current || open;
  useEffect(() => {
    if (!armed || player.current) return;
    let dead = false;
    youtubeApi().then((YT) => {
      if (dead || !holder.current || player.current) return;
      const target = document.createElement("div");
      holder.current.append(target);
      player.current = new YT.Player(target, {
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1 },
        events: {
          onReady: () => setReady(true),
          // 0 = terminou. Erro (vídeo bloqueado) também passa para a próxima.
          onStateChange: (e: { data: number }) => {
            if (e.data === 0) act("ended", { k: loaded.current });
            // Começou a tocar: confere logo o ponto, sem esperar a próxima checagem.
            if (e.data === 1) setTimeout(() => syncRef.current(), 400);
          },
          onError: () => act("ended", { k: loaded.current }),
        },
      });
    });
    return () => {
      dead = true;
    };
  }, [armed, act]);
  useEffect(
    () => () => {
      player.current?.destroy?.();
      player.current = null;
    },
    [],
  );

  const key = current?.k;
  const videoId = current?.id;
  const sync = useCallback(() => {
    const p = player.current;
    if (!p || !ready) return;
    if (!key) {
      if (loaded.current) p.stopVideo();
      loaded.current = undefined;
      return;
    }
    const want = music.pos + (music.playing ? (Date.now() + skew - music.at) / 1000 : 0);
    if (loaded.current !== key) {
      loaded.current = key;
      if (music.playing) p.loadVideoById({ videoId, startSeconds: want });
      else p.cueVideoById({ videoId, startSeconds: want });
      return;
    }
    const state = p.getPlayerState(); // 1 tocando, 3 carregando
    if (music.playing) {
      // Carregando (3): não mexe, senão vira um vai-e-volta. Tolerância de 0,5 s:
      // menos que isso não se percebe, e corrigir demais causa engasgo.
      if (state !== 3 && Math.abs(p.getCurrentTime() - want) > 0.5) p.seekTo(want, true);
      if (state !== 1 && state !== 3) p.playVideo();
    } else {
      if (state === 1) p.pauseVideo();
      if (Math.abs(p.getCurrentTime() - want) > 0.5) p.seekTo(want, true);
    }
  }, [key, videoId, music.playing, music.pos, music.at, ready, skew]);
  syncRef.current = sync;
  playingRef.current = music.playing;

  // Sincroniza a cada mudança e confere o atraso a cada 3 s enquanto toca.
  useEffect(() => {
    sync();
    if (!music.playing) return;
    const timer = setInterval(sync, 3_000);
    return () => clearInterval(timer);
  }, [sync, music.playing]);

  useEffect(() => {
    if (ready) player.current?.setVolume(s.music);
  }, [ready, s.music]);

  // Barra de progresso: lê o ponto atual do player duas vezes por segundo.
  useEffect(() => {
    if (!ready || !key) return;
    const read = () => {
      setTime(player.current?.getCurrentTime?.() ?? 0);
      setDuration(player.current?.getDuration?.() ?? 0);
      const state = player.current?.getPlayerState?.(); // 1 tocando, 3 carregando
      stuckTicks.current = playingRef.current && state !== 1 && state !== 3 ? stuckTicks.current + 1 : 0;
      setStuck(stuckTicks.current >= 6); // ~3 s parado quando deveria tocar
    };
    read();
    const timer = setInterval(read, 500);
    return () => clearInterval(timer);
  }, [ready, key]);

  const commitSeek = () => {
    if (drag === null) return;
    act("seek", { pos: drag });
    setTime(drag);
    setDrag(null);
  };
  const clock = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

  return (
    <aside className="chat music" data-open={open} aria-label="Música" aria-hidden={!open}>
      <header>
        <h2>Música</h2>
        <button className="ghost" aria-label="Fechar música" onClick={onClose}>
          <Icon name="x" />
        </button>
      </header>
      <div className="music-body">
        <div className="music-player" ref={holder} data-empty={!current || undefined} />
        {current ? (
          <>
            <p className="music-title">
              {current.title}
              <small>pedida por {current.by}</small>
            </p>
            <div className="music-progress">
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.floor(duration))}
                step={1}
                value={Math.floor(drag ?? time)}
                aria-label="Ponto da música (muda para todos)"
                onChange={(e) => setDrag(Number(e.target.value))}
                onPointerUp={commitSeek}
                onKeyUp={commitSeek}
              />
              <span>
                <span>{clock(drag ?? time)}</span>
                <span>{clock(duration)}</span>
              </span>
            </div>
            {stuck && (
              <button className="primary wide" onClick={() => player.current?.playVideo()}>
                Toque aqui para ouvir a música
              </button>
            )}
            <div className="row">
              <button className="primary" onClick={() => act(music.playing ? "pause" : "resume")}>
                {music.playing ? "Pausar" : "Tocar"}
              </button>
              <button onClick={() => act("skip")}>Pular</button>
              <button className="ghost" onClick={() => act("stop")}>
                Parar tudo
              </button>
            </div>
            <small>Pausar, pular, parar e arrastar a barra valem para todos na sala.</small>
          </>
        ) : (
          <p className="muted">Nada tocando. Peça uma música abaixo e ela toca para todos na sala.</p>
        )}
        <Volume
          label="Volume da música (só para você)"
          max={100}
          value={s.music}
          onChange={(music) => setSettings({ music })}
        />
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            setBusy(true);
            act("add", { url: new FormData(form).get("url") })
              .then(() => form.reset())
              .finally(() => setBusy(false));
          }}
        >
          <input
            name="url"
            required
            placeholder="Nome da música ou link"
            aria-label="Nome da música ou link do YouTube ou Spotify"
            autoComplete="off"
          />
          <button disabled={busy}>{busy ? "Procurando" : "Adicionar"}</button>
        </form>
        <small>Vale nome da música, link do YouTube ou link do Spotify (música, álbum ou playlist).</small>
        {error && <p role="alert">{error}</p>}
        {music.queue.length > 1 && (
          <>
            <h3>Próximas</h3>
            <ol className="music-queue">
              {music.queue.slice(1).map((item) => (
                <li key={item.k}>
                  <span>
                    {item.title} <small>{item.by}</small>
                  </span>
                  <button
                    className="ghost"
                    aria-label={`Tirar ${item.title} da fila`}
                    title="Tirar da fila"
                    onClick={() => act("remove", { k: item.k })}
                  >
                    <Icon name="x" />
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </aside>
  );
}
