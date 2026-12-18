// Read counts for posts, kept in Upstash Redis (added to the Vercel project from
// the Marketplace, which sets the KV_REST_API_* or UPSTASH_REDIS_REST_* variables).
// GET /api/views?slug=x returns the count; POST counts one more read.

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
const SLUG = /^[a-z0-9-]{1,100}$/
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embed|curl|wget|python|headless/i

async function redis(command) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(command),
  })
  if (!res.ok) throw new Error(`Redis returned ${res.status}`)
  return (await res.json()).result
}

async function handle(request, count) {
  const slug = new URL(request.url).searchParams.get('slug') ?? ''
  if (!SLUG.test(slug)) return Response.json({ error: 'Unknown post' }, { status: 400 })
  if (!url || !token) return Response.json({ error: 'Counter not set up' }, { status: 503 })
  const key = `views:${slug}`
  const isBot = BOT.test(request.headers.get('user-agent') ?? '')
  const views = count && !isBot ? await redis(['INCR', key]) : Number((await redis(['GET', key])) ?? 0)
  return Response.json({ views }, { headers: { 'cache-control': 'no-store' } })
}

export const GET = (request) => handle(request, false).catch(() => Response.json({ error: 'Counter unavailable' }, { status: 502 }))
export const POST = (request) => handle(request, true).catch(() => Response.json({ error: 'Counter unavailable' }, { status: 502 }))
