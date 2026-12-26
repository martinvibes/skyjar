import { SkyjarError } from "@skyjar/sdk";

/** Refusals. The message is shown to the person as it is. */
export const badRequest = (message: string) => new SkyjarError(400, "bad_request", message);
export const signInFirst = (message = "Sign in first.") => new SkyjarError(401, "sign_in", message);
export const notFound = (message: string) => new SkyjarError(404, "not_found", message);
export const conflict = (message: string) => new SkyjarError(409, "conflict", message);
export const tooMany = (message: string) => new SkyjarError(429, "too_many", message);
export const unavailable = (message: string) => new SkyjarError(503, "unavailable", message);
