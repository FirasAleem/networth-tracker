import test from 'node:test'
import assert from 'node:assert/strict'
import { createAccess, clientIp } from './access.js'

// Fake Tailscale: the server's owner is user 1; 100.64.0.2 is a friend's device (user 2).
const users = { '100.64.0.1': 1, 'fd7a:115c:a1e0::1': 1, '100.64.0.2': 2 }
const fake = async endpoint => {
  if (endpoint === 'status') return { Self: { UserID: 1 } }
  const ip = decodeURIComponent(endpoint.split('addr=')[1])
  if (!(ip in users)) throw new Error('no such peer')
  return { UserProfile: { ID: users[ip] } }
}

test('tailnet devices get in only when they belong to the server’s owner', async () => {
  const allowed = createAccess({ api: fake })
  assert.equal(await allowed('100.64.0.1'), true)
  assert.equal(await allowed('fd7a:115c:a1e0::1'), true)
  assert.equal(await allowed('100.64.0.2'), false) // a friend on the shared tailnet
  assert.equal(await allowed('100.64.0.9'), false) // Tailscale doesn't know it
  assert.equal(await allowed('100.64.0.2'), false) // also from the cache
})

test('LAN and loopback get in; the internet and junk do not', async () => {
  const allowed = createAccess({ api: () => assert.fail('Tailscale is only asked about tailnet addresses') })
  for (const ip of ['192.168.0.20', '172.18.0.1', '10.1.2.3', '127.0.0.1', '::1']) assert.equal(await allowed(ip), true, ip)
  for (const ip of ['8.8.8.8', '2001:db8::1', '', 'nonsense']) assert.equal(await allowed(ip), false, ip)
})

test('if Tailscale can’t be asked, tailnet requests are refused', async () => {
  const allowed = createAccess({ api: async () => { throw new Error('socket missing') } })
  assert.equal(await allowed('100.64.0.1'), false)
  assert.equal(await createAccess({ api: fake, owner: '2' })('100.64.0.2'), true) // TAILNET_OWNER override
})

test('the client address is the proxy’s last X-Forwarded-For entry', () => {
  const req = (xff, remote = '::ffff:172.18.0.1') => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: remote } })
  assert.equal(clientIp(req('100.64.0.2')), '100.64.0.2')
  assert.equal(clientIp(req('192.168.0.9, 100.64.0.2')), '100.64.0.2') // a spoofed first entry is ignored
  assert.equal(clientIp(req(null)), '172.18.0.1')
})
