// Builds the blog into dist/: one page per post in posts/, the index, an RSS
// feed and a sitemap. Posts are Markdown with a small front matter block.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import hljs from 'highlight.js'
import { Marked } from 'marked'

const SITE = {
  url: 'https://blog.greazemike.com',
  name: 'Greaze Mike',
  description: 'Notes from a solo builder in Nigeria: Solana, AI, and payments that work where I live.',
  github: 'https://github.com/thisisbigmike',
}
const OUT = 'dist'

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')

function frontMatter(raw) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(raw)
  if (!m) throw new Error('A post needs a front matter block')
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
      return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${text}</h${depth}>\n`
    },
    code({ text, lang }) {
      const language = lang && hljs.getLanguage(lang) ? lang : null
      const html = language ? hljs.highlight(text, { language }).value : esc(text)
      return `<pre class="code"><code class="hljs${language ? ` language-${language}` : ''}">${html}</code></pre>\n`
    },
    image({ href, text }) {
      return `<figure><img src="${esc(href)}" alt="${esc(text)}" loading="lazy" decoding="async" /><figcaption>${esc(text)}</figcaption></figure>`
    },
  },
})

const readingTime = (md) => Math.max(1, Math.round(md.replace(/```[\s\S]*?```/g, '').split(/\s+/).length / 230))
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function page({ title, description, path, image, type = 'website', body }) {
  const url = SITE.url + path
  const img = image ? SITE.url + image : `${SITE.url}/images/og.png`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="${type}" />
<meta property="og:site_name" content="${esc(SITE.name)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${img}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${img}" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="alternate" type="application/rss+xml" title="${esc(SITE.name)}" href="/feed.xml" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/styles.css" />
</head>
<body>
<header class="site">
  <a class="brand" href="/"><span class="mark" aria-hidden="true">GM</span>${esc(SITE.name)}</a>
  <nav><a href="/#writing">Writing</a><a href="/#projects">Projects</a><a href="${SITE.github}">GitHub</a></nav>
</header>
<main>
${body}
</main>
<footer class="site">
  <p>© ${new Date().getUTCFullYear()} ${esc(SITE.name)} · <a href="/feed.xml">RSS</a> · <a href="${SITE.github}">GitHub</a></p>
</footer>
</body>
</html>
`
}

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
if (existsSync('public')) cpSync('public', OUT, { recursive: true })

const posts = readdirSync('posts')
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const { meta, body } = frontMatter(readFileSync(join('posts', f), 'utf8'))
    // Figures stand on their own, and wide tables scroll inside their own box.
    const html = marked
      .parse(body)
      .replace(/<p>(<figure>[\s\S]*?<\/figure>)<\/p>/g, '$1')
      .replace(/<table>/g, '<div class="table"><table>')
      .replace(/<\/table>/g, '</table></div>')
    return { ...meta, html, minutes: readingTime(body) }
  })
  .sort((a, b) => b.date.localeCompare(a.date))

for (const p of posts) {
  mkdirSync(join(OUT, p.slug), { recursive: true })
  const body = `<article class="post">
  <header>
    <p class="meta"><time datetime="${p.date}">${longDate(p.date)}</time> · ${p.minutes} min read</p>
    <h1>${esc(p.title)}</h1>
    <p class="lede">${esc(p.description)}</p>
  </header>
  ${p.cover ? `<img class="cover" src="${esc(p.cover)}" alt="" />` : ''}
  <div class="prose">
${p.html}
  </div>
  <aside class="byline">
    <span class="mark" aria-hidden="true">GM</span>
    <p><strong>${esc(SITE.name)}</strong> builds on Solana from Nigeria. More on <a href="${SITE.github}">GitHub</a>.</p>
  </aside>
</article>`
  writeFileSync(join(OUT, p.slug, 'index.html'), page({ title: p.title, description: p.description, path: `/${p.slug}`, image: p.og ?? p.cover, type: 'article', body }))
}

const projects = [
  { name: 'Rachma', blurb: 'Pay with any token, get paid in exact USDC. An Android app for the Solana Seeker.', href: 'https://github.com/thisisbigmike/rachma-mobile' },
  { name: 'Lithos', blurb: 'A plain-language report on any Solana token before you buy it.', href: 'https://lithos.greazemike.com' },
]

writeFileSync(
  join(OUT, 'index.html'),
  page({
    title: `${SITE.name}: writing`,
    description: SITE.description,
    path: '/',
    body: `<section class="intro">
  <h1>I build on Solana from Nigeria.</h1>
  <p>Payments, wallets and AI tools that work for people who hold crypto but still pay for lunch in naira. Here I write about what I built, the stack behind it, and what broke.</p>
</section>
<section id="writing" class="list">
  <h2>Writing</h2>
  ${posts
    .map(
      (p) => `<a class="card" href="/${p.slug}">
    <p class="meta"><time datetime="${p.date}">${longDate(p.date)}</time> · ${p.minutes} min read</p>
    <h3>${esc(p.title)}</h3>
    <p>${esc(p.description)}</p>
  </a>`,
    )
    .join('\n  ')}
</section>
<section id="projects" class="list">
  <h2>Projects</h2>
  ${projects.map((p) => `<a class="card" href="${p.href}"><h3>${esc(p.name)}</h3><p>${esc(p.blurb)}</p></a>`).join('\n  ')}
</section>`,
  }),
)

writeFileSync(
  join(OUT, '404.html'),
  page({ title: `Not found · ${SITE.name}`, description: SITE.description, path: '/404', body: `<section class="intro"><h1>Nothing here.</h1><p><a href="/">Back to the writing</a>.</p></section>` }),
)

writeFileSync(
  join(OUT, 'feed.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(SITE.name)}</title><link>${SITE.url}</link><description>${esc(SITE.description)}</description>
${posts.map((p) => `<item><title>${esc(p.title)}</title><link>${SITE.url}/${p.slug}</link><guid>${SITE.url}/${p.slug}</guid><pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join('\n')}
</channel></rss>
`,
)

writeFileSync(
  join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${SITE.url}/</loc></url>
${posts.map((p) => `<url><loc>${SITE.url}/${p.slug}</loc><lastmod>${p.date}</lastmod></url>`).join('\n')}
</urlset>
`,
)
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE.url}/sitemap.xml\n`)

console.log(`Built ${posts.length} post(s) into ${OUT}/`)
