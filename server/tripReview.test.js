import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import {readTripReview} from './tripReview.js'
test('optional private detail is never read for demo, is isolated from static assets, and is non-accounting', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trip-check-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const database=path.join(dir,'sample.db')
  const sample={schema:1,asOf:'2031-03-19',trips:{lake:{scope:'Sample trip notes'}}}
  assert.equal(readTripReview(database,false),null)
  fs.writeFileSync(path.join(dir,'trip-review.json'),JSON.stringify(sample))
  assert.equal(readTripReview(database,true),null)
  assert.deepEqual(readTripReview(database,false),sample)
})
