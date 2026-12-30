import { ChevronRight } from 'lucide-react'
import Sar from './Sar'
import { readHistory } from '../lib/rewardHistory'

// What a reward's points became, one closed fold per year. Shown only: none of it is counted as money.
export default function RewardHistory({ history }) {
  const h = readHistory(history)
  if (!h) return null
  return (
    <div className="mt-3">
      {h.years.map(y => (
        <details key={y.year} className="group border-t border-dark-600">
          <summary className="flex cursor-pointer items-center gap-3 min-h-11 py-2.5 list-none [&::-webkit-details-marker]:hidden focus-visible:outline-accent-light">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium text-slate-100">{y.year} Vouchers</span>
              {y.summary && <span className="mt-0.5 block text-[13px] text-slate-400">{y.summary}</span>}
            </span>
            {y.issued != null && <Sar value={y.issued} className="text-[15px] font-medium text-white" />}
            <ChevronRight size={15} className="shrink-0 text-slate-400 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
          </summary>
          <div className="pb-4 space-y-4">
            {y.sections.map(s => (
              <section key={s.title}>
                <h4 className="text-[13px] font-medium text-slate-300">{s.title}</h4>
                <dl className="mt-1 divide-y divide-dark-600">
                  {s.rows.map((r, i) => (
                    <div key={i} className="flex items-baseline justify-between gap-3 py-2">
                      <dt className="min-w-0 text-sm text-slate-200 break-words">
                        {r.label}
                        {r.note && <span className="mt-0.5 block text-[13px] text-slate-400">{r.note}</span>}
                      </dt>
                      {r.amount != null && <dd className="shrink-0 text-sm text-slate-100"><Sar value={r.amount} size={10} /></dd>}
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </details>
      ))}
      {h.note && <p className="border-t border-dark-600 pt-3 text-[13px] text-slate-400">{h.note}</p>}
    </div>
  )
}
