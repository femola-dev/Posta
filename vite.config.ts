import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

import { toolcraftAppDefaultsPlugin } from "./scripts/toolcraft-app-defaults-plugin.mjs";
import { loadToolcraftRendererVitePlugins } from "./scripts/toolcraft-renderer-vite-plugins.mjs";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
// `npm run build:deploy`: the latest app only, without the frozen copies in public/builds.
const deployBuild = process.env.VITE_POSTA_DEPLOY === "1";
const headersFile = path.join(rootDir, "public", "_headers");
const toolcraftServerIdentityPath = "/.toolcraft/server-identity.json";
const testDependencyRoot = process.env.TOOLCRAFT_TEST_DEPENDENCY_ROOT;

function readHtmlAppTitle(source: string): string | null {
  const appTitleMeta = source
    .match(/<meta\b[^>]*>/gi)
    ?.find((tag) => tag.match(/\bname\s*=\s*["']toolcraft-app-title["']/i));

  return appTitleMeta?.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] ?? null;
}

async function createToolcraftServerIdentity() {
  const indexSource = await fs.readFile(path.join(rootDir, "index.html"), "utf8");

  return {
    appTitle: readHtmlAppTitle(indexSource),
    root: await fs.realpath(rootDir),
  };
}

function toolcraftServerIdentityPlugin(): Plugin {
  function handleIdentityRequest(
    request: IncomingMessage,
    response: ServerResponse,
    next: (error?: unknown) => void,
  ) {
    const requestUrl = new URL(request.url ?? "/", "http://localhost");

    if (requestUrl.pathname !== toolcraftServerIdentityPath) {
      next();
      return;
    }

    createToolcraftServerIdentity()
      .then((identity) => {
        response.setHeader("content-type", "application/json; charset=utf-8");
        response.setHeader("cache-control", "no-store");
        response.end(JSON.stringify(identity));
      })
      .catch(next);
  }

  return {
    name: "toolcraft-server-identity",
    configurePreviewServer(server) {
      server.middlewares.use(handleIdentityRequest);
    },
    configureServer(server) {
      server.middlewares.use(handleIdentityRequest);
    },
  };
}

/** The `/*` block of public/_headers as [name, value] pairs. */
async function readSiteHeaders(): Promise<[string, string][]> {
  const lines = (await fs.readFile(headersFile, "utf8")).split("\n");
  const headers: [string, string][] = [];
  let inSiteBlock = false;
  for (const line of lines) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/u.test(line)) {
      inSiteBlock = line.trim() === "/*";
      continue;
    }
    const colon = line.indexOf(":");
    if (inSiteBlock && colon > 0) headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()]);
  }
  return headers;
}

/**
 * The deploy build copies only public/_headers (Cloudflare's response
 * headers), not the 90+ MB of frozen builds; `vite preview` sends the same
 * headers, so the CSP can be checked locally before deploying.
 */
function postaSiteHeadersPlugin(): Plugin {
  return {
    name: "posta-site-headers",
    async generateBundle() {
      if (deployBuild) this.emitFile({ fileName: "_headers", source: await fs.readFile(headersFile, "utf8"), type: "asset" });
    },
    async configurePreviewServer(server) {
      const headers = await readSiteHeaders();
      server.middlewares.use((_request, response, next) => {
        for (const [name, value] of headers) response.setHeader(name, value);
        next();
      });
    },
  };
}

export default defineConfig(async () => ({
  build: { copyPublicDir: !deployBuild },
  optimizeDeps: {
    entries: ["index.html"],
    // ffmpeg.wasm starts its own module worker next to its files; pre-bundling breaks that.
    exclude: ["@ffmpeg/ffmpeg", "@ffmpeg/util"],
  },
  // The ffmpeg worker is an ES module worker.
  worker: { format: "es" as const },
  plugins: [
    ...(await loadToolcraftRendererVitePlugins({ appRoot: rootDir })),
    toolcraftServerIdentityPlugin(),
    toolcraftAppDefaultsPlugin({ appRoot: rootDir }),
    postaSiteHeadersPlugin(),
    tailwindcss(),
    react(),
  ],
  server: testDependencyRoot
    ? {
        fs: {
          allow: [rootDir, path.resolve(testDependencyRoot)],
        },
      }
    : undefined,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
}));
