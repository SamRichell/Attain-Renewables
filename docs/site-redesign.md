# Public site redesign: professional, not "AI template"

Status: **spec, to implement**. Scope: the public site only (`src/`, `index.html`, `public/`). Don't touch `admin/`.

## What's wrong now (remove all of it)

- **Colour:** Tailwind's bright `green-600` and green gradients clash with the logo's colours. There are mint (`green-50`) section backgrounds and gradient overlays everywhere.
- **Shapes and effects:** pill buttons (`rounded-full`), glassy translucent badges, heavy drop shadows and rounded-2xl cards.
- **Motion:** every block fades in on scroll (`animate-fade-in-up`), and there's a bouncing scroll indicator.
- **Icons:** emoji (⛽ ⚡ ☀️ 🔄 📞 💰 🔓 🏗️ 📊 📧 📞).
- **Copy:** slogan headings ("Built for the Energy Revolution", "Accelerating Clean Energy Adoption", "Ready to Make the Switch?", "Empowering the renewable energy transition").
- **Placeholders:** placehold.co images on Products.
- **Footer:** a one-line footer with no company details.
- **Global CSS:** a global `img { object-fit: contain }` leaking out of `Blog.vue`.

## Design direction

The feel is a **restrained, industrial B2B supplier**, the way a serious engineering or energy-equipment firm presents itself:
- confident type
- the logo's own colours
- thin rules instead of shadows
- square-ish corners
- specific factual copy
- nothing decorative that doesn't carry information

## Design tokens: `src/index.css` (Tailwind v4 `@theme`)

The colours come from `public/logo.svg`.

```css
@import "tailwindcss";
@import "@fontsource/ibm-plex-sans/400.css";
@import "@fontsource/ibm-plex-sans/500.css";
@import "@fontsource/ibm-plex-sans/600.css";
@import "@fontsource/ibm-plex-mono/400.css";
@import "@fontsource/ibm-plex-mono/500.css";

@theme {
  --font-sans: "IBM Plex Sans", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, monospace;

  --color-ink: #16211d;        /* body text, headings */
  --color-muted: #59635e;      /* secondary text (≥ 4.5:1 on white and paper) */
  --color-pine: #2d473e;       /* primary: buttons, dark bands, links */
  --color-pine-700: #233932;   /* hover / pressed */
  --color-pine-900: #1a2b25;   /* footer */
  --color-moss: #6a8e4e;       /* accent: rules, markers, focus ring. NOT for body text */
  --color-moss-700: #4f6b39;   /* accent text where needed (passes AA on white) */
  --color-paper: #f4efe9;      /* warm off-white section background */
  --color-line: #ddd6cc;       /* hairlines on paper */
  --color-line-soft: #e8e4de;  /* hairlines on white */
}
```

- **Fonts:** install `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono` as dependencies. They're self-hosted, so there are no Google Fonts requests.
- **Base layer:**
  - `body`: `font-sans`, `text-ink`, `bg-white`, antialiased, `font-feature-settings: "ss01"` off. 17px base, line-height 1.6.
  - `::selection`: moss at 30%.
  - Focus: `:focus-visible { outline: 2px solid var(--color-moss); outline-offset: 2px; }` globally.
- **Delete** `src/index.css` content beyond this, plus all the scoped `<style>` blocks in views that the redesign replaces. Prefer Tailwind utilities, and keep scoped CSS minimal.

## Rules (apply everywhere)

- **Radius:** `rounded-sm` (2px) on buttons, inputs and cards. Images are square-cornered. No `rounded-full`, except genuinely round things like a step number. No `rounded-xl` or `rounded-2xl`.
- **Shadows:** none. Separate things with `border border-line-soft` (on white) or `border-line` (on paper).
- **Gradients:** none, except the single hero overlay described below.
- **Animation:** none, beyond 150ms `transition-colors` on interactive elements. Remove every `animate-*` class and keyframe. No scroll effects.
- **Icons:** no emoji. Use mono numbering (`01`, `02` …) or nothing.
- **Type scale:**

  | Element | Style |
  |---|---|
  | Hero H1 | `text-[clamp(2.5rem,5vw,3.75rem)] font-semibold leading-[1.05] tracking-[-0.02em]` |
  | Page H1 | `text-4xl md:text-5xl font-semibold tracking-[-0.02em]` |
  | H2 | `text-3xl md:text-4xl font-semibold tracking-[-0.015em]` |
  | H3 | `text-xl font-semibold` |
  | Body | `text-[17px] leading-relaxed text-ink`; secondary `text-muted` |
  | **Eyebrow** (above H1/H2) | `font-mono text-xs uppercase tracking-[0.12em] text-moss-700`, preceded by a `w-6 h-px bg-moss` rule inline. On dark backgrounds, `text-paper/70` and a `bg-moss` rule. |
  | Figures / specs (kWh, MW, dates, company numbers) | `font-mono` |

- **Buttons** (one shared look; make a small `src/components/AppButton.vue` or a shared class set):

  | Kind | Style |
  |---|---|
  | Primary | `bg-pine text-paper hover:bg-pine-700 h-11 px-5 rounded-sm font-medium inline-flex items-center gap-2` |
  | Secondary | `border border-ink/25 text-ink hover:border-ink h-11 px-5 rounded-sm font-medium` |
  | On dark | primary becomes `bg-paper text-pine hover:bg-white`; secondary becomes `border-paper/40 text-paper hover:border-paper` |
  | Text link | `text-pine font-medium underline-offset-4 hover:underline`, with `→` where it navigates |

- **Layout:**
  - Container `w-full max-w-screen-xl mx-auto px-6`. This is the same as now, and the header and hero must stay aligned.
  - Sections `py-20 md:py-28`. Alternate white and `bg-paper` sections.
  - Use a 12-column grid for asymmetric splits.
- **Copy:** UK English ("Enquire", "optimise"). Plain, specific headings. **Don't invent facts:** no new certifications, numbers, customer names, testimonials or claims. Keep every existing factual statement and figure (kWh ranges, CE/UKCA/MCS, F1 simulation, Est. 2022, company details) accurate.

## Header (`src/components/Header.vue`)

- **Position:** `fixed` on every page, 72px tall.
  - **Home at the top of the page:** transparent, with `logoWhite.svg` and `text-paper` links.
  - **Home after scrolling more than 24px, and every other page:** `bg-white border-b border-line-soft`, `logo.svg`, `text-ink` links.
  - Use a passive scroll listener, removed on unmount.
- **Logo:** `h-9 xl:h-10`.
- **Nav:** links in `text-[15px] font-medium`, at 70% opacity until hover or active. The active route gets a 2px moss underline sitting 6px below the text.
- **"Get a quote":** a small primary button (`h-10`; the on-dark variant when transparent).
- **Mobile:**
  - A plain hamburger (three lines, no rounded pill) toggles a full-width white panel under the header. The links are stacked with `border-b border-line-soft` between them, and the button is full width.
  - Keep the existing open, close and route-change behaviour, plus `aria-label` and `aria-expanded`.
- `App.vue`: non-home pages keep top padding equal to the header height (`pt-[72px]`).

## Home (`src/views/Home.vue`): rewrite the template and styles; keep the data

1. **Hero**
   - Full-bleed. Keep the existing video URL, `muted playsinline loop`.
     - Only `autoplay` when `prefers-reduced-motion` isn't `reduce`. Check it in `onMounted` and call `play()`.
     - Height: `min-h-[620px] h-[88vh] max-h-[860px]`.
   - **Overlay:** `bg-pine-900/70`, plus one subtle left-to-right darkening (`from-pine-900/60 to-transparent`). This is the only gradient on the site.
   - **Content:** left-aligned, `max-w-2xl`, vertically centred, `text-paper`.
     - Eyebrow: "Battery storage · Solar · Wind — supplied direct".
     - H1: "Battery systems that cut your site's energy costs".
     - Paragraph: the existing "Supplying top-quality battery energy storage systems, solar panels and wind turbines from trusted global manufacturers." in `text-paper/80 text-lg`.
     - Buttons: primary on-dark "Explore products" → `/products`, and secondary on-dark "Estimate your savings" → `/quote`.
   - **Bottom of the hero:** a 4-column strip (2×2 on mobile), absolutely positioned at the bottom inside the container, with `border-t border-paper/20` and `py-6`. Each item is a mono number `01`–`04` (`text-moss`) followed by the existing benefit text (`text-paper text-[15px]`): Reduce diesel consumption · Load-shift to off-peak grid charges · Use solar energy · Hybrid systems. This replaces the separate stats strip and its emoji.
   - No scroll indicator.

2. **What we supply** (white)
   - Eyebrow "What we supply". H2 "Equipment specified for commercial and site use".
   - The 4 existing features as a 4-column grid (2 on md, 1 on mobile). Each item:
     - image (existing URL, `aspect-[4/3] object-cover w-full`)
     - a mono spec line where one exists in the text: Mobile batteries "30–100 kWh"; static BESS "200–5,000 kWh"; solar "CE / UKCA / MCS"; system design "Simulation-led"
     - title (H3)
     - the existing description (`text-muted`)
   - Fix the copy: title case becomes sentence case ("All-in-one BESS for static" → "Static all-in-one BESS"), with the descriptions otherwise unchanged.
   - Below the grid: a text link "View all products →".

3. **How we work** (paper)
   - A 12-column split.
     - **Left (cols 1–4):** eyebrow "Why Attain", H2 "How we work", and a one-sentence intro: "Independent advice and equipment chosen for return on investment, not brand loyalty." (a summary of the points that follow).
     - **Right (cols 6–12):** the 5 existing points as a list. Each row has a `border-t border-line` and `py-6`, a mono number, the title (H3, sentence case) and the existing text.
   - Titles: "Accessible and friendly", "Cost savings and ROI first", "Manufacturer-independent", "Built for site work", "Modelling and efficiency assessments".

4. **About** (white)
   - A split with the image left (the existing Suzhou image, `aspect-[4/5]` on desktop, square-cornered) and text right.
   - Eyebrow "About us". H2 "Direct from the manufacturer". The existing paragraph ("Every component we supply is carefully tested…").
   - A small mono facts row: `Est. 2022` · `UK · China · EU · South America` (both are on the site already).
   - Text link "About Attain →".

5. **Call to action** (`bg-pine text-paper`, no background image)
   - Left: H2 "Find out what a battery system could save your site" and the line "Get a free consultation and a tailored quote."
   - Right: on-dark primary "Get a quote" → `/quote`, and on-dark secondary "Call +44 (0)7388 568711" as `tel:+447388568711`.

Remove the `WindFarm` image section, all `animate-*`, and the large scoped `<style>` block.

## Footer (`src/components/Footer.vue`)

- `bg-pine-900 text-paper/80`, `py-16`, a 4-column grid (stacked on mobile):
  1. `logoWhite.svg` (`h-9`) and the line "Battery storage, solar and wind equipment supplied direct to UK businesses."
  2. **Contact:** `martin@attainrenewables.com` (`mailto:`) and `+44 (0)7388 568711` (`tel:`).
  3. **Site:** Products, About, Blog, Get a quote.
  4. **Company:** Hampshire Imports Ltd · Registered in England · Company no. 14688270 · VAT no. 435096295, in mono `text-sm`.
- Bottom row: `border-t border-paper/15 mt-12 pt-6 text-sm`, "© {year} Attain Renewables".
- Column headings: mono uppercase `text-xs tracking-[0.12em] text-paper/50`.

## Products (`src/views/Products.vue`, `src/data/products.json`)

- **Page header** (paper band, `py-16`): eyebrow "Products", H1 "Products", and the intro "Renewable energy equipment sourced direct from manufacturers, supplied to UK businesses."
- **Filter:** keep the logic. Restyle it as a row of text tabs with an underline: the active one gets `border-b-2 border-pine text-ink`, the rest `text-muted`. No pills.
- **Cards** in a 3-column grid, each with `border border-line-soft`:
  - The image, or, when the product has **no real image**, a typographic tile: `aspect-[4/3] bg-paper` with the category in mono at the top left and the product name in large `text-pine/15` set bottom-right. **Never show placehold.co.**
  - Category (mono eyebrow), name (H3), description (`text-muted`), and a secondary small button "Enquire" → `/quote`.
- **`products.json`:** replace the placeholder images with real ones where they match:
  - Mobile Battery Power → `https://cdn.attainrenewables.com/images/SitePower.png`
  - Static battery systems → `https://cdn.attainrenewables.com/images/Batteries.jpg`
  - Solar Panels → `https://cdn.attainrenewables.com/images/SolarPanels.jpg`
  - Everything else → `""`, which shows the tile.

  Don't change names, descriptions or categories.

## About (`src/views/About.vue`)

- Paper page header: eyebrow "About", H1 "A family business putting customers first."
- **Body:** a 12-column split.
  - **Left (cols 1–7):** the two existing paragraphs, unchanged apart from "&" → "and".
  - **Right (cols 9–12):** a `border border-line` panel.
    - "Contact": email (`mailto:`) and phone (`tel:`) links, no emoji.
    - A rule, then "Company": the four company lines in mono `text-sm`.

## Quote (`src/views/Quote.vue`): restyle only

- **Don't change any script logic, validation, pricing or step flow.** Change only the template classes and styles.
- **Header band:** `bg-pine text-paper py-16`. Eyebrow "Free, no-obligation estimate" (it was a pill), then the existing H1 and intro.
- **Stepper:** three steps, each a 28px circle with a mono number and a label. The active step is `bg-pine text-paper`, done steps are `bg-moss text-white`, and the rest are `border border-line text-muted`. Connect them with a 1px line.
- **Form area:** `bg-paper` page, with the form card `bg-white border border-line rounded-sm p-8`.
  - Labels `text-sm font-medium`.
  - Inputs `h-11 border border-line rounded-sm px-3 focus:border-pine`, using the global focus ring.
  - Errors `text-sm text-red-700`.
  - Buttons use the shared styles.
- **The estimate result:** figures in mono, with clear line items in a bordered table-like list.

## Blog (`src/views/Blog.vue`, `src/views/BlogPost.vue`): restyle only, keep all logic

Keep fetching, pagination, the image fallback, the LinkedIn link checks and the legacy `v-html` path.

- **Remove** the global `<style> img { object-fit: contain }` from `Blog.vue`.
- **Blog list:**
  - Paper header band: eyebrow "Blog", H1 "News and insights", and the existing intro line.
  - Cards with `border border-line-soft`: image `aspect-[16/10] object-cover`, a mono date, the title (H3), the excerpt (`text-muted`), and a "Read more →" text link.
  - Pagination: square buttons with `border border-line`. The active page is `bg-pine text-paper`.
  - The loading skeletons use `bg-paper`.
- **Post page:**
  - Container `max-w-[720px]`. A "← All posts" text link, then the H1 (page H1 style), then a mono date.
  - Article paragraphs `text-[18px] leading-[1.75] text-ink mb-6`.
  - Figures: full width, square-cornered, with a caption in `text-sm text-muted mt-3`.
  - LinkedIn link: a text link styled like the others, placed after a `border-t border-line-soft pt-6 mt-12`.
  - Legacy `v-html` posts get matching paragraph styling.
- Fix the date display to read "4 May 2026". The stored format is `DD-MM-YYYY`; parse it manually, not with `new Date(string)`. This applies to both pages.

## `index.html`

- `<html lang="en-GB">`.
- `<meta name="description" content="Attain Renewables supplies battery energy storage, solar panels and wind turbines direct from manufacturers to UK businesses.">`.
- `<meta name="theme-color" content="#2d473e">`.

## Done when

- `npm run build` passes (`vue-tsc` included).
- No `rounded-full` (except the stepper circles), `shadow-`, `animate-`, `green-` Tailwind colours, emoji, `placehold.co` or `bg-gradient` remain in `src/`, except the one hero overlay. Grep and report.
- Header and hero content left edges still align at 1100px and 1700px wide.
- Every page renders at 375px, 768px and 1440px with no horizontal scroll. The mobile menu works.
- Quote calculator results are identical to before for the same inputs. Test one full run-through before and after, and report both.
