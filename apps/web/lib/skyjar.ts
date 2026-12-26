// SPDX-License-Identifier: Apache-2.0

import { Skyjar, TESTNET, type Deployment, type Signer } from "@skyjar/sdk";

const own = process.env.NEXT_PUBLIC_SKYJAR_DEPLOYMENT;

/**
 * The network and the contract this site is for. The wallet signs for no other.
 * It is fixed when the site is built, so a server cannot change it: a copy with
 * its own contract is built with what `npm run deploy:contract` wrote.
 */
export const DEPLOYMENT: Deployment = own ? (JSON.parse(own) as Deployment) : TESTNET;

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
