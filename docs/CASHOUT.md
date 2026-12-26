# Cash out, in the works

Someone who is paid in USDC often wants naira or shillings, in a bank account
or on a phone. We want to do that through [Paycrest](https://www.paycrest.io).
**No code pays out today.** The [Cash out](https://skyjar.vercy.fun/cash-out)
screen shows where the money could go, and says that it does not work yet. This
page is the plan.

## What Paycrest does

You lock a stablecoin in Paycrest's contract. One of its providers pays your
bank account or mobile wallet from its own local money. Paycrest checks that it
arrived, and only then does the provider get the stablecoin. If nobody pays you,
you get it back. It is the same idea as Skyjar, with a bank transfer in the
place of a Lightning payment.

We asked its live API in December 2026 where it pays out:

| Currency | Banks | Mobile money |
|---|---|---|
| Nigerian naira | 448 | |
| Kenyan shilling | 40 | 2 |
| Ghanaian cedi | 29 | 3 |
| Tanzanian shilling | 51 | 3 |
| Ugandan shilling | | 2 |
| Rwandan franc | | 2 |
| Zambian kwacha | | 3 |

## What is in the way

Paycrest does not take USDC on Stellar. It works on Ethereum, Base, Arbitrum,
Polygon, BNB Smart Chain, Celo, Starknet, Tron and Solana. So somebody has to
hold dollars on one of those, and that is what a Skyjar provider would do.

## The plan

1. You choose an amount and a bank account or a phone number.
2. You sign an `order`. The contract holds your USDC, and the provider's bond
   next to it.
3. The provider opens an order at Paycrest for the same amount, with its own
   USDC on another network.
4. When Paycrest says the money arrived, the provider calls `settle_order` and
   gets your USDC and its bond back.
5. If the payout fails, the provider calls `cancel_order` and you have your USDC
   back at once. If the provider goes quiet, anyone can call `refund_order`
   after the deadline, and you get the bond too.

The contract already has these calls, and [airtime](https://skyjar.vercy.fun/airtime)
uses them today.

## What you would have to trust

The provider's word that you were paid, as with airtime. The contract cannot see
a bank account, and it cannot see Paycrest either. A provider that lies takes
your money. A bond does not help there, because only silence costs a provider
its bond. This is why cash out is not at the centre of Skyjar: a Lightning
receipt proves something, and a bank transfer does not.

## What is left to build

| Piece | Where |
|---|---|
| A Paycrest account for the provider, and its API key | Outside this repository |
| A wallet with USDC on Base, and a way to refill it | `services/api` |
| A flow that opens, follows and settles a Paycrest order | `services/api/src/flows`, next to airtime |
| Asking for a bank account, and checking whose it is | `apps/web`, the Cash out screen |
| Limits and identity checks that the law asks for | Before any real money |
