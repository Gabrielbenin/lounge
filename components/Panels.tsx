"use client";

import { useEffect, useRef, useState } from "react";
import { onMicLevel, type MicLevel } from "@/lib/voice";
import { comboFrom, comboLabel, getAutostart, isDesktop, sendKeys, setAutostart } from "@/lib/desktop";
import { useMediaDeviceSelect } from "@livekit/components-react";
import { CHANGELOG } from "@/lib/changelog";
import { DEFAULTS, setSettings, useSettings } from "@/lib/settings";
import type { User } from "@/lib/server";
import { Avatar, Choice, Modal, Toggle, Volume, api } from "./ui";

// Corta no centro e reduz para 128px: a foto fica com poucos KB.
async function toAvatar(file: File) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const side = Math.min(image.width, image.height);
  canvas
    .getContext("2d")!
    .drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 128, 128);
  return canvas.toDataURL("image/webp", 0.85);
}

export function SettingsDialog({
  me,
  inRoom,
  onClose,
  onSaved,
}: {
  me: User;
  inRoom: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const s = useSettings();
  const [status, setStatus] = useState("");

  async function save(patch: object) {
    setStatus("");
    try {
      await api("/api/me", patch);
      onSaved();
      setStatus(
        inRoom && !("kick_others" in patch)
          ? "Salvo. Os outros veem ao você entrar na sala de novo."
          : "Salvo.",
      );
    } catch (e) {
      setStatus((e as Error).message);
    }
  }

  return (
    <Modal title="Configurações" onClose={onClose}>
      <section>
        <h3>Perfil</h3>
        <div className="profile">
          <Avatar username={me.username} name={me.display_name} version={me.avatar_at} size={64} />
          <div>
            <label className="button">
              Trocar foto
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file)
                    await toAvatar(file).then(
                      (avatar) => save({ avatar }),
                      () => setStatus("Não deu para ler essa imagem. Tente outra."),
                    );
                }}
              />
            </label>
            {me.avatar_at && (
              <button className="ghost" onClick={() => save({ avatar: null })}>
                Remover foto
              </button>
            )}
          </div>
        </div>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            save({ display_name: new FormData(e.currentTarget).get("name") });
          }}
        >
          <label className="field">
            Nome que os outros veem
            <input name="name" defaultValue={me.display_name} maxLength={32} required />
          </label>
          <button>Salvar nome</button>
        </form>
        <Toggle
          label="Ao entrar por outro aparelho, sair dos demais"
          hint="Desligado: você fica na sala pelo PC e pelo celular ao mesmo tempo, e um controla o microfone do outro."
          checked={me.kick_others}
          onChange={(kick_others) => save({ kick_others })}
        />
        <p className="muted" role="status">
          {status}
        </p>
      </section>

      <section>
        <h3>Voz</h3>
        <Volume
          label="Volume da chamada (todos os amigos)"
          value={s.master}
          onChange={(master) => setSettings({ master })}
        />
        {inRoom && <MicSelect />}
        <Choice
          label="Redução de ruído"
          value={s.noise}
          options={[
            ["krisp", "Forte"],
            ["browser", "Básica"],
            ["off", "Desligada"],
          ]}
          hint="A forte corta teclado, cliques, ventilador e som de jogo vazando do fone."
          onChange={(noise) => setSettings({ noise })}
        />
        <Sensitivity inRoom={inRoom} />
        <Toggle
          label="No celular, sair da sala ao minimizar o navegador"
          hint="Desligado: a chamada continua enquanto você usa outros apps. Fechar a aba sempre sai da sala."
          checked={s.leaveHidden}
          onChange={(leaveHidden) => setSettings({ leaveHidden })}
        />
        <Toggle
          label="Sons de aviso"
          hint="Entrar, sair, silenciar, transmitir."
          checked={s.sounds}
          onChange={(sounds) => setSettings({ sounds })}
        />
        <Toggle label="Cancelar eco" checked={s.echo} onChange={(echo) => setSettings({ echo })} />
        <Toggle
          label="Ajustar volume do microfone sozinho"
          checked={s.gain}
          onChange={(gain) => setSettings({ gain })}
        />
        {inRoom && (
          <p className="muted">Ruído, eco e volume automático valem ao entrar na sala de novo.</p>
        )}
      </section>

      <AppSection />

      <section>
        <h3>Desempenho e internet</h3>
        <Choice
          label="Qualidade das telas que você assiste"
          value={s.receive}
          options={[
            ["auto", "Automática"],
            ["medium", "Média"],
            ["low", "Baixa"],
          ]}
          hint="Baixa gasta menos internet e menos processador."
          onChange={(receive) => setSettings({ receive })}
        />
        <Choice
          label="Qualidade da sua câmera"
          value={s.camera}
          options={[
            [480, "480p"],
            [720, "720p"],
            [1080, "1080p"],
          ]}
          hint="720p é o equilíbrio. 1080p pede internet e PC bons. Vale ao religar a câmera."
          onChange={(camera) => setSettings({ camera })}
        />
        <Choice
          label="Formato da sua transmissão"
          value={s.codec}
          options={[
            ["h264", "H.264 (mais leve no PC)"],
            ["vp9", "VP9 (gasta menos internet)"],
          ]}
          onChange={(codec) => setSettings({ codec })}
        />
        <Toggle
          label="Enviar também uma versão leve da sua tela"
          hint="Quem tem internet fraca recebe a versão menor. Usa um pouco mais do seu PC e upload."
          checked={s.simulcast}
          onChange={(simulcast) => setSettings({ simulcast })}
        />
        <Toggle
          label="Animações"
          hint="Desligue em aparelhos mais fracos."
          checked={s.motion}
          onChange={(motion) => setSettings({ motion })}
        />
      </section>

      <section>
        <h3>Aparência</h3>
        <div className="row">
          <label className="field color">
            Cor de destaque
            <input
              type="color"
              value={s.accent}
              onChange={(e) => setSettings({ accent: e.target.value })}
            />
          </label>
          <button className="ghost" onClick={() => setSettings({ accent: DEFAULTS.accent })}>
            Voltar ao azul padrão
          </button>
        </div>
      </section>
    </Modal>
  );
}

function MicSelect() {
  const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({
    kind: "audioinput",
  });
  return (
    <label className="field">
      Microfone
      <select value={activeDeviceId} onChange={(e) => setActiveMediaDevice(e.target.value)}>
        {devices.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || "Microfone"}
          </option>
        ))}
      </select>
    </label>
  );
}

type Row = { username: string; display_name: string; approved: boolean; is_admin: boolean };

export function AdminDialog({ onClose }: { onClose: () => void }) {
  const [users, setUsers] = useState<Row[]>();
  const [error, setError] = useState("");

  const load = () =>
    api<{ users: Row[] }>("/api/admin").then(
      (d) => setUsers(d.users),
      (e) => setError(e.message),
    );
  useEffect(() => {
    load();
  }, []);

  const act = (username: string, action: "approve" | "remove") =>
    api("/api/admin", { username, action }).then(load, (e) => setError(e.message));

  const pending = users?.filter((u) => !u.approved) ?? [];
  const members = users?.filter((u) => u.approved) ?? [];

  return (
    <Modal title="Painel do administrador" onClose={onClose}>
      {error && <p role="alert">{error}</p>}
      <section>
        <h3>Esperando aprovação</h3>
        {users && pending.length === 0 && (
          <p className="muted">Ninguém esperando. Quem criar conta aparece aqui.</p>
        )}
        <ul className="users">
          {pending.map((u) => (
            <li key={u.username}>
              <span>{u.username}</span>
              <button className="primary" onClick={() => act(u.username, "approve")}>
                Aprovar
              </button>
              <button className="ghost" onClick={() => act(u.username, "remove")}>
                Recusar
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>Membros</h3>
        <ul className="users">
          {members.map((u) => (
            <li key={u.username}>
              <span>
                {u.display_name} <small>{u.username}</small>
              </span>
              <button
                className="ghost"
                onClick={() => {
                  const name = prompt(`Novo nome para ${u.username}`, u.display_name);
                  if (name?.trim())
                    api("/api/admin", { username: u.username, action: "rename", name }).then(
                      load,
                      (e) => setError(e.message),
                    );
                }}
              >
                Renomear
              </button>
              <button
                className="ghost"
                onClick={() => {
                  const password = prompt(`Senha nova para ${u.username} (pelo menos 8 caracteres)`);
                  if (password)
                    api("/api/admin", { username: u.username, action: "password", password }).then(
                      () => alert(`Senha de ${u.username} trocada. Passe a senha nova para ${u.display_name}.`),
                      (e) => setError(e.message),
                    );
                }}
              >
                Trocar senha
              </button>
              {u.is_admin ? (
                <small>administrador</small>
              ) : (
                <button
                  className="ghost"
                  onClick={() =>
                    confirm(`Remover a conta de ${u.username}? Não dá para desfazer.`) &&
                    act(u.username, "remove")
                  }
                >
                  Remover
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="muted">
          Alguém esqueceu a senha? Remova a conta e peça para a pessoa criar outra.
        </p>
      </section>
    </Modal>
  );
}

export function NotesDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Novidades" onClose={onClose}>
      {CHANGELOG.map((entry) => (
        <section key={entry.version}>
          <h3>
            Versão {entry.version} <small>{entry.date}</small>
          </h3>
          <ul className="notes">
            {entry.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </section>
      ))}
    </Modal>
  );
}

// Sensibilidade do microfone, como no Discord: abaixo da linha o microfone fica fechado.
// A barra mostra o seu som ao vivo; verde = os amigos estão te ouvindo.
function Sensitivity({ inRoom }: { inRoom: boolean }) {
  const s = useSettings();
  const [mic, setMic] = useState<MicLevel | null>(null);
  useEffect(() => onMicLevel(setMic), []);
  const width = (db: number) => `${Math.max(0, Math.min(100, db + 100))}%`;
  const value = s.gateAuto ? Math.round(mic?.threshold ?? -50) : s.gate;
  return (
    <div className="sens">
      <Toggle
        label="Sensibilidade do microfone automática"
        hint="O microfone só abre quando você fala. Corta som de jogo e barulho de fundo entre as falas."
        checked={s.gateAuto}
        onChange={(gateAuto) => setSettings({ gateAuto, gate: value })}
      />
      <label className="volume">
        <span>
          Sensibilidade <b>{value} dB</b>
        </span>
        <span className="sens-meter" data-open={mic?.open || undefined}>
          <i style={{ width: width(mic?.level ?? -100) }} />
          <input
            type="range"
            min={-100}
            max={0}
            step={1}
            value={value}
            disabled={s.gateAuto}
            onChange={(e) => setSettings({ gate: Number(e.target.value) })}
          />
        </span>
      </label>
      <small className="muted">
        {!inRoom
          ? "Entre na sala para ver seu microfone na barra."
          : !mic
            ? "Medidor só no computador."
            : s.gateAuto
              ? "Fale normal e veja a barra ficar verde."
              : "Arraste para a direita se o som do jogo abre o microfone; para a esquerda se cortar sua voz."}
      </small>
    </div>
  );
}

// Só no app de Windows: atalhos globais e abrir junto com o Windows.
function AppSection() {
  const s = useSettings();
  const [desktop, setDesktop] = useState(false);
  const [autostart, setAuto] = useState(false);
  const [recording, setRecording] = useState<Name | null>(null);
  useEffect(() => {
    setDesktop(isDesktop());
    if (isDesktop()) getAutostart().then(setAuto);
  }, []);
  // Enquanto grava, os atalhos ficam desligados no app: apertar o atalho atual não silencia ninguém.
  const keysRef = useRef(s.keys);
  keysRef.current = s.keys;
  useEffect(() => {
    if (!isDesktop()) return;
    sendKeys(recording ? { mute: "", deafen: "", ptt: "" } : keysRef.current);
  }, [recording]);
  if (!desktop) return null;
  // A mesma tecla não fica em duas ações: a outra perde o atalho.
  const setKey = (name: Name) => (combo: string) => {
    const keys = { ...s.keys };
    for (const other of Object.keys(keys) as Name[]) if (combo && keys[other] === combo) keys[other] = "";
    keys[name] = combo;
    setSettings({ keys });
    setRecording(null);
  };
  const rec = (name: Name) => ({
    recording: recording === name,
    onRecord: (on: boolean) => setRecording(on ? name : null),
  });
  return (
    <section>
      <h3>Aplicativo</h3>
      <p className="muted">Os atalhos funcionam em qualquer lugar do Windows, até dentro do jogo.</p>
      <KeyRecorder label="Silenciar microfone" value={s.keys.mute} onChange={setKey("mute")} {...rec("mute")} />
      <KeyRecorder label="Parar de ouvir" value={s.keys.deafen} onChange={setKey("deafen")} {...rec("deafen")} />
      <KeyRecorder
        label="Apertar para falar"
        hint="Com uma tecla aqui, você entra mudo e só fala enquanto segura. Vale ao entrar na sala."
        value={s.keys.ptt}
        onChange={setKey("ptt")}
        {...rec("ptt")}
      />
      <Toggle
        label="Abrir junto com o Windows"
        hint="Abre escondido no ícone perto do relógio."
        checked={autostart}
        onChange={(on) => {
          setAuto(on);
          setAutostart(on);
        }}
      />
    </section>
  );
}

// Botão que grava um atalho: clica, aperta a tecla (ou botão lateral do mouse). Esc cancela.
type Name = "mute" | "deafen" | "ptt";

function KeyRecorder({
  label,
  hint,
  value,
  onChange,
  recording,
  onRecord,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (combo: string) => void;
  recording: boolean;
  onRecord: (on: boolean) => void;
}) {
  const setRecording = onRecord;
  useEffect(() => {
    if (!recording) return;
    const done = (combo: string | null) => {
      if (combo !== null) onChange(combo);
    };
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") return setRecording(false);
      done(comboFrom(e));
    };
    const onMouse = (e: MouseEvent) => {
      const combo = comboFrom(e);
      if (combo === null) return;
      e.preventDefault();
      done(combo);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onMouse, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onMouse, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);
  return (
    <div className="key-row">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button className={recording ? "primary" : undefined} onClick={() => setRecording(!recording)}>
        {recording ? "Aperte a tecla…" : comboLabel(value)}
      </button>
      {value && !recording && (
        <button className="ghost" aria-label={"Tirar atalho de " + label} onClick={() => onChange("")}>
          Tirar
        </button>
      )}
    </div>
  );
}
