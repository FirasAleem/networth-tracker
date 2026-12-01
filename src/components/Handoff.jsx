import { useRef, useState } from 'react'
import { Sparkles, Download, Upload, X } from 'lucide-react'

// AI handoff: export everything for an AI with your new statements; load the JSON it answers with,
// preview every change, then apply. Format: server/handoff.md.
const BADGE = { add: ['Add', 'text-gain bg-gain/10'], change: ['Change', 'text-accent-light bg-accent/10'], delete: ['Delete', 'text-loss bg-loss/10'] }
const show = v => (v == null || v === '' ? '(empty)' : typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : String(v))
const name = r => {
  const row = { ...r.row, ...r.before, ...r.after }
  return row.name || row.label || row.title || row.description || row.ticker || row.creditor || (r.id != null ? `#${r.id}` : '')
}

async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

export default function Handoff({ demo, onApplied }) {
  const dialog = useRef(null)
  const [text, setText] = useState('')
  const [doc, setDoc] = useState(null)
  const [results, setResults] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)

  const clear = () => { setDoc(null); setResults(null); setError(''); setDone(null) }

  async function preview(raw = text) {
    clear()
    let parsed
    try {
      parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')) // a reply pasted with its code fence
    } catch {
      return setError('That isn’t valid JSON.')
    }
    try {
      setResults((await post('/api/handoff/preview', parsed)).results)
      setDoc(parsed)
    } catch (e) { setError(e.message) }
  }

  async function pickFile(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    const raw = await file.text()
    setText(raw)
    preview(raw)
  }

  async function apply() {
    setBusy(true)
    try {
      const r = await post('/api/handoff/apply', doc)
      setDone({ count: r.results.filter(x => x.action !== 'same').length, backup: r.backup })
      setResults(null)
      setText('')
      onApplied?.()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const errors = results?.filter(r => r.error) || []
  const changes = results?.filter(r => !r.error && r.action !== 'same') || []
  const same = (results?.length || 0) - errors.length - changes.length

  return (
    <>
      <button
        onClick={() => dialog.current.showModal()}
        title="AI handoff: export for an AI, import the changes it sends back"
        className="flex items-center gap-1.5 p-3 glass rounded-xl text-sm text-slate-400 hover:text-white transition-colors"
      >
        <Sparkles size={18} />
        <span className="hidden sm:inline">AI</span>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="handoff-title"
        className="m-auto w-[calc(100vw-2rem)] max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-dark-500 bg-dark-800 text-slate-200 p-0 backdrop:bg-black/70"
      >
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <h2 id="handoff-title" className="text-lg font-semibold text-white">AI handoff</h2>
            <button onClick={() => dialog.current.close()} aria-label="Close" className="p-1 -m-1 text-slate-400 hover:text-white"><X size={20} /></button>
          </div>

          <section className="space-y-2">
            <p className="text-sm text-slate-400">1. Give an AI this file with your new statements, screenshots or exports.</p>
            <div className="flex flex-wrap items-center gap-2">
              <a href="/api/handoff/export" download className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-dark-700 hover:bg-dark-600 text-sm text-white">
                <Download size={16} /> Export for AI
              </a>
              <a href="/api/export/full" download className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm text-slate-300 hover:text-white hover:bg-dark-700">
                <Download size={16} /> Full export
              </a>
            </div>
            <p className="text-xs text-slate-500">The full export is everything (daily history, computed figures, the forecast) as JSON, for an AI agent to read. It can't be loaded back in.</p>
          </section>

          <section className="space-y-2">
            <p className="text-sm text-slate-400">2. Load the JSON it sends back, or paste it.</p>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-dark-700 hover:bg-dark-600 text-sm text-white cursor-pointer">
                <Upload size={16} /> Choose file
                <input type="file" accept=".json,application/json,text/plain" onChange={pickFile} className="sr-only" />
              </label>
              <button onClick={() => preview()} disabled={!text.trim()} className="px-4 py-2 rounded-xl bg-dark-700 hover:bg-dark-600 text-sm text-white disabled:opacity-40">
                Preview
              </button>
            </div>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder='{ "format": "networth-handoff", … }'
              aria-label="Handoff JSON"
              rows={3}
              className="w-full rounded-xl bg-dark-900 border border-dark-500 px-3 py-2 text-xs font-mono text-slate-300"
            />
          </section>

          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          {done && (
            <p role="status" className="text-sm text-gain">
              Applied {done.count} {done.count === 1 ? 'change' : 'changes'}. The database before it is saved as <span className="font-mono">{done.backup}</span>.
            </p>
          )}

          {results && (
            <section className="space-y-3">
              {doc.note && <p className="text-sm text-slate-300">{doc.note}{doc.as_of && <span className="text-slate-500"> · as of {doc.as_of}</span>}</p>}
              <p className="text-sm text-slate-400">
                {changes.length} {changes.length === 1 ? 'change' : 'changes'}
                {same > 0 && <span> · {same} already up to date</span>}
                {errors.length > 0 && <span className="text-loss"> · {errors.length} with errors</span>}
              </p>

              {errors.length > 0 && (
                <ul className="space-y-1 text-sm text-loss">
                  {errors.map(r => <li key={r.i}>#{r.i + 1} {r.table || '?'}{r.id != null && ` ${r.id}`}: {r.error}</li>)}
                </ul>
              )}

              <ul className="divide-y divide-dark-600 border-y border-dark-600">
                {changes.map(r => (
                  <li key={r.i} className="py-2.5 text-sm">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className={`shrink-0 px-1.5 py-0.5 rounded text-[11px] font-medium ${BADGE[r.action][1]}`}>{BADGE[r.action][0]}</span>
                      <span className="text-slate-500 shrink-0">{r.table.replace(/_/g, ' ')}</span>
                      <span className="text-white truncate">{name(r)}</span>
                    </div>
                    {r.action === 'change' && Object.keys(r.after).map(k => (
                      <p key={k} className="mt-0.5 text-xs text-slate-400 break-words">
                        {k}: <span className="text-slate-500 line-through">{show(r.before[k])}</span> → <span className="text-slate-200">{show(r.after[k])}</span>
                      </p>
                    ))}
                    {r.action === 'add' && (
                      <p className="mt-0.5 text-xs text-slate-400 break-words">
                        {Object.entries(r.after).map(([k, v]) => `${k}: ${show(v)}`).join(' · ')}
                      </p>
                    )}
                    {r.why && <p className="mt-0.5 text-xs text-slate-500 italic">{r.why}</p>}
                  </li>
                ))}
              </ul>

              {doc.questions?.length > 0 && (
                <div className="text-sm">
                  <p className="text-slate-400">The AI asked:</p>
                  <ul className="mt-1 list-disc pl-5 text-slate-300 space-y-0.5">{doc.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={apply}
                  disabled={busy || demo || errors.length > 0 || changes.length === 0}
                  className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-light text-sm font-medium text-white disabled:opacity-40"
                >
                  {busy ? 'Applying…' : `Apply ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`}
                </button>
                {demo && <span className="text-xs text-slate-500">Not available in demo mode.</span>}
                {!demo && errors.length > 0 && <span className="text-xs text-slate-500">Fix the errors in the file (or ask the AI to), then load it again.</span>}
              </div>
            </section>
          )}
        </div>
      </dialog>
    </>
  )
}
