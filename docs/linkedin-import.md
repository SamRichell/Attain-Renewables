# Import a LinkedIn post as a blog post

Status: **spec, to implement**. This extends `docs/admin-blog-upload.md` and `docs/admin-edit-delete.md`, and **every rule in both still applies**:
- auth first, CSRF, size caps
- strict validation
- magic-byte images
- server-generated keys, create-only writes
- no `content`, no `v-html`
- fail closed

## Why paste, not automatic

LinkedIn offers no way for this site to read posts automatically:
- Its posts API needs LinkedIn partner approval (Community Management API).
- Scraping LinkedIn breaks its terms and gets blocked.

So the flow is **paste and publish**. In the admin's **Import from LinkedIn** page, the admin:
1. pastes the post's link
2. pastes the post's text
3. optionally adds the post's picture
4. presses Publish

Everything else is filled in automatically, and the blog post shows a **"View the original post on LinkedIn"** link.

## Data model

Posts can carry an optional `source`:

```json
{ "title": "...", "slug": "...", "date": "DD-MM-YYYY", "blocks": [...],
  "source": { "type": "linkedin", "url": "https://www.linkedin.com/posts/..." } }
```

- **`source` is optional** on create (`POST`) and edit (`PUT`), and editable in the normal form. An empty field removes it.
- **`source.url`** must pass the server's LinkedIn URL check below. The server stores the **normalised** URL, never the raw input.

## LinkedIn URL check: server (`worker/validate.ts`, `parseLinkedInUrl`)

Accept only:
- **Scheme:** `https:` exactly.
- **Host:** exactly `www.linkedin.com` or `linkedin.com`. No other subdomains, no `lnkd.in` short links, no userinfo (`user@`) and no port.
- **Path:** one of:
  - `/posts/<chars>` where `<chars>` matches `[A-Za-z0-9_%-]{1,300}`, optionally with one trailing `/`
  - `/feed/update/urn:li:(activity|share|ugcPost):\d{10,25}`, optionally with one trailing `/`

  Accept the URN colon either raw or `%3A` encoded, and normalise it to `:`.
- **Length:** the whole input is at most 500 characters.

**Normalise** to `https://www.linkedin.com<path>`, **dropping the query string and fragment**. These carry tracking parameters such as `utm_*` and `trk`.

Anything else is a 400: "Link must be a LinkedIn post link (linkedin.com/posts/… or linkedin.com/feed/update/…)". Parse with `new URL()` and check the parts. Never use substring checks on the raw string.

## Date from the link (client-side convenience only)

- LinkedIn post IDs embed their creation time: `Number(BigInt(id) >> 22n)` is milliseconds since 1970.
- Extract the 19-digit ID from `activity-<id>`, `urn:li:activity:<id>`, `urn:li:share:<id>` or `urn:li:ugcPost:<id>`.
- If the resulting date falls between 2010 and tomorrow, pre-fill the date field with it. Otherwise use today.
- The server doesn't trust this. It validates the date like any other.

## Cover image is optional for LinkedIn posts

Many LinkedIn posts have no picture.

- **On `POST` with a valid `source`:** `cover` may be absent, and then no cover object is written. Without `source`, cover stays required, as today.
- **`index.json` entry:** when there's no cover, write `image: ""`. When there is one, write `image: slug` as before.
- **Public site** (`src/views/Blog.vue`): if a card image fails to load (`@error`), switch to `/logo.svg` with `object-contain` and padding on a light green background (`bg-green-50`). This covers LinkedIn posts with no cover and any missing image. Guard against an error loop: only switch once.

## Admin UI: new page `/linkedin`

- Header nav gains **Import from LinkedIn**, next to New post and All posts.
- **Fields**, in this order:
  1. LinkedIn post link (required)
  2. Post text (a large textarea, required)
  3. Picture (optional; becomes the cover **and** the first image section)
  4. a collapsible **Details** section with title, date and excerpt, pre-filled and editable
- **Pre-fill** runs live as the admin pastes:
  - **Title:** the first non-empty line of the text. Strip leading emoji and hashtags, trim, and cut to 150 characters at a word boundary.
  - **Excerpt:** the first 200 characters of the remaining text, cut at a word boundary with `…`, as a single line.
  - **Body:** the remaining text, after removing the title line. Split into paragraphs on blank lines, keeping the text as typed.
    - Trailing lines made only of hashtags are removed when **"Remove hashtags at the end"** is checked. It's checked by default.
    - Remove LinkedIn's `…see more` / `...more` artefacts if they end the text.
  - **Picture:** when one is added, the blocks are first text paragraph, then the image (alt defaults to the title and is editable), then the rest of the text. If the text has only one paragraph, the image is not placed inside the article and is used as the cover only. Blocks must start and end with text.
- **Preview:** shows exactly what the post will look like, including the LinkedIn link, rendered as text. No `v-html`.
- **Publish:**
  - Calls the existing `POST /api/posts` with `source` in `meta`.
  - Client-side, it validates the link with the same rules as the server (shared logic in a small module) and shows friendly errors.
  - On success, it shows the live link, as New post does.
- The normal **New post** and **Edit** forms gain an optional "LinkedIn post link" field, so a link can be added or removed later.

## Public site (`src/views/BlogPost.vue`)

- If `post.source?.type === 'linkedin'`, render **after the article**: a link "View the original post on LinkedIn →", styled like the existing green links, with `target="_blank" rel="noopener noreferrer"`.
- **Defence in depth:** only render the link if `source.url` parses with `new URL()`, has protocol `https:`, and hostname `www.linkedin.com` or `linkedin.com`. Otherwise render nothing. Never bind an unchecked URL to `href`.
- Type `source` in the `BlogPost` interface.

## Vercel: skip rebuilds for admin-only changes

Add `vercel.json` at the repo root containing **only**:
```json
{ "ignoreCommand": "git diff --quiet HEAD^ HEAD -- . ':(exclude)admin' ':(exclude)docs'" }
```
Vercel then skips rebuilding the public site when a commit only touches `admin/` or `docs/`. Don't add anything else to `vercel.json`, because rewrites and headers there would change how the live site is served.

## Tests (`admin/test/`; all existing tests must still pass)

**URL check, accepted**
- `/posts/…` and `/feed/update/urn:li:activity|share|ugcPost:<id>`
- `%3A`-encoded URNs
- a trailing `/`
- `linkedin.com` without `www`

**URL check, rejected**
- `http:`
- `evil.com/www.linkedin.com/posts/x`
- `www.linkedin.com.evil.com`
- `user@www.linkedin.com`
- a port
- `lnkd.in`
- `uk.linkedin.com`
- `/in/someone` (a profile, not a post)
- `javascript:` and `data:`
- over 500 characters
- a newline in the URL
- an empty path segment

**Normalisation**
- The query string and fragment are stripped, and the stored URL is the normalised form.

**Create and edit**
- `POST` with `source` and no cover → 201, no cover object, and an index entry with `image: ""`.
- `POST` without `source` and without cover → 400.
- `PUT` can add, change and remove `source`.
- Unknown keys inside `source`, or `type` other than `linkedin` → 400.

**Date from the link** (UI helper, plain unit test in vitest with no worker pool needed; it's fine to add a second vitest project or keep it pure TS)
- A known activity ID decodes to its known date.
- A garbage ID falls back to today.

## Docs

- Update `docs/admin-setup.md` with a short "Importing a LinkedIn post" section: open the post on LinkedIn, copy its link (••• → Copy link to post) and its text, paste both into Import from LinkedIn, add the picture if there is one (right-click the image → Save image), check the details, and Publish.
- Mention that the date is read from the link automatically.
