# Roadmap

[Live, simulated, planned](https://skyjar.vercy.fun/docs/status) says what works
today. This is what comes after, in this order.

1. **An audit, then real money.** The contract cannot be fixed once people use
   it, so someone else has to look for mistakes first.
2. **Other people's Lightning wallets.** Today's nodes stand on a private
   Bitcoin test chain. The node can already join Mutinynet, a public test
   network, with a change of settings. After that comes Bitcoin itself.
3. **More than one provider.** The contract takes anyone who leaves a deposit.
   The API and the SDK still have to compare their offers and pick one.
4. **Receiving with your own secret.** With `lock` and `claim_lock` the provider
   never has the chance to keep a payment. The contract has both. The app does
   not use them yet.
5. **Cash out to a bank or mobile money.** The plan is in
   [CASHOUT.md](CASHOUT.md).
6. **Airtime that arrives.** A real reseller behind the `topUp` function in
   [airtime.ts](../services/api/src/flows/airtime.ts). The money already moves
   the way it would.

## What we will not add

- **A token.** Nothing here needs one.
- **Yield, lending or staking.** Money in Skyjar is on its way to someone.
- **Accounts that we hold.** Your key stays yours.
- **A payroll product.** [payroll.ts](../examples/payroll.ts) pays a list of
  people in 38 lines. That is where we stop.
