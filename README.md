# Greaze Mike's blog

Build notes from a solo Solana builder in Nigeria. Live at [blog.greazemike.com](https://blog.greazemike.com).

Posts are Markdown files in `posts/` with a short front matter block (`title`, `description`, `date`, `slug`, `cover`, `og`). Images and video go in `public/`.

```bash
npm install
npm run build   # writes dist/
npx serve dist  # preview
```

Vercel builds it with `npm run build` and serves `dist/` (see `vercel.json`).
