import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  base: "./",
  server: { cors: true, port: 5173 },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        background: resolve(__dirname, "background.html"),
        overlay: resolve(__dirname, "overlay.html"),
        audioHost: resolve(__dirname, "audio-host.html"),
        tokenFx: resolve(__dirname, "token-fx.html"),
      },
    },
  },
});
