# Phase 2 acceptance tests

Scope: a customer joins a shop from its QR code, confirms who they are, and gets a card in the browser.
Written before the code. Source: the approved V1 spec, screens and pre-build report, plus the decision of
30 December 2026: messages go by WhatsApp, or by email to people without it. No SMS at launch.

**Phase 2 passes when a number that already joined a shop gets the same card back.**

| ID | Given / when | Then | Checked by |
|---|---|---|---|
| P1 | An owner chooses stamps, reward and colour, and saves | The join page works, and the owner sees its QR code and link | db, e2e |
| P2 | An owner changes the offer later | New cards use it. Cards in progress keep the terms they started with | db |
| P3 | A barber, or another shop's owner, changes the offer | Rejected | db |
| J1 | A new customer enters a full name and a mobile, then the WhatsApp code | Their card opens with 0 stamps. No app and no password | db, e2e |
| J2 | The same number joins the same shop again, on another phone | The same card comes back, not a second one | db, e2e |
| J3 | The same number joins another shop | A separate card. Neither shop can see the other | db |
| J4 | A customer types an email in the same field | The code goes by email instead, and the card opens. No mobile is asked for | db, e2e |
| J5 | A number and an email join the same shop | Two cards. Each opens only with its own code | db |
| J6 | Someone calls the join function without a code, or with a number they did not confirm | Rejected | db |
| J7 | A wrong name, number, email or code | No card. The message is under the field that is wrong, and what was typed stays | unit, e2e |
| J11 | The number or email looks right, but the code cannot be sent to it | The message names the number or the email, not "that did not work" | unit, e2e |
| J8 | The join link is unknown, or the shop has not saved its offer | "Not available", and nothing about the shop | db, e2e |
| J9 | An owner or barber joins as a customer on their own phone | They stay signed in to their shop | db, e2e |
| J10 | The same join is sent twice at once | One customer and one card | db |
| B1 | A new customer adds a birthday, day and month only | It is saved and shown under "Your data". No year is asked for or stored | unit, db, e2e |
| B2 | A customer leaves the birthday empty | They join as usual | unit, db, e2e |
| B3 | A customer joins again with another birthday, or with one they left out the first time | The first answer stays, so nobody can move their birthday to get an offer | db, e2e |
| B4 | Only a day or only a month, or a date like 31 February | No card, and the message is under the birthday | unit, db, e2e |
| L3 | Someone asks for codes again and again | At most 5 a day per person and shop, and 100 a day per shop, to limit message cost abuse | db |
| L4 | A phone number that did not just ask to join signs up directly with Supabase | Rejected, and no account is created | db |
| K1 | Anyone opens a card link that does not exist | "Not available" | db, e2e |
| K2 | An owner reads cards | Only their shop's, and never the secret link or the personal code | db |
| K3 | A barber or visitor reads cards, consents or join requests | No rows, or rejected | db |
| K4 | A customer opens their card | Shop, stamps, reward and a personal QR code. The personal code is not the card link | db, e2e |
| K5 | A shop chooses its colour | Every customer page uses it for the header, buttons, links and tick box. A colour too light to read becomes dark ink there. BackIn's own pages stay navy | unit, e2e |
| C1 | A customer joins without ticking the box | The card works, and reminders are off | db, e2e |
| C2 | A customer ticks the box | The exact words, version, time, contact and method are kept | db |
| C3 | A customer turns reminders off from the card, without signing in | Off at once. Both changes stay on record | db, e2e |
| C4 | A returning customer leaves the box empty | Their earlier choice does not change | db |
| D1 | A customer deletes their data and confirms with a code | Name, contact, card and consents are gone. The log says that a customer was deleted, not who | db, e2e |
| D2 | Someone holding only the card link tries to delete | Rejected without the code | db |
| D3 | A customer finishes joining | No sign-in account is left behind for them | db |

Changed on 30 December 2026 after the first trial: the form has two fields, full name and "mobile or email". What is
typed decides the channel. Before, there was a mobile field and a switch that added an email field.

Decisions made while building, open to change:

- A customer has no account. After the code, the card opens from a secret link that the phone keeps.
- The colour and the offer are on one simple page for now. Services, prices, validity, logo and poster come with
  the setup steps in phase 5.
- Birthday offers are not sent yet. They come after the first version, and only to customers who agreed to offers.
- A customer who deletes their data can join again with a new birthday, and starts from 0 stamps. The offer needs its
  own guard when it is built.
- One word is accepted as a full name, because some people have only one.
- Someone who first joined on WhatsApp and later uses email gets a second card. The page does not say that the
  number is already known, because that would tell a stranger who the shop's customers are.
