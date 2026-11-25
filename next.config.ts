import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cloud Run 用に最小依存のサーバをビルド(.next/standalone に server.js＋必要な node_modules だけ trace)。
  output: "standalone",
  // 開発サーバーへ Tailscale 経由(スマホ実機)でアクセスするための許可。本番ビルドには影響しない。
  allowedDevOrigins: ["*.tailb116ef.ts.net"],
};

export default nextConfig;
