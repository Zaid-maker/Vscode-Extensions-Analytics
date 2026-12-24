import { getExtensionDetails } from '../src/services/marketplaceApi.js'
import { extensionIdFromPath, extensionPath } from '../src/lib/routes.js'
import { extensionPage } from '../scripts/document.mjs'

export default async function handler(req,res) {
  const id = extensionIdFromPath('/extension/'+req.query.id)
  const missing = () => res.status(404).send('<h1>Extension not found</h1><a href="/">Search extensions</a>')
  if (!id || id.length>200) return missing()
  try {
    const e = await getExtensionDetails(id)
    if (!e || e.id.toLowerCase()!==id.toLowerCase()) return missing()
    if (id!==e.id) return res.redirect(308,extensionPath(e.id))
    res.setHeader('Cache-Control','public, s-maxage=21600, stale-while-revalidate=3600')
    res.setHeader('Content-Type','text/html; charset=utf-8')
    return res.status(200).send(extensionPage({
      id:e.id,name:e.displayName,description:e.description,publisher:e.publisher.displayName,
      installs:e.stats.installs,rating:e.stats.rating,reviews:e.stats.ratingCount,
      updated:e.lastUpdated?.slice(0,10),version:e.latestVersion
    },new Date().toISOString()))
  } catch {
    return res.status(503).send('Marketplace temporarily unavailable')
  }
}
