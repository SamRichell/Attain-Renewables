# Admin blog upload: `admin.attainrenewables.com/newblog`

Status: **spec, to implement**. Security is the top priority. Where this spec is strict, keep it strict.

## Architecture

```
Browser ──► Cloudflare Access (login gate for ALL of admin.attainrenewables.com)
              │  signed JWT in header Cf-Access-Jwt-Assertion
              ▼
        Worker "attain-blog-admin"  (custom domain admin.attainrenewables.com only)
          ├─ static assets: admin UI (Vite + Vue + Tailwind), served at /newblog
          └─ /api/*: verifies the Access JWT itself, validates input, writes to R2
              ▼
        R2 bucket (served publicly at cdn.attainrenewables.com)
          blog/index.json · blog/posts/<slug>.json · blog/images/...
```

- The public site stays on Vercel and is not changed. No admin code ships to the public site.
- **Two independent locks:**
  1. Cloudflare Access blocks anyone who isn't signed in before the request reaches the Worker.
  2. The Worker checks the Access JWT signature, audience, issuer and expiry, and checks the email against its own allow-list, on every API call.

  If either lock is missing or misconfigured, requests fail closed.
- **No credentials in code or the repo.** The Worker writes to R2 through a binding, not an API token. The config values (Access team domain, AUD tag, allowed emails) are not secrets.
- **Create only.** No edit or delete endpoints in this version, which keeps the attack surface small.

## Layout (all new, under `admin/`, with its own `package.json`)

```
admin/
  package.json          # vite, vue, tailwind, wrangler, jose, vitest, @cloudflare/vitest-pool-workers, typescript
  wrangler.jsonc
  .gitignore            # node_modules, dist, .wrangler, .dev.vars
  vite.config.ts        # builds app/ → dist/
  app/                  # admin UI (index.html, src/main.ts, src/NewBlog.vue, src/style.css, public/_headers)
  worker/
    index.ts            # router + security headers
    auth.ts             # Access JWT verification
    validate.ts         # parsing + validation of the upload
    images.ts           # magic-byte sniffing
    publish.ts          # R2 writes
  test/                 # vitest (workers pool, miniflare R2)
```

The root site build (`npm run build` at repo root) must not pick up `admin/`. Check that `tsconfig*.json` and `vite.config.ts` at the root don't include it.

## `wrangler.jsonc`

```jsonc
{
  "name": "attain-blog-admin",
  "main": "worker/index.ts",
  "compatibility_date": "<today>",
  "workers_dev": false,          // REQUIRED: a *.workers.dev URL would bypass Cloudflare Access
  "preview_urls": false,         // REQUIRED: same reason
  "routes": [{ "pattern": "admin.attainrenewables.com", "custom_domain": true }],
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  },
  "r2_buckets": [{ "binding": "BLOG_BUCKET", "bucket_name": "<BUCKET>" }],
  "vars": {
    "ACCESS_TEAM_DOMAIN": "<team>.cloudflareaccess.com",
    "ACCESS_AUD": "<access-application-aud-tag>",
    "ALLOWED_EMAILS": "",          // comma-separated, compared lowercase
    "ADMIN_ORIGIN": "https://admin.attainrenewables.com",
    "PUBLIC_SITE_URL": "https://www.attainrenewables.com"
  }
}
```

## Authentication (`worker/auth.ts`)

- On every `/api/*` request, run auth **before** reading the body.
- Token: only the `Cf-Access-Jwt-Assertion` request header. Don't read cookies and don't accept a token from the query string or body.
- Verify with `jose`:
  ```ts
  jwtVerify(token, keySet, {
    issuer: `https://${ACCESS_TEAM_DOMAIN}`,
    audience: ACCESS_AUD,
    algorithms: ['RS256'],
  })
  ```
  - In production, `keySet` is `createRemoteJWKSet(new URL(`https://${ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`))`, created once per isolate.
  - Write `verifyAccess(request, env, keySet)` so tests can pass `createLocalJWKSet(...)`.
  - **Never add an env flag, header or "dev mode" that skips verification.**
- Require `payload.email` to be a string. Lowercase it and require it to appear in `ALLOWED_EMAILS`, split on commas, trimmed and lowercased.
- Fail closed:
  - If `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` or `ALLOWED_EMAILS` is empty or still a `<placeholder>`, return 500 `{"error":"Server not configured"}`.
  - A missing, invalid or expired token returns 401 `{"error":"Not signed in"}`. A valid token whose email isn't allowed returns 403 `{"error":"Not allowed"}`.
  - Never say *why* a token failed in the response, and never log tokens.

## Routes (`worker/index.ts`)

| Method + path | Behaviour |
|---|---|
| `GET /api/me` | Auth, then `{ "email": "<email>" }` |
| `POST /api/posts` | Auth, then CSRF checks, size check, validation, publish. `201 { slug, url }` |
| any other `/api/*` | 404 (wrong method on a known path: 405) |

- **CSRF (POST only, after auth):** require `Origin` to equal `ADMIN_ORIGIN` exactly, and the header `X-Admin-Request: 1`. Otherwise return 403.
- **Size:** require `Content-Length` and reject it if it's over 30 MB with 413. Check this **before** `request.formData()`.
- Unexpected errors: log the error server-side (without request contents) and return 500 `{"error":"Something went wrong"}`. Never return stack traces.
- **Every Worker response** gets these headers:
  - `Content-Type: application/json; charset=utf-8`
  - `Cache-Control: no-store`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - the CSP below

## Upload format (multipart/form-data)

- `meta`: a JSON string:
  ```json
  { "title": "...", "date": "DD-MM-YYYY", "excerpt": "...",
    "blocks": [ { "type": "text", "text": "..." },
                { "type": "image", "file": "img0", "alt": "...", "caption": "..." } ] }
  ```
- `cover`: an image file (required)
- `img0` … `img19`: image files referenced by image blocks

## Validation (`worker/validate.ts`). The server is authoritative.

**Form fields**
- Allowed form field names are only `meta`, `cover` and `img0`–`img19`. Anything else is a 400.
- Every `imgN` must be referenced by exactly one image block, and every referenced `file` must be present.

**Text rules**
- Normalise all strings: `\r\n` and `\r` become `\n`. Strip control characters other than `\n` and `\t`. Trim.
- `title`: 1–150 chars, single line.
- `excerpt`: 1–300 chars, single line.
- `date`: must match `^\d{2}-\d{2}-\d{4}$` and be a real calendar date. This is the format the live posts use.

**Blocks**
- 1–40 blocks. At least one text block. The first and last blocks must be text.
- No two image blocks next to each other. Images go *between* paragraphs, per the owner's layout.
- `text`: 1–20,000 chars.
- `alt`: 1–200 chars (required).
- `caption`: 0–200 chars, optional.
- Unknown keys or unknown `type` values: 400.

**Images**
- Max 20 images plus the cover. Each 1 byte to 5 MB.
- Detect the type **from magic bytes only**, ignoring the filename and the browser's MIME type:
  - JPEG: `FF D8 FF`
  - PNG: `89 50 4E 47 0D 0A 1A 0A`
  - WebP: `RIFF....WEBP`
  - Anything else, **SVG and GIF included**, is a 400.

**Slug**
- Derive it from the title the same way `scripts/blog-post.mjs` does (lowercase, non-alphanumerics become `-`, trimmed). Then require `^[a-z0-9]+(?:-[a-z0-9]+)*$` and a length of 3–100.
- User input never chooses a path in any other way.

**Errors**
- 400 with `{ "error": "<specific message for the admin>" }`.

## Publishing (`worker/publish.ts`)

1. If `blog/posts/<slug>.json` exists (`head`), or the slug is already in `index.json`, return 409 `{"error":"A post with this title already exists"}`.
2. Write the images to `blog/images/<slug>/<n>-<8 random hex chars>.<ext>`.
   - The Worker generates the names. **Never** use client filenames.
   - Set `httpMetadata.contentType` from the sniffed type.
3. Write the cover to `blog/images/<slug>` (no extension; this is where the list card reads it), with its sniffed content type.
4. Write `blog/posts/<slug>.json`:
   - Contents: `{ title, slug, date, blocks }`. Image blocks become `{ type:"image", src:"<slug>/<n>-<hex>.<ext>", alt, caption? }`.
   - **No `content` HTML field, ever.** The public site renders blocks as text, so admin input can't inject markup into the public site.
   - Set `contentType: application/json` and `cacheControl: public, max-age=60`.
   - Set `customMetadata: { createdBy: <email>, createdAt: <ISO> }`. The audit trail stays private; the email doesn't go in the public JSON.
5. Update `blog/index.json` last, so a post never appears in the list before its files exist.
   - `get` it (keep the etag) and require a JSON array.
   - Append `{ id: <max numeric id + 1>, title, slug, date, excerpt, image: "<slug>" }`.
   - `put` with `onlyIf: { etagMatches }`. If the precondition fails, re-read and retry up to 3 times, then return 409.
   - Use the same httpMetadata as the post JSON.
6. If any step fails, delete (best effort) every object this request created, then return an error.
7. Return `201 { slug, url: "<PUBLIC_SITE_URL>/blog/<slug>" }`. Log one line: `published <slug> by <email>`.

## Admin UI (`admin/app/`)

- Routes:
  - `/` redirects to `/newblog`. Use a plain JS redirect, or render the same page.
  - `/newblog` is the form.
- Header: the signed-in email (from `GET /api/me`) and a "Sign out" link to `/cdn-cgi/access/logout`.
  - If `/api/me` returns 401, show "Your session has expired" with a reload button.
  - If it returns 403, show "This account isn't allowed".
- Form fields:
  - title
  - date (`<input type="date">`, sent as DD-MM-YYYY, defaulting to today)
  - excerpt
  - cover (file input with `accept="image/jpeg,image/png,image/webp"` and a preview)
- Block editor:
  - Starts with one text block. Buttons: "Add paragraph block" and "Add image".
  - Each block has move up, move down and remove controls.
  - Image blocks have a file input, a preview (`URL.createObjectURL`), alt text (required) and an optional caption.
- Preview panel: shows the final layout (title, date, blocks) the way the public site renders it, as text, never `v-html`.
- Client-side checks mirror the server rules, for friendliness only.
- Submit:
  - `fetch('/api/posts', { method: 'POST', body: formData, headers: { 'X-Admin-Request': '1' }, credentials: 'same-origin' })`.
  - Disable the button while sending.
  - On 201, show a success message with a link to the live URL and reset the form.
  - On error, show the server's `error` message.
- No `v-html` anywhere. No third-party scripts, fonts or CDNs. Use Tailwind for styling, matching the site's green (`green-600`).
- `app/public/_headers` applies to the static assets:
  ```
  /*
    Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
    X-Content-Type-Options: nosniff
    Referrer-Policy: no-referrer
    Strict-Transport-Security: max-age=31536000; includeSubDomains
    Permissions-Policy: camera=(), microphone=(), geolocation=()
    X-Frame-Options: DENY
  ```
  Make sure the built app works under this CSP: no inline scripts, and no inline `<style>` in `index.html`.

## Tests (`admin/test/`, vitest + `@cloudflare/vitest-pool-workers`, miniflare R2)

Generate an RSA key pair with `jose` in the tests and sign tokens with it. Every case below must be a test:

**Auth**
- no token → 401
- bad signature → 401
- wrong `aud` → 401
- wrong `iss` → 401
- expired → 401
- `alg: none` / HS256 token → 401
- email not in the list → 403
- email allowed regardless of case → OK
- config placeholder left in → 500

**CSRF and size**
- POST with the wrong Origin → 403
- POST with no Origin → 403
- POST with no `X-Admin-Request` → 403
- `Content-Length` > 30 MB → 413
- no `Content-Length` → 411 or 413

**Validation**
- unknown form field → 400
- unknown block type → 400
- two images next to each other → 400
- first block is an image → 400
- an image block references a missing file → 400
- an unreferenced `imgN` → 400
- an SVG file named `.png` with type `image/png` → 400
- a GIF → 400
- a file > 5 MB → 400
- bad date `31-02-2026` → 400
- a title of `../../etc` produces a safe slug (`etc`), and nothing is written outside `blog/`
- a title made only of symbols → 400

**Publishing**
- duplicate slug → 409
- happy path:
  - the expected objects exist with the right content types
  - the post JSON has no `content` and no email
  - the index has a new entry with the next id
  - the customMetadata `createdBy` is set
- a failure partway (mock a `put` throwing) → the objects created so far are deleted

**Other**
- `GET /api/nope` → 404
- every response has the security headers

## Setup guide: `docs/admin-setup.md` (for the owner)

1. Cloudflare dashboard → Zero Trust. Choose the **Free** plan (free for up to 50 users) and pick a team name.
2. Access → Applications → Add → **Self-hosted**.
   - Domain: `admin.attainrenewables.com` (whole domain, no path).
   - Session duration: 24 hours.
   - Identity: One-time PIN (codes sent by email), and/or Google.
3. Policy: Action **Allow**, Include → **Emails**, listing exactly who may publish. (Optionally require MFA when using Google.)
4. Copy the application's **AUD tag** and the team domain (`<team>.cloudflareaccess.com`) into `admin/wrangler.jsonc`, along with the R2 bucket name and `ALLOWED_EMAILS`, using the same emails as the policy.
5. `cd admin && npm install && npm run deploy`, where `deploy` = `vite build && wrangler deploy`.
6. Check:
   - In a private window, `https://admin.attainrenewables.com/newblog` shows the Cloudflare login.
   - After signing in, the form loads and shows your email.
   - `curl -i https://admin.attainrenewables.com/api/me` with no login returns a redirect or 401/403, never data.
   - In the Worker settings, the workers.dev route shows as disabled.
7. Remember: adding or removing a person means updating **both** the Access policy and `ALLOWED_EMAILS`.
