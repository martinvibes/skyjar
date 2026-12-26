//! Contract tests. Invoices are built with `lightning-invoice` (the crate the
//! LDK ecosystem uses) so the parser is tested against real BOLT11 strings.

extern crate std;
use super::*;
use alloc::string::{String, ToString};
use bitcoin::hashes::{sha256 as bsha256, Hash as _};
use bitcoin::secp256k1::{Message, PublicKey, Secp256k1, SecretKey};
use lightning_invoice::{Currency, InvoiceBuilder, PaymentSecret};
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{Address, Bytes, BytesN, Env};

const START: u64 = 1_800_000_000;
const NOTICE: u64 = 7 * 24 * 3600;

#[derive(Clone)]
struct Node {
    sk: SecretKey,
    pk: PublicKey,
}

fn node(seed: u8) -> Node {
    let mut bytes = [0u8; 32];
    bytes[31] = seed.max(1);
    let sk = SecretKey::from_slice(&bytes).unwrap();
    let pk = PublicKey::from_secret_key(&Secp256k1::new(), &sk);
    Node { sk, pk }
}

fn sha256_of(data: &[u8]) -> [u8; 32] {
    bsha256::Hash::hash(data).to_byte_array()
}

#[allow(clippy::too_many_arguments)]
fn make_invoice_full(
    signer: &Node,
    claimed_pk: Option<PublicKey>,
    payment_hash: [u8; 32],
    msat: Option<u64>,
    description: Option<&str>,
    description_hash: Option<[u8; 32]>,
    expiry: u64,
    timestamp: u64,
) -> String {
    let mut builder = InvoiceBuilder::new(Currency::Bitcoin)
        .payment_hash(bsha256::Hash::from_slice(&payment_hash).unwrap())
        .payment_secret(PaymentSecret([7u8; 32]))
        .duration_since_epoch(core::time::Duration::from_secs(timestamp))
        .expiry_time(core::time::Duration::from_secs(expiry))
        .min_final_cltv_expiry_delta(18);
    if let Some(pk) = claimed_pk {
        builder = builder.payee_pub_key(pk);
    }
    if let Some(m) = msat {
        builder = builder.amount_milli_satoshis(m);
    }
    let builder = match (description, description_hash) {
        (_, Some(h)) => builder.description_hash(bsha256::Hash::from_slice(&h).unwrap()),
        (Some(d), None) => builder.description(d.into()),
        (None, None) => builder.description("skyjar".into()),
    };
    let secp = Secp256k1::new();
    let sk = signer.sk;
    let invoice = builder
        .build_signed(|hash: &Message| secp.sign_ecdsa_recoverable(hash, &sk))
        .unwrap();
    invoice.to_string()
}

fn make_invoice(
    node: &Node,
    payment_hash: [u8; 32],
    msat: Option<u64>,
    description: Option<&str>,
    description_hash: Option<[u8; 32]>,
    expiry: u64,
    timestamp: u64,
) -> String {
    make_invoice_full(
        node,
        Some(node.pk),
        payment_hash,
        msat,
        description,
        description_hash,
        expiry,
        timestamp,
    )
}

fn bytes(env: &Env, s: &str) -> Bytes {
    Bytes::from_slice(env, s.as_bytes())
}

fn hex32(env: &Env, h: [u8; 32]) -> BytesN<32> {
    BytesN::from_array(env, &h)
}

struct Setup {
    env: Env,
    client: SkyjarClient<'static>,
    token: Address,
    contract: Address,
    provider: Address,
    payer: Address,
    receiver: Address,
    node: Node,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(START);

    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin);
    let token = sac.address();
    let contract = env.register(Skyjar, (token.clone(), NOTICE));
    let client = SkyjarClient::new(&env, &contract);

    let provider = Address::generate(&env);
    let payer = Address::generate(&env);
    let receiver = Address::generate(&env);
    let issuer = StellarAssetClient::new(&env, &token);
    issuer.mint(&provider, &10_000_0000000);
    issuer.mint(&payer, &10_000_0000000);

    let n = node(1);
    let node_pubkey = BytesN::from_array(&env, &n.pk.serialize());
    client.join(&provider, &node_pubkey, &1_000_0000000);

    Setup { env, client, token, contract, provider, payer, receiver, node: n }
}

fn balance(env: &Env, token: &Address, who: &Address) -> i128 {
    TokenClient::new(env, token).balance(who)
}

fn advance(env: &Env, secs: u64) {
    let now = env.ledger().timestamp();
    env.ledger().set_timestamp(now + secs);
}

fn terms_for(env: &Env, receiver: &Address, rate: u64) -> Bytes {
    let s = soroban_sdk::String::from_str(
        env,
        &alloc::format!("skyjar:v1:{}:{}", receiver.to_string(), rate),
    );
    Bytes::from(s)
}

// -------------------------------------------------------------------------
// Invoice parsing
// -------------------------------------------------------------------------

#[test]
fn parses_a_real_invoice() {
    let s = setup();
    let n = node(3);
    let hash = [9u8; 32];
    let inv = make_invoice(&n, hash, Some(50_000), Some("coffee"), None, 3600, START);
    let info = s.client.parse_invoice(&bytes(&s.env, &inv));
    assert_eq!(info.payment_hash.to_array(), hash);
    assert_eq!(info.msat, 50_000);
    assert_eq!(info.node_pubkey.to_array(), n.pk.serialize());
    assert_eq!(info.timestamp, START);
    assert_eq!(info.expiry, 3600);
    assert!(!info.has_description_hash);
}

#[test]
fn parses_description_hash_and_rejects_tampering() {
    let s = setup();
    let n = node(4);
    let hash = [5u8; 32];
    let desc_hash = sha256_of(b"skyjar:v1:abc:1000");
    let inv = make_invoice(&n, hash, Some(2_000), None, Some(desc_hash), 600, START);
    let info = s.client.parse_invoice(&bytes(&s.env, &inv));
    assert!(info.has_description_hash);
    assert_eq!(info.description_hash.to_array(), desc_hash);

    // Flip one character in the data part: the checksum must fail.
    let mut tampered: Vec<u8> = inv.as_bytes().to_vec();
    let mid = tampered.len() / 2;
    tampered[mid] = if tampered[mid] == b'q' { b'p' } else { b'q' };
    let res = s.client.try_parse_invoice(&Bytes::from_slice(&s.env, &tampered));
    assert_eq!(res.err().unwrap().unwrap(), Error::InvoiceBadChecksum);

    // Truncated invoice must be rejected.
    let short = &inv.as_bytes()[..inv.len() / 2];
    let res = s.client.try_parse_invoice(&Bytes::from_slice(&s.env, short));
    assert!(res.is_err());
}

#[test]
fn rejects_invoice_whose_n_field_does_not_match_signature() {
    let s = setup();
    let signer = node(9);
    let claimed = node(10);
    let hash = sha256_of(&[6u8; 32]);
    // Signed by `signer` but claims `claimed` as the payee pubkey.
    let inv = make_invoice_full(
        &signer,
        Some(claimed.pk),
        hash,
        Some(10_000),
        Some("x"),
        None,
        3600,
        START,
    );
    let res = s.client.try_parse_invoice(&bytes(&s.env, &inv));
    assert_eq!(res.err().unwrap().unwrap(), Error::InvoiceBadSignature);
}

#[test]
fn invoice_without_amount_parses_as_zero_msat() {
    let s = setup();
    let inv = make_invoice(&s.node, sha256_of(&[7u8; 32]), None, Some("x"), None, 3600, START);
    let info = s.client.parse_invoice(&bytes(&s.env, &inv));
    assert_eq!(info.msat, 0);
}

// -------------------------------------------------------------------------
// Money out
// -------------------------------------------------------------------------

#[test]
fn pay_then_claim_pays_provider_amount_and_bond() {
    let s = setup();
    let secret = [11u8; 32];
    let preimage = hex32(&s.env, secret);
    let hash = sha256_of(&secret);
    let inv = make_invoice(&s.node, hash, Some(50_000), Some("invoice"), None, 3600, START);

    let payer_before = balance(&s.env, &s.token, &s.payer);
    let provider_before = balance(&s.env, &s.token, &s.provider);
    let contract_before = balance(&s.env, &s.token, &s.contract);
    let deadline = START + 600;
    let id = s.client.pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &inv), &deadline);
    assert_eq!(id.to_array(), hash);
    assert_eq!(balance(&s.env, &s.token, &s.payer), payer_before - 1_0000000);
    assert_eq!(balance(&s.env, &s.token, &s.provider), provider_before - 5000000);
    assert_eq!(balance(&s.env, &s.token, &s.contract), contract_before + 1_5000000);

    s.client.claim(&preimage);
    assert_eq!(balance(&s.env, &s.token, &s.provider), provider_before + 1_0000000);
    assert_eq!(balance(&s.env, &s.token, &s.contract), contract_before);
    let p = s.client.get_payment(&id).unwrap();
    assert_eq!(p.state, EscrowState::Settled);
    assert_eq!(p.msat, 50_000);

    // Second claim must fail.
    assert!(s.client.try_claim(&preimage).is_err());
}

#[test]
fn cancel_refunds_payer_immediately() {
    let s = setup();
    let hash = sha256_of(&[12u8; 32]);
    let inv = make_invoice(&s.node, hash, Some(50_000), Some("x"), None, 3600, START);
    let payer_before = balance(&s.env, &s.token, &s.payer);
    let provider_before = balance(&s.env, &s.token, &s.provider);
    let id = s.client.pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &inv), &(START + 600));
    s.client.cancel_payment(&id);
    assert_eq!(balance(&s.env, &s.token, &s.payer), payer_before);
    assert_eq!(balance(&s.env, &s.token, &s.provider), provider_before);
    assert_eq!(s.client.get_payment(&id).unwrap().state, EscrowState::Cancelled);
    assert!(s.client.try_claim(&hex32(&s.env, [12u8; 32])).is_err());
}

#[test]
fn refund_after_deadline_pays_payer_amount_plus_bond() {
    let s = setup();
    let hash = sha256_of(&[13u8; 32]);
    let inv = make_invoice(&s.node, hash, Some(50_000), Some("x"), None, 7200, START);
    let payer_before = balance(&s.env, &s.token, &s.payer);
    let id = s.client.pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &inv), &(START + 600));
    // Before the deadline refund is refused.
    assert!(s.client.try_refund_payment(&id).is_err());
    advance(&s.env, 601);
    s.client.refund_payment(&id);
    // The bond came from the provider, so the payer ends up ahead by the bond.
    assert_eq!(balance(&s.env, &s.token, &s.payer), payer_before + 5000000);
    assert_eq!(s.client.get_payment(&id).unwrap().state, EscrowState::Refunded);
    // Provider lost the bond.
    assert!(balance(&s.env, &s.token, &s.provider) < 10_000_0000000);
}

#[test]
fn pay_refuses_invoice_from_wrong_node_and_duplicates() {
    let s = setup();
    let stranger = node(7);
    let hash = sha256_of(&[14u8; 32]);
    let inv = make_invoice(&stranger, hash, Some(50_000), Some("x"), None, 3600, START);
    let res = s.client.try_pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &inv), &(START + 600));
    assert_eq!(res.err().unwrap().unwrap(), Error::InvoiceWrongPayee);

    let good = make_invoice(&s.node, hash, Some(50_000), Some("x"), None, 3600, START);
    s.client.pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &good), &(START + 600));
    let dup = s.client.try_pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &good), &(START + 600));
    assert_eq!(dup.err().unwrap().unwrap(), Error::DuplicatePayment);
}

#[test]
fn pay_refuses_expired_invoice_and_short_deadline() {
    let s = setup();
    let hash = sha256_of(&[15u8; 32]);
    let inv = make_invoice(&s.node, hash, Some(50_000), Some("x"), None, 60, START);
    advance(&s.env, 61);
    let res = s.client.try_pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &inv), &(START + 600));
    assert_eq!(res.err().unwrap().unwrap(), Error::InvoiceExpired);

    let fresh = make_invoice(&s.node, sha256_of(&[16u8; 32]), Some(50_000), Some("x"), None, 3600, START + 61);
    let res = s.client.try_pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &fresh), &(START + 62));
    assert_eq!(res.err().unwrap().unwrap(), Error::DeadlineTooSoon);
}

#[test]
fn pay_refuses_invoiceless_amount() {
    let s = setup();
    let inv = make_invoice(&s.node, sha256_of(&[17u8; 32]), None, Some("x"), None, 3600, START);
    let res = s.client.try_pay(&s.payer, &s.provider, &1_0000000, &5000000, &bytes(&s.env, &inv), &(START + 600));
    assert_eq!(res.err().unwrap().unwrap(), Error::InvoiceNoAmount);
}

// -------------------------------------------------------------------------
// Money in, locked
// -------------------------------------------------------------------------

#[test]
fn lock_then_claim_pays_receiver() {
    let s = setup();
    let secret = [21u8; 32];
    let preimage = hex32(&s.env, secret);
    let hash = hex32(&s.env, sha256_of(&secret));
    let provider_before = balance(&s.env, &s.token, &s.provider);

    s.client.lock(&s.provider, &s.receiver, &2_0000000, &hash, &(START + 600));
    assert_eq!(balance(&s.env, &s.token, &s.provider), provider_before - 2_0000000);
    assert_eq!(s.client.get_lock(&hash).unwrap().state, LockState::Open);

    s.client.claim(&preimage);
    assert_eq!(balance(&s.env, &s.token, &s.receiver), 2_0000000);
    assert_eq!(s.client.get_lock(&hash).unwrap().state, LockState::Claimed);
    assert!(s.client.try_claim(&preimage).is_err());
}

#[test]
fn unclaimed_lock_returns_to_provider_after_deadline() {
    let s = setup();
    let hash = hex32(&s.env, sha256_of(&[22u8; 32]));
    let provider_before = balance(&s.env, &s.token, &s.provider);
    s.client.lock(&s.provider, &s.receiver, &2_0000000, &hash, &(START + 600));
    assert!(s.client.try_return_lock(&hash).is_err());
    advance(&s.env, 601);
    s.client.return_lock(&hash);
    assert_eq!(balance(&s.env, &s.token, &s.provider), provider_before);
    assert_eq!(s.client.get_lock(&hash).unwrap().state, LockState::Returned);
}

// -------------------------------------------------------------------------
// Money in, instant + claim_unpaid
// -------------------------------------------------------------------------

#[test]
fn deliver_moves_deposit_and_blocks_double_claim() {
    let s = setup();
    let hash = hex32(&s.env, sha256_of(&[31u8; 32]));
    let provider_before = s.client.get_provider(&s.provider).unwrap().deposit;
    s.client.deliver(&s.provider, &hash, &s.receiver, &3_0000000);
    assert_eq!(balance(&s.env, &s.token, &s.receiver), 3_0000000);
    assert_eq!(s.client.get_provider(&s.provider).unwrap().deposit, provider_before - 3_0000000);
    assert!(s.client.try_deliver(&s.provider, &hash, &s.receiver, &3_0000000).is_err());
}

#[test]
fn claim_unpaid_pays_receiver_from_deposit_with_bonus() {
    let s = setup();
    let secret = [32u8; 32];
    let preimage = hex32(&s.env, secret);
    let hash = sha256_of(&secret);
    // 20_000 msat at 2_000 msat per USDC = 10 USDC.
    let rate: u64 = 2_000;
    let terms = terms_for(&s.env, &s.receiver, rate);
    let terms_hash = sha256_of(&terms.to_alloc_vec());
    let inv = make_invoice(&s.node, hash, Some(20_000), None, Some(terms_hash), 3600, START);
    let deposit_before = s.client.get_provider(&s.provider).unwrap().deposit;

    let total = s.client.claim_unpaid(&bytes(&s.env, &inv), &preimage, &terms, &s.receiver);
    // owed = 10 USDC, bonus 10% = 1 USDC.
    assert_eq!(total, 11_0000000);
    assert_eq!(balance(&s.env, &s.token, &s.receiver), 11_0000000);
    assert_eq!(s.client.get_provider(&s.provider).unwrap().deposit, deposit_before - 11_0000000);
    assert!(s.client.get_delivery(&hex32(&s.env, hash)).is_some());

    // Same receipt cannot be claimed twice.
    let again = s.client.try_claim_unpaid(&bytes(&s.env, &inv), &preimage, &terms, &s.receiver);
    assert_eq!(again.err().unwrap().unwrap(), Error::AlreadyDelivered);
}

#[test]
fn claim_unpaid_rejects_wrong_terms_and_wrong_receiver() {
    let s = setup();
    let secret = [33u8; 32];
    let preimage = hex32(&s.env, secret);
    let hash = sha256_of(&secret);
    let terms = terms_for(&s.env, &s.receiver, 2_000);
    let terms_hash = sha256_of(&terms.to_alloc_vec());
    let inv = make_invoice(&s.node, hash, Some(20_000), None, Some(terms_hash), 3600, START);

    let other = Address::generate(&s.env);
    let wrong_terms = terms_for(&s.env, &other, 2_000);
    let res = s.client.try_claim_unpaid(&bytes(&s.env, &inv), &preimage, &wrong_terms, &s.receiver);
    assert_eq!(res.err().unwrap().unwrap(), Error::InvoiceDescriptionMismatch);

    let res = s.client.try_claim_unpaid(&bytes(&s.env, &inv), &preimage, &terms, &other);
    assert_eq!(res.err().unwrap().unwrap(), Error::WrongReceiver);

    let wrong_preimage = hex32(&s.env, [34u8; 32]);
    let res = s.client.try_claim_unpaid(&bytes(&s.env, &inv), &wrong_preimage, &terms, &s.receiver);
    assert_eq!(res.err().unwrap().unwrap(), Error::PreimageMismatch);
}

#[test]
fn claim_unpaid_fails_when_deposit_is_short() {
    let s = setup();
    let secret = [35u8; 32];
    let preimage = hex32(&s.env, secret);
    let hash = sha256_of(&secret);
    // rate = 1 msat per USDC -> 20_000 msat owes 200_000 USDC, far beyond deposit.
    let terms = terms_for(&s.env, &s.receiver, 1);
    let terms_hash = sha256_of(&terms.to_alloc_vec());
    let inv = make_invoice(&s.node, hash, Some(20_000), None, Some(terms_hash), 3600, START);
    let res = s.client.try_claim_unpaid(&bytes(&s.env, &inv), &preimage, &terms, &s.receiver);
    assert_eq!(res.err().unwrap().unwrap(), Error::InsufficientDeposit);
}

// -------------------------------------------------------------------------
// Orders
// -------------------------------------------------------------------------

#[test]
fn order_settle_cancel_refund() {
    let s = setup();
    let seller = Address::generate(&s.env);
    let issuer = StellarAssetClient::new(&s.env, &s.token);
    issuer.mint(&seller, &10_0000000);
    let payer_before = balance(&s.env, &s.token, &s.payer);

    s.client.order(&1, &s.payer, &seller, &5_000000, &1_000000, &(START + 600));
    assert!(s.client.try_refund_order(&1).is_err());
    s.client.settle_order(&1);
    assert_eq!(balance(&s.env, &s.token, &seller), 10_0000000 - 1_000000 + 6_000000);
    assert_eq!(s.client.get_order(&1).unwrap().state, EscrowState::Settled);

    s.client.order(&2, &s.payer, &seller, &5_000000, &1_000000, &(START + 600));
    s.client.cancel_order(&2);
    assert_eq!(s.client.get_order(&2).unwrap().state, EscrowState::Cancelled);
    assert_eq!(balance(&s.env, &s.token, &s.payer), payer_before - 5_000000);

    s.client.order(&3, &s.payer, &seller, &5_000000, &1_000000, &(START + 600));
    advance(&s.env, 601);
    s.client.refund_order(&3);
    assert_eq!(s.client.get_order(&3).unwrap().state, EscrowState::Refunded);
}

// -------------------------------------------------------------------------
// Providers
// -------------------------------------------------------------------------

#[test]
fn leave_and_withdraw_respect_notice() {
    let s = setup();
    let before = balance(&s.env, &s.token, &s.provider);
    let deposit = s.client.get_provider(&s.provider).unwrap().deposit;
    s.client.leave(&s.provider);
    assert!(s.client.try_withdraw(&s.provider, &deposit).is_err());
    advance(&s.env, NOTICE + 1);
    s.client.withdraw(&s.provider, &deposit);
    assert_eq!(balance(&s.env, &s.token, &s.provider), before + deposit);
    assert!(s.client.get_provider(&s.provider).is_none());
}

#[test]
fn join_rejects_bad_key_and_reuse() {
    let s = setup();
    let other = Address::generate(&s.env);
    StellarAssetClient::new(&s.env, &s.token).mint(&other, &10_0000000);
    let bad = BytesN::from_array(&s.env, &[5u8; 33]);
    let res = s.client.try_join(&other, &bad, &1_0000000);
    assert_eq!(res.err().unwrap().unwrap(), Error::BadNodeKey);

    let reused = BytesN::from_array(&s.env, &s.node.pk.serialize());
    let res = s.client.try_join(&other, &reused, &1_0000000);
    assert_eq!(res.err().unwrap().unwrap(), Error::NodeKeyInUse);
}
