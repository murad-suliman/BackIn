# BackIn

Read README.md first, and docs/phase-1-acceptance.md for what is guaranteed today.

- Write acceptance tests before code. Each phase gets its own file in docs/.
- Tenant data: add `shop_id`, row level security and an explicit grant. Writes go through a `security definer` function
  with `set search_path = ''` that checks the role and calls `private.log`. No phone numbers in the log.
- Never use the Supabase secret key in the app.
- User-facing words go in src/messages/en.ts. Use start/end in styles, never left/right (Arabic comes later).
- Next.js docs for the installed version are in node_modules/next/dist/docs.
