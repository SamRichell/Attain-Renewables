# Admin blog upload: setup guide

This sets up `https://admin.attainrenewables.com/newblog`, where approved people can publish blog posts. It uses two independent locks: Cloudflare Access (the login gate) and the Worker itself, which re-checks the login token and an email allow-list on every request. If either is misconfigured, requests are refused.

You need a Cloudflare account that already has the `attainrenewables.com` zone and the R2 bucket behind `cdn.attainrenewables.com`.

## 1. Create the Zero Trust account

Cloudflare dashboard → **Zero Trust**. Choose the **Free** plan (free for up to 50 users) and pick a team name. Your team domain is `<team>.cloudflareaccess.com`.

## 2. Create the Access application

Zero Trust → Access → Applications → **Add an application** → **Self-hosted**.

- Domain: `admin.attainrenewables.com` (the whole domain, no path).
- Session duration: **24 hours**.
- Identity providers: **One-time PIN** (codes sent by email), and/or Google.

## 3. Add the policy

- Action: **Allow**
- Include → **Emails**, listing exactly who may publish.
- Optionally require MFA when using Google.

## 4. Configure the Worker

**Bucket name:** set `r2_buckets[0].bucket_name` in `admin/wrangler.jsonc` to your R2 bucket's name. It's the only value that goes in that file.

**Secrets:** the GitHub repo is public, so the Access details and admin emails are stored as Cloudflare Worker **secrets**, never in `wrangler.jsonc`. From the `admin` folder, run each command and paste the value when asked:

```powershell
npx wrangler secret put ACCESS_TEAM_DOMAIN
```
```powershell
npx wrangler secret put ACCESS_AUD
```
```powershell
npx wrangler secret put ALLOWED_EMAILS
```

| Secret | Value |
|---|---|
| `ACCESS_TEAM_DOMAIN` | `<team>.cloudflareaccess.com` (Zero Trust → Settings → Team name and domain) |
| `ACCESS_AUD` | the application's AUD tag (Access controls → Applications → your app → Edit → Additional settings) |
| `ALLOWED_EMAILS` | comma-separated, same people as the Access policy, e.g. `a@example.com,b@example.com` |

Cloudflare won't show secret values again, so keep a copy in `admin/.dev.vars`, which git ignores and never commits. Until all three secrets are set, the Worker answers every API call with `500 Server not configured`.

## 5. Deploy

```powershell
cd admin
npm install
npm run deploy
```

`deploy` runs `vite build` and then `wrangler deploy`. The first deploy creates the custom domain `admin.attainrenewables.com`. The Worker writes to R2 through a binding, so no API tokens are needed anywhere.

## 6. Check it

- In a private window, `https://admin.attainrenewables.com/newblog` shows the Cloudflare login.
- After signing in, the form loads and shows your email.
- `curl -i https://admin.attainrenewables.com/api/me` with no login returns a redirect or 401/403, never data.
- In the Worker's settings, the workers.dev route and preview URLs show as disabled. (`wrangler.jsonc` sets `workers_dev` and `preview_urls` to `false`; a workers.dev URL would bypass Access.)

## 7. Adding or removing people

Update **both** the Access policy and the `ALLOWED_EMAILS` secret. Run `npx wrangler secret put ALLOWED_EMAILS` in the `admin` folder with the full new list; it takes effect straight away, no deploy needed. A person must be on both lists to get in.

## Notes

- This version can only create posts. There is no edit or delete; fix mistakes in R2 directly.
- Limits: 40 blocks, 20 images plus a cover, 5 MB per image, 30 MB per upload. Images must be JPEG, PNG or WebP.
- Each post records who created it in the R2 object's private metadata (`createdBy`, `createdAt`); the email is not in the public JSON.
- Local checks: `npm test` runs the test suite, `npm run build` type-checks and builds the UI.
