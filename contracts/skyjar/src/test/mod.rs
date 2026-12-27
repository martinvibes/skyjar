//! Contract tests, one file per part of the contract. Invoices are made with
//! `lightning-invoice`, the crate the LDK Lightning node uses, so the parser is
//! tested against real ones.

extern crate std;

mod books;
mod invoices;
mod money_in;
mod money_out;
mod orders;
mod providers;
mod records;

use std::string::{String, ToString};
use std::time::Duration;

use bitcoin::hashes::{sha256 as btc_sha256, Hash as _};
use bitcoin::secp256k1::{Message, PublicKey, Secp256k1, SecretKey};
use lightning_invoice::{Currency, InvoiceBuilder, PaymentSecret};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{Address, Bytes, BytesN, Env};

use crate::{terms, Skyjar, SkyjarClient};

pub const START: u64 = 1_800_000_000;
pub const NOTICE: u64 = 7 * 24 * 3600;
pub const USDC: i128 = 10_000_000;
pub const DEPOSIT: i128 = 1_000 * USDC;
pub const FUNDS: i128 = 10_000 * USDC;

/// A Lightning node, as far as the contract can see: a key that signs invoices.
#[derive(Clone)]
pub struct Node {
    secret: SecretKey,
    pub key: PublicKey,
}

pub fn node(seed: u8) -> Node {
    let secret = SecretKey::from_slice(&[seed; 32]).unwrap();
    Node { key: PublicKey::from_secret_key(&Secp256k1::new(), &secret), secret }
}

pub fn hash_of(data: &[u8]) -> [u8; 32] {
    btc_sha256::Hash::hash(data).to_byte_array()
}

/// An invoice to be signed. Tests change only what they are about.
#[derive(Clone)]
pub struct Invoice {
    pub network: Currency,
    pub payment_hash: [u8; 32],
    pub msat: Option<u64>,
    pub description_hash: Option<[u8; 32]>,
    pub claimed_key: Option<PublicKey>,
    pub timestamp: u64,
    pub expiry: u64,
}

impl Invoice {
    /// 50 satoshis, an hour to pay, released by `secret`.
    pub fn for_secret(secret: [u8; 32]) -> Self {
        Self {
            network: Currency::Bitcoin,
            payment_hash: hash_of(&secret),
            msat: Some(50_000),
            description_hash: None,
            claimed_key: None,
            timestamp: START,
            expiry: 3600,
        }
    }

    pub fn sign(&self, node: &Node) -> String {
        let mut builder = InvoiceBuilder::new(self.network.clone())
            .payment_hash(btc_sha256::Hash::from_byte_array(self.payment_hash))
            .payment_secret(PaymentSecret([7; 32]))
            .duration_since_epoch(Duration::from_secs(self.timestamp))
            .expiry_time(Duration::from_secs(self.expiry))
            .min_final_cltv_expiry_delta(18);
        if let Some(key) = self.claimed_key {
            builder = builder.payee_pub_key(key);
        }
        if let Some(msat) = self.msat {
            builder = builder.amount_milli_satoshis(msat);
        }
        let builder = match self.description_hash {
            Some(hash) => builder.description_hash(btc_sha256::Hash::from_byte_array(hash)),
            None => builder.description("coffee".to_string()),
        };
        let secp = Secp256k1::new();
        builder.build_signed(|m: &Message| secp.sign_ecdsa_recoverable(m, &node.secret)).unwrap().to_string()
    }
}

/// A deployed contract with one registered provider and people with USDC.
pub struct World {
    pub env: Env,
    pub skyjar: SkyjarClient<'static>,
    pub usdc: TokenClient<'static>,
    pub provider: Address,
    pub provider_node: Node,
    pub payer: Address,
    pub receiver: Address,
}

impl World {
    pub fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START);
        let token = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
        let skyjar = SkyjarClient::new(&env, &env.register(Skyjar, (token.clone(), NOTICE)));
        let world = Self {
            usdc: TokenClient::new(&env, &token),
            provider: Address::generate(&env),
            provider_node: node(1),
            payer: Address::generate(&env),
            receiver: Address::generate(&env),
            skyjar,
            env,
        };
        world.fund(&world.provider);
        world.fund(&world.payer);
        world.skyjar.join(&world.provider, &world.node_proof(&world.provider_node, &world.provider), &DEPOSIT);
        world
    }

    pub fn fund(&self, who: &Address) {
        StellarAssetClient::new(&self.env, &self.usdc.address).mint(who, &FUNDS);
    }

    /// A new account with USDC.
    pub fn person(&self) -> Address {
        let who = Address::generate(&self.env);
        self.fund(&who);
        who
    }

    pub fn balance(&self, who: &Address) -> i128 {
        self.usdc.balance(who)
    }

    pub fn deposit(&self) -> i128 {
        self.skyjar.get_provider(&self.provider).unwrap().deposit
    }

    pub fn wait(&self, seconds: u64) {
        self.env.ledger().set_timestamp(self.env.ledger().timestamp() + seconds);
    }

    pub fn bytes(&self, data: impl AsRef<[u8]>) -> Bytes {
        Bytes::from_slice(&self.env, data.as_ref())
    }

    pub fn b32(&self, data: [u8; 32]) -> BytesN<32> {
        BytesN::from_array(&self.env, &data)
    }

    /// The id the contract files an invoice under.
    pub fn id_of(&self, invoice: &Bytes) -> BytesN<32> {
        self.skyjar.parse_invoice(invoice).id
    }

    /// The invoice a node signs to show it belongs to `provider`.
    pub fn node_proof(&self, node: &Node, provider: &Address) -> Bytes {
        let message = self.env.as_contract(&self.skyjar.address, || terms::join_message(&self.env, provider));
        let invoice =
            Invoice { description_hash: Some(hash_of(&message.to_alloc_vec())), ..Invoice::for_secret([99; 32]) };
        self.bytes(invoice.sign(node))
    }

    /// LNURL metadata that promises `receiver` USDC at `msat_per_usdc`.
    pub fn terms(&self, receiver: &Address, msat_per_usdc: u64) -> String {
        self.terms_with("Pay ada on Skyjar", receiver, msat_per_usdc)
    }

    pub fn terms_with(&self, text: &str, receiver: &Address, msat_per_usdc: u64) -> String {
        let (contract, receiver) = (self.skyjar.address.to_string(), receiver.to_string());
        std::format!(r#"[["text/plain","{text}"],["application/skyjar","v1:{contract}:{receiver}:{msat_per_usdc}"]]"#)
    }
}
