import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// A reviewed category is a view of an unchanged imported item. Any later edit
// or reimport which changes a guarded value wins over the review.
const fields = ['id','trip_id','kind','title','date','posted_date','currency','gross','category','counts','share','paid','edited_at']
export function readTripCategoryReview(dbPath,demo) {
  if (!dbPath || demo) return null
  try {
    const x = JSON.parse(readFileSync(join(dirname(dbPath),'trip-category-review.json'),'utf8'))
    return x?.schema===1 && /^\d{4}-\d{2}-\d{2}$/.test(x.asOf) && x.rows && typeof x.rows==='object' && !Array.isArray(x.rows) ? x.rows : null
  } catch(e) {
    if(e.code!=='ENOENT') console.warn('Private trip category review unavailable')
    return null
  }
}
export function categoryView(items,reviews) {
  if (!reviews) return items
  return items.map(i=>{
    const tag=Object.hasOwn(reviews,i.id) && reviews[i.id]
    if (!tag || !tag.guard || typeof tag.category!=='string' || !tag.category.trim() || tag.category.length>90 ||
      !fields.every(k=>Object.hasOwn(tag.guard,k) && Object.hasOwn(i,k) && Object.is(tag.guard[k],i[k]))) return i
    return {...i,original_category:i.category,category:tag.category}
  })
}
