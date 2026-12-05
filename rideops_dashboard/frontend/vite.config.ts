import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// SINGLE=1 npm run build  ->  one self-contained dist/index.html with the data inside,
// which can be opened from disk or hosted anywhere as a static page.
const single = process.env.SINGLE === "1";

export default defineConfig({
  plugins: single ? [react(), viteSingleFile()] : [react()],
});
