import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createServices } from "./services";

const config = loadConfig();
const services = createServices(config);

// `::` takes IPv6 too, which private networks such as Railway's use.
const server = serve({ fetch: createApp(services).fetch, port: config.port, hostname: "::" }, ({ port }) =>
  console.log(`api: listening on ${port}, serving ${config.siteUrl}`),
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    // Anything unfinished is in the database and goes on from there.
    server.close();
    services.store.close();
    process.exit(0);
  });
}

await services.run();
