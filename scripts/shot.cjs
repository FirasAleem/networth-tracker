// Screenshot the running app, for checking a change. scripts/shot.sh runs this inside the app
// container's network, where requests come from loopback with no proxy, so the app treats them as
// the owner (see isDirect in server/access.js): real data, no pairing. Screenshots hold real figures,
// so they go to /out (a temp folder), never into git.
//   node shot.cjs dashboard debts debts:open "debts:<row text>" holdings transactions trips "trip:<trip name>" [--mobile|--ipad|--mac]
const { chromium } = require('/t/node_modules/playwright-core')

const views = process.argv.slice(2).filter(a => !a.startsWith('--'))
// Device sizes (CSS pixels): iPhone Pro Max, iPad Pro 13" portrait, MacBook Pro 14"; default 1280×900.
const SIZES = {
  mobile: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  mac: { viewport: { width: 1512, height: 982 }, deviceScaleFactor: 1 }
}
const size = Object.keys(SIZES).find(k => process.argv.includes(`--${k}`))

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage(SIZES[size] || { viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  const tab = async name => {
    await page.goto('http://127.0.0.1:2307/', { waitUntil: 'networkidle' })
    if (name !== 'Dashboard') await page.locator('nav button', { hasText: name }).first().click()
    await page.waitForTimeout(800)
  }
  for (const v of views) {
    const [name, arg] = v.split(':')
    if (name === 'dashboard') await tab('Dashboard')
    if (name === 'future') {
      await page.goto('http://127.0.0.1:2307/#future=1', { waitUntil: 'networkidle' })
      await page.waitForTimeout(1000)
    }
    if (name === 'debts') {
      await tab('Debts')
      if (arg === 'open') for (const b of await page.locator('button[aria-expanded="false"]').all()) await b.click()
      else if (arg) await page.locator('button[aria-expanded]', { hasText: arg }).first().click() // open one row
    }
    if (name === 'holdings') await tab('Holdings')
    if (name === 'transactions') await tab('Transactions')
    if (name === 'trips' || name === 'trip') {
      await tab('Transactions')
      await page.getByRole('button', { name: 'Trips', exact: true }).click()
      await page.waitForTimeout(800)
      if (name === 'trip') {
        await page.locator('button', { hasText: arg }).first().click()
        await page.waitForTimeout(800)
        await page.locator('button', { hasText: 'Card transactions' }).first().click()
      }
    }
    await page.waitForTimeout(1500) // charts and live prices
    const file = `/out/${v.replace(/[^\w-]+/g, '_')}${size ? `-${size}` : ''}.png`
    await page.screenshot({ path: file, fullPage: true })
    console.log('saved', file)
  }
  if (errors.length) console.log('page errors:', [...new Set(errors)].join(' | '))
  await browser.close()
})().catch(e => { console.error(e.message); process.exit(1) })
