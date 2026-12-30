# Phase 3: stamps and rewards

A barber scans the customer's personal code, confirms the paid visit and the stamp is added. A full card becomes a reward,
which is used once. "db" tests are in `tests/db/visits.test.ts`, "e2e" in `tests/e2e/phase3.spec.ts`, "unit" in `tests/unit`.

| ID | When | Then | Test |
|---|---|---|---|
| S1 | An owner saves services and prices | Staff see them when they record a visit. Past visits keep their old name and price | db, e2e |
| S2 | A barber, or another shop's owner, changes services or the owner PIN | Rejected | db |
| V1 | A barber scans a card and confirms a paid visit | One visit and one stamp, saved under the barber's name. The customer's page shows it without a reload | db, e2e |
| V2 | "Confirm" is sent twice, or twice at once | One visit and one stamp | db |
| V3 | A second stamp on the same day in the shop's time zone | Rejected for a barber. Added with a reason and the owner's PIN | db, e2e |
| V4 | The PIN is wrong 5 times in a day | It locks for a day. The owner can still approve from their own phone, or set a new PIN | db |
| V5 | A card from another shop, a deleted card or any other QR code is scanned | "Not from your shop", and nothing about the customer | db, e2e |
| V6 | A customer has no phone with them | The barber finds the card by full mobile or email only. Searches are logged and limited to 30 an hour | db, e2e |
| V7 | Barbers read customers, visits or rewards directly, or a removed barber records a visit | No rows, or rejected | db |
| R1 | The last stamp is added | The card starts again at 0 with the current offer, and the reward waits, with the terms it was earned on | db, e2e |
| R2 | A reward is used by a customer who joined with a mobile | The barber enters the last 3 digits of the number. No stamp is added | db, e2e |
| R3 | A reward is used by a customer who joined with an email | A 4-digit code goes to that email and lasts 10 minutes. A new code cancels the old one. Staff never see the code or the full email | db |
| R4 | The code is lost or the customer cannot open their email | The barber sends a new one, or the owner approves with a reason, and that is saved under the owner's name | db, e2e |
| R5 | Two phones use the same reward at once | One succeeds. The other sees when, and by whom, it was used | db |
| R6 | The digits or the code are wrong 5 times in a day | Only the owner can approve that card's rewards until the next day | db |
| X1 | An owner reverses a visit with a reason | The stamp is taken back and the visit stays in the list, marked. Barbers cannot do it | db, e2e |
| X2 | The reversed visit completed a card | An unused reward is taken back and the card returns to one stamp short | db |
| X3 | That reward was already used | The owner is warned first. The balance never goes below 0 | db |
| X4 | An owner reverses a used reward | The customer can use it again | db |
| O1 | There is no internet | The scan page still opens, reads a code and keeps the visit on the phone. No name or balance is shown or stored | e2e |
| O2 | The internet comes back | Each waiting visit is added once, on the day it happened. If it cannot be added, the barber is told why | db, e2e |
| O3 | A visit waits longer than 3 days, or has a time in the future | Too old: rejected. Future: saved as now | db |
| O4 | A reward is used without internet | Not possible, and the page says so | e2e |
| D4 | A customer deletes their data | Their card and rewards go. Visits stay without a name, for the shop's totals | db |

Decisions made while building, open to change:

- Services and prices have a simple page now, because a visit needs one. It becomes a setup step in phase 5.
- "Manager" in the spec is the shop's owner. Their 4-digit PIN works on the barber's phone. On their own phone they
  give only a reason.
- The owner can approve any reward without digits or a code, not only for customers who joined by email.
- Reward codes are sent by the database itself, so neither the app nor a barber can read them. This needs the email
  provider's key in Supabase Vault (`resend_api_key`). Until then the barber sees that emails are off, and the owner approves.
- A visit added after being offline is marked as added later, because its time comes from the barber's phone.
