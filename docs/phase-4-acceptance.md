# Phase 4: the card in Apple Wallet and Google Wallet

A customer can keep the card in their phone's wallet. It shows the same code and stamps, and updates itself after each
visit. "db" tests are in `tests/db/wallet.test.ts`, "e2e" in `tests/e2e/phase4.spec.ts`, "unit" in `tests/unit/wallet.test.ts`.
The tests sign with a made-up certificate and talk to stand-ins for Apple and Google. A real phone is a separate check.

| ID | When | Then | Test |
|---|---|---|---|
| W1 | The keys for a wallet are not set up | Its button is not shown and nothing else changes | unit |
| W2 | A customer opens their card on an iPhone, an Android phone, or another device | They see the Apple button, the Google button, or both | e2e |
| W3 | They tap the Apple button | A signed pass with the shop's name and colour, the stamps, the reward and the personal code | unit, e2e |
| W4 | They tap the Google button | The card is made at Google once, and they go to Google's save page | e2e |
| W5 | A stamp is added, a reward is used, or a visit is reversed | Both wallets get the new state. The barber does not wait for it, and a wallet that fails never blocks a stamp | e2e |
| W6 | An iPhone registers for updates, asks what changed, fetches the pass, or removes it | Works only with that card's own token. A pass that did not change is not sent again | db, e2e |
| W7 | Someone guesses a card's id, or uses another card's token | Rejected, and nothing about the customer | db |
| W8 | Staff change a visit of another shop | They cannot read that card's wallet data. Staff never get the customer's secret link or code this way | db |
| W9 | A customer deletes their data | The Google card is switched off and the iPhone registrations are deleted | db, e2e |

Decisions made while building, open to change:

- Google gets no customer name, phone or email: only the shop, the stamps, the reward and the personal code.
- Wallet notifications only say that stamps or a reward changed. No marketing, by Apple's rules and the approved spec.
- After a deletion Apple gives us no way to remove the pass from a phone. Its code stops working at once.
- A new shop colour or name reaches a saved Apple pass at its next stamp, and Google when the next customer saves a card.
