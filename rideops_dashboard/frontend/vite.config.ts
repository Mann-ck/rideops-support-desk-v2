import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { viteSingleFile } from "vite-plugin-singlefile";

// Serves /api/ai during `npm run dev`, using the same handler Vercel runs.
function devApi(): Plugin {
  return {
    name: "dev-api",
    configureServer(server) {
      const key = loadEnv("development", process.cwd(), "GROQ_").GROQ_API_KEY;
      if (key) process.env.GROQ_API_KEY = key;
      server.middlewares.use("/api/ai", async (req: any, res: any) => {
        const reply = (code: number, body: unknown) => {
          res.statusCode = code;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(body));
        };
        try {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          req.body = raw ? JSON.parse(raw) : {};
          res.status = (code: number) => ({ json: (body: unknown) => reply(code, body) });
          const path = "./api/ai.js";
          const { default: handler } = await import(/* @vite-ignore */ pathToFileURL(resolve(process.cwd(), path)).href);
          await handler(req, res);
        } catch {
          reply(500, { error: "Local AI endpoint failed." });
        }
      });
    },
  };
}

// SINGLE=1 npm run build  ->  one self-contained dist/index.html (no server, so no AI features).
const single = process.env.SINGLE === "1";

export default defineConfig({
  plugins: single ? [react(), viteSingleFile()] : [react(), devApi()],
});
