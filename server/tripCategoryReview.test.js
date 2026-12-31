import {test} from 'node:test'
import assert from 'node:assert/strict'
import {categoryView,readTripCategoryReview} from './tripCategoryReview.js'
import {computeTrips} from './trips.js'
const row={id:'test-trip-transfer',trip_id:'sample-trip',kind:'card',title:'Sample Transit Fare',date:'2031-03-02',posted_date:null,currency:'SAR',gross:17.25,category:'Unsorted',counts:1,share:null,paid:null,edited_at:null}
const review={ [row.id]:{guard:{...row},category:'Transport'} }
test('presentation groups and totals use reviewed categories without changing source rows or totals',()=>{
 const trip=[{id:row.trip_id}], fx={SAR:1}
 const projected=categoryView([row],review)
 assert.equal(row.category,'Unsorted')
 assert.equal(projected[0].original_category,'Unsorted')
 assert.equal(projected[0].category,'Transport')
 const a=computeTrips(trip,[row],[],fx)[0], b=computeTrips(trip,projected,[],fx)[0]
 assert.equal(a.total,b.total);assert.equal(a.named,b.named)
 assert.ok(b.categories.some(c=>c.name==='Transport' && c.amount===row.gross))
})
test('drift, manual edits, incomplete review and demo never override data',()=>{
 for(const key of Object.keys(row)){
   const altered={...row,[key]:row[key]===null?'changed':null}
   assert.equal(categoryView([altered],review)[0],altered)
 }
 const {paid,...partial}=row
 assert.equal(categoryView([row],{[row.id]:{guard:partial,category:'Transport'}})[0],row)
 assert.equal(readTripCategoryReview('/nonexistent/file',true),null)
 assert.equal(categoryView([row],null)[0],row)
})
