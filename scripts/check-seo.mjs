import { readFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { SITE_URL } from '../src/lib/routes.js'

const xml = readFileSync('dist/sitemap.xml','utf8')
const paths = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname)
const known = new Set(paths)
assert.equal(known.size,paths.length)
const graph = new Map()
const titles = new Set()
for (const path of paths) {
  const html = readFileSync('dist'+path+'/index.html','utf8')
  assert.equal(html.match(/rel="canonical"/g)?.length,1,path)
  assert.ok(html.includes('rel="canonical" href="'+SITE_URL+path+'"'),path)
  assert.equal(html.match(/<h1\b/g)?.length,1,path)
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
  assert.ok(title && !titles.has(title),'Missing or duplicate title '+path)
  titles.add(title)
  assert.match(html,/name="description" content="[^"]+"/)
  const structured = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g)]
  assert.ok(structured.length,path)
  for (const match of structured) JSON.parse(match[1])
  const links = [...html.matchAll(/<a href="(\/[^"]*)"/g)].map(m=>new URL(m[1],SITE_URL).pathname)
  for (const target of links) assert.ok(known.has(target) || (target.endsWith('.json') && existsSync('dist'+target)),path+' -> '+target)
  graph.set(path,links)
}
const reachable = new Set(['/'])
for (const path of reachable) for (const link of graph.get(path)||[]) reachable.add(link)
for (const path of paths) assert.ok(reachable.has(path),'Unlinked '+path)
for (const id of readFileSync('data/seed.txt','utf8').trim().split(/\s+/)) assert.ok(known.has('/extension/'+id),id)
for (const path of ['/publisher/Microsoft','/best/best-python-extensions','/compare/prettier-vs-biome','/research','/methodology']) assert.ok(known.has(path),path)
console.log('Verified canonical URLs, metadata, structured data and internal links for',paths.length,'pages')
