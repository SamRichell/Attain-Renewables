# Writing a blog post

Each article has a **title**, a **date**, and a body made of paragraphs of text with
any number of photos placed between paragraphs. You write it in a plain text file,
run one command to turn it into the file the website needs, then upload it.

## 1. Write the text file

Copy `docs/blog-post-template.txt` and edit it. It has two parts, separated by a line
containing only `---`.

```
title: My Example Post Title
date: 04-05-2026
excerpt: One or two sentences shown on the blog list page.
cover: my-example-post/cover.jpg
---
First paragraph.

Second paragraph.

![Battery container on site](my-example-post/battery.jpg "Optional caption")

Third paragraph.
```

**Top part (before `---`)**

| Line | Required? | Notes |
| --- | --- | --- |
| `title:` | yes | The article headline. |
| `date:` | yes | Must be `DD-MM-YYYY`, e.g. `04-05-2026`. |
| `excerpt:` | yes | Short summary for the blog list page. |
| `cover:` | no | Image for the blog list card (see "Images" below). |
| `slug:` | no | The web address ending. Made from the title if left out (e.g. `my-example-post-title`). Never reuse the slug of an existing post, or you will overwrite it. |

**Bottom part (after `---`)**

- Separate paragraphs with a blank line.
- To add a photo, put this on a line **by itself**, with a blank line above and below:
  `![what the photo shows](folder/file.jpg "Optional caption")`
  The text in `[...]` is the description for screen readers. The caption in quotes is optional.
- You can have as many photos as you like, wherever you like between paragraphs.

## 2. Run the script

From the project folder:

```
npm run blog:post -- path/to/my-post.txt
```

If something is wrong (missing title, bad date, a photo in the middle of a paragraph)
it stops and tells you exactly what and which line. Otherwise it creates
`blog-out/<slug>.json` (the `blog-out/` folder holds generated files; it is not part
of the website) and prints:

1. the entry to add to `index.json`, and
2. the upload commands.

## 3. Upload to R2

Run the printed commands, replacing `<BUCKET>` with the name of the R2 bucket and
`<path-to-your-image>` with where the image is on your computer. They look like:

```
npx wrangler r2 object put <BUCKET>/blog/posts/my-example-post-title.json --file blog-out/my-example-post-title.json --content-type application/json --remote
npx wrangler r2 object put <BUCKET>/blog/images/my-example-post/battery.jpg --file C:\photos\battery.jpg --remote
```

An image written as `my-example-post/battery.jpg` in your text file ends up at
`blog/images/my-example-post/battery.jpg` in the bucket. (Full web addresses starting
with `https://` are used as they are and need no upload.)

## 4. Update `index.json`

The blog list page reads `blog/index.json`. Download the current one, add the entry the
script printed to the list, replace `"<next id>"` with the next unused number, and
upload it again:

```
npx wrangler r2 object get <BUCKET>/blog/index.json --file index.json --remote
(edit index.json)
npx wrangler r2 object put <BUCKET>/blog/index.json --file index.json --content-type application/json --remote
```

The new article is then at `/blog/<slug>` on the website.

## Image advice

- Use **JPG** (photos) or **WebP**. Avoid huge camera originals.
- Make them about **1600 px wide** and **under ~300 KB** each.
- The blog list page shows the image stored at `blog/images/<slug>` (the post slug, no file extension). The script's upload commands already put your `cover:` image there for you.
- Put each post's images in their own folder named after the post, so names never clash.

## Old posts

Posts written before this format (one block of HTML called `content`) keep working
unchanged. You don't need to convert them.
