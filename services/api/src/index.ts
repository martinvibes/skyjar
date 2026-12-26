/**
 * Skyjar API entrypoint: HTTP server + provider-event watcher.
 */
import { serve } from "@hono/node-server";
import { config } from "./config";
import { app, bootWatcher } from "./routes";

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
