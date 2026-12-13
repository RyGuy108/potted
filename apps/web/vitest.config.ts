import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Next keeps JSX as written ("preserve"); tests that render components need the React 17+ transform.
  esbuild: { jsx: "automatic" },
  test: { setupFiles: ["./test/setup.ts"] },
});
