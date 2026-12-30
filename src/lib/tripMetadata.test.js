import test from 'node:test'
import assert from 'node:assert/strict'
import {withTripMetadata,sourceGuard,reviewMatches,uniqueTripContext,itemComparator,mapHref,fundingHeadline} from './tripMetadata.js'

const row={id:'example',trip_id:'river',title:'OLD ENTRY',kind:'card',date:'2031-03-01',posted_date:'2031-03-02',currency:'SAR',gross:11.21,share:5.3,note:'Source notes'}
const meta={guard:Object.fromEntries(sourceGuard.map(k=>[k,row[k]])),title:'Bakery',location:'Example City',map_query:'Example Bakery, Example City',confidence:'verified'}
test('metadata changes only display fields; original values remain intact',()=>{
 const decorated=withTripMetadata(row,meta)
 assert.equal(decorated.displayTitle,'Bakery')
 for (const [k,v] of Object.entries(row)) assert.equal(decorated[k],v)
 assert.deepEqual(decorated.tripMetadata,meta)
 assert.equal(reviewMatches({...row,date:'2031-03-02'},meta),false)
 assert.equal(withTripMetadata({...row,gross:11.22},meta).displayTitle,undefined)
 assert.equal(withTripMetadata({...row,title:'Other'},meta).tripMetadata,undefined)
 assert.equal(withTripMetadata(row,meta,null).note,'Source notes')
})
test('same group and leg names are not echoed; distinct context is preserved',()=>{
 assert.deepEqual(uniqueTripContext('Seaside','Seaside & Hills'),['Seaside'])
 assert.deepEqual(uniqueTripContext('Étoile','Etoile: North and South'),['Étoile'])
 assert.deepEqual(uniqueTripContext('Friends','Southern Tour'),['Friends','Southern Tour'])
})
test('ordering is stable; undated rows are last in both date modes',()=>{
 const items=[{id:'a',date:'2031-01-02',gross:-5},{id:'b',date:'2031-02-03',gross:3},{id:'c',date:null,gross:40}]
 assert.deepEqual([...items].sort(itemComparator('newest',i=>i.gross)).map(i=>i.id),['b','a','c'])
 assert.deepEqual([...items].sort(itemComparator('oldest',i=>i.gross)).map(i=>i.id),['a','b','c'])
 assert.deepEqual([...items].sort(itemComparator('amount',i=>i.gross)).map(i=>i.id),['c','a','b'])
})
test('only verified maps are actionable, no arbitrary URLs',()=>{
 assert.equal(mapHref({...meta,confidence:'inferred'}),null)
 assert.equal(mapHref({...meta,confidence:'unresolved'}),null)
 assert.ok(mapHref(meta).includes('google.com/maps/search/?api=1&query=Example%20Bakery'))
 assert.ok(mapHref({...meta,map_query:'javascript:alert(4)'}).startsWith('https://www.google.com/maps/search/?api=1&query='))
})

test('funding evidence remains distinct and hides if the live ledger or a guarded row changes',()=>{
  const sample={...row,kind:'funding',gross:12.50}
  const headline={contribution:12.5,guards:[Object.fromEntries(sourceGuard.map(k=>[k,sample[k]]))],stats:[],beneficiaries:[]}
  const trip={total:12.5,funded:12.5,owed:0}
  assert.equal(fundingHeadline(headline,trip,[sample]),headline)
  assert.equal(fundingHeadline(headline,{...trip,total:12.6},[sample]),null)
  assert.equal(fundingHeadline(headline,trip,[{...sample,title:'changed'}]),null)
})
