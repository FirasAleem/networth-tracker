import test from 'node:test'
import assert from 'node:assert/strict'
import { archiveTripView } from './tripArchivePresentation.js'
import { validTripArchive } from '../../server/tripArchive.js'
import { groupItems } from './tripGroups.js'
const y={year:'2041',intro:'Sample historic costs.',cards:['base','season'].map(id=>({id,name:id,scope:'Synthetic only.',verdict:'Evidence.',metrics:[],notes:[],open:[]})),
  flows:[['a','expense','paid',1200],['b','insurance','received',500],['c','merchant_refund','approved',100],['d','evidence','not_counted',300]].map(([id,kind,status,minor])=>({id,title:id,date:'2041-02-10',kind,status,confidence:'verified',sections:['base','season'],native:{currency:'GBP',minor,scale:2},sources:['Synthetic source.'],note:'Fixture.'})),
  presentation:{fxNote:'Synthetic reference.',cards:Object.fromEntries(['base','season'].map(id=>[id,{start_date:'2041-02-01',end_date:'2041-02-10',places:'Example',inYearTotal:id==='season',legs:id==='season'?[{id:'event',name:'Event',start_date:'2041-02-01',end_date:'2041-02-10'}]:[],nativeNet:'Synthetic native'}])),
  rows:Object.fromEntries([['a','cost',6000],['b','compensation',-2500],['c','pending',-500],['d','group_evidence',null]].map(([id,role,sarMinor])=>[id,{role,sarMinor,leg:'event',category:'Activities',basis:'Synthetic basis.',day:'2041-02-10',payer:'You',beneficiary:'You'}]))}}
const input=()=>({schema:1,asOf:'2042-01-01',years:[structuredClone(y)]})
test('historic projection validates and matches original row totals without double counting',()=>{
 const d=input();assert.equal(validTripArchive(d),true)
 const model=archiveTripView(d.years[0],d.asOf)
 const [b]=model.trips
 assert.equal(model.trips.length,1);assert.equal(b.total,35)
 assert.deepEqual(model.aliases['review:base'],{trip:'review:season',leg:'review:season/event'})
 assert.equal(model.trips.filter(t=>t.history.inYearTotal).reduce((sum,t)=>sum+t.total,0),35)
 assert.equal(b.history.gross,60);assert.equal(b.history.compensation,25);assert.equal(b.history.pending,5)
 assert.equal(b.history.groupRefs.length,1)
 assert.equal(b.owed,null)
 assert.equal(b.categories.reduce((s,c)=>s+c.amount,0),35)
 assert.equal(b.history.beneficiaries[0].value,60)
 const items=model.items.filter(i=>i.trip_id.startsWith(b.id)&&i.counts)
 for(const by of ['day','place','category']) assert.equal(groupItems(items,by,i=>i.gross).reduce((n,g)=>n+g.amount,0),35)
 assert.equal(new Set(model.items.map(i=>i.id)).size,model.items.length)
 assert.equal(new Set(model.items.map(i=>i.archiveId)).size,4)
 assert.equal(input().years[0].flows.length,4)
})
test('reject overlapping roll-up, missing converted debit, wrong signs or pending-claim income',()=>{
 for(const mutate of [a=>a.presentation.cards.base.inYearTotal=true,a=>a.presentation.rows.a.sarMinor=null,
  a=>a.presentation.rows.b.sarMinor=20,a=>a.presentation.rows.c.role='compensation',a=>delete a.presentation.rows.a]){
  const d=input();mutate(d.years[0]);assert.equal(validTripArchive(d),false)
 }
})

test('historical allocation label is distinct from cash funding without changing totals',()=>{
 const d=input();d.years[0].presentation.cards.season.costBasis='allocated'
 assert.equal(validTripArchive(d),true)
 const [t]=archiveTripView(d.years[0],d.asOf).trips
 assert.equal(t.history.costBasis,'allocated');assert.equal(t.total,35);assert.equal(t.owed,null)
 d.years[0].presentation.cards.season.costBasis='unverified'
 assert.equal(validTripArchive(d),false)
})
