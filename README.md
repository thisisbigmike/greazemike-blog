# Build Notes by Greaze Mike

Build notes from a solo engineer in Nigeria: Solana, payments, AI, and what broke along the way. Live at [blog.greazemike.com](https://blog.greazemike.com). Styled with the [greazemike.com](https://greazemike.com) design system.

## Write a post

1. Add a Markdown file to `posts/`, for example `posts/lithos-token-reports.md`:

   ```markdown
   ---
   title: How Lithos reads a token in ten seconds
   description: One or two sentences. Shown on cards, in search results and in link previews.
   date: 2026-12-20
   slug: lithos-token-reports
   cover: /images/lithos/cover.png
   og: /images/lithos/og.png
   product: lithos
   tags: solana, coingecko, ai
   featured: false
   draft: false
   ---

   Your post, in Markdown.
   ```

2. Put its images in `public/images/<product>/` and use them like `![What the image shows](/images/lithos/report.jpg)`. The alt text becomes the caption.
3. Push to `main`. Vercel rebuilds the site in about a minute.

Front matter:

| Field | Required | What it does |
| --- | --- | --- |
| `title`, `description`, `date`, `slug` | Yes | `slug` is the URL: `blog.greazemike.com/<slug>`. Dates are `YYYY-MM-DD`. |
| `cover` | No | A wide image (5:2 works best) on cards and at the top of the post. |
| `og` | No | The link-preview image for X, LinkedIn and chat apps (1200 × 630). Falls back to `cover`, then the site's default. |
| `product` | No | Links the post to a product in `products.json`; it shows a badge and appears on that product's page. |
| `tags` | No | Comma-separated. Each tag gets its own page. |
| `featured` | No | `true` puts the post in the big "Latest" slot on the home page. Otherwise the newest post goes there. |
| `draft` | No | `true` keeps the post off the site until you're ready. |

Markdown supports headings, lists, tables, quotes, images, and code blocks with syntax highlighting (` ```ts `, ` ```bash `, ` ```json ` and so on). A video can go in as plain HTML: `<video src="/media/demo.mp4" controls playsinline></video>`.

## Add a product

Add an entry to `products.json`:

```json
{
  "slug": "lithos",
  "name": "Lithos",
  "tagline": "One line.",
  "about": "A short paragraph for the product's page.",
  "status": "Live",
  "links": [{ "label": "Open Lithos", "href": "https://lithos.greazemike.com" }]
}
```

The first link becomes the gold button on the product's page.

## Pages

- `/`: latest post, more writing, products, topics
- `/<slug>`: a post
- `/products`, `/products/<slug>`: all products, and each one with its posts
- `/tags/<tag>`, `/archive`, `/about`
- `/feed.xml`, `/sitemap.xml`

Any Markdown file in `pages/` becomes a page at `/<file name>`, like `pages/about.md`.

## Run it locally

```bash
npm install
npm run build                                    # writes dist/
python3 -m http.server 4321 --directory dist     # open http://localhost:4321
```
