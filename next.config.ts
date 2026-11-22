import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Carimbo do build: o site compara com /api/version para saber se saiu versão nova.
  // VERCEL_URL é único por deploy e igual em todos os processos do build.
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_URL ?? "local" },
};

export default nextConfig;
