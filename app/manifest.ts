import type { MetadataRoute } from "next";

// Instalar na Tela de Início (celular): abre sem a barra do navegador, como um app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lounge",
    short_name: "Lounge",
    start_url: "/",
    display: "standalone",
    background_color: "#060a13",
    theme_color: "#060a13",
    icons: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
}
