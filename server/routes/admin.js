import { Router } from 'express'
import { setSetting, backupCopy } from '../db.js'
import { exportMarkdown, checkEnvelope, applyHandoff } from '../handoff.js'
import { riyadhToday } from '../calc.js'
import { isDirect } from '../access.js'
import { createCode, peekCode, consumeCode, listDevices, removeDevice } from '../devices.js'
import { recomputeHolding } from './holdings.js'

export function adminRouter({ noDemo, setDeviceCookie, recordSnapshot }) {
  const router = Router()

// ── Pairing (server/devices.js; links made with server/pair.js inside the container) ──

const inside = (req, res, next) => (isDirect(req) ? next() : res.status(404).end())
router.post('/internal/pair', inside, (req, res) => {
  const hours = Math.min(Math.max(Number(req.body.hours) || 1, 0.1), 72)
  res.json({ path: `/pair/${createCode(req.body.name, hours)}`, hours })
})
router.get('/internal/devices', inside, (req, res) => res.json(listDevices()))
router.delete('/internal/devices/:id', inside, (req, res) => { removeDevice(req.params.id); res.json({ ok: true }) })

const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const pairPage = body => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pair browser</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:#0a0a0f;color:#e2e8f0;font:16px/1.5 system-ui,sans-serif}main{max-width:22rem;text-align:center}button{font:inherit;font-weight:600;background:#6366f1;color:#fff;border:0;border-radius:12px;padding:.75rem 1.5rem;margin-top:.5rem;cursor:pointer}</style></head><body><main>${body}</main></body></html>`
const usedUp = '<p>This pairing link has expired or was already used.</p>'
// A page with a button rather than pairing on GET, so a link preview can't use the code up.
router.get('/pair/:code', (req, res) => {
  const c = peekCode(req.params.code)
  res.set('Cache-Control', 'no-store').status(c ? 200 : 410).type('html').send(pairPage(c
    ? `<p>Pair this browser as <b>${esc(c.name)}</b>? It will show your real numbers from now on.</p><form method="post"><button>Pair this browser</button></form>`
    : usedUp))
})
router.post('/pair/:code', (req, res) => {
  const t = consumeCode(req.params.code)
  if (!t) return res.set('Cache-Control', 'no-store').status(410).type('html').send(pairPage(usedUp))
  setDeviceCookie(res, t)
  res.redirect(303, '/')
})

// ── AI handoff (server/handoff.js) ──

router.get('/api/handoff/export', (req, res) => {
  const today = riyadhToday()
  res.attachment(`networth-for-ai-${today}.md`).type('text/markdown').send(exportMarkdown(today))
})

// Dry run: every change with its before/after or its error; nothing is kept.
router.post('/api/handoff/preview', (req, res) => {
  const bad = checkEnvelope(req.body)
  if (bad) return res.status(400).json({ error: bad })
  res.json({ results: applyHandoff(req.body) })
})

router.post('/api/handoff/apply', noDemo, (req, res) => {
  const bad = checkEnvelope(req.body)
  if (bad) return res.status(400).json({ error: bad })
  const backup = backupCopy(`pre-handoff-${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
  try {
    const results = applyHandoff(req.body, { commit: true, afterLots: ids => ids.forEach(recomputeHolding) })
    const changed = results.filter(r => r.action !== 'same').length
    setSetting('handoff:last', `as of ${req.body.as_of || 'an unknown date'}, applied ${riyadhToday()} (${changed} changes)`)
    recordSnapshot().catch(e => console.error('snapshot failed:', e))
    res.json({ results, backup })
  } catch (e) {
    res.status(400).json({ error: e.message, backup })
  }
})


  return router
}
