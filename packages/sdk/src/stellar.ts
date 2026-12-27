import { rpc } from "@stellar/stellar-sdk";

/**
 * How long an answer may take before we ask again, and the pause before that,
 * in milliseconds. A public server that is silent for seconds has mostly lost
 * the question, so the first try is short and only the last one is patient.
 */
const FIRST_TRIES = [
  { patience: 4_000, pause: 400 },
  { patience: 8_000, pause: 1_200 },
];
const LAST_PATIENCE_MS = 20_000;
/** What JSON-RPC calls a question that was wrong. Asking again gives the same answer. */
const WRONG_QUESTION = [-32_700, -32_600, -32_601, -32_602];

const FAUCET_TRIES = 3;
/** How often we look for a new account, a second apart. A ledger takes five seconds. */
const LOOKS = 6;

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
 * stumbles or stays silent. That is always safe: a request either only reads,
 * or hands over a signed transaction, which lands once however often it is
 * sent.
 *
 * When it does give up, it is with an `Error`. The Stellar SDK by itself
 * throws whatever the server wrote, and code that handles errors misses that.
 */
export function stellarServer(rpcUrl: string): rpc.Server {
  const server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http://"), timeout: LAST_PATIENCE_MS });
  const post = server.httpClient.post.bind(server.httpClient);
  server.httpClient.post = async (url, question, config) => {
    // A test network's faucet is asked through the same client, but must not be asked twice.
    if (url !== server.serverURL.toString()) return post(url, question, config);

    const ask = async (timeout: number) => {
      const reply = await post(url, question, { ...config, timeout });
      const problem = reply.data?.error;
      if (problem) throw new RpcError(problem.code, problem.message);
      return reply;
    };
    for (const { patience, pause } of FIRST_TRIES) {
      try {
        return await ask(patience);
      } catch (error) {
        if (!mayPass(error)) throw error;
      }
      await wait(pause);
    }
    return ask(LAST_PATIENCE_MS);
  };
  return server;
}

/**
 * Has a test network's faucet open an account. The faucet refuses an address
 * it has paid before, so when its answer gets lost we look for the account,
 * and only ask again if it is not there.
 */
export async function openAccount(server: rpc.Server, address: string): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      await server.fundAddress(address);
      return;
    } catch (error) {
      if (await appears(server, address)) return;
      if (tries === FAUCET_TRIES) throw error;
    }
  }
}

async function appears(server: rpc.Server, address: string): Promise<boolean> {
  for (let looks = 1; ; looks++) {
    const there = await server.getAccount(address).then(
      () => true,
      () => false,
    );
    if (there || looks === LOOKS) return there;
    await wait(1_000);
  }
}

function mayPass(error: unknown): boolean {
  if (error instanceof RpcError) return !WRONG_QUESTION.includes(error.code);
  const status = (error as { response?: { status: number } }).response?.status;
  return status === undefined || status === 429 || status >= 500;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
