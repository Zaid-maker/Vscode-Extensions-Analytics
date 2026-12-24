import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { searchExtensions } from '../src/services/marketplaceApi.js'
import { COLLECTIONS } from '../src/data/collections.js'
import { CURATED_COMPARISONS } from '../src/data/presets.js'
import { setTimeout as wait } from 'node:timers/promises'

const file = 'data/catalog.json'
const previous = existsSync(file) ? JSON.parse(readFileSync(file)) : { items: [] }
const observed = new Date().toISOString()
const items = new Map()
const lists = {}
async function collect(options) {
  await wait(450)
  const { extensions } = await searchExtensions(options)
  return extensions.map(e => {
    if (!/^[\w-]+\.[\w.-]+$/.test(e.id)) throw Error('Invalid ID ' + e.id)
    items.set(e.id.toLowerCase(), {
      id: e.id, name: e.displayName, publisher: e.publisher.displayName,
      description: e.description, updated: e.lastUpdated?.slice(0,10),
      version: e.latestVersion, categories: e.categories.length ? e.categories : ['Other'],
      installs: e.stats.installs, rating: e.stats.rating, reviews: e.stats.ratingCount
    })
    return e.id
  })
}
for (let pageNumber = 1; pageNumber <= 5; pageNumber++) {
  const ids = await collect({ pageNumber, pageSize: 100 })
  if (ids.length !== 100) throw Error('Incomplete Marketplace response')
}
for (const c of COLLECTIONS) {
  const ids = await collect(c)
  if (ids.length < c.pageSize) throw Error('Missing ranking ' + c.slug)
  lists[c.slug] = ids
}
const topics = JSON.parse(readFileSync('data/topics.json'))
const topicIds = [...topics.guides,...topics.pairs].flatMap(t=>t.ids)
const seeds = readFileSync('data/seed.txt','utf8').trim().split(/\s+/)
const required = [...seeds, ...topicIds, ...previous.items.map(e => e.id), ...CURATED_COMPARISONS.flatMap(c => c.extensionIds)]
const missing = [...new Set(required)].filter(id => !items.has(id.toLowerCase()))
for (let i = 0; i < missing.length; i += 40) {
  await collect({ extensionIds: missing.slice(i, i+40), pageSize: 40 })
}
const absent = required.filter(id => !items.has(id.toLowerCase()))
if (absent.length) console.warn('Unavailable:', absent)
if (previous.items.some(e => !items.has(e.id.toLowerCase()))) throw Error('Previously published extensions missing. Review before removing pages.')
if (topicIds.some(id => !items.has(id.toLowerCase()))) throw Error('Missing topic candidates')
const sorted = [...items.values()].sort((a,b) => b.installs-a.installs)
const history = existsSync('data/history.json') ? JSON.parse(readFileSync('data/history.json')) : {}
history[observed.slice(0,10)] = Object.fromEntries(sorted.map(e => [e.id,[e.installs,e.rating,e.reviews,e.version]]))
writeFileSync('data/history.json',JSON.stringify(history)+'\n')
writeFileSync(file,JSON.stringify({observed,lists,items:sorted},null,2)+'\n')
console.log(observed, sorted.length, sorted[0])
