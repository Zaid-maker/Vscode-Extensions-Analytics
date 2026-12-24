import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { clearMarketplaceCache, getPublisherExtensions } from '../services/marketplaceApi'
import handler from '../../api/extension'

const row = (publisherName, extensionName) => ({
  publisher: { publisherName }, extensionName, versions: [], shortDescription: '<script>bad()</script>'
})
const result = (extensions, count = extensions.length) => new Response(JSON.stringify({
  results: [{ extensions, resultMetadata: [{ metadataItems: [{ count }] }] }]
}))
beforeEach(() => {
  clearMarketplaceCache()
  vi.stubGlobal('fetch',vi.fn())
})
afterEach(() => vi.unstubAllGlobals())

it('paginates and filters unrelated publishers', async () => {
  fetch.mockResolvedValueOnce(result([row('other','a')],2)).mockResolvedValueOnce(result([row('real','b')],2))
  expect((await getPublisherExtensions('Real',1)).map(e=>e.id)).toEqual(['real.b'])
  fetch.mockResolvedValueOnce(result([row('other','c')]))
  expect(await getPublisherExtensions('missing')).toEqual([])
})

const response = () => ({status:vi.fn().mockReturnThis(),send:vi.fn(),setHeader:vi.fn(),redirect:vi.fn()})
it('returns 404 for malformed and missing extensions',async () => {
  const res = response()
  await handler({query:{id:'wrong'}},res)
  expect(fetch).not.toHaveBeenCalled()
  fetch.mockResolvedValueOnce(result([]))
  await handler({query:{id:'unknown.missing'}},res)
  expect(res.status.mock.calls).toEqual([[404],[404]])
})
it('serves escaped on-demand content with its own canonical',async () => {
  const res = response()
  fetch.mockResolvedValueOnce(result([row('real','b')]))
  await handler({query:{id:'real.b'}},res)
  expect(res.status).toHaveBeenCalledWith(200)
  const html = res.send.mock.calls[0][0]
  expect(html).toContain('rel="canonical" href="https://vscode-extensions-analytics.vercel.app/extension/real.b"')
  expect(html).not.toContain('<script>bad()')
})
it('preserves temporary upstream failures as 503',async () => {
  const res = response()
  fetch.mockRejectedValue(new Error('offline'))
  await handler({query:{id:'real.b'}},res)
  expect(res.status).toHaveBeenCalledWith(503)
})
