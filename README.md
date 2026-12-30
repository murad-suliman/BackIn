# BackIn

White-label digital loyalty for barbershops. Next.js, TypeScript and PostgreSQL on Supabase.

**Status:** phase 1 of 8, accounts, roles and tenant isolation. See [the acceptance tests](docs/phase-1-acceptance.md).

## Run it

Needs Node 22 and Docker.

```sh
npm install
npm run db:start                 # local Supabase; prints the keys
cp .env.example .env.local       # paste PUBLISHABLE_KEY into it
npm run dev                      # http://localhost:3000
```

- Owner codes arrive in the local mailbox at http://127.0.0.1:54324.
- Barber codes: invite `085 000 0002` or `085 000 0003`; the code is always `123456`. No real SMS is sent.
- To become platform admin, sign up, then run in the database:
  `insert into platform_admins select id from auth.users where email = 'you@example.com';`

## Test it

```sh
npm test              # isolation, roles, staff. Wipes the local database
npm run build && npm run test:e2e
```

## How isolation works

1. Every tenant row has `shop_id`. Row level security filters reads by the caller's active membership.
2. The app cannot write to tables. It calls database functions that check the role, apply the rules and write the log.
3. Membership is checked on every query, so a removed barber loses access at once.
4. The app does not hold the Supabase secret key, because that key skips all of the above.

A new table needs row level security, a `select` policy and an explicit grant. Test T7 fails without the first.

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
- [ ] Two-step sign-in for the platform admin account.
- [ ] Rate limits per visitor: sign-in requests reach Supabase from our server, so its per-IP limits are shared by
      all users, and one abuser could block sign-in for everyone.
- [ ] Scheduled deletion for expired invites, removed staff and log rows older than 24 months (GDPR).
