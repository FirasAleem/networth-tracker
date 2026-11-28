import crypto from 'node:crypto'
import { all, get, run } from './db.js'

// Paired devices: a browser opens a one-time pairing link and gets a long-lived random token in an
// HttpOnly cookie; only its SHA-256 is stored. A request carrying a known token is the owner from
// anywhere the proxy lets in (LAN or tailnet). Removing the row unpairs that browser.

export const COOKIE = 'nw_device'
export const COOKIE_DAYS = 400 // the most Chrome allows; refreshed on every page load
const codes = new Map() // pairing code → { name, until }; in memory, so a restart drops them
const sha = s => crypto.createHash('sha256').update(s).digest('hex')
const token = () => crypto.randomBytes(32).toString('base64url')

export function createCode(name, hours = 1) {
  const code = token()
  codes.set(code, { name: String(name || 'Device').slice(0, 60), until: Date.now() + hours * 3_600_000 })
  return code
}

export function peekCode(code) {
  const c = codes.get(code)
  if (c && c.until < Date.now()) codes.delete(code)
  return c && c.until >= Date.now() ? c : null
}

// One use: the code is gone afterwards. Returns the device's cookie token, or null.
export function consumeCode(code) {
  const c = peekCode(code)
  if (!c) return null
  codes.delete(code)
  const t = token()
  run('INSERT INTO devices (id, name, token_hash) VALUES (?, ?, ?)', [crypto.randomUUID().slice(0, 8), c.name, sha(t)])
  return t
}

export const deviceFor = t => (t ? get('SELECT id, name FROM devices WHERE token_hash = ?', [sha(t)]) : null)
export const cookieToken = req => /(?:^|;\s*)nw_device=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '')?.[1]
export const listDevices = () => all('SELECT id, name, created_at FROM devices ORDER BY created_at')
export const removeDevice = id => run('DELETE FROM devices WHERE id = ?', [id])
