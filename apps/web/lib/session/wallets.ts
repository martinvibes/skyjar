// SPDX-License-Identifier: Apache-2.0

import { HanaModule } from "@creit.tech/stellar-wallets-kit/modules/hana";
import { KleverModule } from "@creit.tech/stellar-wallets-kit/modules/klever";
import { OneKeyModule } from "@creit.tech/stellar-wallets-kit/modules/onekey";
import { ScopulyModule } from "@creit.tech/stellar-wallets-kit/modules/scopuly";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import type { ModuleInterface } from "@creit.tech/stellar-wallets-kit/types";
import { fromBase64, type Signer } from "@skyjar/sdk";
import { WalletError } from "@/lib/explain";
import { DEPLOYMENT } from "@/lib/skyjar";
import type { Identity } from "./identity";

// Stellar wallets people already have. A payment here is a signed Soroban
// authorization, so only wallets that can sign one are listed: xBull, Lobstr,
// Albedo, Rabet, Ledger and Trezor cannot yet.

const MODULES: ModuleInterface[] = [
  new VarialModule(),
  new HanaModule(),
  new KleverModule(),
  new OneKeyModule(),
  new ScopulyModule(),
];

const NAMES: Record<string, string> = { varial: "Varial (formerly Freighter)" };

export type WalletChoice = { id: string; name: string; url: string; here: boolean };

/** Every wallet we can use, the ones in this browser first. */
export async function listWallets(): Promise<WalletChoice[]> {
  const choices = await Promise.all(
    MODULES.map(async (wallet) => ({
      id: wallet.productId,
      name: NAMES[wallet.productId] ?? wallet.productName,
      url: wallet.productUrl,
      here: await wallet.isAvailable().catch(() => false),
    })),
  );
  return choices.sort((a, b) => Number(b.here) - Number(a.here));
}

/** Ask a wallet for its address. The wallet asks its owner first. */
export async function connectWallet(id: string): Promise<Identity> {
  const wallet = find(id);
  const { address } = await ask(wallet, wallet.getAddress());
  const network = await wallet.getNetwork().catch(() => null);
  if (network && network.networkPassphrase !== DEPLOYMENT.networkPassphrase) {
    throw new Error(`${wallet.productName} is on another network. Switch it to Testnet and connect again.`);
  }
  return identityOf(wallet, address);
}

/** Someone who connected on an earlier visit. Null if the wallet is gone. */
export async function returningWallet(id: string, address: string): Promise<Identity | null> {
  const wallet = MODULES.find(({ productId }) => productId === id);
  return wallet && (await wallet.isAvailable().catch(() => false)) ? identityOf(wallet, address) : null;
}

function find(id: string): ModuleInterface {
  const wallet = MODULES.find(({ productId }) => productId === id);
  if (!wallet) throw new Error(`Skyjar cannot use a wallet called ${id}.`);
  return wallet;
}

function identityOf(wallet: ModuleInterface, address: string): Identity {
  return { via: "wallet", keeper: wallet.productName, walletId: wallet.productId, signer: walletSigner(wallet, address) };
}

function walletSigner(wallet: ModuleInterface, address: string): Signer {
  const options = { address, networkPassphrase: DEPLOYMENT.networkPassphrase };
  return {
    address,
    signTransaction: async (transaction) => (await ask(wallet, wallet.signTransaction(transaction, options))).signedTxXdr,
    signAuthEntry: async (preimage) => signature((await ask(wallet, wallet.signAuthEntry(preimage, options))).signedAuthEntry),
    signMessage: async (message) => signature((await ask(wallet, wallet.signMessage(message, options))).signedMessage),
  };
}

/** Wallets reject with plain objects. Turn them into errors that can be shown. */
async function ask<T>(wallet: ModuleInterface, answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    throw new WalletError((error as { message?: string } | null)?.message, wallet.productName);
  }
}

/** SEP-43 says base64 of the 64-byte signature. Anything else would only fail later, on Stellar. */
function signature(text: string): Uint8Array {
  const bytes = fromBase64(text);
  if (bytes.length !== 64) throw new Error("Your wallet returned a signature Skyjar cannot read. Try another wallet.");
  return bytes;
}
