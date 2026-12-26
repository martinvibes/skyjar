import { StrKey } from "@stellar/stellar-sdk";
import type { Context, MiddlewareHandler } from "hono";
import { z } from "zod";
import { badRequest, tooMany } from "../errors";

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
