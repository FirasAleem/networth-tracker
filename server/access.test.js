import test from 'node:test'
import assert from 'node:assert/strict'
import { createAccess, clientIp, isDirect, ownerByHeader } from './access.js'

// Fake Tailscale: the server's owner is user 1; 100.64.0.2 is a friend's device (user 2).
const users = { '100.64.0.1': 1, 'fd7a:115c:a1e0::1': 1, '100.64.0.2': 2 }
const fake = async endpoint => {
  if (endpoint === 'status') return { Self: { UserID: 1 } }
  const ip = decodeURIComponent(endpoint.split('addr=')[1])
  if (!(ip in users)) throw new Error('no such peer')
  return { UserProfile: { ID: users[ip] } }
}

test('tailnet devices are the owner only when they belong to the server’s owner; the rest are guests', async () => {
  const role = createAccess({ api: fake })
  assert.equal(await role('100.64.0.1'), 'owner')
  assert.equal(await role('fd7a:115c:a1e0::1'), 'owner')
  assert.equal(await role('100.64.0.2'), 'guest') // a friend on the shared tailnet
  assert.equal(await role('100.64.0.9'), 'guest') // Tailscale doesn't know it
  assert.equal(await role('100.64.0.2'), 'guest') // also from the cache
})

test('the LAN is a guest (until it pairs); the internet and junk are refused', async () => {
  const role = createAccess({ api: () => assert.fail('Tailscale is only asked about tailnet addresses') })
  for (const ip of ['192.168.0.20', '172.18.0.1', '10.1.2.3', '127.0.0.1', '::1']) assert.equal(await role(ip), 'guest', ip)
  for (const ip of ['8.8.8.8', '2001:db8::1', '', 'nonsense']) assert.equal(await role(ip), null, ip)
})

test('if Tailscale can’t be asked, tailnet devices are guests', async () => {
  const role = createAccess({ api: async () => { throw new Error('socket missing') } })
  assert.equal(await role('100.64.0.1'), 'guest')
  assert.equal(await createAccess({ api: fake, owner: '2' })('100.64.0.2'), 'owner') // TAILNET_OWNER override
})

test('only a loopback request with no proxy header counts as from inside the container', () => {
  const req = (remote, xff) => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: remote } })
  assert.equal(isDirect(req('127.0.0.1')), true)
  assert.equal(isDirect(req('::ffff:127.0.0.1')), true)
  assert.equal(isDirect(req('127.0.0.1', '192.168.0.20')), false) // through the proxy
  assert.equal(isDirect(req('::ffff:172.18.0.1')), false) // Docker's port mapping or another container
})

test('the client address is the proxy’s last X-Forwarded-For entry', () => {
  const req = (xff, remote = '::ffff:172.18.0.1') => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: remote } })
  assert.equal(clientIp(req('100.64.0.2')), '100.64.0.2')
  assert.equal(clientIp(req('192.168.0.9, 100.64.0.2')), '100.64.0.2') // a spoofed first entry is ignored
  assert.equal(clientIp(req(null)), '172.18.0.1')
})

test('a header from a login proxy counts only when it is set up, and only with the right value', () => {
  const req = { headers: { 'x-allowed': 'yes' } }
  assert.equal(ownerByHeader(req, 'X-Allowed: yes'), true)
  assert.equal(ownerByHeader({ headers: { 'x-allowed': 'view' } }, 'X-Allowed: yes'), false)
  assert.equal(ownerByHeader({ headers: {} }, 'X-Allowed: yes'), false)
  for (const off of [undefined, '', 'X-Allowed', 'X-Allowed:']) assert.equal(ownerByHeader(req, off), false)
})
