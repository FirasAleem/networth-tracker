// Pair, list or unpair browsers. Run inside the container (only it can reach these endpoints):
//   docker exec -e PUBLIC_URL=https://your.host networth-tracker node server/pair.js "iPhone Chrome" [hours]
//   docker exec networth-tracker node server/pair.js --list
//   docker exec networth-tracker node server/pair.js --remove <id>
const base = `http://127.0.0.1:${process.env.PORT || 2307}/internal`
const [arg, extra] = process.argv.slice(2)
const call = (path, opts) => fetch(base + path, opts).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))

if (arg === '--list') {
  console.table(await call('/devices'))
} else if (arg === '--remove') {
  await call(`/devices/${encodeURIComponent(extra)}`, { method: 'DELETE' })
  console.log(`removed ${extra}`)
} else {
  const { path, hours } = await call('/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: arg, hours: Number(extra) || 1 }) })
  console.log(`${process.env.PUBLIC_URL || ''}${path}  (one use, expires in ${hours} h)`)
}
