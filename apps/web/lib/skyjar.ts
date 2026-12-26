// SPDX-License-Identifier: Apache-2.0

import { Skyjar, TESTNET, type Signer } from "@skyjar/sdk";

/** The network and the contract this site is for. The wallet signs for no other. */
export const DEPLOYMENT = TESTNET;

/** Empty: the API answers on this site's own address (see next.config.mjs). */
const API_URL = process.env.NEXT_PUBLIC_SKYJAR_API_URL ?? "";

export function connect(signer?: Signer, token?: string): Skyjar {
  return new Skyjar({ apiUrl: API_URL, deployment: DEPLOYMENT, signer, token });
}

/** For looking things up without a wallet. */
export const visitor = connect();

const EXPLORER = `https://stellar.expert/explorer/${DEPLOYMENT.network}`;
export const explore = {
  tx: (hash: string) => `${EXPLORER}/tx/${hash}`,
  account: (address: string) => `${EXPLORER}/account/${address}`,
  contract: (address: string) => `${EXPLORER}/contract/${address}`,
};
