# BackIn

White-label digital loyalty for barbershops. Next.js, TypeScript and PostgreSQL on Supabase.

**Status:** phase 5 of 8. Accounts, roles and tenant isolation ([tests](docs/phase-1-acceptance.md)); customers join from a
QR code and get a card in the browser ([tests](docs/phase-2-acceptance.md)); barbers scan it, add stamps and redeem
rewards, also without internet ([tests](docs/phase-3-acceptance.md)); cards in Google Wallet (test
mode) and Apple Wallet (built, waiting for a paid Apple account) ([tests](docs/phase-4-acceptance.md)); an owner sets up
and publishes a shop alone, in eight steps ([tests](docs/phase-5-acceptance.md)).

## Run it

Needs Node 22 and Docker.

```sh
npm install
npm run db:start                 # local Supabase; prints the keys
cp .env.example .env.local       # paste PUBLISHABLE_KEY into it
npm run dev                      # http://localhost:3000
```

- Owner codes arrive in the local mailbox at http://127.0.0.1:54324.
- Barber and customer codes: use `085 000 0002` or `085 000 0003`; the code is always `123456`. No real message is sent.
- Customers: finish the setup and publish, then open the join link on the "QR poster" page.
- Scanning: the browser gives the camera to `localhost` and https pages only.
- To become platform admin, sign up, then run in the database:
  `insert into platform_admins select id from auth.users where email = 'you@example.com';`

## Test it

```sh
npm test              # isolation, roles, staff, customers, visits. Wipes the local database
npm run build && npm run test:e2e
```

## How isolation works

1. Every tenant row has `shop_id`. Row level security filters reads by the caller's active membership.
2. The app cannot write to tables. It calls database functions that check the role, apply the rules and write the log.
3. Membership is checked on every query, so a removed barber loses access at once.
4. The app does not hold the Supabase secret key, because that key skips all of the above.

Customers have no account. Supabase Auth checks their code, then the database deletes that account as it creates the card.
The card opens by a secret link (`/c/…`). The QR code on it holds a separate code, so scanning it does not reveal the link.

A new table needs row level security, a `select` policy and an explicit grant. Test T7 fails without the first.

## Wallet keys

They live in Vercel only: `GOOGLE_SERVICE_ACCOUNT` is the whole JSON key file of the `backin-wallet` service account, which
is a Developer in the Google Pay & Wallet console. A new value works after the next deployment. If a key was ever shared,
delete it in Google Cloud, make a new one and replace it in Vercel.

## Before the first real shop

- [x] Supabase project in Ireland (`eu-west-1`), with the migration applied.
- [ ] Vercel: set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Functions run in Dublin (`vercel.json`). Move to the Pro
      plan first: the free one is for non-commercial use. Set `APP_URL` once the real domain is connected.
- [ ] Copy these from `supabase/config.jsonc` into the project's Auth settings: email confirmation on, codes last
      10 minutes, both email templates, and the **before user created** hook. Without the hook, strangers can make us
      pay for messages. Do not copy the test numbers, the Twilio placeholders or the raised rate limits.
- [ ] Email provider (SMTP): Supabase's built-in sender is not meant for production.
- [ ] Messages go by WhatsApp, or by email to people without it (decided 30 December 2026). No SMS at launch; it stays
      in reserve. Supabase can send codes on WhatsApp through Twilio (`channel: "whatsapp"`). Needs our own approved
      WhatsApp sender. Store the channel per person as text with a check (`whatsapp`, `email`), so `sms` can be added
      without changing existing rows. Marketing by SMS would need new consent that names it.
- [ ] Let an owner invite a barber by email. Invites only take a phone number today, so a barber without WhatsApp could
      not get a code.
- [ ] Put the email provider's key in Supabase Vault as `resend_api_key`, so reward codes can be sent by email.
- [ ] Deleting a customer also deletes their code requests, so joining and deleting in a loop gets around the daily code
      limits. Keep a count that survives the deletion.
- [ ] Wallet keys in Vercel (names in `.env.example`), a pass tested on a real iPhone and Android phone, and publishing
      access from Google. Until then Google cards only work for test accounts.
- [ ] Use Apple's and Google's official "Add to Wallet" button artwork. The buttons are plain text today.
- [ ] Renew the Apple pass certificate before it expires, or passes stop updating.
- [ ] Two-step sign-in for the platform admin account.
- [ ] Rate limits per visitor: sign-in requests reach Supabase from our server, so its per-IP limits are shared by
      all users, and one abuser could block sign-in for everyone.
- [ ] A captcha on the join page. Limits today: 5 codes a day per person and 100 a day per shop, so an abuser could also
      use up a shop's 100 and block real customers.
- [ ] A lawyer checks the consent, terms and privacy texts and the data processing agreement (`t.agreement`). Then change
      its version, and have shops that accepted the draft, or were open before phase 5, accept the new one.
- [ ] Scheduled deletion for unfinished customer sign-ups, old code requests, expired invites, removed staff and log rows older than 24 months (GDPR).
