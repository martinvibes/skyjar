import { Keypair, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { toOperation, type Call } from "./calls";
import type { Deployment } from "./deployment";
import { simulate, submit, type Submitted } from "./submit";

/**
 * A throwaway account that takes calls to the contract without going through
 * the API. Some calls need nobody's permission: anyone may show the contract a
 * receipt or a missed deadline. Someone still has to pay the network fee, and
 * on test networks a new account gets its XLM for free.
 */
export class Courier {
  private constructor(
    private readonly deployment: Deployment,
    private readonly server: rpc.Server,
    private readonly key: Keypair,
  ) {}

  static async hire(deployment: Deployment): Promise<Courier> {
    const server = new rpc.Server(deployment.rpcUrl, { allowHttp: deployment.rpcUrl.startsWith("http://") });
    const key = Keypair.random();
    await server.fundAddress(key.publicKey());
    return new Courier(deployment, server, key);
  }

  async send(call: Call): Promise<Submitted> {
    const transaction = new TransactionBuilder(await this.server.getAccount(this.key.publicKey()), {
      fee: "10000",
      networkPassphrase: this.deployment.networkPassphrase,
    })
      .addOperation(toOperation(call))
      .setTimeout(60)
      .build();
    const ready = rpc.assembleTransaction(transaction, await simulate(this.server, transaction)).build();
    ready.sign(this.key);
    return submit(this.server, ready);
  }
}
