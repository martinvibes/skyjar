import { StrKey } from "@stellar/stellar-sdk";
import type { Context, MiddlewareHandler } from "hono";
import { z } from "zod";
import { badRequest, tooMany } from "../errors";

/** A browser's repeat comes within a minute or so. */
const REMEMBERED_MS = 5 * 60_000;

/** Shapes that several requests share. */
export const field = {
  account: z.string().refine((text) => StrKey.isValidEd25519PublicKey(text), "not a Stellar account"),
  address: z
    .string()
    .refine((text) => StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text), "not a Stellar address"),
  usdc: z.string().max(20).optional(),
  sats: z.int().positive().max(100_000_000).optional(),
  note: z.string().max(140).optional(),
  drill: z.boolean().optional(),
};

export async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const json: unknown = await c.req.json().catch(() => {
    throw badRequest("Send a JSON body.");
  });
  const parsed = schema.safeParse(json);
  if (parsed.success) return parsed.data;
  const [issue] = parsed.error.issues;
  throw badRequest(`${issue!.path.join(".") || "body"}: ${issue!.message}`);
}

/**
 * Do something once, even if the request for it comes twice. A browser sends a
 * request again by itself when a connection goes silent, and by then the first
 * one may well have arrived. The SDK gives every request a key of its own, so a
 * repeat is known for what it is, and gets the reply of the first.
 */
export function once(): MiddlewareHandler {
  const replies = new Map<string, Promise<Response>>();
  return async (c, next) => {
    const key = c.req.header("idempotency-key");
    if (!key) return next();
    const request = `${key} ${c.req.path} ${c.req.header("authorization") ?? ""}`;
    const first = replies.get(request);
    if (first) return (await first).clone();

    const reply = next().then(() => c.res.clone());
    replies.set(request, reply);
    setTimeout(() => replies.delete(request), REMEMBERED_MS).unref();
    await reply;
  };
}

/** Let each visitor do something only so many times a minute. */
export function limit(perMinute: number): MiddlewareHandler {
  const visits = new Map<string, number>();
  setInterval(() => visits.clear(), 60_000).unref();
  return async (c, next) => {
    const visitor = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const count = (visits.get(visitor) ?? 0) + 1;
    if (count > perMinute) throw tooMany("That is a lot at once. Wait a minute and try again.");
    visits.set(visitor, count);
    await next();
  };
}
