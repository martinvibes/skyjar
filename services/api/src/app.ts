import { SkyjarError, StellarError } from "@skyjar/sdk";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { lnurlRoutes } from "./routes/lnurl";
import { moneyRoutes } from "./routes/money";
import { peopleRoutes } from "./routes/people";
import { sandboxRoutes } from "./routes/sandbox";
import { statusRoutes } from "./routes/status";
import type { Services } from "./services";

/** The HTTP side of the server. `docs/api` in the web app describes every route. */
export function createApp(services: Services) {
  const app = new Hono();
  // Any website may use this API. There are no cookies, so there is nothing to steal.
  app.use(cors({ exposeHeaders: ["www-authenticate"], maxAge: 7_200 }));

  app.get("/health", (c) => c.json({ ok: true, provider: services.provider.state !== null }));
  app.route("/v1", statusRoutes(services));
  app.route("/v1", peopleRoutes(services));
  app.route("/v1", moneyRoutes(services));
  app.route("/v1/sandbox", sandboxRoutes(services));
  app.route("/", lnurlRoutes(services));

  app.notFound((c) => c.json({ error: { code: "not_found", message: "There is nothing here." } }, 404));
  app.onError((error, c) => {
    if (error instanceof SkyjarError) {
      const { status, code, message } = error;
      return c.json({ error: { code, message } }, status as ContentfulStatusCode);
    }
    if (error instanceof StellarError) {
      return c.json({ error: { code: "stellar", message: error.message } }, 400);
    }
    console.error(error);
    const message = "Something went wrong on our side. Try again in a moment.";
    return c.json({ error: { code: "internal", message } }, 500);
  });
  return app;
}
