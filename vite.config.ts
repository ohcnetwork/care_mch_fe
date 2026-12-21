import federation from "@originjs/vite-plugin-federation";
import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig } from "vite";

// The remote's graph is src/index.tsx (the manifest). index.html is the dev
// harness (`npm run dev`) and stays out of the production build.
export default defineConfig({
  plugins: [
    federation({
      name: "care_mch_fe", // must equal the plugin slug
      filename: "remoteEntry.js",
      exposes: { "./manifest": "./src/manifest.tsx" },
      // Every host singleton this plugin imports; a missing entry bundles a
      // second copy and breaks React hooks at runtime.
      shared: ["react", "react-dom", "react-i18next"],
    }),
    react(),
  ],
  build: {
    target: "es2022",
    cssCodeSplit: false,
    // Preload hints resolve against the host page's origin, where this
    // remote's chunks do not exist.
    modulePreload: false,
    rollupOptions: {
      input: { main: "./src/index.tsx" },
      output: { format: "esm" },
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  server: { port: 4192, host: "127.0.0.1" },
  preview: { port: 4193, host: "127.0.0.1", cors: true },
});
