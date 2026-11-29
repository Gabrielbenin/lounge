// Publica uma versão nova do app de Windows. Os apps instalados se atualizam sozinhos.
//
// Uso (na pasta desktop/):  node --env-file=../.env.local release.mjs 0.1.3 "O que mudou"
//
// 1. Troca a versão em Cargo.toml, tauri.conf.json e package.json.
// 2. Compila o instalador assinado (chave em %USERPROFILE%\.tauri\lounge-updater.key,
//    senha em TAURI_SIGNING_PRIVATE_KEY_PASSWORD no .env.local).
// 3. Cria a versão "desktop-v<versão>" no GitHub com Lounge-Setup.exe e latest.json.
// O link de download do site e o atualizador apontam para a versão mais recente.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const [version, notes = "Melhorias no app."] = process.argv.slice(2).filter((a) => a !== "--agora");
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) throw new Error("use: release.mjs 0.1.3 \"o que mudou\"");
if (!process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD) throw new Error("falta TAURI_SIGNING_PRIVATE_KEY_PASSWORD no .env.local");

const here = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, "$1");
const tauri = path.join(here, "src-tauri");
const edit = (file, from, to) => {
  const text = fs.readFileSync(file, "utf8");
  if (!from.test(text)) throw new Error(`versão não encontrada em ${file}`);
  fs.writeFileSync(file, text.replace(from, to));
};
edit(path.join(tauri, "Cargo.toml"), /^version = "[^"]+"/m, `version = "${version}"`);
edit(path.join(tauri, "tauri.conf.json"), /"version": "[^"]+"/, `"version": "${version}"`);
edit(path.join(here, "package.json"), /"version": "[^"]+"/, `"version": "${version}"`);

// Compilador GNU (MinGW) e Rust no PATH, como em desktop/README.md.
const mingw = path.join(
  process.env.LOCALAPPDATA,
  "Microsoft/WinGet/Packages/BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe/mingw64/bin",
);
const env = {
  ...process.env,
  PATH: [path.join(os.homedir(), ".cargo/bin"), mingw, process.env.PATH].join(path.delimiter),
  TAURI_SIGNING_PRIVATE_KEY: path.join(os.homedir(), ".tauri/lounge-updater.key"),
};
execFileSync("npx", ["tauri", "build"], { cwd: here, env, stdio: "inherit", shell: true });

// Só publica com a sala vazia: apps antigos (0.1.2 e 0.1.3) reinstalam na hora, mesmo em chamada.
// "--agora" pula a espera.
if (!process.argv.includes("--agora")) {
  const require = createRequire(path.join(here, "../package.json"));
  const { RoomServiceClient } = require("livekit-server-sdk");
  const rooms = new RoomServiceClient(
    process.env.LIVEKIT_URL.replace(/^wss?:/, "https:"),
    process.env.LIVEKIT_API_KEY,
    process.env.LIVEKIT_API_SECRET,
  );
  for (;;) {
    const people = await rooms.listParticipants("sala").catch(() => []);
    if (!people.length) break;
    console.log(`${new Date().toLocaleTimeString()} sala com ${people.length}: esperando esvaziar para publicar`);
    await new Promise((r) => setTimeout(r, 60_000));
  }
}

const bundle = path.join(tauri, "target/release/bundle/nsis");
const setup = path.join(bundle, `Lounge_${version}_x64-setup.exe`);
const signature = fs.readFileSync(`${setup}.sig`, "utf8").trim();
const tag = `desktop-v${version}`;
const out = fs.mkdtempSync(path.join(os.tmpdir(), "lounge-release-"));
fs.copyFileSync(setup, path.join(out, "Lounge-Setup.exe"));
fs.writeFileSync(
  path.join(out, "latest.json"),
  JSON.stringify(
    {
      version,
      notes,
      pub_date: new Date().toISOString(),
      platforms: {
        "windows-x86_64": {
          signature,
          url: `https://github.com/Gabrielbenin/lounge/releases/download/${tag}/Lounge-Setup.exe`,
        },
      },
    },
    null,
    2,
  ),
);
execFileSync(
  "gh",
  [
    "release", "create", tag,
    path.join(out, "Lounge-Setup.exe"), path.join(out, "latest.json"),
    "-R", "Gabrielbenin/lounge", "--latest",
    "--title", `Lounge para Windows ${version}`,
    "--notes", `${notes}\n\nO app instalado se atualiza sozinho. Para instalar pela primeira vez, baixe **Lounge-Setup.exe**.`,
  ],
  { stdio: "inherit" },
);
console.log(`publicado ${tag}`);
