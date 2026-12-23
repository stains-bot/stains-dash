# stains dashboard

Web dashboard for the stains bot: prefix, join ping, honeypot, autoroles and sticky messages.
It uses the bot's Postgres database directly and never creates or alters tables.

## Deploy on Vercel
1. Import this repo in Vercel.
2. Add the variables from `.env.example` under Project Settings > Environment Variables.
3. In the Discord Developer Portal > OAuth2 > Redirects, add `<BASE_URL>/api/auth/callback`.
4. Deploy. The database must accept connections from Vercel (use SSL, and a connection pooler if you have one).
5. If the dashboard uses its own database user, restart the bot and then run `grants.sql` as the owner of the bot's tables. Run it again whenever an update adds tables to it.

## Run locally
`cp .env.example .env`, fill it in, set `BASE_URL=http://localhost:3000`, then `npm install` and `npx vercel dev`.
Plain `vite` serves only the pages, not the `api/` functions.

## Layout
- `src/` React pages, built by Vite
- `api/` Vercel functions
- `server/` shared server code (secrets stay here)

## Notes
- Anyone can log in, except users on the bot's blacklist. People only see servers they can manage.
- Permissions: Manage Server (prefix, join ping, honeypot), Manage Roles (autoroles), Manage Messages (stickies).
- The bot's "fake permissions" are not honoured here; only real Discord permissions.
- Choosing a honeypot channel here does not post the bot's counter message. `honeypot setup` in Discord does.
- The bot's server whitelist is not checked here.
