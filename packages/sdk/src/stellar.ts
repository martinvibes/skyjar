import { rpc } from "@stellar/stellar-sdk";

/** How long to wait before asking again, in milliseconds. */
const WAITS_MS = [400, 1_200];
const TIMEOUT_MS = 20_000;
/** What JSON-RPC calls a question that was wrong. Asking again gives the same answer. */
const WRONG_QUESTION = [-32_700, -32_600, -32_601, -32_602];

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(`Stellar could not answer: ${message}`);
    this.name = "RpcError";
  }
}

/**
 * A connection to a Stellar RPC server that asks again when the server
 * stumbles. That is always safe: a request either only reads, or hands over a
 * signed transaction, which lands once however often it is sent.
 *
 * When it does give up, it is with an `Error`. The Stellar SDK by itself
 * throws whatever the server wrote, and code that handles errors misses that.
 */
export function stellarServer(rpcUrl: string): rpc.Server {
  const server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http://"), timeout: TIMEOUT_MS });
  const post = server.httpClient.post.bind(server.httpClient);
  const ask = async (...request: Parameters<typeof post>) => {
    const reply = await post(...request);
    const problem = reply.data?.error;
    if (problem) throw new RpcError(problem.code, problem.message);
    return reply;
  };
  server.httpClient.post = async (...request) => {
    for (const wait of WAITS_MS) {
      try {
        return await ask(...request);
      } catch (error) {
        if (!mayPass(error)) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    return ask(...request);
  };
  return server;
}

function mayPass(error: unknown): boolean {
  if (error instanceof RpcError) return !WRONG_QUESTION.includes(error.code);
  const status = (error as { response?: { status: number } }).response?.status;
  return status === undefined || status === 429 || status >= 500;
}
