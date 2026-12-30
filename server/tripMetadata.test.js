import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import {readTripMetadata} from './tripMetadata.js'

test('private metadata is optional, validated and never read in demo',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trip-meta-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const db=path.join(dir,'sample.db'),sidecar=path.join(dir,'trip-row-metadata.json')
 assert.equal(readTripMetadata(db,false),null)
 const sample={schema:1,asOf:'2031-07-12',rows:{example:{title:'Example Cafe'}}}
 fs.writeFileSync(sidecar,JSON.stringify(sample))
 assert.deepEqual(readTripMetadata(db,false),sample)
 assert.equal(readTripMetadata(db,true),null)
 fs.writeFileSync(sidecar,JSON.stringify({schema:0,rows:sample.rows}))
 assert.equal(readTripMetadata(db,false),null)
})
