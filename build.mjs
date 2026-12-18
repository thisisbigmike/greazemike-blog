// Builds the blog into dist/: a page per post, product, tag and static page,
// the home page, an archive, an RSS feed and a sitemap. Posts are Markdown in
// posts/ with a small front matter block; products are listed in products.json.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import hljs from 'highlight.js'
import { Marked } from 'marked'

const SITE = {
  url: 'https://blog.greazemike.com',
  name: 'Greaze Mike',
  title: 'Build Notes',
  description: 'Build notes from a solo engineer in Nigeria: Solana, payments, AI, and what broke along the way.',
  portfolio: 'https://greazemike.com',
  github: 'https://github.com/thisisbigmike',
}
const OUT = 'dist'
// The stylesheet's URL changes whenever it does, so browsers never keep an old copy.
const CSS_VERSION = createHash('sha256').update(readFileSync('public/styles.css')).digest('hex').slice(0, 10)

// ---------- helpers ----------

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const slugify = (s) =>
  String(s)
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z0-9#]+;/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const readingTime = (md) => Math.max(1, Math.round(md.replace(/```[\s\S]*?```/g, '').split(/\s+/).length / 230))
const write = (path, html) => {
  mkdirSync(dirname(join(OUT, path)), { recursive: true })
  writeFileSync(join(OUT, path), html)
}

function frontMatter(raw) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(raw)
  if (!m) throw new Error('Every post and page needs a front matter block')
  const meta = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return { meta, body: raw.slice(m[0].length) }
}

const marked = new Marked({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens)
      const id = slugify(text)
      return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">§</a>${text}</h${depth}>\n`
    },
    code({ text, lang }) {
      const language = lang && hljs.getLanguage(lang) ? lang : null
      const html = language ? hljs.highlight(text, { language }).value : esc(text)
      return `<pre class="code"${language ? ` data-lang="${language}"` : ''}><code class="hljs">${html}</code></pre>\n`
    },
    image({ href, text }) {
      return `<figure><img src="${esc(href)}" alt="${esc(text)}" loading="lazy" decoding="async" /><figcaption>${esc(text)}</figcaption></figure>`
    },
  },
})

// On phones a table becomes one card per row, so each cell carries its column's name.
function labelCells(table) {
  const heads = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim())
  return table.replace(/<tr>([\s\S]*?)<\/tr>/g, (row, cells) => {
    let i = 0
    return `<tr>${cells.replace(/<td([^>]*)>/g, (_, attrs) => `<td${attrs} data-label="${esc(heads[i++] ?? '')}">`)}</tr>`
  })
}

// Figures stand on their own, wide tables scroll in their own box, links leave the site in a new tab.
const render = (md) =>
  marked
    .parse(md)
    .replace(/<p>(<figure>[\s\S]*?<\/figure>)<\/p>/g, '$1')
    .replace(/<table>[\s\S]*?<\/table>/g, labelCells)
    .replace(/<table>/g, '<div class="table"><table>')
    .replace(/<\/table>/g, '</table></div>')
    .replace(/<a href="(https?:\/\/(?!blog\.greazemike\.com)[^"]+)"/g, '<a href="$1" target="_blank" rel="noopener"')

// ---------- content ----------

const products = JSON.parse(readFileSync('products.json', 'utf8'))
const productBySlug = new Map(products.map((p) => [p.slug, p]))

const posts = readdirSync('posts')
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const { meta, body } = frontMatter(readFileSync(join('posts', f), 'utf8'))
    for (const key of ['title', 'description', 'date', 'slug']) if (!meta[key]) throw new Error(`${f} is missing "${key}"`)
    if (meta.product && !productBySlug.has(meta.product)) throw new Error(`${f}: product "${meta.product}" isn't in products.json`)
    return {
      ...meta,
      tags: (meta.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean),
      featured: meta.featured === 'true',
      draft: meta.draft === 'true',
      html: render(body),
      minutes: readingTime(body),
    }
  })
  .filter((p) => !p.draft)
  .sort((a, b) => b.date.localeCompare(a.date))

const tags = [...new Set(posts.flatMap((p) => p.tags))].sort()

// ---------- layout ----------

function page({ title, description, path, image, type = 'website', body, progress = false }) {
  const url = SITE.url + path
  const img = SITE.url + (image ?? '/images/og.png')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<meta name="theme-color" content="#0f0c08" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="${type}" />
<meta property="og:site_name" content="${esc(SITE.name)} · ${esc(SITE.title)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${img}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${img}" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="alternate" type="application/rss+xml" title="${esc(SITE.name)} · ${esc(SITE.title)}" href="/feed.xml" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@300;400;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/styles.css?v=${CSS_VERSION}" />
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
${progress ? '<div class="progress" aria-hidden="true"><span></span></div>' : ''}
<header class="site">
  <div class="wrap bar">
    <a class="logo" href="/" aria-label="${esc(SITE.name)} build notes, home">G<span>M</span></a>
    <nav aria-label="Main">
      <a href="/">Writing</a>
      <a href="/products">Products</a>
      <a href="/about">About</a>
      <a class="outline small" href="${SITE.portfolio}">Portfolio</a>
    </nav>
  </div>
</header>
<main>
${body}
</main>
<footer class="site">
  <div class="wrap">
    <div class="foot">
      <a class="logo" href="/">G<span>M</span></a>
      <p>Build notes by ${esc(SITE.name)}. Solana, payments and AI, from Nigeria.</p>
      <p class="links"><a href="${SITE.portfolio}">Portfolio</a><a href="${SITE.github}">GitHub</a><a href="/feed.xml">RSS</a><a href="/archive">Archive</a></p>
    </div>
    <p class="copy">© ${new Date().getUTCFullYear()} ${esc(SITE.name)}. All rights reserved.</p>
  </div>
</footer>
${progress ? `<script>
  // Read count: one read per visit, then just show the number.
  const reads = document.querySelector('.reads')
  if (reads) {
    const slug = reads.dataset.slug
    let seen = false
    try { seen = sessionStorage.getItem('read:' + slug) === '1' } catch {}
    fetch('/api/views?slug=' + slug, { method: seen ? 'GET' : 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || typeof d.views !== 'number' || d.views < 1) return
        try { sessionStorage.setItem('read:' + slug, '1') } catch {}
        reads.textContent = '· ' + d.views.toLocaleString('en-US') + (d.views === 1 ? ' read' : ' reads')
        reads.hidden = false
      })
      .catch(() => {})
  }
  const bar = document.querySelector('.progress span')
  const tick = () => {
    const max = document.documentElement.scrollHeight - innerHeight
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, scrollY / max) : 0) + ')'
  }
  addEventListener('scroll', tick, { passive: true })
  tick()
</script>` : ''}
</body>
</html>
`
}

const productBadge = (p) => {
  const product = p.product && productBySlug.get(p.product)
  return product ? `<a class="badge" href="/products/${product.slug}">${esc(product.name)}</a>` : ''
}
const tagLinks = (list) => list.map((t) => `<a class="tag" href="/tags/${slugify(t)}">#${esc(t)}</a>`).join('')
const meta = (p) => `<p class="meta"><time datetime="${p.date}">${longDate(p.date)}</time><span>·</span>${p.minutes} min read</p>`

function card(p, { big = false } = {}) {
  return `<article class="card${big ? ' big' : ''}">
  <a class="thumb" href="/${p.slug}" tabindex="-1" aria-hidden="true">${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy" />` : `<span>${esc(p.title.slice(0, 1))}</span>`}</a>
  <div class="body">
    <div class="row">${productBadge(p)}${meta(p)}</div>
    <h3><a href="/${p.slug}">${esc(p.title)}</a></h3>
    <p>${esc(p.description)}</p>
    ${big ? `<a class="button" href="/${p.slug}">Read the post</a>` : ''}
  </div>
</article>`
}

const kicker = (text) => `<p class="kicker">${esc(text)}</p>`
const divider = '<span class="divider" aria-hidden="true"></span>'

// ---------- pages ----------

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
if (existsSync('public')) cpSync('public', OUT, { recursive: true })

// Home
const featured = posts.find((p) => p.featured) ?? posts[0]
const rest = posts.filter((p) => p !== featured)
write(
  'index.html',
  page({
    title: `${SITE.name} · ${SITE.title}`,
    description: SITE.description,
    path: '/',
    body: `<section class="hero wrap">
  <h1>Build <span>Notes</span></h1>
  ${kicker('By Greaze Mike · Solana, payments & AI')}
  ${divider}
  <p class="intro">What I build, the stack behind it, and everything that broke along the way. Written for people building something similar.</p>
</section>
<section class="wrap section">
  ${featured ? `<h2 class="label">Latest</h2>${card(featured, { big: true })}` : '<p>No posts yet.</p>'}
</section>
${rest.length ? `<section class="wrap section"><h2 class="label">More writing</h2><div class="grid">${rest.map((p) => card(p)).join('')}</div></section>` : ''}
<section class="wrap section">
  <h2 class="label">Products</h2>
  <div class="products">${products.map(productCard).join('')}</div>
</section>
${tags.length ? `<section class="wrap section"><h2 class="label">Topics</h2><div class="tags">${tagLinks(tags)}</div></section>` : ''}`,
  }),
)

function productCard(pr) {
  const count = posts.filter((p) => p.product === pr.slug).length
  return `<a class="product" href="/products/${pr.slug}">
  <span class="status">${esc(pr.status)}</span>
  <h3>${esc(pr.name)}</h3>
  <p>${esc(pr.tagline)}</p>
  <span class="count">${count} ${count === 1 ? 'post' : 'posts'} →</span>
</a>`
}

// Posts
posts.forEach((p, i) => {
  const newer = posts[i - 1]
  const older = posts[i + 1]
  const related = posts.filter((o) => o !== p && ((p.product && o.product === p.product) || o.tags.some((t) => p.tags.includes(t)))).slice(0, 2)
  const share = encodeURIComponent(`${SITE.url}/${p.slug}`)
  const shareText = encodeURIComponent(p.title)
  write(
    `${p.slug}/index.html`,
    page({
      title: p.title,
      description: p.description,
      path: `/${p.slug}`,
      image: p.og ?? p.cover,
      type: 'article',
      progress: true,
      body: `<article class="post wrap narrow">
  <header>
    <div class="row">${productBadge(p)}${meta(p)}<p class="meta reads" data-slug="${p.slug}" hidden></p></div>
    <h1>${esc(p.title)}</h1>
    <p class="lede">${esc(p.description)}</p>
    ${divider}
  </header>
  ${p.cover ? `<div class="frame"><img class="cover" src="${esc(p.cover)}" alt="" /></div>` : ''}
  <div class="prose">
${p.html}
  </div>
  ${p.tags.length ? `<div class="tags end">${tagLinks(p.tags)}</div>` : ''}
  <div class="share">
    <span>Share</span>
    <a class="outline small" href="https://x.com/intent/post?text=${shareText}&url=${share}" target="_blank" rel="noopener">X</a>
    <a class="outline small" href="https://www.linkedin.com/sharing/share-offsite/?url=${share}" target="_blank" rel="noopener">LinkedIn</a>
  </div>
  <aside class="author">
    <a class="logo" href="/about">G<span>M</span></a>
    <p><strong>${esc(SITE.name)}</strong> is a full stack engineer building crypto and fintech products on Solana, from Nigeria. <a href="/about">More about me</a>.</p>
  </aside>
  ${related.length ? `<section class="section"><h2 class="label">Related</h2><div class="grid">${related.map((o) => card(o)).join('')}</div></section>` : ''}
  <nav class="pager" aria-label="More posts">
    ${older ? `<a href="/${older.slug}"><span>Older</span>${esc(older.title)}</a>` : '<span></span>'}
    ${newer ? `<a class="next" href="/${newer.slug}"><span>Newer</span>${esc(newer.title)}</a>` : ''}
  </nav>
</article>`,
    }),
  )
})

// Products
write(
  'products/index.html',
  page({
    title: `Products · ${SITE.name}`,
    description: 'The products I build, each with the posts written about it.',
    path: '/products',
    body: `<section class="hero wrap small">
  <h1>Products</h1>
  ${kicker('What I build')}
  ${divider}
</section>
<section class="wrap section"><div class="products">${products.map(productCard).join('')}</div></section>`,
  }),
)
for (const pr of products) {
  const list = posts.filter((p) => p.product === pr.slug)
  write(
    `products/${pr.slug}/index.html`,
    page({
      title: `${pr.name} · ${SITE.name}`,
      description: pr.tagline,
      path: `/products/${pr.slug}`,
      body: `<section class="hero wrap small">
  <h1>${esc(pr.name)}</h1>
  ${kicker(pr.tagline)}
  ${divider}
  <p class="intro">${esc(pr.about)}</p>
  <div class="actions">${pr.links.map((l, i) => `<a class="${i === 0 ? 'button' : 'outline'}" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('')}</div>
</section>
<section class="wrap section">
  <h2 class="label">Posts about ${esc(pr.name)}</h2>
  ${list.length ? `<div class="grid">${list.map((p) => card(p)).join('')}</div>` : '<p class="empty">Nothing written yet. Soon.</p>'}
</section>`,
    }),
  )
}

// Tags
for (const t of tags) {
  const list = posts.filter((p) => p.tags.includes(t))
  write(
    `tags/${slugify(t)}/index.html`,
    page({
      title: `#${t} · ${SITE.name}`,
      description: `Posts about ${t}.`,
      path: `/tags/${slugify(t)}`,
      body: `<section class="hero wrap small"><h1>#${esc(t)}</h1>${kicker(`${list.length} ${list.length === 1 ? 'post' : 'posts'}`)}${divider}</section>
<section class="wrap section"><div class="grid">${list.map((p) => card(p)).join('')}</div></section>`,
    }),
  )
}

// Archive
const years = [...new Set(posts.map((p) => p.date.slice(0, 4)))]
write(
  'archive/index.html',
  page({
    title: `Archive · ${SITE.name}`,
    description: 'Every post, newest first.',
    path: '/archive',
    body: `<section class="hero wrap small"><h1>Archive</h1>${kicker('Every post, newest first')}${divider}</section>
<section class="wrap narrow section">${years
      .map(
        (y) => `<h2 class="year">${y}</h2><ul class="archive">${posts
          .filter((p) => p.date.startsWith(y))
          .map((p) => `<li><time datetime="${p.date}">${shortDate(p.date)}</time><a href="/${p.slug}">${esc(p.title)}</a></li>`)
          .join('')}</ul>`,
      )
      .join('')}</section>`,
  }),
)

// Static pages (about, and any other Markdown in pages/)
for (const f of existsSync('pages') ? readdirSync('pages').filter((f) => f.endsWith('.md')) : []) {
  const { meta: m, body } = frontMatter(readFileSync(join('pages', f), 'utf8'))
  const slug = f.replace(/\.md$/, '')
  write(
    `${slug}/index.html`,
    page({
      title: `${m.title} · ${SITE.name}`,
      description: m.description,
      path: `/${slug}`,
      body: `<section class="hero wrap small"><h1>${esc(m.title)}</h1>${divider}</section>
<article class="post wrap narrow"><div class="prose">${render(body)}</div></article>`,
    }),
  )
}

write(
  '404.html',
  page({
    title: `Not found · ${SITE.name}`,
    description: SITE.description,
    path: '/404',
    body: `<section class="hero wrap small"><h1>Lost</h1>${kicker('This page does not exist')}${divider}<div class="actions"><a class="button" href="/">Back to the writing</a></div></section>`,
  }),
)

// Feed, sitemap, robots
write(
  'feed.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(SITE.name)} · ${esc(SITE.title)}</title><link>${SITE.url}</link><description>${esc(SITE.description)}</description>
${posts.map((p) => `<item><title>${esc(p.title)}</title><link>${SITE.url}/${p.slug}</link><guid>${SITE.url}/${p.slug}</guid><pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join('\n')}
</channel></rss>
`,
)
const urls = ['/', '/products', '/archive', '/about', ...posts.map((p) => `/${p.slug}`), ...products.map((p) => `/products/${p.slug}`), ...tags.map((t) => `/tags/${slugify(t)}`)]
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `<url><loc>${SITE.url}${u === '/' ? '/' : u}</loc></url>`).join('\n')}
</urlset>
`,
)
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE.url}/sitemap.xml\n`)

console.log(`Built ${posts.length} post(s), ${products.length} product(s), ${tags.length} tag(s) into ${OUT}/`)
