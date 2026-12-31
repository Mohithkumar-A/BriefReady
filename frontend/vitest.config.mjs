import path from "node:path";
import { defineConfig } from "vitest/config";

const at = (p) => path.resolve(import.meta.dirname, p);

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": at("src"),
      // The guard that keeps server code out of the browser has no meaning in tests.
      "server-only": at("node_modules/server-only/empty.js"),
    },
  },
});
