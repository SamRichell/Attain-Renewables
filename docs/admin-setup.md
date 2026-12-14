# Admin blog upload: setup guide

This sets up `https://admin.attainrenewables.com/newblog`, where approved people can publish, edit and delete blog posts. It uses two independent locks: Cloudflare Access (the login gate) and the Worker itself, which re-checks the login token and an email allow-list on every request. If either is misconfigured, requests are refused.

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

## 8. Editing and deleting posts

The admin has four pages (use the links in the header):

- **New post** (`/newblog`): publish a new post.
- **Import from LinkedIn** (`/linkedin`): turn a LinkedIn post into a blog post (see section 9).
- **All posts** (`/posts`): every post with **Edit** and **Delete** buttons.
- **Edit** (`/edit/<slug>`): change the title, date, excerpt, text, pictures and optionally the cover. The post's web address (slug) never changes, even if the title does. If someone else saved the same post in the meantime, saving shows "This post was changed by someone else" and a Reload button; nothing is overwritten.

Everyone on the allow-list can create, edit and delete any post.

**Older posts** (the ones stored as one block of HTML) can be edited too. The editor shows their text as plain text; saving converts them to the new format (their cover picture is kept). Formatting such as bold is not carried over.

### How deletes work

Delete asks you to type the post's title (or `delete`). The post is removed from the blog list first, then its files are **moved** (not erased) into the R2 bucket under `trash/<slug>-<time>-<random>/`. The same trash is used for pictures you remove from a post or replace as the cover. The random part means nobody can guess a trash address, even though the bucket is publicly readable.

### Restoring something from the trash

1. Find it: Cloudflare dashboard → R2 → your bucket → browse `trash/`, or `npx wrangler r2 object get <bucket>/trash/<folder>/posts/<slug>.json --remote --file post.json`.
2. Copy each object back to its original place with `wrangler r2 object put`. The path under the trash folder is the original path without the leading `blog/`. For example `trash/<folder>/posts/<slug>.json` goes back to `blog/posts/<slug>.json`, `trash/<folder>/images/<slug>` (the cover) to `blog/images/<slug>`, and `trash/<folder>/images/<slug>/0-ab12cd34.jpg` to `blog/images/<slug>/0-ab12cd34.jpg`. Pass the original content type with `--content-type` (`application/json`, `image/jpeg`, `image/png` or `image/webp`).
3. If the post was deleted, add its entry back to `blog/index.json` (download it, add `{ "id": ..., "title": ..., "slug": ..., "date": ..., "excerpt": ..., "image": "<slug>" }`, and upload it again).

### Optional: empty the trash after 30 days

Cloudflare dashboard → R2 → your bucket → Settings → **Object lifecycle rules** → add a rule that deletes objects with the prefix `trash/` after 30 days. The admin does not do this by itself; without the rule, the trash is kept forever.

## 9. Importing a LinkedIn post

LinkedIn doesn't let this site read posts automatically, so you paste them in:

1. Open the post on LinkedIn. Click **•••** → **Copy link to post**.
2. Select and copy the post's text.
3. In the admin, open **Import from LinkedIn**. Paste the link and the text.
4. If the post has a picture, right-click it on LinkedIn → **Save image**, then choose that file under **Picture**. It becomes the list cover and the first picture in the article.
5. Open **Details** to check the title, date and excerpt. They are filled in for you and you can change them. Untick **Remove hashtags at the end** if you want to keep them.
6. Check the preview and press **Publish post**.

The **date is read from the link automatically** (LinkedIn post links contain the time the post was created). If the link has no readable date, today's date is used.

The published post shows a "View the original post on LinkedIn →" link under the article. Only LinkedIn post links (`linkedin.com/posts/…` or `linkedin.com/feed/update/…`) are accepted, and tracking parameters are removed. Posts without a picture show the Attain logo on the blog list. You can add, change or remove the LinkedIn link of any post later in **New post** or **Edit**.

## Notes

- Posts can be created, edited and deleted (see section 8). Deleted posts go to `trash/` and can be restored by a developer.
- Limits: 40 blocks, 20 images plus a cover, 5 MB per image, 30 MB per upload. Images must be JPEG, PNG or WebP.
- Each post records who created it and who last edited it in the R2 object's private metadata (`createdBy`, `createdAt`, `updatedBy`, `updatedAt`); the email is not in the public JSON.
- Local checks: `npm test` runs the test suite, `npm run build` type-checks and builds the UI.
