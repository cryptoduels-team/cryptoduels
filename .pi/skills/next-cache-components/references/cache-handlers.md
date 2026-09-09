# Custom Cache Handlers Reference

Deep-dive on implementing custom `cacheHandlers` for `use cache: remote`.

## Redis Cache Handler (Node.js)

```js
const { createClient } = require('redis')

const client = createClient({ url: process.env.REDIS_URL })
client.connect()

module.exports = {
  async get(cacheKey, softTags) {
    const stored = await client.get(cacheKey)
    if (!stored) return undefined

    const data = JSON.parse(stored)
    return {
      value: new ReadableStream({
        start(controller) {
          controller.enqueue(Buffer.from(data.value, 'base64'))
          controller.close()
        },
      }),
      tags: data.tags,
      stale: data.stale,
      timestamp: data.timestamp,
      expire: data.expire,
      revalidate: data.revalidate,
    }
  },

  async set(cacheKey, pendingEntry) {
    const entry = await pendingEntry
    const reader = entry.value.getReader()
    const chunks = []

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }

    const data = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))
    await client.set(cacheKey, JSON.stringify({
      value: data.toString('base64'),
      tags: entry.tags,
      stale: entry.stale,
      timestamp: entry.timestamp,
      expire: entry.expire,
      revalidate: entry.revalidate,
    }), { EX: entry.expire })
  },

  async refreshTags() { /* no-op */ },
  async getExpiration(tags) { return 0 },
  async updateTags(tags, durations) { /* implement if needed */ },
}
```

## Configuration

```ts
// next.config.ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  cacheHandlers: {
    default: require.resolve('./cache-handlers/default-handler.js'),
    remote: require.resolve('./cache-handlers/remote-handler.js'),
  },
}
```

## Deployment ID Scoping (16.2.6+)

Cache handler keys include the deployment ID. In multi-deployment environments (staging + production), cache entries are scoped per-deployment. Cross-deployment sharing requires explicit handler logic.
