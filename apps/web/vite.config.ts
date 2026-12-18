import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Ports mirror packages/shared/src/constants/ports.ts (filled in a later part;
// refactor to import from @hds/shared once that file has content).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host:"127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
      },
    },
  },
});