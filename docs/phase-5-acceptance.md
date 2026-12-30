# Phase 5: shop setup

A shop owner goes from sign-up to a printed QR code alone, in eight steps: account, shop, services and prices, look, reward,
reminders, staff, check and publish. "db" tests are in `tests/db/setup.test.ts`, "e2e" in `tests/e2e/phase5.spec.ts`,
"unit" in `tests/unit/setup.test.ts`.

| ID | When | Then | Test |
|---|---|---|---|
| W1 | A new owner follows the steps | Each step says which of 8 it is and "Continue" opens the next. At the end the program is live, with no other page needed | e2e |
| W2 | The owner leaves half way and signs in again | They land on the first step that is not done. What they saved is still there | e2e |
| W3 | The owner opens a later step before the ones it needs | They are sent to the missing step | e2e |
| W4 | The owner works alone | The staff step can be skipped | e2e |
| W5 | The shop is live | The same pages are its settings. Saving stays on the page | e2e |
| B1 | A shop is not published | Its join link shows nothing, no code is sent and nobody can join | db, e2e |
| B2 | Publishing without a priced service, a reward or a reminder choice | Rejected | db |
| B3 | Publishing without accepting the data processing agreement | Rejected, and the page says so | db, e2e |
| B4 | The owner publishes | Who accepted which version of the agreement, and when, is saved. Publishing twice changes nothing | db |
| B5 | A barber, or another shop's owner, saves the look, reward or reminders, or publishes | Rejected | db |
| L1 | The owner picks one of six colours, or any other | The card preview changes at once and its text stays readable | e2e |
| L2 | The owner uploads a logo | The phone makes it a small square picture first. It shows on the card, the join page, the wallets and the poster | db, e2e |
| L3 | The file is not a picture, or is too big | Rejected | db, unit |
| L4 | There is no logo | The shop's initials are used | e2e |
| G1 | The owner chooses the reward | It is one of their own services for free, or half off the first one. The page says what it costs them | unit, e2e |
| G2 | The owner chooses how long a reward is valid (3, 6 or 12 months) | The customer sees the last day before joining and on the card. After that day it cannot be used | db |
| G3 | The terms change later | Cards in progress and earned rewards keep theirs | db |
| M1 | The owner sets up reminders | Two messages, each on or off, with days, one of three texts and an optional come-back offer. The second is at least 7 days after the first | db, e2e |
| Q1 | The program is live | The owner downloads an A4 poster (PDF) in the shop's colour, with its name, offer and QR code. The code opens the join page | e2e; the printed code read by a scanner once, by hand |

Decisions made while building, open to change:

- Reminders are only saved here. They are sent from phase 6 on, and the page says so.
- Shops that already had an offer count as published. Before a real shop uses BackIn, its owner accepts the agreement.
- The agreement is a draft until a lawyer has checked it. A new text needs a new version number.
- The reward's last day is counted in the shop's time zone. Rewards earned before this phase have no last day.
- A wallet card shows the last day too, because no message is sent when a reward runs out.
- Logos are kept in the database, not in file storage: they are under 300 KB, and one place to check access is safer.
