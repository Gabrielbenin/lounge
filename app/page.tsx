"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AdminDialog, NotesDialog, SettingsDialog } from "@/components/Panels";
import { CHANGELOG } from "@/lib/changelog";
import { Avatar, Icon, api } from "@/components/ui";
import { deviceId, isMobile, live, saveResume, useSettings } from "@/lib/settings";
import { DESKTOP_DOWNLOAD, desktopOutdated, isDesktop, sendKeys } from "@/lib/desktop";
import type { User } from "@/lib/server";

// A parte de voz e vídeo só é baixada quando a pessoa entra na sala.
const Room = dynamic(() => import("@/components/Room"), { ssr: false });

export default function Home() {
  const s = useSettings();
  const [me, setMe] = useState<User | null>();
  const [pending, setPending] = useState(0);
  const [conn, setConn] = useState<{ token: string; url: string; skew: number } | null>(null);
  const [panel, setPanel] = useState<"settings" | "admin" | "notes" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      api<{ user: User | null; pending?: number }>("/api/me").then(
        (d) => {
          setMe(d.user);
          setPending(d.pending ?? 0);
        },
        (e) => setError(e.message),
      ),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  // Admin dentro da sala: confere a cada 30 s se alguém criou conta e espera aprovação.
  const watchPending = !!me?.is_admin && !!conn;
  useEffect(() => {
    if (!watchPending) return;
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [watchPending, load]);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", s.accent);
    document.documentElement.dataset.motion = s.motion ? "on" : "off";
  }, [s.accent, s.motion]);

  const run = (job: Promise<unknown>) => job.catch((e) => setError(e.message));
  const join = () => {
    setError("");
    run(
      api("/api/token", { device: deviceId(), mobile: isMobile(), app: isDesktop() }).then((c) =>
        setConn({ ...c, skew: (c.now ?? Date.now()) - Date.now() }),
      ),
    );
  };

  // Versão nova publicada: fora da sala recarrega sozinho; na sala mostra um aviso.
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const check = () =>
      fetch("/api/version", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setStale(!!d.build && d.build !== process.env.NEXT_PUBLIC_BUILD))
        .catch(() => {});
    const timer = setInterval(check, 60_000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, []);
  const update = () => {
    if (conn) saveResume();
    location.reload();
  };
  // Recarrega sozinho, também dentro da sala (e volta para ela). Só espera quem está
  // transmitindo a tela, que perderia a transmissão: para essa pessoa fica o aviso.
  useEffect(() => {
    if (!stale) return;
    const tryReload = () => {
      // "sala.reloaded" impede recarregar em laço se o carimbo nunca bater.
      if (sessionStorage.getItem("sala.reloaded") || (conn && live.sharing)) return;
      sessionStorage.setItem("sala.reloaded", "1");
      if (conn) saveResume();
      location.reload();
    };
    tryReload();
    const timer = setInterval(tryReload, 5_000);
    return () => clearInterval(timer);
  }, [stale, conn]);
  useEffect(() => {
    if (!stale) sessionStorage.removeItem("sala.reloaded");
  }, [stale]);

  // App de Windows: manda os atalhos globais escolhidos nas Configurações.
  const keys = useSettings().keys;
  useEffect(() => {
    if (isDesktop()) sendKeys(keys);
  }, [keys]);

  // Depois de "Atualizar agora" dentro da sala, volta para ela sozinho.
  const approved = me?.approved;
  useEffect(() => {
    if (!approved || !sessionStorage.getItem("sala.rejoin")) return;
    sessionStorage.removeItem("sala.rejoin");
    join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approved]);
  // Conexão caiu sem a pessoa sair: volta como estava (mudo, câmera) assim que a tela estiver à vista.
  const lastRejoin = useRef(0);
  const rejoin = () => {
    // Se a sala nem conecta, não fica tentando em laço: no máximo uma volta automática a cada 15 s.
    if (Date.now() - lastRejoin.current < 15_000) return setError("A conexão caiu. Entre na sala de novo.");
    lastRejoin.current = Date.now();
    saveResume();
    sessionStorage.removeItem("sala.rejoin");
    const go = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", go);
      join();
    };
    document.addEventListener("visibilitychange", go);
    go();
  };
  const logout = () => run(api("/api/auth", { action: "logout" }).then(load));

  if (me === undefined)
    return <main className="center">{error ? <p role="alert">{error}</p> : <p className="muted">Carregando</p>}</main>;

  if (me === null) return <Auth onDone={load} />;

  if (!me.approved)
    return (
      <main className="center">
        <div className="card">
          <h1>Conta criada</h1>
          <p>
            Falta o dono da sala aprovar <b>{me.username}</b>. Avise ele e volte aqui depois.
          </p>
          <button className="primary wide" onClick={load}>
            Verificar de novo
          </button>
          <button className="ghost wide" onClick={logout}>
            Sair da conta
          </button>
        </div>
      </main>
    );

  const panels = (
    <>
      {panel === "settings" && (
        <SettingsDialog me={me} inRoom={!!conn} onClose={() => setPanel(null)} onSaved={load} />
      )}
      {panel === "notes" && <NotesDialog onClose={() => setPanel(null)} />}
      {panel === "admin" && (
        <AdminDialog
          onClose={() => {
            setPanel(null);
            load();
          }}
        />
      )}
    </>
  );

  if (conn)
    return (
      <>
        <Room
          isAdmin={me.is_admin}
          onAdmin={() => setPanel("admin")}
          pending={pending}
          conn={conn}
          onLeave={(kicked, lost) => {
            setConn(null);
            if (lost) rejoin();
            if (kicked) setError("Você entrou na sala por outro aparelho, então este saiu.");
          }}
          onSettings={() => setPanel("settings")}
          notice={
            stale && (
              <p className="notice" role="status">
                Saiu uma versão nova. Atualiza sozinho quando você parar de transmitir a tela.{" "}
                <button className="primary" onClick={update}>
                  Atualizar agora
                </button>
              </p>
            )
          }
        />
        {panels}
      </>
    );

  return (
    <main className="center">
      <div className="card lobby">
        <Avatar username={me.username} name={me.display_name} version={me.avatar_at} size={88} />
        <h1>{me.display_name}</h1>
        <button
          className="primary wide"
          onClick={join}
        >
          Entrar na sala
        </button>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button onClick={() => setPanel("settings")}>
            <Icon name="sliders" /> Configurações
          </button>
          {me.is_admin && (
            <button onClick={() => setPanel("admin")} data-dot={pending > 0 || undefined}>
              <Icon name="shield" /> Painel{pending > 0 && ` (${pending})`}
            </button>
          )}
          <button onClick={() => setPanel("notes")}>Novidades (v{CHANGELOG[0].version})</button>
          <button className="ghost" onClick={logout}>
            Sair da conta
          </button>
        </div>
        <DesktopLink />
      </div>
      {panels}
    </main>
  );
}

function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const creating = mode === "register";

  return (
    <main className="center">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setBusy(true);
          setError("");
          try {
            await api("/api/auth", {
              action: mode,
              username: form.get("username"),
              password: form.get("password"),
            });
            onDone();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="brand">Lounge</p>
        <h1>{creating ? "Criar conta" : "Entrar"}</h1>
        {creating && (
          <p className="muted">
            Sem email. Depois de criar, o dono da sala precisa aprovar sua conta.
          </p>
        )}
        <label className="field">
          Usuário
          <input
            name="username"
            required
            minLength={3}
            maxLength={20}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label className="field">
          Senha
          <input
            name="password"
            type="password"
            required
            minLength={creating ? 8 : 1}
            autoComplete={creating ? "new-password" : "current-password"}
          />
        </label>
        {creating && (
          <p className="muted">Guarde a senha: sem email não há como recuperar.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary wide" disabled={busy}>
          {creating ? "Criar conta" : "Entrar"}
        </button>
        <button
          type="button"
          className="ghost wide"
          onClick={() => {
            setMode(creating ? "login" : "register");
            setError("");
          }}
        >
          {creating ? "Já tenho conta" : "Criar uma conta"}
        </button>
      </form>
    </main>
  );
}

// Link do app de Windows no saguão (só no computador, fora do app) e aviso de app desatualizado.
function DesktopLink() {
  const [where, setWhere] = useState<"web" | "old" | "none">("none");
  useEffect(() => {
    setWhere(isMobile() ? "none" : desktopOutdated() ? "old" : isDesktop() ? "none" : "web");
  }, []);
  const [copied, setCopied] = useState(false);
  if (where === "none") return null;
  // Um comando no PowerShell baixa, instala em silêncio e abre (sem o aviso do Windows).
  const command = "irm https://sala.vitrinii.com.br/instalar.ps1 | iex";
  return (
    <div className="desktop-install">
      <p>
        {where === "web"
          ? "App para Windows: atalho de mutar dentro do jogo e sobreposição."
          : "Saiu uma versão nova do app. Instale por cima:"}
      </p>
      <ol>
        <li>Aperte Windows + R, digite powershell e Enter.</li>
        <li>Cole o comando abaixo e aperte Enter.</li>
      </ol>
      <div className="row">
        <code>{command}</code>
        <button
          onClick={() =>
            navigator.clipboard.writeText(command).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <a href={DESKTOP_DOWNLOAD}>ou baixe o instalador</a>
    </div>
  );
}
