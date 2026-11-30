"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  VideoTrack,
  useChat,
  useIsSpeaking,
  useLocalParticipant,
  useParticipantAttributes,
  useParticipants,
  useRoomContext,
  useRoomInfo,
  useTrackMutedIndicator,
  useTracks,
  type TrackReference,
} from "@livekit/components-react";
import { VoiceProcessor, setGate } from "@/lib/voice";
import {
  ConnectionState,
  DisconnectReason,
  LocalAudioTrack,
  createLocalAudioTrack,
  RemoteParticipant,
  RemoteTrackPublication,
  RoomEvent,
  VideoPreset,
  Track,
  VideoQuality,
  type Participant,
  type Room as LiveKitRoomType,
  type RoomOptions,
  type TrackPublication,
} from "livekit-client";
import {
  CAMERA,
  isMobile,
  live,
  setSettings,
  shareBitrate,
  takeResume,
  useSettings,
  type Share,
} from "@/lib/settings";
import { play, setSoundsEnabled } from "@/lib/sounds";
import { isDesktop, onHotkey, pressSpace, onOverlayClosed, sendOverlay, sendState, setOverlay } from "@/lib/desktop";
import { MusicPanel, parseMusic } from "./Music";
import { Avatar, Choice, Icon, Modal, Toggle, Volume, api } from "./ui";

const QUALITY = {
  auto: VideoQuality.HIGH, // o servidor ainda reduz sozinho se a internet não der conta
  medium: VideoQuality.MEDIUM,
  low: VideoQuality.LOW,
};

// A identidade na sala é "usuario#aparelho": a mesma conta pode estar em dois aparelhos.
const userOf = (identity: string) => identity.split("#")[0];
// No celular o som toca por elementos de áudio comuns (sem Web Audio), que seguem tocando
// com o navegador minimizado. O preço: lá o volume não passa de 100%.
// Marcado quando a pessoa sai de propósito (botão Sair, fechar a aba): aí não reconecta.
const leftOnPurpose = { value: false };
const cap = (volume: number) => (isMobile() ? Math.min(1, volume) : volume);
const nameOf = (p: Participant) => p.name || userOf(p.identity);
const keyOf = (t: TrackReference) => `${t.participant.identity}:${t.source}`;

// Redesenha o componente quando a sala emite um destes eventos.
function useRoomEvents(room: LiveKitRoomType, events: RoomEvent[]) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = room as any;
    events.forEach((e) => r.on(e, bump));
    return () => {
      events.forEach((e) => r.off(e, bump));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);
}

export default function Room({
  conn,
  onLeave,
  onSettings,
  notice,
  isAdmin,
  onAdmin,
  pending,
}: {
  isAdmin: boolean;
  onAdmin: () => void;
  pending: number; // contas esperando aprovação
  conn: { token: string; url: string; skew: number };
  onLeave: (kicked: boolean, lost: boolean) => void;
  onSettings: () => void;
  notice?: React.ReactNode;
}) {
  const s = useSettings();
  // Como a pessoa estava antes de uma atualização automática (vazio em entrada normal).
  const [resume] = useState(takeResume);
  // Lido só ao conectar: mudar as opções de voz vale na próxima entrada na sala.
  const options = useMemo<RoomOptions>(
    () => ({
      // A LiveKit sai da sala em todo pagehide, e o iPhone dispara isso ao apagar a tela.
      // Quem decide é o efeito de pagehide da sala (só sai quando a aba fecha de verdade).
      disconnectOnPageLeave: false,
      adaptiveStream: true, // não baixa vídeo que não está visível ou está pequeno
      dynacast: true, // não envia camadas que ninguém está assistindo
      // PC: permite volume acima de 100% por pessoa. Áudio fixo em 48 kHz: com a placa de som
      // em 96/192 kHz o Krisp recusava (NOT_SUPPORTED_SAMPLE_RATE) e o teclado passava.
      webAudioMix: isMobile()
        ? false
        : { audioContext: new AudioContext({ sampleRate: 48000, latencyHint: "interactive" }) },
      audioCaptureDefaults: {
        // shortcut: com o filtro forte (Krisp) o do navegador continua ligado como reserva,
        // caso o Krisp não carregue; desligar aqui se a voz soar abafada.
        noiseSuppression: s.noise !== "off",
        echoCancellation: s.echo,
        autoGainControl: s.gain,
      },
      publishDefaults: { dtx: true, red: true },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <LiveKitRoom
      className="room"
      token={conn.token}
      serverUrl={conn.url}
      connect
      // Apertar para falar (app de Windows): entra mudo, a tecla abre o microfone.
      audio={!resume.muted && !(isDesktop() && s.keys.ptt)}
      video={false}
      options={options}
      onDisconnected={(reason) => {
        const kicked =
          reason === DisconnectReason.PARTICIPANT_REMOVED ||
          reason === DisconnectReason.DUPLICATE_IDENTITY;
        // Caiu sem a pessoa pedir (tela do celular apagou, sistema congelou o navegador,
        // internet oscilou): a página volta sozinha para a sala.
        onLeave(kicked, !kicked && !leftOnPurpose.value && reason !== DisconnectReason.ROOM_DELETED);
        leftOnPurpose.value = false;
      }}
    >
      <Inside
        onSettings={onSettings}
        notice={notice}
        isAdmin={isAdmin}
        onAdmin={onAdmin}
        pending={pending}
        skew={conn.skew}
        resume={resume}
      />
    </LiveKitRoom>
  );
}

function Inside({
  onSettings,
  notice,
  isAdmin,
  onAdmin,
  pending,
  skew,
  resume,
}: {
  onSettings: () => void;
  onAdmin: () => void;
  pending: number;
  notice?: React.ReactNode;
  isAdmin: boolean;
  skew: number;
  resume: ReturnType<typeof takeResume>;
}) {
  const room = useRoomContext();
  const [musicOpen, setMusicOpen] = useState(false);
  const musicPlaying = parseMusic(useRoomInfo().metadata).playing;
  const s = useSettings();
  const { localParticipant, isMicrophoneEnabled, isScreenShareEnabled, isCameraEnabled } =
    useLocalParticipant();
  const people = useParticipants();
  const chat = useChat();
  const [deaf, setDeaf] = useState(false);
  const micBeforeDeaf = useRef(false);
  // O que a pessoa escolheu para o microfone. Serve para religar depois que o celular
  // corta o áudio do navegador (outro app tocando som), sem religar o que ela mesma desligou.
  const pttMode = () => isDesktop() && !!s.keys.ptt;
  const wantMic = useRef(!resume.muted && !pttMode());
  const pttBlocked = useRef(false); // atalho de silenciar no modo apertar para falar
  const [chatOpen, setChatOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [watching, setWatching] = useState("");
  const [seen, setSeen] = useState(0);
  const [error, setError] = useState("");
  const [pip, setPip] = useState<Window | null>(null);
  const [appOverlay, setAppOverlay] = useState(false);
  useEffect(() => onOverlayClosed(() => setAppOverlay(false)), []);
  // Fechou a sala com a sobreposição aberta: fecha ela junto.
  useEffect(
    () => () => {
      if (isDesktop()) setOverlay(false);
    },
    [],
  );

  useRoomEvents(room, [RoomEvent.ParticipantAttributesChanged]);

  // Celular não tem captura de tela no navegador: o botão some em vez de dar erro.
  const canShare = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

  // Só em desenvolvimento: deixa os testes publicarem vídeo falso pela sala.
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (process.env.NODE_ENV !== "production") (window as any).__room = room;
  }, [room]);

  const total = chat.chatMessages.length;
  useEffect(() => {
    if (chatOpen) setSeen(total);
  }, [chatOpen, total]);

  useEffect(() => {
    setSoundsEnabled(s.sounds);
  }, [s.sounds]);

  // Ordens do administrador (silenciar / deixar surdo). Só valem vindas do servidor:
  // mensagem de outro participante sempre chega com remetente e é ignorada.
  const deafRef = useRef(deaf);
  deafRef.current = deaf;
  const toggleDeafRef = useRef(toggleDeaf);
  toggleDeafRef.current = toggleDeaf;
  useEffect(() => {
    const onData = (payload: Uint8Array, from?: unknown, _kind?: unknown, topic?: string) => {
      if (from || topic !== "mod") return;
      const action = new TextDecoder().decode(payload);
      if (action === "mute" && room.localParticipant.isMicrophoneEnabled) {
        play("mute");
        wantMic.current = false;
        room.localParticipant.setMicrophoneEnabled(false);
        setError("O administrador silenciou seu microfone.");
      }
      if (action === "deafen" && !deafRef.current) {
        toggleDeafRef.current();
        setError("O administrador deixou você sem ouvir. Toque no fone para voltar.");
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);

  // Ao voltar para o site: retoma o som e religa o microfone se foi o sistema que cortou
  // (no celular, outro app tocando áudio tira o som e o microfone do navegador).
  useEffect(() => {
    const recover = () => {
      if (document.hidden) return;
      room.startAudio().catch(() => {});
      // (não religa enquanto assiste a própria tela: ali o microfone fica desligado de propósito)
      if (wantMic.current && !deafRef.current && micBeforeOwnScreen.current === null && !room.localParticipant.isMicrophoneEnabled)
        room.localParticipant.setMicrophoneEnabled(true).then(
          () => setError("Outro app tinha pegado o áudio. Seu microfone foi religado."),
          () => {},
        );
    };
    document.addEventListener("visibilitychange", recover);
    return () => document.removeEventListener("visibilitychange", recover);
  }, [room]);

  // Avisa a página como estou na sala: ela não recarrega por cima de uma transmissão de tela
  // e, ao recarregar, guarda câmera / mudo / surdo para eu voltar igual.
  useEffect(() => {
    Object.assign(live, {
      sharing: isScreenShareEnabled,
      camera: isCameraEnabled,
      muted: !isMicrophoneEnabled,
      deaf,
    });
    sendState({ inCall: true, muted: !isMicrophoneEnabled, deaf, sharing: isScreenShareEnabled });
    live.inCall = true;
    return () => {
      live.sharing = false;
      live.inCall = false;
    };
  }, [isScreenShareEnabled, isCameraEnabled, isMicrophoneEnabled, deaf]);
  useEffect(
    () => () => {
      sendState({ inCall: false, muted: false, deaf: false, sharing: false });
    },
    [],
  );

  // Atalhos globais do app de Windows: funcionam com o jogo em primeiro plano.
  const pttModeRef = useRef(pttMode);
  pttModeRef.current = pttMode;
  const toggleMicRef = useRef(toggleMic);
  toggleMicRef.current = toggleMic;
  useEffect(
    () =>
      onHotkey((action) => {
        const mic = (on: boolean) => {
          wantMic.current = on;
          room.localParticipant.setMicrophoneEnabled(on).catch(() => {});
        };
        if (action === "mute" && pttModeRef.current()) {
          // Apertar para falar: o microfone já fica fechado; silenciar trava a tecla de falar.
          pttBlocked.current = !pttBlocked.current;
          play(pttBlocked.current ? "mute" : "unmute");
          if (pttBlocked.current) mic(false);
        } else if (action === "mute") toggleMicRef.current();
        if (action === "deafen") toggleDeafRef.current();
        if (action === "ptt-up") {
          micBeforeDeaf.current = false; // ficar sem ouvir no meio da fala não reabre ao voltar
          mic(false);
        }
        if (action === "ptt-down" && !deafRef.current && !pttBlocked.current) mic(true);
      }),
    [room],
  );

  useEffect(() => {
    if (!pttMode()) return;
    let dead = false;
    const warm = async () => {
      if (dead || room.localParticipant.getTrackPublication(Track.Source.Microphone)) return;
      const track = await createLocalAudioTrack(room.options.audioCaptureDefaults);
      if (dead) return track.stop();
      await track.mute();
      await room.localParticipant.publishTrack(track, { source: Track.Source.Microphone });
    };
    if (room.state === ConnectionState.Connected) warm().catch(() => {});
    else room.once(RoomEvent.Connected, () => warm().catch(() => {}));
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  // Depois de uma atualização automática: volta surdo e com a câmera ligada, se estava assim.
  const restore = useRef(() => {
    if (resume.deaf) toggleDeaf();
    if (resume.camera) toggleCamera();
  });
  const restored = useRef(false);
  useEffect(() => {
    const run = () => {
      if (restored.current) return;
      restored.current = true;
      try {
        sessionStorage.removeItem("sala.resume");
      } catch {}
      restore.current();
    };
    if (room.state === ConnectionState.Connected) run();
    else room.once(RoomEvent.Connected, run);
    return () => {
      room.off(RoomEvent.Connected, run);
    };
  }, [room]);

  // Outros aparelhos desta mesma conta que estão na sala agora.
  const mine = userOf(localParticipant.identity);
  const myOthers = people.filter((p) => !p.isLocal && userOf(p.identity) === mine);

  // Deixa meu outro aparelho ligar ou desligar o microfone deste.
  useEffect(() => {
    room.registerRpcMethod("set-mic", async (data) => {
      // Só a mesma conta pode mexer no meu microfone.
      if (userOf(data.callerIdentity) !== userOf(room.localParticipant.identity))
        throw new Error("negado");
      wantMic.current = data.payload === "on";
      await room.localParticipant.setMicrophoneEnabled(data.payload === "on");
      return "ok";
    });
    // Controle remoto do administrador: o celular dele aperta espaço neste PC (app de Windows).
    room.registerRpcMethod("press-space", async (data) => {
      if (userOf(data.callerIdentity) !== userOf(room.localParticipant.identity) || !isDesktop())
        throw new Error("negado");
      await pressSpace();
      return "ok";
    });
    return () => {
      room.unregisterRpcMethod("set-mic");
      room.unregisterRpcMethod("press-space");
    };
  }, [room]);

  // Fechar a aba sai da sala na hora. Minimizar no celular mantém a chamada (para usar outros
  // apps); quem preferir sair ao minimizar liga a opção, que espera 20 s antes de sair.
  // Se o sistema matar o navegador sem avisar, o servidor derruba em ~20 s.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const leave = () => {
      leftOnPurpose.value = true;
      room.disconnect();
    };
    // persisted = o navegador só congelou a página (iPhone faz isso ao apagar a tela); não é fechar.
    const onPageHide = (e: PageTransitionEvent) => {
      if (!e.persisted) leave();
    };
    const onVisibility = () => {
      clearTimeout(timer);
      if (document.hidden && s.leaveHidden && isMobile()) timer = setTimeout(leave, 20_000);
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [room, s.leaveHidden]);

  // Tela cheia: a barra de botões some depois de 2,5 s parado e volta ao mexer o mouse ou tocar.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      const wrap = document.querySelector<HTMLElement>(".stage-wrap");
      if (!wrap) return;
      delete wrap.dataset.idle;
      clearTimeout(timer);
      timer = setTimeout(() => {
        wrap.dataset.idle = "1";
      }, isMobile() ? 4000 : 2500);
    };
    // touchstart: no iPhone o toque no vídeo nem sempre gera pointerdown.
    const events = ["mousemove", "pointerdown", "touchstart", "keydown"];
    events.forEach((e) => document.addEventListener(e, wake));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => document.removeEventListener(e, wake));
    };
  }, []);

  // Assistindo a tela de outro aparelho meu (com som): microfone daqui desligado, para não
  // captar o filme. Ao parar de assistir, volta como estava.
  const ownScreen = people.some(
    (p) => !p.isLocal && userOf(p.identity) === mine && watching.split(",").includes(p.identity),
  );
  const micBeforeOwnScreen = useRef<boolean | null>(null);
  useEffect(() => {
    const lp = room.localParticipant;
    if (ownScreen && micBeforeOwnScreen.current === null) {
      micBeforeOwnScreen.current = lp.isMicrophoneEnabled;
      if (lp.isMicrophoneEnabled) {
        lp.setMicrophoneEnabled(false).catch(() => {});
        setError("Microfone deste aparelho desligado enquanto você assiste a sua própria tela (evita eco).");
      }
    }
    if (!ownScreen && micBeforeOwnScreen.current !== null) {
      if (micBeforeOwnScreen.current && wantMic.current) lp.setMicrophoneEnabled(true).catch(() => {});
      micBeforeOwnScreen.current = null;
    }
  }, [ownScreen, room]);

  // Volume por amigo: voz e som da tela, guardados neste aparelho.
  const master = s.master / 100;
  const [limiterRetry, setLimiterRetry] = useState(0);
  useEffect(() => {
    let missing = false;
    for (const p of people) {
      if (!(p instanceof RemoteParticipant)) continue;
      const user = userOf(p.identity);
      // Som da tela: só recebe quem assiste. Volume 0 não basta: o iPhone ignora volume de áudio.
      const screenAudio = p.getTrackPublication(Track.Source.ScreenShareAudio);
      // Tela do meu outro aparelho (filme do PC no celular) também toca; o microfone deste aparelho
      // fica desligado enquanto isso (efeito abaixo), senão ele capta o filme e vira eco na chamada.
      const hearScreen = watching.split(",").includes(p.identity);
      if (screenAudio instanceof RemoteTrackPublication && screenAudio.isDesired !== hearScreen)
        screenAudio.setSubscribed(hearScreen);
      // Meu outro aparelho: mudo aqui, senão eu me ouviria.
      if (user === mine) {
        p.setVolume(0);
        p.setVolume(hearScreen ? cap(((s.screenVolumes[user] ?? 100) / 100) * master) : 0, Track.Source.ScreenShareAudio);
        continue;
      }
      // volume geral x volume da pessoa
      const volume = cap(((s.volumes[user] ?? 100) / 100) * master);
      const mic = p.getTrackPublication(Track.Source.Microphone)?.track;
      let makeup: number | undefined;
      try {
        makeup = mic && limit(mic, volume);
      } catch {
        // limitador falhou: a voz toca como antes
      }
      if (!mic && !isMobile()) missing = true;
      p.setVolume(volume / (makeup ?? 1));
      // Som da tela só toca para quem está assistindo aquela tela.
      p.setVolume(
        watching.split(",").includes(p.identity)
          ? cap(((s.screenVolumes[user] ?? 100) / 100) * master)
          : 0,
        Track.Source.ScreenShareAudio,
      );
    }
    // Faixa ainda não chegou ou o áudio ainda não foi liberado: tenta de novo.
    if (!missing) return;
    const timer = setTimeout(() => setLimiterRetry((n) => n + 1), 2_000);
    return () => clearTimeout(timer);
  }, [people, s.volumes, s.screenVolumes, master, watching, mine, limiterRetry]);

  // Sons de entrada, saída e de transmissão de tela.
  useEffect(() => {
    play("join");
    const joined = () => play("join");
    const left = () => play("leave");
    const shareOn = (pub: TrackPublication) =>
      pub.source === Track.Source.ScreenShare && play("shareOn");
    const shareOff = (pub: TrackPublication) =>
      pub.source === Track.Source.ScreenShare && play("shareOff");
    room
      .on(RoomEvent.ParticipantConnected, joined)
      .on(RoomEvent.ParticipantDisconnected, left)
      .on(RoomEvent.TrackPublished, shareOn)
      .on(RoomEvent.LocalTrackPublished, shareOn)
      .on(RoomEvent.TrackUnpublished, shareOff)
      .on(RoomEvent.LocalTrackUnpublished, shareOff);
    return () => {
      room
        .off(RoomEvent.ParticipantConnected, joined)
        .off(RoomEvent.ParticipantDisconnected, left)
        .off(RoomEvent.TrackPublished, shareOn)
        .off(RoomEvent.LocalTrackPublished, shareOn)
        .off(RoomEvent.TrackUnpublished, shareOff)
        .off(RoomEvent.LocalTrackUnpublished, shareOff);
    };
  }, [room]);

  // Quem está assistindo a minha tela: cada pessoa publica o atributo "watching".
  const watchers = isScreenShareEnabled
    ? people.filter((p) => !p.isLocal && p.attributes.watching?.split(",").includes(localParticipant.identity))
    : [];
  const watcherCount = useRef(0);
  useEffect(() => {
    if (watchers.length > watcherCount.current) play("viewerIn");
    if (watchers.length < watcherCount.current) play("viewerOut");
    watcherCount.current = watchers.length;
  }, [watchers.length]);

  useEffect(
    () => () => {
      pip?.close();
    },
    [pip],
  );

  const setAttr = (attributes: Record<string, string>) =>
    localParticipant.setAttributes(attributes).catch(() => {});

  function toggleMic() {
    const on = !isMicrophoneEnabled;
    wantMic.current = on;
    if (on && deaf) {
      setDeaf(false);
      setAttr({ deaf: "" });
    }
    play(on ? "unmute" : "mute");
    localParticipant.setMicrophoneEnabled(on).catch(() => setError("Sem acesso ao microfone."));
  }

  // Igual ao Discord: ficar surdo também desliga o microfone; voltar a ouvir devolve como estava.
  function toggleDeaf() {
    const next = !deaf;
    setDeaf(next);
    setAttr({ deaf: next ? "1" : "" });
    play(next ? "deafen" : "undeafen");
    if (next) {
      micBeforeDeaf.current = isMicrophoneEnabled;
      wantMic.current = false;
      if (isMicrophoneEnabled) localParticipant.setMicrophoneEnabled(false);
    } else if (micBeforeDeaf.current) {
      wantMic.current = true;
      localParticipant.setMicrophoneEnabled(true).catch(() => {});
    }
  }

  function toggleCamera() {
    setError("");
    const cam = CAMERA[s.camera];
    localParticipant
      .setCameraEnabled(
        !isCameraEnabled,
        { resolution: { width: cam.width, height: cam.height, frameRate: 30 } },
        // Câmera sempre em VP8 (padrão do WebRTC): H.264 por placa de vídeo segura quadros
        // e chegou a dar ~20 s de atraso. Em rede ruim, baixa a nitidez e mantém o tempo real.
        {
          videoCodec: "vp8",
          videoEncoding: { maxBitrate: cam.maxBitrate, maxFramerate: 30 },
          degradationPreference: "maintain-framerate",
        },
      )
      .catch(() => setError("Não deu para ligar a câmera. Confira a permissão do navegador."));
  }

  async function startShare() {
    setShareOpen(false);
    setError("");
    const { height, fps } = s.share;
    try {
      await localParticipant.setScreenShareEnabled(
        true,
        {
          // restrictOwnAudio: tira do som capturado o áudio desta aba (as vozes dos amigos),
          // senão eles se ouvem de volta ao compartilhar a tela inteira. Só Chrome/Edge recentes.
          // Sem filtros de voz: som de jogo passa limpo.
          audio: s.share.audio && {
            restrictOwnAudio: true,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          contentHint: s.share.hint,
          resolution: height
            ? { width: Math.round((height * 16) / 9), height, frameRate: fps }
            : { width: 3840, height: 2160, frameRate: fps },
        },
        {
          screenShareEncoding: { maxBitrate: shareBitrate(height, fps), maxFramerate: fps },
          videoCodec: s.codec,
          simulcast: s.simulcast,
          // Versão leve em 720p (o padrão era metade da resolução, borrado para quem a recebia).
          screenShareSimulcastLayers:
            height === 0 || height > 720
              ? [new VideoPreset(1280, 720, shareBitrate(720, fps), fps)]
              : undefined,
          // Jogo: em aperto, baixa um pouco dos dois em vez de travar a imagem.
          degradationPreference: s.share.hint === "motion" ? "balanced" : "maintain-resolution",
        },
      );
    } catch (e) {
      // NotAllowedError = a pessoa fechou a janela de escolha; não é erro.
      if ((e as Error).name !== "NotAllowedError")
        setError("Não deu para compartilhar a tela. Tente de novo.");
    }
  }

  // Janela flutuante sempre por cima (Chrome/Edge). Não cobre jogo em tela cheia exclusiva.
  async function openOverlay() {
    // No app de Windows: janela própria do app (a do Chrome não existe lá).
    if (isDesktop()) {
      setAppOverlay(!appOverlay);
      setOverlay(!appOverlay);
      return;
    }
    if (pip) return pip.close();
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const win: Window = await (window as any).documentPictureInPicture.requestWindow({
        width: 230,
        height: 330,
      });
      document
        .querySelectorAll('link[rel="stylesheet"], style')
        .forEach((node) => win.document.head.append(node.cloneNode(true)));
      win.document.documentElement.className = document.documentElement.className;
      win.document.documentElement.style.cssText = document.documentElement.style.cssText;
      win.document.documentElement.dataset.motion = document.documentElement.dataset.motion;
      win.document.title = "Lounge";
      win.addEventListener("pagehide", () => setPip(null));
      setPip(win);
    } catch {
      setError("Não deu para abrir a sobreposição.");
    }
  }

  const micLabel = isMicrophoneEnabled ? "Silenciar microfone" : "Ativar microfone";
  const deafLabel = deaf ? "Voltar a ouvir" : "Parar de ouvir (silencia o microfone também)";
  const camLabel = isCameraEnabled ? "Desligar câmera" : "Ligar câmera";
  const shareLabel = isScreenShareEnabled ? "Parar de compartilhar" : "Compartilhar tela";

  return (
    <>
      <RoomAudioRenderer muted={deaf} />
      {isMobile() && !deaf && <MobileScreenAudio watching={watching} />}
      <Voice />
      <People
        isAdmin={isAdmin}
        people={people}
        onWatch={(key) =>
          setPicked((now) => (now?.includes(key) ? now : [...(now ?? []), key].slice(-4)))
        }
      />
      <main className="stage-wrap" data-compact={s.hideBars || undefined}>
        <Stage picked={picked} onPick={setPicked} onWatching={setWatching} watchers={watchers} />
        {notice}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <StartAudio label="Clique para ativar o som" className="primary start-audio" />
        <nav className="dock" aria-label="Controles da sala">
          <button
            aria-pressed={!isMicrophoneEnabled}
            title={micLabel}
            aria-label={micLabel}
            onClick={toggleMic}
          >
            <Icon name="mic" off={!isMicrophoneEnabled} />
          </button>
          {myOthers.map((p) => (
            <RemoteMic key={p.identity} p={p} onError={setError} />
          ))}
          {isAdmin &&
            isMobile() &&
            myOthers
              .filter((p) => p.attributes.app)
              .map((p) => (
                <button
                  key={"space-" + p.identity}
                  className="remote-mic"
                  title="Apertar espaço no PC (pausar ou continuar o filme)"
                  aria-label="Apertar espaço no PC"
                  onClick={() =>
                    localParticipant
                      .performRpc({ destinationIdentity: p.identity, method: "press-space", payload: "" })
                      .catch(() => setError("Não deu para apertar espaço no PC."))
                  }
                >
                  <Icon name="play" />
                  <small>Espaço</small>
                </button>
              ))}
          <button aria-pressed={deaf} title={deafLabel} aria-label={deafLabel} onClick={toggleDeaf}>
            <Icon name="head" off={deaf} />
          </button>
          <button
            data-live={isCameraEnabled || undefined}
            title={camLabel}
            aria-label={camLabel}
            onClick={toggleCamera}
          >
            <Icon name="cam" off={!isCameraEnabled} />
          </button>
          <button
            data-live={isScreenShareEnabled || undefined}
            hidden={!canShare}
            title={shareLabel}
            aria-label={shareLabel}
            onClick={() =>
              isScreenShareEnabled
                ? localParticipant.setScreenShareEnabled(false)
                : setShareOpen(true)
            }
          >
            <Icon name="screen" />
          </button>
          {typeof window !== "undefined" && (isDesktop() || "documentPictureInPicture" in window) && (
            <button
              data-live={!!pip || appOverlay || undefined}
              title="Sobreposição: janela pequena por cima do jogo"
              aria-label="Sobreposição"
              onClick={openOverlay}
            >
              <Icon name="layers" />
            </button>
          )}
          <button
            data-live={musicPlaying || undefined}
            title="Música"
            aria-label="Música"
            aria-expanded={musicOpen}
            onClick={() => setMusicOpen(!musicOpen)}
          >
            <Icon name="music" />
          </button>
          <button
            data-dot={(!chatOpen && total > seen) || undefined}
            title="Chat"
            aria-label="Chat"
            aria-expanded={chatOpen}
            onClick={() => setChatOpen(!chatOpen)}
          >
            <Icon name="chat" />
          </button>
          {isAdmin && (
            <button
              data-dot={pending > 0 || undefined}
              title={pending > 0 ? `Painel: ${pending} esperando aprovação` : "Painel do administrador"}
              aria-label="Painel do administrador"
              onClick={onAdmin}
            >
              <Icon name="shield" />
            </button>
          )}
          <button title="Configurações" aria-label="Configurações" onClick={onSettings}>
            <Icon name="sliders" />
          </button>
          <button
            className="danger"
            title="Sair da sala"
            aria-label="Sair da sala"
            onClick={() => {
              play("leave");
              leftOnPurpose.value = true;
              room.disconnect();
            }}
          >
            <Icon name="leave" />
          </button>
          <button
            title="Esconder a barra e a faixa de transmissões"
            aria-label="Esconder a barra e a faixa de transmissões"
            onClick={() => setSettings({ hideBars: true })}
          >
            <Icon name="down" />
          </button>
        </nav>
        {s.hideBars && (
          <button
            className="bars-show"
            title="Mostrar a barra e a faixa de transmissões"
            aria-label="Mostrar a barra e a faixa de transmissões"
            onClick={() => setSettings({ hideBars: false })}
          >
            <Icon name="up" />
          </button>
        )}
      </main>
      <MusicPanel open={musicOpen} onClose={() => setMusicOpen(false)} skew={skew} />
      {chatOpen && <Chat chat={chat} onClose={() => setChatOpen(false)} />}
      {shareOpen && <ShareDialog onClose={() => setShareOpen(false)} onStart={startShare} />}
      {appOverlay && <AppOverlayFeed people={people} />}
      {pip &&
        createPortal(
          <ul className="overlay">
            {people.map((p) => (
              <li key={p.identity}>
                <PersonRow p={p} />
              </li>
            ))}
          </ul>,
          pip.document.body,
        )}
    </>
  );
}

// Botão extra na barra: o microfone do meu outro aparelho (PC ou celular) na mesma conta.
function RemoteMic({ p, onError }: { p: Participant; onError: (message: string) => void }) {
  const { localParticipant } = useLocalParticipant();
  const { isMuted } = useTrackMutedIndicator({ participant: p, source: Track.Source.Microphone });
  const { attributes } = useParticipantAttributes({ participant: p });
  const where = attributes?.device === "mobile" ? "celular" : "PC";
  const label = `${isMuted ? "Ativar" : "Silenciar"} o microfone do seu ${where}`;
  return (
    <button
      className="remote-mic"
      aria-pressed={isMuted}
      title={label}
      aria-label={label}
      onClick={() =>
        localParticipant
          .performRpc({
            destinationIdentity: p.identity,
            method: "set-mic",
            payload: isMuted ? "on" : "off",
          })
          .catch(() => onError(`Não deu para controlar o microfone do seu ${where}.`))
      }
    >
      <Icon name="mic" off={isMuted} />
      <small>{where === "PC" ? "PC" : "Cel"}</small>
    </button>
  );
}

// Tratamento do microfone (lib/voice.ts): Krisp, portão de sensibilidade e limitador de grito.
function Voice() {
  const s = useSettings();
  const { microphoneTrack } = useLocalParticipant();
  useEffect(() => {
    setGate(s.gateAuto, s.gate);
  }, [s.gateAuto, s.gate]);
  const track = microphoneTrack?.track;
  useEffect(() => {
    if (!(track instanceof LocalAudioTrack) || isMobile() || track.getProcessor()) return;
    track.setProcessor(new VoiceProcessor(s.noise === "krisp")).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track]);
  return null;
}

function People({
  people,
  onWatch,
  isAdmin,
}: {
  people: Participant[];
  onWatch: (key: string) => void;
  isAdmin: boolean;
}) {
  return (
    <aside className="people" aria-label="Pessoas na sala">
      <h2>
        Na sala <span>{people.length}</span>
      </h2>
      <ul>
        {people.map((p) => (
          <Person key={p.identity} p={p} onWatch={onWatch} isAdmin={isAdmin} />
        ))}
      </ul>
    </aside>
  );
}

const moderate = (identity: string, action: "mute" | "deafen") =>
  api("/api/moderate", { identity, action }).catch(() => {});

// Foto, nome e estado (falando, mudo, surdo, transmitindo). Usado na lista e na sobreposição.
function PersonRow({ p }: { p: Participant }) {
  const speaking = useIsSpeaking(p);
  const { isMuted } = useTrackMutedIndicator({ participant: p, source: Track.Source.Microphone });
  const { attributes } = useParticipantAttributes({ participant: p });
  const { localParticipant } = useLocalParticipant();
  // Mesma conta em outro aparelho: marca na lista para não parecer duas pessoas.
  const mineElsewhere = !p.isLocal && userOf(p.identity) === userOf(localParticipant.identity);
  return (
    <span className="person" data-speaking={speaking || undefined}>
      <Avatar username={userOf(p.identity)} name={nameOf(p)} version={p.metadata} />
      <span className="person-name">
        {nameOf(p)}
        {mineElsewhere ? (
          <small>você, no {attributes?.device === "mobile" ? "celular" : "PC"}</small>
        ) : (
          attributes?.device === "mobile" && <small>no celular</small>
        )}
      </span>
      {p.isScreenShareEnabled && (
        <span className="live" title="Transmitindo a tela">
          <Icon name="screen" />
        </span>
      )}
      {attributes?.deaf ? (
        <span className="off" title="Sem ouvir">
          <Icon name="head" off />
        </span>
      ) : (
        isMuted && (
          <span className="off" title="Microfone desligado">
            <Icon name="mic" off />
          </span>
        )
      )}
    </span>
  );
}

function Person({
  p,
  onWatch,
  isAdmin,
}: {
  p: Participant;
  onWatch: (key: string) => void;
  isAdmin: boolean;
}) {
  const s = useSettings();
  const { localParticipant } = useLocalParticipant();
  const [open, setOpen] = useState(false);
  const id = userOf(p.identity);
  // Eu mesmo (neste ou em outro aparelho): sem ajuste de volume.
  if (id === userOf(localParticipant.identity))
    return (
      <li className="person-wrap">
        <PersonRow p={p} />
      </li>
    );

  return (
    <li className="person-wrap">
      <button
        className="person-button"
        aria-expanded={open}
        title="Ajustar volume"
        onClick={() => setOpen(!open)}
      >
        <PersonRow p={p} />
      </button>
      {open && (
        <div className="person-menu">
          <Volume
            label="Voz"
            value={s.volumes[id] ?? 100}
            onChange={(v) => setSettings({ volumes: { ...s.volumes, [id]: v } })}
          />
          {isAdmin && (
            <div className="row">
              <button onClick={() => moderate(p.identity, "mute")}>
                <Icon name="mic" off /> Silenciar
              </button>
              <button onClick={() => moderate(p.identity, "deafen")}>
                <Icon name="head" off /> Deixar surdo
              </button>
            </div>
          )}
          {p.isScreenShareEnabled && (
            <>
              <Volume
                label="Som da tela"
                value={s.screenVolumes[id] ?? 100}
                onChange={(v) => setSettings({ screenVolumes: { ...s.screenVolumes, [id]: v } })}
              />
              <button onClick={() => onWatch(`${p.identity}:${Track.Source.ScreenShare}`)}>
                <Icon name="eye" /> Assistir tela
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

const MAX_PANES = 4;

const labelOf = (t: TrackReference) =>
  `${t.source === Track.Source.ScreenShare ? "Tela" : "Câmera"} de ${
    t.participant.isLocal ? "você" : nameOf(t.participant)
  }`;

// picked: null = automático (primeira tela); lista = o que a pessoa escolheu ver lado a lado.
function Stage({
  picked,
  onPick,
  onWatching,
  watchers,
}: {
  picked: string[] | null;
  onPick: (keys: string[] | null) => void;
  onWatching: (identities: string) => void;
  watchers: Participant[];
}) {
  const s = useSettings();
  const { localParticipant } = useLocalParticipant();
  const tracks = useTracks([Track.Source.ScreenShare, Track.Source.Camera]);
  const auto = tracks.find((t) => t.source === Track.Source.ScreenShare) ?? tracks[0];
  const shown = picked ? tracks.filter((t) => picked.includes(keyOf(t))) : auto ? [auto] : [];
  const shownKeys = shown.map(keyOf);
  const watching = shown
    .filter((t) => !t.participant.isLocal && t.source === Track.Source.ScreenShare)
    .map((t) => t.participant.identity)
    .join(",");

  // Tudo que a pessoa escolheu saiu do ar: volta ao automático para a próxima transmissão aparecer.
  const stale = !!picked?.length && !shown.length;
  useEffect(() => {
    if (stale) onPick(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);

  useEffect(() => {
    for (const t of tracks)
      if (t.publication instanceof RemoteTrackPublication)
        t.publication.setVideoQuality(QUALITY[s.receive]);
  }, [tracks, s.receive]);

  // Avisa a quem transmite que estou assistindo (som e contador do lado de lá).
  useEffect(() => {
    localParticipant.setAttributes({ watching }).catch(() => {});
    onWatching(watching);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localParticipant, watching]);

  if (!tracks.length)
    return (
      <div className="stage empty">
        <p>Ninguém está transmitindo agora.</p>
        <p className="muted">Use os botões de tela ou câmera na barra abaixo.</p>
      </div>
    );

  const toggle = (key: string) =>
    onPick(
      shownKeys.includes(key)
        ? shownKeys.filter((k) => k !== key)
        : [...shownKeys, key].slice(-MAX_PANES),
    );

  return (
    <div className="stage">
      {shown.length ? (
        <div className="panes" data-count={shown.length}>
          {shown.map((t) => (
            <Pane key={keyOf(t)} t={t} watchers={watchers} onHide={() => toggle(keyOf(t))} />
          ))}
        </div>
      ) : (
        <div className="stage-idle">
          <p>Você não está assistindo nada.</p>
          <p className="muted">Clique em uma transmissão abaixo para ver. Parado assim não gasta internet.</p>
        </div>
      )}
      {(tracks.length > 1 || !shown.length) && (
        <div className="strip-wrap">
          <p className="muted">
            Clique para mostrar ou esconder. Marque mais de uma para ver lado a lado.
          </p>
          <div className="strip" role="group" aria-label="Escolher o que assistir">
            {tracks.map((t) => {
              const on = shownKeys.includes(keyOf(t));
              return (
                <button key={keyOf(t)} aria-pressed={on} onClick={() => toggle(keyOf(t))}>
                  {/* Só câmeras mostram prévia: telas não escolhidas não gastam internet. */}
                  {t.source === Track.Source.Camera && !on ? (
                    <VideoTrack trackRef={t} />
                  ) : (
                    <Icon name={t.source === Track.Source.Camera ? "cam" : "screen"} />
                  )}
                  <span>{labelOf(t)}</span>
                  {on && <b className="check">na tela</b>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Pane({
  t,
  watchers,
  onHide,
}: {
  t: TrackReference;
  watchers: Participant[];
  onHide: () => void;
}) {
  const s = useSettings();
  const box = useRef<HTMLDivElement>(null);
  const id = userOf(t.participant.identity);
  const screen = t.source === Track.Source.ScreenShare;
  // A tela cheia é da área da chamada inteira, com a barra de botões por cima; data-full marca
  // qual transmissão aparece. Sem tela cheia do navegador (iPhone), a área cobre a tela pelo
  // CSS (data-fs): nada de mini player do vídeo, que travava e ficava sem botões.
  const fullscreen = () => {
    const wrap = box.current?.closest<HTMLElement>(".stage-wrap");
    if (!box.current || !wrap) return;
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (wrap.dataset.fs) {
      delete wrap.dataset.fs;
      delete box.current.dataset.full;
      return;
    }
    box.current.dataset.full = "1";
    const cover = () => {
      wrap.dataset.fs = "1";
    };
    if (!wrap.requestFullscreen) return cover();
    wrap
      .requestFullscreen({ navigationUI: "hide" })
      .then(() => {
        // Celular (Android): deita a tela sozinho, igual vídeo do YouTube.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (isMobile()) (window.screen.orientation as any)?.lock?.("landscape").catch(() => {});
      })
      .catch(cover);
  };
  useEffect(() => {
    // Saiu da tela cheia: o celular volta a girar livre.
    const onChange = () => {
      if (document.fullscreenElement) return;
      window.screen.orientation?.unlock?.();
      if (box.current) delete box.current.dataset.full;
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  return (
    <div className="stage-main" ref={box}>
      <VideoTrack trackRef={t} onDoubleClick={fullscreen} />
      <div className="stage-bar">
        <span>{labelOf(t)}</span>
        {t.participant.isLocal && screen && (
          <span className="watchers" title={watchers.map(nameOf).join(", ")}>
            <Icon name="eye" /> {watchers.length} assistindo
          </span>
        )}
        {!t.participant.isLocal && screen && (
          <Volume
            label="Som"
            value={s.screenVolumes[id] ?? 100}
            onChange={(v) => setSettings({ screenVolumes: { ...s.screenVolumes, [id]: v } })}
          />
        )}
        <button onClick={onHide} title="Tirar da tela">
          <Icon name="x" /> Esconder
        </button>
        <button aria-label="Tela cheia" title="Tela cheia" onClick={fullscreen}>
          <Icon name="expand" />
        </button>
      </div>
    </div>
  );
}

function Chat({ chat, onClose }: { chat: ReturnType<typeof useChat>; onClose: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const total = chat.chatMessages.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [total]);

  return (
    <aside className="chat" aria-label="Chat">
      <header>
        <h2>Chat</h2>
        <button className="ghost" aria-label="Fechar chat" onClick={onClose}>
          <Icon name="x" />
        </button>
      </header>
      <div className="chat-log" aria-live="polite">
        {total === 0 && (
          <p className="muted">
            Nenhuma mensagem ainda. As mensagens somem quando você sai da sala.
          </p>
        )}
        {chat.chatMessages.map((m) => (
          <p key={m.id ?? m.timestamp}>
            <b>{m.from?.name || m.from?.identity || "?"}</b>
            {m.message}
          </p>
        ))}
        <div ref={end} />
      </div>
      <form
        action={async (form) => {
          const text = String(form.get("text") ?? "").trim();
          if (text) await chat.send(text);
        }}
      >
        <input
          name="text"
          placeholder="Escreva uma mensagem"
          aria-label="Mensagem"
          autoComplete="off"
          maxLength={500}
        />
        <button className="primary" aria-label="Enviar mensagem">
          <Icon name="send" />
        </button>
      </form>
    </aside>
  );
}

function ShareDialog({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  const { share } = useSettings();
  const set = (patch: Partial<Share>) => setSettings({ share: { ...share, ...patch } });
  const { height, fps } = share;

  return (
    <Modal title="Compartilhar tela" onClose={onClose}>
      <Choice
        label="Resolução"
        value={share.height}
        options={[
          [480, "480p"],
          [720, "720p"],
          [1080, "1080p"],
          [1440, "1440p"],
          [0, "Original (máximo)"],
        ]}
        onChange={(height) => set({ height })}
      />
      <Choice
        label="Quadros por segundo"
        value={share.fps}
        options={[
          [15, "15"],
          [30, "30"],
          [60, "60"],
        ]}
        onChange={(fps) => set({ fps })}
      />
      <Choice
        label="Prioridade"
        value={share.hint}
        options={[
          ["motion", "Fluidez (jogos, vídeo)"],
          ["detail", "Nitidez (texto, código)"],
        ]}
        onChange={(hint) => set({ hint })}
      />
      <Toggle
        label="Transmitir o som da tela"
        checked={share.audio}
        onChange={(audio) => set({ audio })}
      />
      <p className="muted">
        Envio estimado: até {(shareBitrate(height, fps) / 1e6).toFixed(1)} Mbps da sua internet. Qualidade alta gasta mais da franquia
        grátis do servidor (50 GB por mês): 1080p 30 fps rende uns 3 filmes com a galera.
      </p>
      <button className="primary wide" onClick={onStart}>
        Compartilhar tela
      </button>
    </Modal>
  );
}

// Limitador de grito: um compressor por voz, antes do volume. Fala normal passa intacta;
// só os picos (grito, risada alta) são segurados, também com o volume acima de 100%.
// Devolve o ganho que o compressor acrescenta sozinho, para o volume descontar.
// Sem Web Audio (celular) devolve undefined e a voz fica como vem.
const limiters = new WeakMap<object, DynamicsCompressorNode>();
function limit(track: Track, volume: number) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = track as any;
  const context: AudioContext | undefined = t.audioContext;
  if (!context || !t.setWebAudioPlugins) return undefined;
  let node = limiters.get(track);
  if (!node || node.context !== context) {
    node = context.createDynamicsCompressor();
    node.knee.value = 6;
    node.ratio.value = 8;
    node.attack.value = 0.003;
    node.release.value = 0.15;
    limiters.set(track, node);
    t.setWebAudioPlugins([node]);
  }
  // Volume acima de 100% baixa o limite na mesma medida, para o pico não estourar depois.
  const threshold = Math.max(-40, -10 - 20 * Math.log10(Math.max(1, volume)));
  node.threshold.value = threshold;
  // Medido no Chrome com joelho 6 e razão 8: ganho automático = 0,52 dB por dB de limite, menos 1,1.
  return 10 ** ((0.52 * -threshold - 1.1) / 20);
}

// Manda para a sobreposição do app quem está na sala e quem está falando, a cada mudança.
function AppOverlayFeed({ people }: { people: Participant[] }) {
  const room = useRoomContext();
  useRoomEvents(room, [
    RoomEvent.ActiveSpeakersChanged,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.ParticipantAttributesChanged,
    RoomEvent.LocalTrackPublished,
    RoomEvent.TrackPublished,
    RoomEvent.TrackUnpublished,
  ]);
  const list = people.map((p) => ({
    name: nameOf(p),
    speaking: p.isSpeaking,
    muted: !p.isMicrophoneEnabled,
    deaf: !!p.attributes.deaf,
    sharing: p.isScreenShareEnabled,
  }));
  const key = JSON.stringify(list);
  useEffect(() => {
    sendOverlay(JSON.parse(key));
  }, [key]);
  return null;
}

// Celular: o som das transmissões que estou assistindo passa por um controle de volume próprio.
// O iPhone ignora o volume do <audio>, então sem isso o filme não abaixava nem pelo controle.
// Quando alguém da chamada fala (fora os meus aparelhos), o filme abaixa um pouco e volta
// depois, como no Discord. Se o áudio do navegador estiver travado, deixa o <audio> normal tocar.
function MobileScreenAudio({ watching }: { watching: string }) {
  const room = useRoomContext();
  const s = useSettings();
  const latest = useRef({ watching, s });
  latest.current = { watching, s };
  useEffect(() => {
    const ctx = new AudioContext();
    const chains = new Map<string, { media: MediaStreamTrack; source: AudioNode; gain: GainNode }>();
    // <audio> que o LiveKit criou para aquele som (para silenciar enquanto toca por aqui).
    const elementsOf = (media: MediaStreamTrack) =>
      [...document.querySelectorAll("audio")].filter((el) =>
        (el.srcObject as MediaStream | null)?.getAudioTracks().some((t) => t.id === media.id),
      );
    const resume = () => {
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    };
    document.addEventListener("pointerdown", resume);
    resume();
    const mine = userOf(room.localParticipant.identity);
    const tick = () => {
      const { watching, s } = latest.current;
      const ids = watching.split(",");
      const live = new Set<string>();
      const talking = [...room.remoteParticipants.values()].some(
        (p) => p.isSpeaking && userOf(p.identity) !== mine,
      );
      for (const p of room.remoteParticipants.values()) {
        const track = p.getTrackPublication(Track.Source.ScreenShareAudio)?.track;
        if (!track || !ids.includes(p.identity)) continue;
        // Chave pelo som em si: ao voltar a assistir, o LiveKit entrega um som novo.
        const media = track.mediaStreamTrack;
        const key = media.id;
        live.add(key);
        let chain = chains.get(key);
        if (!chain) {
          const source = ctx.createMediaStreamSource(new MediaStream([media]));
          const gain = ctx.createGain();
          source.connect(gain).connect(ctx.destination);
          chain = { media, source, gain };
          chains.set(key, chain);
        }
        const running = ctx.state === "running";
        // Toca por aqui só com o áudio liberado; senão o <audio> de sempre continua tocando.
        elementsOf(media).forEach((el) => {
          el.muted = running;
        });
        const volume = Math.min(2, ((s.screenVolumes[userOf(p.identity)] ?? 100) / 100) * (s.master / 100));
        // Abaixa rápido quando alguém fala; volta devagar.
        chain.gain.gain.setTargetAtTime(volume * (talking ? 0.35 : 1), ctx.currentTime, talking ? 0.08 : 0.5);
      }
      for (const [key, chain] of chains) {
        if (live.has(key)) continue;
        chain.source.disconnect();
        chain.gain.disconnect();
        elementsOf(chain.media).forEach((el) => {
          el.muted = false;
        });
        chains.delete(key);
      }
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (process.env.NODE_ENV !== "production") (window as any).__screenAudio = { ctx, chains };
    const timer = setInterval(tick, 200);
    return () => {
      clearInterval(timer);
      document.removeEventListener("pointerdown", resume);
      for (const chain of chains.values())
        elementsOf(chain.media).forEach((el) => {
          el.muted = false;
        });
      ctx.close().catch(() => {});
    };
  }, [room]);
  return null;
}
