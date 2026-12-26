/**
 * Skyjar API entrypoint: HTTP server, provider-event watcher, and (when built)
 * the web app from apps/web/dist on the same origin.
 */
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { config } from "./config";
import { app, bootWatcher } from "./routes";

const here = dirname(fileURLToPath(import.meta.url));
const webDist = resolve(here, "../../../apps/web/dist");

if (existsSync(resolve(webDist, "index.html"))) {
  app.use("/assets/*", serveStatic({ root: webDist }));
  app.get("*", serveStatic({ root: webDist }));
  app.get("*", serveStatic({ path: "index.html", root: webDist }));
  console.log(`serving web app from ${webDist}`);
}

const stopWatcher = bootWatcher();

const server = serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`skyjar api listening on http://localhost:${info.port}`);
  console.log(`  contract: ${config.contractId || "(unset)"}`);
  console.log(`  provider control: ${config.provider.controlUrl}`);
});

function shutdown() {
  stopWatcher();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
