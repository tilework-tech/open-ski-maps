import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { eccc, nws } from '../test/fixtures/weather.mjs'
import { distribution, groupService } from '../test/fixtures/group-service.mjs'
import { TERRAIN, stretch, terrainTiles } from './terrain'

type Entry = { slug: string; name: string; region: string; status: string; night: boolean; liveOps: boolean }
const catalog: Entry[] = JSON.parse(readFileSync('mountains/index.json', 'utf8'))
const live = catalog.filter((m) => m.status === 'live')
const regions = [
  ['Vermont', 'VT', 'New England'],
  ['New Hampshire', 'NH', 'New England'],
  ['Maine', 'ME', 'New England'],
  ['New York', 'NY', 'Mid-Atlantic & South'],
  ['Massachusetts', 'MA', 'New England'],
  ['Connecticut', 'CT', 'New England'],
  ['Rhode Island', 'RI', 'New England'],
  ['New Jersey', 'NJ', 'Mid-Atlantic & South'],
  ['Pennsylvania', 'PA', 'Mid-Atlantic & South'],
  ['Ohio', 'OH', 'Midwest'],
  ['Maryland', 'MD', 'Mid-Atlantic & South'],
  ['West Virginia', 'WV', 'Mid-Atlantic & South'],
  ['Virginia', 'VA', 'Mid-Atlantic & South'],
  ['North Carolina', 'NC', 'Mid-Atlantic & South'],
  ['Tennessee', 'TN', 'Mid-Atlantic & South'],
  ['Indiana', 'IN', 'Midwest'],
  ['Illinois', 'IL', 'Midwest'],
  ['Michigan', 'MI', 'Midwest'],
  ['Wisconsin', 'WI', 'Midwest'],
  ['Minnesota', 'MN', 'Midwest'],
  ['Iowa', 'IA', 'Midwest'],
  ['Missouri', 'MO', 'Midwest'],
  ['North Dakota', 'ND', 'Midwest'],
  ['South Dakota', 'SD', 'Midwest'],
  ['California', 'CA', 'West Coast & Alaska'],
  ['Washington', 'WA', 'West Coast & Alaska'],
  ['Oregon', 'OR', 'West Coast & Alaska'],
  ['Alaska', 'AK', 'West Coast & Alaska'],
  ['Colorado', 'CO', 'Rockies & Southwest'],
  ['New Mexico', 'NM', 'Rockies & Southwest'],
  ['Utah', 'UT', 'Rockies & Southwest'],
  ['Wyoming', 'WY', 'Rockies & Southwest'],
  ['Montana', 'MT', 'Rockies & Southwest'],
  ['Idaho', 'ID', 'Rockies & Southwest'],
  ['Nevada', 'NV', 'West Coast & Alaska'],
  ['Arizona', 'AZ', 'Rockies & Southwest'],
  ['Québec', 'QC', 'Eastern Canada'],
  ['Ontario', 'ON', 'Eastern Canada'],
  ['New Brunswick', 'NB', 'Eastern Canada'],
  ['Nova Scotia', 'NS', 'Eastern Canada'],
  ['Prince Edward Island', 'PE', 'Eastern Canada'],
  ['Newfoundland and Labrador', 'NL', 'Eastern Canada'],
  ['Manitoba', 'MB', 'Western Canada'],
  ['Saskatchewan', 'SK', 'Western Canada'],
  ['Alberta', 'AB', 'Western Canada'],
  ['British Columbia', 'BC', 'Western Canada'],
  ['Yukon', 'YT', 'Western Canada'],
] as const

// The weather services answer from here, so that the tests need no network and stay polite.
const services = (now: number) => {
  const us = nws({
    now,
    cells: [{ elevation: 1000, temperature: -5, wind: 40, cloud: 95 }],
    stations: [{ elevation: 200, temperature: 0 }],
  })
  const airport = (at: number[]) => ({ name: 'AIRPORT', at, elevation: 200, temperature: 0, present: 376 })
  return (url: string) => {
    if (url.startsWith('https://api.weather.gov/')) return us(url)
    const [west, south, east, north] = new URL(url).searchParams.get('bbox')!.split(',').map(Number)
    const at = [(west + east) / 2, (south + north) / 2]
    return eccc({ now, stations: [airport(at)], city: { at, temperature: 0 } })(url)
  }
}
const tileCalls = new WeakMap<Page, { z: number; x: number; y: number }[]>()
/** Opens the weather report, which starts folded on a phone. */
async function unfold(page: Page) {
  const toggle = page.getByRole('button', { name: /weather report/i })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
}
const weatherCalls = new WeakMap<Page, string[]>()
async function forecast(page: Page, now: number) {
  const reply = services(now)
  await page.route(/^https:\/\/api\.weather\.(gov|gc\.ca)\//, async (route) => {
    weatherCalls.get(page)!.push(route.request().url())
    await route.fulfill({
      json: reply(route.request().url()),
      headers: { 'access-control-allow-origin': '*' },
    })
  })
}
/** Holds the page at a morning in winter, when 7:30 in the evening is dark. */
async function winter(page: Page) {
  const now = Date.parse('2026-12-27T15:20:00Z')
  await page.clock.setFixedTime(now)
  await forecast(page, now)
}

// The Nori preview routes with a hash inside a frame. Everything else is the same.
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const issues: string[] = []
  errors.set(page, issues)
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('request', (req) => {
    if (/posthog|open-meteo/.test(req.url())) issues.push(req.url())
  })
  weatherCalls.set(page, [])
  await forecast(page, Date.now())
  await page.route('https://api.avalanche.org/**', (route) =>
    route.fulfill({ json: { features: [] }, headers: { 'access-control-allow-origin': '*' } }),
  )
  tileCalls.set(page, await terrainTiles(page))
  // Every WebGL context the page ever creates, to prove that maps let go of theirs.
  await page.addInitScript(() => {
    // Weak, so that watching a map does not keep it in memory.
    const contexts: WeakRef<WebGL2RenderingContext>[] = []
    const open = () => contexts.map((c) => c.deref()).filter((c) => c && !c.isContextLost())
    Object.assign(window, { liveContexts: () => open().length })
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      const context = (original as (...a: unknown[]) => unknown).apply(this, args)
      const gl = context as WebGL2RenderingContext
      if (args[0] === 'webgl2' && gl && !open().includes(gl)) contexts.push(new WeakRef(gl))
      return context
    } as typeof original
  })
})
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([])
})
const contexts = (page: Page) =>
  page.evaluate(() => (window as unknown as { liveContexts(): number }).liveContexts())
const terrain = (page: Page) => page.getByRole('application', { name: / terrain\./ })
async function drawn(page: Page, slug: string) {
  await expect(page).toHaveURL(new RegExp('/m/' + slug + '$'))
  await expect(page.getByLabel('Switch mountain')).toHaveValue(slug, { timeout: 60000 })
  await expect(page.locator('#load')).toHaveCount(0, { timeout: 60000 })
  await expect(page.locator('.loading')).toHaveCount(0)
  await expect(terrain(page)).toHaveCount(1)
  await expect.poll(() => contexts(page)).toBe(1)
}
/** Opens the broad region around a state, unless it is open, and presses the state. */
async function chooseState(page: Page, name: string) {
  const [, , broad] = regions.find(([state]) => state === name)!
  const pill = page.getByRole('group', { name: 'Regions' }).getByRole('button', { name: broad, exact: true })
  if ((await pill.getAttribute('aria-pressed')) !== 'true') await pill.click()
  await page.getByRole('button', { name, exact: true }).click()
}
const searchOf = (page: Page) => page.getByRole('combobox', { name: 'Search mountains' })
function packRequests(page: Page) {
  const slugs: string[] = []
  page.on('request', (req) => {
    const pack = new URL(req.url()).pathname.match(/\/mountains\/([a-z0-9-]+)\/.*(mountain\.json|\.bin)/)
    if (pack) slugs.push(pack[1])
  })
  return slugs
}
async function settled(page: Page) {
  await expect(page.getByRole('region', { name: 'Regional map' })).toHaveAttribute('aria-busy', 'false')
}
async function pinFor(page: Page, name: string) {
  const map = page.getByRole('region', { name: 'Regional map' })
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const group = map.getByRole('button', { name: new RegExp('mountains · (.*, )?' + escaped + '(,|$)') })
  for (let i = 0; i < 10; i++) {
    await settled(page)
    if (!(await group.count())) break
    await group.first().click()
  }
  const pin = map.getByRole('button', { name: new RegExp('^' + escaped + ' · 3D Live') })
  await expect(pin).toBeVisible()
  return pin
}

test('homepage, animated region and cluster zoom, then pin to terrain and back', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Open Ski Maps' })).toBeVisible()
  await expect(page.locator('#stats span')).toHaveText([
    `${catalog.length} mountains`,
    `${new Set(catalog.map((m) => m.region)).size} regions`,
  ])
  await expect(page.locator('#live-count')).toBeEmpty()
  // The overview comes with the site. Only a closer look asks the terrain service.
  await settled(page)
  await expect(page.locator('#relief')).toHaveAttribute('data-loading', 'false')
  expect(tileCalls.get(page)).toEqual([])
  await page.getByRole('link', { name: 'Explore Mountains' }).click()
  await expect(page).toHaveURL(/\/explore$/)
  await expect(page).toHaveTitle('Mountain Explorer · Open Ski Maps')
  await expect(page.getByRole('heading', { name: 'Mountain Explorer' })).toBeVisible()
  const map = page.getByRole('region', { name: 'Regional map' })
  const scale = map.getByLabel('Map scale')
  const original = await scale.innerText()
  await chooseState(page, 'Vermont')
  await expect(map).toHaveAttribute('aria-busy', 'true')
  await settled(page)
  await expect(scale).not.toHaveText(original)
  const pin = await pinFor(page, 'Killington')
  await pin.hover()
  await expect(map.getByRole('tooltip')).toContainText(/trails/i)
  await pin.click()
  await drawn(page, 'killington')
  const layer = page.getByRole('button', { name: 'Backcountry', exact: true })
  await layer.click()
  await expect(layer).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: /All Mountains/ }).click()
  await expect(page).toHaveURL(/\/explore$/)
  await expect(terrain(page)).toHaveCount(0)
  await expect.poll(() => contexts(page)).toBe(0)
  await expect(pin).toBeVisible()
})
test('table numeric sorting, search, filters and terrain round-trip', async ({ page }) => {
  await page.goto('/explore')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  // Every mountain starts equal: in order of name.
  await expect(page.getByRole('columnheader', { name: 'Mountain' })).toHaveAttribute('aria-sort', 'ascending')
  const names = await page.locator('tbody td:first-child').allInnerTexts()
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  await page.getByRole('button', { name: 'Vertical drop', exact: true }).click()
  const drops = (await page.locator('tbody td:nth-child(7)').allInnerTexts()).map((t) =>
    Number(t.replace(/\D/g, '')),
  )
  expect(drops).toHaveLength(live.length)
  expect(drops).toEqual([...drops].sort((a, b) => b - a))
  const search = searchOf(page)
  for (const [status, reports] of [['Map only', false], ['Live data', true]] as const) {
    await page.getByLabel('Filter by status').selectOption(status)
    await expect(page.locator('tbody tr')).toHaveCount(live.filter((m) => m.liveOps === reports).length)
  }
  await search.fill('killing')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByRole('row', { name: /^Killington/ }).click()
  await drawn(page, 'killington')
  await page.goBack()
  await expect(page).toHaveURL(/\/explore$/)
  await expect(search).toHaveValue('killing')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect.poll(() => contexts(page)).toBe(0)
})
test('table numeric columns show what is open today, and nothing is cut off', async ({ page }) => {
  const fetchedAt = new Date().toISOString(),
    validUntil = new Date(Date.now() + 3600000).toISOString()
  await page.route('**/api/ops/summary', (route) =>
    route.fulfill({
      json: {
        updatedAt: fetchedAt,
        resorts: {
          killington: { trailsOpen: 84, trailsTotal: 144, liftsOpen: 9, liftsTotal: 16, acresOpen: 530, acresTotal: 1000, acresEstimated: true, fetchedAt, validUntil },
          'whistler-blackcomb': { trailsOpen: 1218, trailsTotal: 1301, liftsOpen: 30, liftsTotal: 36, acresOpen: 7340, acresTotal: 8171, acresEstimated: false, fetchedAt, validUntil },
          stowe: { trailsOpen: 0, trailsTotal: 136, liftsOpen: 0, liftsTotal: 12, acresOpen: 0, acresTotal: 485, acresEstimated: false, overnight: true, fetchedAt, validUntil },
        },
      },
    }),
  )
  await page.goto('/explore')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('button', { name: 'Acres open', exact: true }).click()
  await expect(page.locator('tbody tr').nth(0)).toContainText(/^Whistler Blackcomb.*Live data.*1,218 \/ 1,301.*30 \/ 36.*7,340/)
  await expect(page.locator('tbody tr').nth(1)).toContainText(/^Killington.*Live data.*84 \/ 144.*9 \/ 16.*≈ 530/)
  await expect(page.locator('tbody tr').nth(2)).toContainText(/^Stowe.*Closed overnight.*0 \/ 12/)
  await expect(page.locator('tbody tr').nth(3).locator('td:nth-child(6)')).toHaveText('—')
  const cut = await page.locator('#directory').evaluate((box) => {
    const scroll = box.querySelector('.scroll')!
    scroll.scrollLeft = scroll.scrollWidth
    const edge = scroll.getBoundingClientRect(),
      last = box.querySelector('th:last-child')!.getBoundingClientRect()
    return {
      page: document.documentElement.scrollWidth - innerWidth,
      end: Math.round(last.right - edge.right),
      cells: [...box.querySelectorAll('th button, td, .status')].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent),
    }
  })
  expect(cut.page).toBeLessThanOrEqual(0)
  expect(cut.end).toBeLessThanOrEqual(0)
  expect(cut.cells).toEqual([])
})
test('direct links, older addresses and invalid paths recover', async ({ page }) => {
  await page.goto('/m/missing')
  await expect(page.getByText(/Mountain not found/)).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page).toHaveURL(/\/explore$/)
  await page.goto('/m/burke-mountain')
  await drawn(page, 'burke')
  await page.goto('/m/hunter')
  await drawn(page, 'hunter-mountain')
  // Search engines run the page, so its head follows the address.
  await expect(page).toHaveTitle('Hunter Mountain 3D Ski Map — Open Ski Maps')
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://openskimaps.com/m/hunter-mountain')
  const listed = (await page.getByLabel('Switch mountain').locator('option').allInnerTexts()).map((s) => s.replace(/ · \w+$/, ''))
  expect(listed).toHaveLength(live.length)
  expect(listed).toEqual([...listed].sort((a, b) => a.localeCompare(b)))
  await page.getByLabel('Switch mountain').selectOption('saskadena-six')
  await drawn(page, 'saskadena-six')
  await expect(page).toHaveTitle('Saskadena Six 3D Ski Map — Open Ski Maps')
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://openskimaps.com/m/saskadena-six')
  await page.getByRole('link', { name: /All Mountains/ }).click()
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://openskimaps.com/')
})
test('direct links show live weather from the service of each country', async ({ page, isMobile }) => {
  const report = page.locator('#conditions')
  for (const [slug, host, sky] of [
    ['burke', 'api.weather.gov', 'Overcast'],
    ['cape-smokey', 'api.weather.gc.ca', 'Snow'],
  ]) {
    await page.goto('/m/' + slug)
    await drawn(page, slug)
    await expect(report).toContainText(/Live ·/)
    await expect(report).toContainText(sky)
    // A phone says it in one line, with the time at the mountain.
    if (isMobile) await expect(page.locator('#fold')).toHaveText(new RegExp(`\\d:\\d\\d [AP]M · .*°F · ${sky}`))
    const calls = weatherCalls.get(page)!
    expect([...new Set(calls.map((url) => new URL(url).host))]).toEqual([host])
    calls.length = 0
  }
})
test('direct links keep the dated snapshot when the weather service is down', async ({ page }) => {
  await page.route(/^https:\/\/api\.weather\.gov\//, (route) =>
    route.fulfill({ status: 200, json: {}, headers: { 'access-control-allow-origin': '*' } }),
  )
  await page.goto('/m/burke')
  await drawn(page, 'burke')
  await expect(page.locator('#conditions')).toContainText(/Snapshot ·/)
})
test('direct links and the switcher open a mountain with the layers chosen on the last one', async ({ page, isMobile }) => {
  // It opens four maps, which takes a computer without a graphics card most of the usual time.
  test.slow()
  const layer = (name: string) => page.getByRole('switch', { name, exact: true })
  const layers = () => page.getByRole('button', { name: 'Layers', exact: true }).click()
  const chosen = async () => {
    await layers()
    await expect(layer('Contour lines')).not.toBeChecked()
    await expect(layer('Weather')).not.toBeChecked()
    await expect(layer('Steepness Warning')).toBeChecked()
    await expect(layer('Trails')).toBeChecked()
    await layers()
  }
  await page.goto('/m/burke')
  await drawn(page, 'burke')
  if (isMobile) await unfold(page)
  await page.getByRole('button', { name: 'Hide weather' }).filter({ visible: true }).click()
  await layers()
  await layer('Contour lines').click()
  await layer('Steepness Warning').click()
  await layers()
  await page.getByLabel('Switch mountain').selectOption('saskadena-six')
  await drawn(page, 'saskadena-six')
  await chosen()
  await page.getByRole('link', { name: /All Mountains/ }).click()
  await (await pinFor(page, 'Burke Mountain')).click()
  await drawn(page, 'burke')
  await chosen()
  await page.reload()
  await drawn(page, 'burke')
  await chosen()
})
test('direct links to a group ask for a name, and the group follows to another mountain', async ({ page, context }) => {
  const service = groupService()
  const site = distribution(service)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 44.6, longitude: -71.9 })
  await page.route('**/api/group/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    await route.fulfill(await site.answer({ method: request.method(), path: pathname, headers: request.headers(), body: request.postData() ?? undefined }))
  })
  const code: string = await service.invite('burke')
  const members = async () => (await service.call('GET', '/api/group/rooms/' + code)).json.members
  // An older address of the mountain keeps the invitation.
  await page.goto('/m/burke-mountain#group=' + code)
  await expect(page).toHaveURL('/m/burke#group=' + code)
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ada')
  expect(await members()).toEqual([])
  await page.getByRole('button', { name: 'Join the group' }).click()
  await expect.poll(async () => (await members()).map((m: { slug: string }) => m.slug)).toEqual(['burke'])
  await page.getByRole('button', { name: 'Share group' }).click()
  await page.getByLabel('Switch mountain').selectOption('saskadena-six')
  await expect(page).toHaveURL('/m/saskadena-six#group=' + code)
  await expect.poll(async () => (await members()).map((m: { slug: string }) => m.slug), { timeout: 60000 }).toEqual(['saskadena-six'])
  // The explorer has no group, so nothing is sent from there.
  await page.getByRole('link', { name: /All Mountains/ }).click()
  await expect(page).toHaveURL(/\/explore$/)
  site.requests.length = 0
  await page.waitForTimeout(16000)
  expect(site.requests).toEqual([])
})
test('direct links show the on-demand report, or else the published one, with its source', async ({ page }) => {
  const panel = page.locator('#conditions')
  const lifts: { features: { id: string }[] } = JSON.parse(readFileSync('mountains/saskadena-six/pack/lifts.json', 'utf8'))
  const report = (source: string) => ({
    fetchedAt: new Date().toISOString(),
    source,
    sourceUrl: 'https://www.saskadenasix.com/winter/conditions',
    today: { lifts: { [lifts.features[0].id]: { open: false } }, closedTrails: [], unreportedTrails: [] },
    snow: { baseDepth_cm: 46, snowfall24h_cm: null },
  })
  await page.route('**/live/ops/index.json', (r) => r.fulfill({ json: { mountains: { 'saskadena-six': '' } } }))
  await page.route('**/live/ops/saskadena-six.json', (r) => r.fulfill({ json: report('Published') }))
  await page.goto('/m/saskadena-six')
  await drawn(page, 'saskadena-six')
  await expect(page.getByRole('button', { name: /weather report/i })).toBeVisible()
  await unfold(page)
  await expect(panel.getByRole('link', { name: 'Published' })).toBeVisible()
  await page.route('**/api/ops/saskadena-six', (r) => r.fulfill({ json: report('On demand') }))
  await page.reload()
  await drawn(page, 'saskadena-six')
  await unfold(page)
  await expect(panel.getByRole('link', { name: 'On demand' })).toBeVisible()
  await expect(panel).toContainText(/checked/)
  await expect(panel).toContainText(/Snow base\s*18″/)
  await expect(page.getByRole('button', { name: /vote to prioritize/i })).toHaveCount(0)
})
test('direct links to a mountain without a report take a vote for one, once', async ({ page }) => {
  const events: string[] = []
  page.on('console', async (m) => {
    if (m.type() === 'info') events.push(JSON.stringify(await Promise.all(m.args().map((a) => a.jsonValue()))))
  })
  await page.addInitScript(() => localStorage.setItem('openskimaps.analytics.debug', 'true'))
  await page.route('**/api/ops/*', (r) => r.fulfill({ json: null }))
  // At night the panel says that the lifts are closed by typical hours.
  await winter(page)
  await page.goto('/m/killington')
  await drawn(page, 'killington')
  const panel = page.locator('#conditions'),
    ask = page.getByRole('button', { name: 'Live lift & trail status isn’t available here yet. Vote to prioritize it.' })
  await unfold(page)
  await expect(ask).toBeVisible()
  await expect(panel).not.toContainText(/sample|illustrative|open|closed/i)
  await ask.click()
  await expect(panel).toContainText('Vote recorded — we’ll use it to prioritize live status for Killington.')
  await expect(ask).toHaveCount(0)
  await expect
    .poll(() => events.filter((e) => e.includes('live_updates_requested')))
    .toEqual([JSON.stringify(['[analytics]', 'live_updates_requested', { mountain: 'killington' }])])
})
test('direct links look back through yesterday hour by hour', async ({ page }) => {
  await winter(page)
  await page.goto('/m/burke')
  await drawn(page, 'burke')
  const panel = page.locator('#conditions')
  await expect(panel).toContainText(/Live ·/)
  await expect(page.getByRole('slider')).toHaveCount(0)
  await page.getByRole('button', { name: 'Previous Day' }).click()
  const slider = page.getByRole('slider', { name: /previous day/i })
  await expect(slider).toHaveAttribute('aria-valuetext', /12:30 PM/)
  await page.getByRole('button', { name: /^Night/ }).click()
  await expect(slider).toHaveAttribute('aria-valuetext', /7:30 PM/)
  await expect(panel).toContainText(/7:30 PM/)
})
test('leaving while a mountain is still loading leaves nothing behind', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const asked = new Promise<void>((resolve) =>
    page.route(/dem\.bin/, async (route) => {
      resolve()
      await held
      await route.continue().catch(() => {})
    }),
  )
  await page.goto('/m/stowe')
  await asked
  await page.getByRole('button', { name: /All Mountains/ }).click()
  await expect(page).toHaveURL(/\/explore$/)
  release()
  await page.waitForTimeout(3000)
  await expect(terrain(page)).toHaveCount(0)
  expect(await contexts(page)).toBe(0)
})

test('explorer controls are large enough to tap on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch devices')
  // Press 21 pixels from the middle in each direction and see what answers.
  const small = (selector: string) =>
    page.locator(selector).evaluateAll((nodes) =>
      nodes
        .filter((node) => {
          const { left, top, width, height } = node.getBoundingClientRect()
          const [x, y] = [left + width / 2, top + height / 2]
          if (!width || x < 21 || x > innerWidth - 21) return false
          return [
            [-21, 0],
            [21, 0],
            [0, -21],
            [0, 21],
          ].some(([dx, dy]) => {
            const hit = document.elementFromPoint(x + dx, y + dy)
            return !hit || !(node.contains(hit) || hit.closest('label')?.contains(node))
          })
        })
        .map((node) => node.getAttribute('aria-label') || node.textContent!.trim() || node.id),
    )
  await page.goto('/')
  expect(await small('nav a, .actions a')).toEqual([])
  await page.goto('/explore')
  await settled(page)
  expect(await small('nav a, .tabs button, .search input, #regions button, .zoom button')).toEqual([])
  await page.getByRole('button', { name: 'Eastern Canada' }).click()
  expect(await small('#states button')).toEqual([])
  await searchOf(page).fill('mount')
  expect(await small('.search button, [role=option]')).toEqual([])
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  expect(await small('.filters select, .filters > label, th:nth-child(-n + 2) button')).toEqual([])
  // iOS zooms the page when a field with smaller text gets the focus.
  for (const field of await page.locator('.filters select, .search input').all())
    expect(await field.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16)
  // The page itself never scrolls sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
test('explorer regions never clip a name or scroll sideways, and stay in one row on a desktop', async ({ page, isMobile }) => {
  for (const width of isMobile ? [320, 360, 390, 430] : [768, 1024, 1160, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/explore')
    await settled(page)
    // The development server cannot save maps, so the button that takes up room on the site is shown here.
    await page.locator('#offline-maps').evaluate((button) => {
      button.hidden = false
      button.append('Offline maps 12')
    })
    expect((await page.locator('.search').boundingBox())!.width, `search at ${width}`).toBeGreaterThan(220)
    const rows = (id: string) =>
      page.locator(id).evaluate((box) => {
        const outer = box.getBoundingClientRect()
        const buttons = [...box.querySelectorAll('button')].map((node) => ({ node, at: node.getBoundingClientRect() }))
        return {
          count: buttons.length,
          rows: new Set(buttons.map(({ at }) => Math.round(at.top))).size,
          cut: buttons
            .filter(
              ({ node, at }) =>
                node.scrollWidth > node.clientWidth + 1 ||
                at.left < outer.left - 1 ||
                at.right > Math.min(outer.right, innerWidth) + 1 ||
                at.bottom > outer.bottom + 1,
            )
            .map(({ node }) => node.textContent),
        }
      })
    for (const broad of new Set(regions.map(([, , broad]) => broad))) {
      await page.getByRole('group', { name: 'Regions' }).getByRole('button', { name: broad, exact: true }).click()
      const [first, second] = [await rows('#regions'), await rows('#states')]
      expect([...first.cut, ...second.cut], `${broad} at ${width}`).toEqual([])
      expect(first.rows, `${broad} at ${width}`).toBe(width > 1130 ? 1 : Math.ceil(first.count / 4))
      if (width >= 1280) expect(second.rows, `${broad} at ${width}`).toBe(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
  }
})
test('explorer search narrows the map, lists results over it, and opens a mountain', async ({ page }) => {
  await page.goto('/explore')
  await settled(page)
  const search = searchOf(page),
    options = page.getByRole('option')
  await search.fill('Mt Baker')
  await expect(options).toHaveCount(1)
  await expect(options).toContainText(/Mt\. Baker\s*Washington/)
  await expect(page.locator('#pins button')).toHaveCount(1)
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(options).toHaveCount(0)
  await search.fill('Quebec')
  await expect(options).toHaveCount(8)
  // The list lies over the map, inside the page.
  const seen = await options.evaluateAll((nodes) =>
    nodes.filter((node) => {
      node.scrollIntoView({ block: 'nearest' })
      const { left, top, width, height } = node.getBoundingClientRect()
      return left >= 0 && left + width <= innerWidth && node.contains(document.elementFromPoint(left + width / 2, top + height / 2))
    }).length,
  )
  expect(seen).toBe(8)
  // The same search goes on in the table.
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(live.filter((m) => m.region === 'QC').length)
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await search.fill('Mont Sainte Anne')
  await search.press('Enter')
  await drawn(page, 'mont-sainte-anne')
  await page.goBack()
  await expect(search).toHaveValue('Mont Sainte Anne')
  await search.fill('saskadena')
  // A finger or a mouse, whichever the device has.
  if (test.info().project.name === 'mobile') await options.first().tap()
  else await options.first().click()
  await drawn(page, 'saskadena-six')
})
test('direct links that fail to load say so and leave a way to try again', async ({ page }) => {
  let fail = () => {}
  const failing = new Promise<void>((resolve) => (fail = resolve))
  await page.route(/dem\.bin/, async (route) => {
    await failing
    await route.abort()
  })
  await page.goto('/m/stowe')
  await expect(page.locator('.loading').getByRole('status')).toContainText('Stowe')
  fail()
  await expect(page.getByRole('alert')).toContainText(/could not load/i)
  await page.unroute(/dem\.bin/)
  await page.getByRole('button', { name: 'Try again' }).click()
  await drawn(page, 'stowe')
  // The browser reports the blocked request itself.
  errors.set(page, errors.get(page)!.filter((e) => !/Failed to load|Failed to fetch/.test(e)))
})

test('a region polygon changes the table scope and filters are reversible', async ({ page }) => {
  await page.goto('/explore')
  await expect(page.getByLabel('Map scale')).toHaveText(/mi$/)
  // On a phone the pins cover the small states until the map is closer.
  await chooseState(page, 'New Hampshire')
  await settled(page)
  const polygon = page.locator('path[data-region="ME"]')
  const hit = await polygon.evaluate((path) => {
    const box = path.getBoundingClientRect()
    for (let y = box.top; y < box.bottom; y += 4)
      for (let x = box.left; x < box.right; x += 4)
        if (document.elementFromPoint(x, y) === path) return { x, y }
  })
  expect(hit).toBeTruthy()
  await page.mouse.click(hit!.x, hit!.y)
  await expect(page.getByRole('button', { name: 'Maine', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('row', { name: /Sugarloaf/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /^Killington/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'All regions' }).click()
  await page.getByRole('checkbox', { name: 'Night skiing' }).check()
  await expect(page.getByRole('row', { name: /Bolton Valley/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /^Killington/ })).toHaveCount(0)
})

/** Zoom with the wheel over a place, as given by its outline, until the map goes no closer. */
async function diveInto(page: Page, code: string) {
  const map = page.getByRole('region', { name: 'Regional map' })
  const middle = () =>
    page.locator(`path[data-code="${code}"]`).evaluate((path) => {
      const { left, top, width, height } = path.getBoundingClientRect()
      return { x: left + width / 2, y: top + height / 2 }
    })
  const box = (await map.boundingBox())!
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
  // Drag the place to the middle of the map first.
  for (let i = 0; i < 25; i++) {
    const at = await middle()
    const [dx, dy] = [at.x - cx, at.y - cy].map((d) => Math.max(-150, Math.min(150, d)))
    if (Math.hypot(dx, dy) < 3) break
    await page.mouse.move(cx + dx / 2, cy + dy / 2)
    await page.mouse.down()
    await page.mouse.move(cx - dx / 2, cy - dy / 2, { steps: 4 })
    await page.mouse.up()
  }
  // The edge of the world can keep a western place out of the middle, so zoom in on the place itself.
  const at = await middle()
  await page.mouse.move(at.x, at.y)
  for (let i = 0; i < 40 && (await map.getByLabel('Zoom in').isEnabled()); i++) await page.mouse.wheel(0, -120)
  await expect(map.getByLabel('Zoom in')).toBeDisabled()
}
for (const [place, code, west, east] of [
  ['Vermont in the East', 'VT', -73.5, -71.4],
  ['Utah in the West', 'UT', -114.1, -109],
] as const)
  test(`explorer map stays sharp down to the closest zoom over ${place}`, async ({ page }) => {
    await page.goto('/explore')
    await settled(page)
    await diveInto(page, code)
    // At most one screen pixel for each sample of the terrain, with a little room for measuring.
    await expect(page.locator('#relief')).toHaveAttribute('data-loading', 'false')
    const stretched = await stretch(page)
    expect(stretched).toBeGreaterThan(0.4)
    expect(stretched).toBeLessThan(1.1)
    const calls = tileCalls.get(page)!,
      last = calls.at(-1)!
    expect(Math.max(...calls.map(({ z }) => z))).toBeLessThanOrEqual(12)
    const lon = (last.x / 2 ** last.z) * 360 - 180
    expect(lon).toBeGreaterThan(west - 1)
    expect(lon).toBeLessThan(east + 1)
    await page.getByLabel('Zoom out').click()
    await expect(page.getByLabel('Zoom in')).toBeEnabled()
    await page.getByLabel('Fit all mountains').click()
    await settled(page)
    await expect(page.locator('#pins button').first()).toBeVisible()
  })
test('explorer map stays usable when the terrain service is down, and does not hammer it', async ({ page }) => {
  const asked: string[] = []
  await page.route(TERRAIN, (route) => {
    asked.push(route.request().url())
    return route.abort()
  })
  await page.goto('/explore')
  await chooseState(page, 'Vermont')
  const pin = await pinFor(page, 'Killington')
  await expect.poll(() => asked.length).toBeGreaterThan(0)
  await page.waitForTimeout(2500)
  expect(asked).toEqual([...new Set(asked)])
  expect(asked.length).toBeLessThan(40)
  await expect(pin).toBeVisible()
  // The browser reports the blocked requests itself.
  errors.set(page, errors.get(page)!.filter((e) => !/Failed to load resource/.test(e)))
})
test('explorer map gets its detail back by itself after an outage', async ({ page }) => {
  await page.clock.install()
  let down = true,
    refused = 0
  await page.route(TERRAIN, (route) => {
    if (!down) return route.fallback()
    refused++
    return route.abort()
  })
  await page.goto('/explore')
  await chooseState(page, 'Vermont')
  await expect.poll(() => refused).toBeGreaterThan(0)
  await expect(page.locator('#relief')).toHaveAttribute('data-loading', 'false')
  expect(tileCalls.get(page)).toEqual([])
  down = false
  await page.clock.fastForward(31_000)
  await expect.poll(() => stretch(page)).toBeLessThan(1.1)
  errors.set(page, errors.get(page)!.filter((e) => !/Failed to load resource/.test(e)))
})
test('explorer map finishes tiles that it left behind and came back to', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(TERRAIN, async (route) => {
    await held
    await route.fallback().catch(() => {})
  })
  await page.goto('/explore')
  const show = async (region: string) => {
    await chooseState(page, region)
    await settled(page)
    await page.waitForTimeout(150)
  }
  for (const region of ['Vermont', 'Maine', 'Vermont', 'Maine', 'Vermont']) await show(region)
  await expect(page.locator('#relief')).toHaveAttribute('data-loading', 'true')
  release()
  await expect.poll(() => stretch(page)).toBeLessThan(1.1)
  await expect(page.locator('#relief')).toHaveAttribute('data-loading', 'false')
})
test('explorer map keeps its controls, without a key to statuses', async ({ page }) => {
  await page.goto('/explore')
  await settled(page)
  const map = page.getByRole('region', { name: 'Regional map' })
  await expect(map.locator('#pins button').first()).toBeVisible()
  await expect(map).not.toContainText(/3D Live|Queued|Planned/)
  for (const label of ['Zoom in', 'Zoom out', 'Fit all mountains', 'Map scale'])
    await expect(map.getByLabel(label)).toBeVisible()
})
test('explorer map fits, names and filters mountains from coast to coast', async ({ page }) => {
  test.skip(!!process.env.SITE_URL, 'Needs the development server, which serves the catalog as a module')
  const west = [
    ['Brian Head', 'UT', 'Utah', -112.843, 37.702],
    ['Purgatory', 'CO', 'Colorado', -107.814, 37.63],
  ] as const
  const real = [
    ['Stevens Pass', 'WA', 'Washington'],
    ['Alyeska', 'AK', 'Alaska'],
  ] as const
  const others = ['ID', 'MT', 'WY', 'NM', 'AZ', 'NV', 'CA', 'OR', 'MI', 'WI', 'MN', 'AB', 'BC'].map(
    (code, i) => ['Hill ' + code, code, '', -118 + i, 45] as const,
  )
  const more = [...west, ...others].map(([name, region, , lon, lat]) => ({
    ...catalog[0],
    slug: name.toLowerCase().replace(' ', '-'),
    name,
    region,
    state: region,
    center: [lon, lat],
  }))
  await page.route(/\/mountains\/index\.json/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'export default ' + JSON.stringify([...catalog, ...more]) }),
  )
  await page.goto('/explore')
  await settled(page)
  const map = page.getByRole('region', { name: 'Regional map' })
  for (const [name, code, state] of [...west, ...real]) {
    await chooseState(page, state)
    await settled(page)
    // A mountain close to others stands in their cluster, whose label names it.
    await expect(map.getByRole('button', { name: new RegExp('\\b' + name) })).toBeVisible()
    await expect(page.locator(`path[data-region="${code}"]`)).toHaveClass('selected')
  }
  await map.getByLabel('Fit all mountains').click()
  await settled(page)
  // Dozens of regions must not push the map off the screen.
  expect((await map.boundingBox())!.y).toBeLessThan(380)
  const labels = await map.locator('#pins button').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')).join())
  for (const name of ['Alyeska', 'Brian Head', 'Killington', 'Marble Mountain']) expect(labels).toContain(name)
})

test('touch pinch zooms in continuously without opening a resort', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch devices')
  await page.goto('/explore')
  const map = page.getByRole('region', { name: 'Regional map' })
  const scale = map.getByLabel('Map scale')
  await expect(scale).toHaveText(/mi$/)
  const start = parseFloat(await scale.innerText())
  const bounds = (await map.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const pinch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', spread: number) => {
    const touchPoints = spread
      ? [-1, 1].map((side, id) => ({
          id,
          x: bounds.x + bounds.width / 2 + side * spread,
          y: bounds.y + bounds.height / 2,
        }))
      : []
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
  await pinch('touchStart', 30)
  await pinch('touchMove', 60)
  await pinch('touchMove', 110)
  await pinch('touchEnd', 0)
  await expect.poll(async () => parseFloat(await scale.innerText())).toBeLessThan(start / 2)
  await expect(page).toHaveURL(/\/explore$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('every region zooms until each of its live pins stands alone, without fetching terrain', async ({
  page,
}) => {
  test.setTimeout(1800000)
  const packs = packRequests(page)
  await page.goto('/explore')
  const map = page.getByRole('region', { name: 'Regional map' })
  for (const [area, code] of regions) {
    await chooseState(page, area)
    const count = live.filter((m) => m.region === code).length
    await expect(page.locator('#live-count')).toHaveText(`${count} ${count === 1 ? 'mountain' : 'mountains'}`)
    for (const { name } of live.filter((m) => m.region === code)) {
      await chooseState(page, area)
      await pinFor(page, name)
      await map.getByLabel('Fit all mountains').click()
      await settled(page)
    }
  }
  expect(packs).toEqual([])
})

test('every live mountain has a pin on the map of all regions, and a row that search finds', async ({ page }) => {
  await page.goto('/explore')
  const map = page.getByRole('region', { name: 'Regional map' })
  await expect(map.getByLabel('Map scale')).toHaveText(/mi$/)
  await settled(page)
  const box = (await map.boundingBox())!
  const pins = await map.locator('#pins button').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      const [cx, cy] = [x + width / 2, y + height / 2]
      return { label: node.getAttribute('aria-label')!, cx, cy, hit: node.contains(document.elementFromPoint(cx, cy)) }
    }),
  )
  for (const { label, cx, cy, hit } of pins) {
    expect(hit, label).toBe(true)
    expect(cx > box.x && cx < box.x + box.width && cy > box.y && cy < box.y + box.height, label).toBe(true)
  }
  const names = pins.flatMap(({ label }) =>
    /^\d+ mountains · /.test(label) ? label.replace(/^\d+ mountains · /, '').split(', ') : [label.split(' · ')[0]],
  )
  for (const m of live) expect(names).toContain(m.name)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  for (const m of live) {
    await searchOf(page).fill(m.name)
    await expect(page.getByRole('row').filter({ has: page.getByRole('button', { name: m.name, exact: true }) })).toHaveCount(1)
    expect(await page.locator('tbody tr').count(), m.name).toBeLessThan(5)
  }
})
test('open every map from the live table and switcher', async ({ page }) => {
  test.setTimeout(3600000)
  await winter(page)
  await page.goto('/explore')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(live.length)
  const requested = packRequests(page)
  const [first, ...rest] = live
  await page.getByRole('row', { name: new RegExp('^' + first.name) }).click()
  for (const m of [first, ...rest]) {
    if (m !== first) await page.getByLabel('Switch mountain').selectOption(m.slug)
    await drawn(page, m.slug)
    expect([...new Set(requested.splice(0))]).toEqual([m.slug])
    await page.getByRole('button', { name: 'Previous Day' }).click()
    await page.getByRole('button', { name: /^Night/ }).click()
    await unfold(page)
    await expect(page.locator('#conditions .availability')).toBeVisible({ visible: m.night })
    if (process.env.PROOF)
      await page.screenshot({ path: `${process.env.PROOF}/${m.slug}-${test.info().project.name}.png` })
  }
  await page.getByRole('link', { name: /All Mountains/ }).click()
  await expect.poll(() => contexts(page)).toBe(0)
})

for (const [slug, search, text] of [
  ['mont-tremblant', 'Duncan Express', /chairlift/i],
  ['mont-sainte-anne', 'Étoile', /gondola/i],
  ['le-massif', 'Massif Express', /gondola/i],
  ['wachusett-mountain', 'Polar', /chairlift/i],
  ['sunday-river', 'Chondola', /Chondola · 6-person chairs/],
  ['jay-peak', 'Aerial Tram', /60-person aerial tram/],
  ['cannon', 'Aerial Tramway', /Retired/],
  ['ragged-mountain', 'The Abyss', /Glade area/i],
  ['gunstock', 'Gunstock Nordic', /Managed Nordic trail/],
  ['pats-peak', 'Gusty', /J-bar/],
  ['mountain-creek', 'Cabriolet', /open-air gondola/i],
  ['owls-head', 'Main Quad', /Sommet[\s\S]*chairlift/i],
  ['bromont', 'Express du Village', /Chondola · 6-person chairs/],
  ['camden-snow-bowl', 'Mizzensail Glade', /Glade area/i],
  ['sugar', 'Handle Tow', /Retired/],
  ['ober-mountain', 'Tramway', /120-person aerial tram/],
  ['osler-bluff-ski-club', 'Beehive', /J-bar/],
  ['cape-smokey', 'Atlantic Gondola', /gondola/i],
  ['marble-mountain', 'Ugly Stick', /Glade area/i],
  ['val-neigette', 'Télésiège', /Closed/],
] as const)
  test(`${slug} finds ${search}`, async ({ page }) => {
    await page.goto('/m/' + slug)
    await drawn(page, slug)
    await page.getByRole('button', { name: 'Find', exact: true }).click()
    await page.getByLabel('Search map').fill(search)
    await page.locator('#results button').first().click()
    await expect(page.locator('#feature')).toContainText(text)
  })
test('Québec maps credit Canadian sources', async ({ page }) => {
  await page.goto('/m/mont-tremblant')
  await drawn(page, 'mont-tremblant')
  await page.locator('#info').click()
  await expect(page.locator('#credits')).toContainText('Open Government Licence – Canada')
  await expect(page.locator('#credits')).not.toContainText(/USGS|NWS/)
})
