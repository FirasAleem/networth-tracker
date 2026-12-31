// Adapt reviewed history to the *same* trip presentation model, without writing
// financial tables or inventing funding or group debts. A canonical flow may
// appear in multiple detail views. Only the explicitly nonoverlapping views
// contribute to the year roll-up.
const amount = a => a ? a.minor / 10 ** a.scale : null
const nativeText = a => a ? new Intl.NumberFormat('en-GB', { style:'currency', currency:a.currency, currencyDisplay:'symbol', minimumFractionDigits:a.scale }).format(amount(a)) : 'Not established'
const included = new Set(['cost','return','compensation'])
const sum = (xs, f) => xs.reduce((n,x) => n+f(x),0)
const exactSar = minor => minor/100
const sumMinor = (rows, role) => sum(rows.filter(r=>r.h.role===role), r=>r.h.sarMinor || 0)
const totalsOf = rows => {
  const gross=sumMinor(rows,'cost'), returns=-sumMinor(rows,'return'), compensation=-sumMinor(rows,'compensation'), pending=-sumMinor(rows,'pending')
  const categories=new Map()
  for(const {item,h} of rows.filter(r=>included.has(r.h.role))) {
    const name=h.role==='return'?'Refunds & Repayments':h.role==='compensation'?'Compensation Received':h.category
    const c=categories.get(name)||{name,minor:0,items:[]}
    c.minor+=h.sarMinor; c.items.push(item.id); categories.set(name,c)
  }
  const group = (rows, key) => {
    const groups=new Map()
    for(const r of rows.filter(r=>r.h.role==='cost')) {
      const label=r.h[key] || 'Not Established'
      const b=groups.get(label)||{label,minor:0,rows:[]}
      b.minor+=r.h.sarMinor; b.rows.push(r.item); groups.set(label,b)
    }
    return [...groups.values()].sort((a,b)=>b.minor-a.minor).map(b=>({...b,value:exactSar(b.minor)}))
  }
  const cats=[...categories.values()].map(c=>({...c,amount:exactSar(c.minor),shared:0,named:exactSar(c.minor)})).sort((a,b)=>b.amount-a.amount)
  return {
    total:exactSar(gross-returns-compensation), funded:exactSar(gross), named:exactSar(gross), categories:cats,
    // There is no adjudicated outstanding debt or historical group balance.
    owed:null, paidIn:null, share:0, unallocated:0,
    history:{gross:exactSar(gross),returns:exactSar(returns),compensation:exactSar(compensation),pending:exactSar(pending),
      grossMinor:gross,returnsMinor:returns,compensationMinor:compensation,
      beneficiaries:group(rows,'beneficiary'),funding:group(rows,'funding'),
      recoveries:rows.filter(r=>r.h.role==='return'||r.h.role==='compensation').map(r=>r.item),
      approved:rows.filter(r=>r.h.role==='pending').map(r=>r.item),
      related:rows.filter(r=>r.h.role==='related').map(r=>r.item),
      groupRefs:rows.filter(r=>r.h.role==='group_evidence').map(r=>r.item),
      settlements:rows.filter(r=>r.f.kind==='settlement'&&r.h.role==='cost').map(r=>r.item),
      extras:rows.filter(r=>r.h.role==='excluded').map(r=>r.item)}
  }
}
function reviewFor(card, rows) {
  return {
    scope:card.scope,
    figures:card.metrics.map(x=>({label:x.label,amount:x.amounts.map(nativeText).join(' + ')||'Not established',note:x.note})),
    sections:[
      {title:'The trip and who paid',entries:[['Result',card.verdict],...card.notes.map(x=>[x.title,x.text])]},
      {title:'What is still unclear',entries:card.open.map((x,i)=>['Item '+(i+1),x])}
    ],records:[...rows].sort((a,b)=>String(b.h.day||b.f.date||'').localeCompare(String(a.h.day||a.f.date||''))||a.f.title.localeCompare(b.f.title)).map(({f,h})=>({
      id:f.id,title:f.title,date:h.day||f.date,amount:nativeText(f.native),allocation:[(h.role==='excluded'||h.role==='group_evidence')?'Evidence only':h.role==='related'?'Separate from core':h.role==='pending'?'Issued, not traced':f.status,h.payer&&'Paid by '+h.payer,h.beneficiary&&'For '+h.beneficiary].filter(Boolean).join(' · '),
      detail:f.note,source:f.sources.join(' · ')
    }))
  }
}
export function archiveTripView(y,asOf) {
  const pres=y?.presentation
  if(!pres) return null
  const trips=[],items=[],review={},aliases={}
  const yearIds=new Set()
  for(const card of y.cards) {
    const cm=pres.cards[card.id]
    if(!cm) return null
    if(!cm.inYearTotal) continue
    const id='review:'+card.id
    const rows=y.flows.filter(f=>f.sections.includes(card.id)).map(f=>{
      const h=pres.rows[f.id]
      // Unique view-row ID prevents the same canonical evidence from leaking
      // into the other trip. Export also carries the canonical ID.
      const trip_id=cm.legs.some(l=>l.id===h.leg)?id+'/'+h.leg:id
      const item={id:id+'/'+f.id,archiveId:f.id,archiveRole:h.role,archiveNative:nativeText(f.native),
        archiveBasis:h.basis,archiveStatus:f.status,source:f.sources.join(' · '),title:f.title,
        date:f.date||null,currency:'SAR',gross:h.sarMinor==null?null:exactSar(h.sarMinor),trip_id,
        kind:'card',counts:included.has(h.role),category:h.category,
        tripMetadata:{title:f.title,detail:f.note,day:h.day,location:h.location,town:h.town,place:h.place,
          paid_by:h.payer||'Not Established',for:h.beneficiary||'Not Established',sources:f.sources,
          confidence:f.confidence==='verified'?'verified':f.confidence==='supported'?'inferred':'unresolved'},
      }
      return {f,h,item}
    })
    for(const r of rows.filter(r=>included.has(r.h.role))) {
      if(yearIds.has(r.f.id)) throw new Error('Repeated historical expense in year roll-up')
      yearIds.add(r.f.id)
    }
    const stats=totalsOf(rows)
    const legs=cm.legs.map(l=>({...l,id:id+'/'+l.id,...totalsOf(rows.filter(r=>r.h.leg===l.id))}))
    const trip={id,name:card.name,start_date:cm.start_date,end_date:cm.end_date,places:cm.places,legs,
      ...stats,history:{...stats.history,fxNote:pres.fxNote,nativeNet:cm.nativeNet,inYearTotal:cm.inYearTotal,fundingNote:cm.fundingNote,
        scope:card.scope,coverage:cm.coverage,costBasis:cm.costBasis,relatedViews:[],raw:rows.map(r=>r.f),}}
    items.push(...rows.map(r=>r.item))
    trips.push(trip)
    review[id]=reviewFor(card,rows)
    // The secondary event belongs inside its parent's legs. Keep old detail
    // URLs working, and fold the secondary audit's notes into the parent.
    for(const child of y.cards.filter(c=>!pres.cards[c.id].inYearTotal)) {
      const childRows=rows.filter(r=>r.f.sections.includes(child.id))
      if(!childRows.length) continue
      const legIds=[...new Set(childRows.map(r=>r.item.trip_id))]
      if(legIds.length===1 && legs.some(l=>l.id===legIds[0])) {
        aliases['review:'+child.id]={trip:id,leg:legIds[0]}
        review[id].sections.push({title:child.name+' · Review',entries:[
          ['Summary',child.verdict],...child.metrics.map(x=>[x.label,x.amounts.map(nativeText).join(' + ')+' · '+x.note]),
          ...child.notes.map(x=>[x.title,x.text]),...child.open.map((x,i)=>['Unresolved '+(i+1),x])
        ]})
      }
    }
  }
  const count=y.flows.filter(f=>included.has(pres.rows[f.id].role)).length
  if(yearIds.size!==count) throw new Error('Missing historical expenses from year roll-up')
  return {trips,items,groups:[],fx:{},aliases,archiveHistory:true,archiveYear:y.year,review:{trips:review,asOf},fxNote:pres.fxNote}
}
