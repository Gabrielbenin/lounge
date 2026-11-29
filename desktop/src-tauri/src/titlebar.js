// Barra de título do Lounge (a janela não tem a do Windows). Injetada em toda página da janela
// principal. Fica fora do <body> (o React do site não mexe nela) e reserva a altura pela variável
// --titlebar, que o site usa no layout. Em tela cheia (F11 ou botão) a barra some e reaparece
// com o mouse no topo.
(() => {
  if (window.top !== window || window.__loungeTitlebar) return;
  window.__loungeTitlebar = true;
  const H = 32;
  const call = (action) =>
    window.__TAURI_INTERNALS__ ? window.__TAURI_INTERNALS__.invoke("window_action", { action }) : Promise.resolve(false);
  let full = false;
  let bar;
  const icon = (d) =>
    `<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.1">${d}</svg>`;
  const ICONS = {
    min: icon('<path d="M2 6.5h8"/>'),
    full: icon('<path d="M1.5 4.5v-3h3M7.5 1.5h3v3M10.5 7.5v3h-3M4.5 10.5h-3v-3"/>'),
    max: icon('<rect x="2" y="2" width="8" height="8" rx="1"/>'),
    close: icon('<path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/>'),
  };
  const css = `
    :root { --titlebar: ${H}px; }
    #lounge-titlebar {
      position: fixed; inset: 0 0 auto 0; height: ${H}px; z-index: 2147483000;
      display: flex; align-items: stretch; user-select: none;
      background: #070c17; border-bottom: 1px solid rgb(255 255 255 / 0.05);
      font: 12px/1 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: #8d9bb4;
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #lounge-titlebar .lt-title { flex: 1; display: flex; align-items: center; gap: 8px; padding-left: 12px; }
    #lounge-titlebar .lt-logo { display: flex; align-items: end; gap: 2px; height: 11px; }
    #lounge-titlebar .lt-logo i { width: 2.5px; border-radius: 2px; background: #6ea8ff; }
    #lounge-titlebar button {
      all: unset; width: 46px; display: grid; place-items: center; color: #9fb0c8; cursor: default;
      transition: background-color 0.15s, color 0.15s;
    }
    #lounge-titlebar button:hover { background: rgb(255 255 255 / 0.07); color: #e6edf7; }
    #lounge-titlebar button:active { background: rgb(255 255 255 / 0.12); }
    #lounge-titlebar button.lt-close:hover { background: #d93a3f; color: #fff; }
    html.lounge-full { --titlebar: 0px; }
    html.lounge-full #lounge-titlebar { transform: translateY(-100%); }
    html.lounge-full.lounge-peek #lounge-titlebar { transform: none; }
  `;
  function setFull(value) {
    full = !!value;
    document.documentElement.classList.toggle("lounge-full", full);
    document.documentElement.classList.remove("lounge-peek");
  }
  function mount() {
    if (document.getElementById("lounge-titlebar")) return;
    const style = document.createElement("style");
    style.textContent = css;
    bar = document.createElement("div");
    bar.id = "lounge-titlebar";
    bar.innerHTML = `
      <div class="lt-title"><span class="lt-logo"><i style="height:6px"></i><i style="height:11px"></i><i style="height:8px"></i></span>Lounge</div>
      <button data-a="minimize" title="Minimizar">${ICONS.min}</button>
      <button data-a="fullscreen" title="Tela cheia (F11)">${ICONS.full}</button>
      <button data-a="maximize" title="Maximizar">${ICONS.max}</button>
      <button data-a="close" class="lt-close" title="Fechar (a chamada continua no ícone perto do relógio)">${ICONS.close}</button>`;
    bar.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      if (e.detail === 2) call("maximize");
      else call("drag");
    });
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      call(b.dataset.a).then((r) => b.dataset.a === "fullscreen" && setFull(r));
    });
    bar.addEventListener("mouseleave", () => document.documentElement.classList.remove("lounge-peek"));
    document.documentElement.append(style, bar);
    call("state").then(setFull);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
  addEventListener(
    "keydown",
    (e) => {
      if (e.key === "F11") {
        e.preventDefault();
        call("fullscreen").then(setFull);
      }
    },
    true,
  );
  // Tela cheia: mouse no topo mostra a barra.
  addEventListener("mousemove", (e) => {
    if (full && e.clientY <= 3) document.documentElement.classList.add("lounge-peek");
  });
})();
