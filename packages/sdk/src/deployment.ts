import testnet from "../deployments/testnet.json";

/** Where Skyjar lives on one Stellar network. */
export interface Deployment {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  /** The Skyjar contract. */
  contract: string;
  /** Circle's USDC: its contract, and who issues the classic asset behind it. */
  token: string;
  issuer: string;
  /** The provider that was set up along with the contract. Anyone can join as another one. */
  provider: string;
}

export const TESTNET: Deployment = testnet;
