import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { validTripArchive,readTripArchive } from './tripArchive.js'
import { historicalRoute } from '../src/lib/tripArchiveRoute.js'
const fixture = () => ({schema:1,asOf:'2042-11-14',years:[{year:'2041',intro:'Sample historic entries.',cards:['main','event'].map(id=>({id,name:id,scope:'Demonstration entries only.',verdict:'Pending confirmation.',metrics:[{label:'Received',amounts:[],note:'Not confirmed.'}],notes:[],open:[]})),flows:[{id:'entry-a',sections:['main','event'],title:'Example Fare',date:'2041-04-19',kind:'expense',status:'posted',confidence:'verified',sources:['Receipt A'],native:{currency:'EUR',minor:691,scale:2},note:'Demonstration entry.'}]}]})
test('shared event retains one record, invalid amounts, reference and repeated IDs rejected',()=>{
 assert.equal(validTripArchive(fixture()),true)
 for(const mutation of [x=>x.years[0].flows.push(x.years[0].flows[0]),x=>x.years[0].flows[0].native.minor=49.5,x=>x.years[0].flows[0].sections.push('missing'),x=>x.years[0].flows[0].sources=[],x=>x.years[0].flows[0].confidence='guessed']){
   const x=fixture(); mutation(x); assert.equal(validTripArchive(x),false)
 }
})
test('demo, absent and invalid sidecars return no information', t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sample-archive-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const db=path.join(dir,'example.db'),f=path.join(dir,'trip-years.json')
 assert.equal(readTripArchive(db,false),null)
 fs.writeFileSync(f,JSON.stringify(fixture()))
 assert.equal(readTripArchive(db,true),null)
 assert.deepEqual(readTripArchive(db,false),fixture())
 fs.writeFileSync(f,'null');assert.equal(readTripArchive(db,false),null)
})
test('archive tab only appears for private distinct years; actual ledger always has priority',()=>{
 const trips=[{id:'ordinary',start_date:'2042-04-17'}]
 const archive=fixture()
 assert.deepEqual(historicalRoute(trips,null,null,null).years,['2042'])
 assert.equal(historicalRoute(trips,archive,null,null).selected,undefined)
 assert.equal(historicalRoute(trips,archive,'2041','review:main').selected.year,'2041')
 assert.equal(historicalRoute([...trips,{id:'existing',start_date:'2041-05-01'}],archive,'2041','review:main').selected,undefined)
 assert.equal(historicalRoute([],archive,'unknown',null).selected.year,'2041')
})
