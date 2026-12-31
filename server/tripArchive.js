import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const obj = x => x && typeof x === 'object' && !Array.isArray(x)
const short = x => typeof x === 'string' && x.length > 0 && x.length <= 1700
const list = (x, check) => Array.isArray(x) && x.every(check)
const id = x => typeof x === 'string' && /^[a-z0-9][a-z0-9_-]{0,80}$/.test(x)
const unique = xs => new Set(xs).size === xs.length
const day = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)
const amount = a => obj(a) && typeof a.currency === 'string' && /^[A-Z]{3}$/.test(a.currency) && Number.isSafeInteger(a.minor) && Math.abs(a.minor) < 1e14 && Number.isInteger(a.scale) && a.scale >= 0 && a.scale <= 3
const textList = xs => list(xs, short)
const maybe = (v, f) => v == null || f(v)
const section = s => obj(s) && short(s.title) && short(s.text)
const metric = m => obj(m) && short(m.label) && short(m.note) && list(m.amounts, amount)
const roles = new Set(['expense','merchant_refund','insurance','airline','reimbursement','other_funding','voucher','settlement','evidence'])
const statuses = new Set(['posted','paid','received','approved','claimed','pending','confirmed','reported','estimated','unresolved','not_paid','not_counted'])
const confidence = new Set(['verified','supported','estimated','unresolved'])
const flow = r => obj(r) && id(r.id) && short(r.title) && roles.has(r.kind) && statuses.has(r.status) &&
  confidence.has(r.confidence) && maybe(r.date,day) && maybe(r.native,amount) && maybe(r.posted,amount) &&
  list(r.sections,id) && r.sections.length > 0 && unique(r.sections) && textList(r.sources) && r.sources.length > 0 &&
  short(r.note) && maybe(r.payer,short) && maybe(r.beneficiary,short) && maybe(r.segment,short)
const card = c => obj(c) && id(c.id) && short(c.name) && short(c.scope) && maybe(c.when,short) &&
  short(c.verdict) && list(c.metrics,metric) && list(c.notes,section) && textList(c.open)

// A private historic view is a presentation-only projection over every canonical
// flow. Reject omissions and overlapping roll-ups; never turn a missing amount
// into a cost, or include a claim which hasn't been received.
const viewRoles = new Set(['cost','return','compensation','pending','related','excluded','group_evidence'])
const summed = r => ['cost','return','compensation'].includes(r.role)
const leg = l => obj(l) && id(l.id) && short(l.name) && day(l.start_date) && day(l.end_date) && maybe(l.nativeNet,short)
function presentation(p,y) {
  if(!obj(p)||!short(p.fxNote)||!obj(p.rows)||!obj(p.cards) ||
    Object.keys(p.rows).length!==y.flows.length || Object.keys(p.cards).length!==y.cards.length) return false
  for(const c of y.cards) {
    const v=p.cards[c.id]
    if(!obj(v)||!day(v.start_date)||!day(v.end_date)||!short(v.places)||typeof v.inYearTotal!=='boolean'||
      !list(v.legs,leg)||!unique(v.legs.map(l=>l.id))||!maybe(v.nativeNet,short)||!maybe(v.coverage,short)||!maybe(v.fundingNote,short)||!maybe(v.costBasis,b=>b==='allocated')) return false
  }
  for(const f of y.flows) {
    const r=p.rows[f.id]
    if(!obj(r)||!viewRoles.has(r.role)||!short(r.category)||!short(r.basis)||
      !maybe(r.day,day)||!maybe(r.location,short)||!maybe(r.town,short)||!maybe(r.payer,short)||
      !maybe(r.beneficiary,short)||!maybe(r.funding,short)||!maybe(r.leg,id)||
      !maybe(r.sarMinor,n=>Number.isSafeInteger(n)&&Math.abs(n)<1e14)) return false
    if (summed(r) && (r.sarMinor==null || f.sections.filter(k=>p.cards[k].inYearTotal).length!==1)) return false
    if (r.role==='cost' && (r.sarMinor<=0 || !['posted','paid','reported'].includes(f.status))) return false
    if (['return','compensation'].includes(r.role) && (r.sarMinor>=0 || f.status!=='received')) return false
    if (r.role==='pending' && (r.sarMinor==null || r.sarMinor>=0 || f.status!=='approved')) return false
    if (r.place!=null && (!obj(r.place) || !['place','area','route','unknown','none'].includes(r.place.kind) ||
       !maybe(r.place.stops,textList) || !maybe(r.place.query,short) || !maybe(r.place.note,short))) return false
  }
  return true
}

// All records are annotations only. A leg/event may share a record by ID, never duplicate that cash flow.
export function validTripArchive(x) {
  if (!obj(x) || x.schema !== 1 || !day(x.asOf) || !list(x.years, y => obj(y) &&
    /^\d{4}$/.test(y.year) && short(y.intro) && list(y.cards,card) && y.cards.length > 0 &&
    unique(y.cards.map(c=>c.id)) && list(y.flows,flow) && unique(y.flows.map(r=>r.id)) &&
    y.flows.every(r=>r.sections.every(k=>y.cards.some(c=>c.id===k))) &&
    maybe(y.presentation,p=>presentation(p,y))
  ) || !unique(x.years.map(y=>y.year))) return false
  return true
}
export function readTripArchive(dbPath, demo) {
  if (demo || !dbPath) return null
  try {
    const x = JSON.parse(readFileSync(join(dirname(dbPath),'trip-years.json'),'utf8'))
    if (!validTripArchive(x)) throw new Error('invalid')
    return x
  } catch(e) {
    if (e.code !== 'ENOENT') console.warn('Private historical trip evidence unavailable')
    return null
  }
}
