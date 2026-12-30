# Phase 1 acceptance tests

Scope: accounts, sign-in, roles and tenant isolation. Written before the code.
Source: the approved V1 spec, screens and pre-build report (28 December 2026).

**Phase 1 passes when an account in one shop cannot read or change another shop's data.**

| ID | Given / when | Then | Checked by |
|---|---|---|---|
| A1 | An owner signs up with email and mobile and enters the 6-digit code | They are signed in and asked for shop details | e2e |
| A2 | An owner enters a wrong code | They are not signed in and see why | e2e |
| A3 | An unknown email or number is used on the sign-in page | No account is created, and the page does not reveal whether one exists | e2e |
| A4 | A phone number without a pending invite calls Supabase directly to sign up | Rejected, and no account is created | db |
| S1 | A signed-in owner submits shop details | One shop exists, in Ireland, EUR, Europe/Dublin | db, e2e |
| S2 | The same form is submitted twice at once | One shop, not two | db |
| S3 | A barber (phone account) tries to create a shop | Rejected | db |
| T1 | Owner A reads shops, staff, invites, customers or log | Only shop A's rows | db |
| T2 | Owner A asks for shop B's rows by ID | No rows | db |
| T3 | Owner A calls any write function with shop B's IDs | Rejected, and B's data is unchanged | db |
| T4 | Any user writes to a table directly, past the functions | Rejected | db |
| T5 | A visitor without an account reads any table | Rejected | db |
| T6 | Owner A opens shop B's page by URL | "Not found", and nothing about shop B | e2e |
| T7 | A new table is added to `public` without row level security | The test suite fails | db |
| R1 | A barber reads the customer list, staff, invites or log | No rows. Barbers must not browse customers | db |
| R2 | A barber invites, removes or edits | Rejected | db |
| R3 | A barber opens the owner's pages by URL | "Not found" | e2e |
| R4 | The platform admin lists shops | Sees all shops, but no customers, staff or logs | db |
| R5 | A user tries to make themselves platform admin | Rejected | db |
| I1 | A barber opens their invite and enters the code sent to that number | They join that shop as a barber | db, e2e |
| I2 | Someone else with the link but another number accepts | Rejected | db |
| I3 | An invite is expired, cancelled, replaced or already used | Rejected | db |
| I4 | A shop passes 10 staff or 20 invites a day | Rejected, to limit message cost abuse | db |
| M1 | An owner removes a barber who is still signed in | The barber's very next request returns nothing | db, e2e |
| M2 | A removed barber's past actions | Stay in the log | db |
| M3 | An owner tries to remove themselves | Rejected, so a shop always has an owner | db |
| L1 | Any change to a shop or its staff | One log row with who, what and when, and no phone number | db |
| L2 | An owner edits or deletes log rows | Rejected | db |
