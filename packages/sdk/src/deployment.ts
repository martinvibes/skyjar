import testnet from "../deployments/testnet.json";

/** Where Skyjar lives on one Stellar network. */
export interface Deployment {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  /** The Skyjar contract. */
  contract: string;
  /** The USDC contract, and the classic asset behind it. */
  token: string;
  issuer: string;
}

export const TESTNET: Deployment = testnet;
