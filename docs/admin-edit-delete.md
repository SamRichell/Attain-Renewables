# Admin: edit and delete existing blog posts

Status: **spec, to implement**. This extends `docs/admin-blog-upload.md`. **Every rule in that spec still applies** to the new endpoints:
- auth first, before anything else
- the CSRF checks
- the size cap
- the security headers
- fail closed
- no `v-html`
- server-generated R2 keys
- the tests style

Security stays the top priority. Where this spec is strict, keep it strict.

## Decisions

- **Same people, same powers.** Anyone on the allow-list can create, edit and delete any post. There's a single role.
- **The slug never changes on edit.** URLs stay stable. Changing the title updates the title only.
- **Delete is recoverable (soft delete).** Every object belonging to the post is **moved** to `trash/<slug>-<unix-seconds>-<16 random hex>/<original key relative to blog/>`:
  - The random part makes the trash path unguessable, even though the bucket is publicly readable through the CDN.
  - The owner can add an R2 lifecycle rule to purge `trash/` after 30 days. Document this; don't implement it.
  - R2 has no move, so a move is a copy (`get` then `put` with the same httpMetadata, plus `customMetadata.deletedBy` and `deletedAt`) followed by a `delete`.
- **Legacy posts** (the 3 older posts with a `content` HTML field and no `blocks`) can be edited. Saving converts them to `blocks`. The server **never writes `content`**.
  - Conversion happens **client-side for display only**:
    1. Split `content` on `<br>` runs of 2 or more into paragraphs, and turn a single `<br>` into `\n`.
    2. Turn the HTML into text with `DOMParser` and `textContent`. Never `innerHTML` into the live DOM, and no `v-html`.
  - The UI shows a notice: "This older post will be saved in the new format. Its picture will remain the list cover. Add image sections if you want pictures in the article."
- **Edits are protected against overwriting someone else's change.** The editor loads the post's R2 etag and sends it back. The server writes with `onlyIf: { etagMatches }` and returns 409 "This post was changed by someone else. Reload to see the latest version." if it doesn't match.

## Worker routes (all under `/api`, auth first)

| Method + path | Behaviour |
|---|---|
| `GET /api/posts` | Returns `[{ slug, title, date, excerpt }]` from `blog/index.json`. Non-array index → 500. |
| `GET /api/posts/:slug` | Returns `{ title, slug, date, excerpt, blocks?, content?, version }`. `version` is the post object's etag. `excerpt` comes from the index entry. The cover URL is derived client-side. 404 if missing. |
| `PUT /api/posts/:slug` | Edit (multipart, below). `200 { slug, url }`. |
| `DELETE /api/posts/:slug` | Soft delete. `200 { slug }`. |
| `POST /api/posts` | Unchanged. |

- **`:slug`:** must match `^[a-z0-9]+(?:-[a-z0-9]+)*$` and be 1–100 characters, or return 404. Take it from the URL path only, after `decodeURIComponent` fails safe. Reject `%2F`, `..` and anything not matching. Only routes exactly `/api/posts/<slug>` match, with no trailing segments.
- **Methods:** a wrong method on a known path returns 405 with an `Allow` header.
- **CSRF:** `PUT` and `DELETE` require the same exact `Origin` and `X-Admin-Request: 1` checks as `POST`. Do not apply them to `GET`, which has no side effects.
- **`DELETE`** additionally requires a JSON body `{ "confirm": "<slug>" }` equal to the path slug, `Content-Type: application/json`, and a body of 1 KB or less. This stops accidental or replayed deletes of the wrong post.
- **Size:** `PUT` uses the same `Content-Length` check and the same 30 MB stream cap as `POST`.

## Edit upload format (`PUT`, multipart/form-data)

- **`meta`:** JSON:
  ```json
  { "version": "<etag from GET>", "title": "...", "date": "DD-MM-YYYY", "excerpt": "...",
    "blocks": [ { "type": "text", "text": "..." },
                { "type": "image", "existing": "<slug>/0-ab12cd34.jpg", "alt": "...", "caption": "..." },
                { "type": "image", "file": "img0", "alt": "..." } ] }
  ```
- **`cover`:** optional. If present, it replaces the cover. If absent, the cover is kept.
- **`img0` … `img19`:** new images, as in `POST`.

## Edit validation

Reuse the `POST` validators for title, excerpt, date, text, alt, caption, the block ordering rules, the image limits and the magic-byte check. Additionally:

- **`version`:** a required non-empty string of 200 characters or fewer.
- **Image blocks** have **exactly one** of `file` or `existing`.
- **`existing`:**
  - It must exactly equal the `src` of an image block in the **current stored post JSON** for this slug.
  - It's compared as a plain string. Never trust or resolve a path from the client, and never accept a key outside `<slug>/`.
  - Each `existing` may be used at most once.
- **Image count:** total image blocks (existing plus new) is at most 20.
- **Legacy posts** have no current image blocks, so any `existing` on them is a 400.
- **Field names:** unknown form fields, unknown keys and duplicate fields are a 400, as before.

## Edit publishing order (`worker/publish.ts`, new `editPost`)

1. Read the current post object. If it's missing, return 404.
   - If its etag is not `meta.version`, return 409 **before writing anything**.
   - Parse the current JSON to get the set of allowed `existing` srcs.
2. Write the new images, using Worker-generated keys under `blog/images/<slug>/` with create-only puts, as `POST` does. Number new files with a fresh random suffix. A clash is impossible but must not overwrite: create-only means it fails if one did.
3. If a new cover was sent, upload it to a temporary key first, then replace `blog/images/<slug>` by writing it with `onlyIf: { etagMatches: <current cover etag> }`.
   - If you can't make that atomic, write the cover **after** the post JSON succeeds. Document which order you chose.
   - Keep the previous cover in the trash path, so it's recoverable.
4. Write `blog/posts/<slug>.json` with `onlyIf: { etagMatches: meta.version }`.
   - If it returns null, return 409 and clean up the new images.
   - Contents: `{ title, slug, date, blocks }`. **No `content`. No email.**
   - customMetadata: keep the original `createdBy`/`createdAt`, and set `updatedBy`/`updatedAt`.
5. Update `blog/index.json`'s entry for the slug (title, date, excerpt; keep `id` and `image`), with etag concurrency and 3 retries, as `POST` does.
   - If the slug isn't in the index, add it back with the next id, so the post isn't orphaned.
6. **Only after** steps 4 and 5 succeed, move images that were in the old post but aren't referenced any more to the trash. Do this best effort and log failures, because the post is already correct.
7. On failure before step 4 succeeds, delete the new objects this request created. Never touch existing ones.
8. Log `edited <slug> by <email>` and return `200 { slug, url }`.

## Delete order (`deletePost`)

1. If `blog/posts/<slug>.json` doesn't exist, return 404.
2. **Remove the entry from `index.json` first**, with etag concurrency. That way the post disappears from the public list before any files move. If the slug isn't in the index, carry on.
3. Move to trash:
   - `blog/posts/<slug>.json`
   - the cover `blog/images/<slug>`, if it exists
   - every object listed under the prefix `blog/images/<slug>/`, paginated with `list({ prefix, cursor })`.

   **The prefix must end with `/`**, so deleting `solar` can never touch `solar-panels`. A test must prove this.
4. Each move copies, verifies the copy exists, then deletes the original. If any copy fails, stop, don't delete that original, and return 500. The index has already been updated, so the post is hidden either way. Log what remains.
5. Log `deleted <slug> by <email> to trash/<folder>` and return `200 { slug }`. Don't return the trash path to the client.

## Admin UI

- Add navigation in the header: **New post** (`/newblog`) and **All posts** (`/posts`).
  - Update the redirect in `main.ts` so `/posts` and `/edit/<slug>` are valid routes. Use a tiny router or simple `location.pathname` switching; no new dependencies are needed.
  - Anything else redirects to `/newblog`.
- **`/posts`:** a table of posts from `GET /api/posts`, showing date, title and slug, with **Edit** and **Delete** buttons.
- **Delete:**
  - Opens a confirmation dialog: "Delete '<title>'? It will disappear from the website. It can be recovered from the trash by a developer for a limited time."
  - The user must type the post's title, or the word `delete`, to enable the button.
  - It then calls `DELETE` with `{ confirm: slug }`, refreshes the list and shows a result message.
- **`/edit/<slug>`:**
  - Loads `GET /api/posts/<slug>` and pre-fills the same form used by `/newblog`. Refactor the form into a shared component; don't copy it.
  - Existing image blocks show the current image from `https://cdn.attainrenewables.com/blog/images/<src>`, so `img-src` in the CSP and `_headers` must allow `https://cdn.attainrenewables.com`. **That is the only CSP change allowed.**
  - The current cover is shown, with a "Replace cover" file input that's optional.
  - Existing images can be moved, removed, or have their alt and caption edited.
  - Save sends `PUT`. On 409, show the message and a Reload button. On success, show a link to the live post.
- **Legacy posts:** convert for display as described in Decisions, using `DOMParser` and `textContent` only, and show the notice.
- **No `v-html`, `innerHTML` or `eval`.** Still no third-party assets.

## Tests (add to `admin/test/`; all existing tests must still pass)

**Auth and CSRF on the new routes**
- Every new route without a token → 401. With an email not on the list → 403.
- `PUT` and `DELETE` with the wrong or missing Origin, or a missing `X-Admin-Request` → 403.
- `GET` routes don't require CSRF headers.

**Slug handling**
- `/api/posts/..%2F..%2Fx`, `/api/posts/a/b`, `/api/posts/UPPER`, `/api/posts/a%2Fb` and an over-long slug → 404, with nothing read or written outside the expected keys.

**Delete**
- Missing or mismatched `confirm` → 400. Non-JSON → 400. Body over 1 KB → 413.
- Happy path: the index entry is removed first, and the post JSON, cover and all images under `blog/images/<slug>/` (more than one page of `list` results) are moved under `trash/…`, keeping their content type. The originals are gone and `deletedBy` is set.
- **Prefix safety:** deleting `solar` leaves `blog/images/solar-panels/*` and `blog/posts/solar-panels.json` untouched.
- Deleting a missing post → 404, with no index change.

**Edit**
- Stale `version` → 409, with nothing written.
- `existing` not in the current post (including another post's image, `../`, an absolute URL, or `blog/…`) → 400.
- The same `existing` used twice → 400. Both `file` and `existing` on one block → 400.
- Happy path:
  - new images get create-only keys
  - removed images move to trash
  - kept images remain
  - the post JSON has no `content` and no email
  - `createdBy` is preserved and `updatedBy` is set
  - the index entry is updated with the same id
- Replacing the cover keeps the old cover in trash.
- Editing a legacy post (`content` only) writes `blocks` and drops `content`.
- Concurrent edit: the etag changes between `GET` and `PUT` → 409.
- A failure in the post JSON write → new images cleaned up, old objects untouched.

**Other**
- All responses from the new routes carry the security headers.

## Docs

- Update `docs/admin-setup.md`:
  - The new pages.
  - How deletes work.
  - Restoring from `trash/`: copy the objects back with `wrangler r2 object get`/`put`, then re-add the `index.json` entry.
  - The optional R2 lifecycle rule (Dashboard → R2 → bucket → Settings → Object lifecycle rules → delete objects with prefix `trash/` after 30 days).
