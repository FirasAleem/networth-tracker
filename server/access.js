import http from 'node:http'
import net from 'node:net'

// Who is asking, by address. The proxy in front only lets in the LAN and the tailnet. A tailnet
// device is the owner when Tailscale says it belongs to the account that owns this server (or to
// TAILNET_OWNER, a Tailscale user ID, when set — needed if the server is a tagged node). Everything
// else the proxy lets in is a guest until it shows a paired-browser cookie (devices.js).

const tailnet = new net.BlockList()
tailnet.addSubnet('100.64.0.0', 10)
tailnet.addSubnet('fd7a:115c:a1e0::', 48, 'ipv6')
const local = new net.BlockList()
for (const [addr, bits] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8]]) local.addSubnet(addr, bits)
local.addAddress('::1', 'ipv6')

// Tailscale's local API over its socket (mounted into the container).
export function localApi(endpoint, socketPath = process.env.TAILSCALE_SOCKET || '/var/run/tailscale/tailscaled.sock') {
  return new Promise((resolve, reject) => {
    const req = http.get({ socketPath, path: `/localapi/v0/${endpoint}`, headers: { Host: 'local-tailscaled.sock' }, timeout: 3000 }, res => {
      let body = ''
      res.on('data', c => (body += c))
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) throw new Error(`tailscale ${endpoint}: HTTP ${res.statusCode}`)
          resolve(JSON.parse(body))
        } catch (e) { reject(e) }
      })
    })
    req.on('timeout', () => req.destroy(new Error('tailscale: timed out')))
    req.on('error', reject)
  })
}

// The address the request came from: the proxy sets X-Forwarded-For (its last entry is the one it saw).
export function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()
  return (fwd || req.socket.remoteAddress || '').replace(/^::ffff:(?=\d+\.)/, '')
}

// A request from inside the container itself (docker exec, or local development): loopback with no
// proxy in between. Through the proxy or Docker's port mapping a request never looks like this.
export const isDirect = req => !req.headers['x-forwarded-for'] && /^(127\.|::1$|::ffff:127\.)/.test(req.socket.remoteAddress || '')

// Optional: a login proxy in front that has already let the owner in says so in a header, for example
// OWNER_HEADER="X-Allowed: yes". Set it only if that proxy drops the header when a browser sends it.
export function ownerByHeader(req, setting = process.env.OWNER_HEADER) {
  const [name, value] = String(setting || '').split(':').map(s => s.trim())
  return Boolean(name && value) && req.headers[name.toLowerCase()] === value
}

export function createAccess({ api = localApi, owner = process.env.TAILNET_OWNER || undefined, ttlMs = 60_000 } = {}) {
  const seen = new Map() // tailnet ip → { role, until }; only answers Tailscale gave are kept
  // 'owner' (your own tailnet device), 'guest' (the LAN, anyone else on the tailnet), or null (refuse).
  return async function role(ip) {
    const family = net.isIP(ip) === 6 ? 'ipv6' : 'ipv4'
    if (!net.isIP(ip)) return null
    if (!tailnet.check(ip, family)) return local.check(ip, family) ? 'guest' : null
    const hit = seen.get(ip)
    if (hit && hit.until > Date.now()) return hit.role
    try {
      owner ??= String((await api('status')).Self.UserID)
      const who = await api(`whois?addr=${encodeURIComponent(ip)}`)
      const role = String(who?.UserProfile?.ID) === String(owner) ? 'owner' : 'guest'
      seen.set(ip, { role, until: Date.now() + ttlMs })
      return role
    } catch (e) {
      console.warn(`tailnet check failed for ${ip}: ${e.message}`)
      return 'guest'
    }
  }
}
