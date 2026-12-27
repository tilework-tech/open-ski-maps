import { expect, test, type Page } from '@playwright/test'

const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const issues: string[] = []
  errors.set(page, issues)
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('request', (req) => {
    if (/posthog|open-meteo|api.weather.gov/.test(req.url())) issues.push(req.url())
  })
})
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([])
})
async function checkViewer(page: Page) {
  await expect(page).toHaveURL(/\/m\/killington$/)
  await expect(page.getByRole('button', { name: 'Killington Peak', exact: true }).first()).toBeVisible({
    timeout: 45000,
  })
  await expect(page.getByText('Snowdon Peak', { exact: true }).first()).toBeAttached({ timeout: 45000 })
  await expect(page.getByText(/Drawing Killington/)).toHaveCount(0, { timeout: 45000 })
  const scene = page.getByRole('img', { name: /Killington terrain/ })
  await expect(scene).toBeVisible()
  expect(await scene.evaluate((c) => !!(c as HTMLCanvasElement).getContext('webgl2'))).toBe(true)
  const layer = page.getByRole('button', { name: 'Backcountry', exact: true })
  await layer.click()
  await expect(layer).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Switch mountain')).toHaveValue('killington')
  await page.getByText('All Mountains', { exact: false }).first().click()
  await expect(page).toHaveURL(/\/explore$/)
  await expect(scene).toHaveCount(0)
}
test('homepage, animated region and cluster zoom, then pin to terrain and back', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Open Ski Maps' })).toBeVisible()
  await page.getByText('Explore the Ice Coast', { exact: true }).first().click()
  await expect(page).toHaveURL(/\/explore$/)
  const map = page.getByRole('region', { name: 'Regional map' })
  const scale = map.getByLabel('Map scale')
  const original = await scale.innerText()
  await page.getByRole('button', { name: 'Vermont', exact: true }).click()
  await expect(scale).not.toHaveText(original)
  const mid = await scale.innerText()
  await expect(scale).not.toHaveText(mid)
  const group = map.getByRole('button', { name: /mountains.*Killington/i }).first()
  await expect(map).toHaveAttribute('aria-busy', 'false')
  await expect(group).toBeVisible()
  for (let i = 0; i < 6; i++) {
    await expect(map).toHaveAttribute('aria-busy', 'false')
    if (!(await group.count())) break
    const size = parseInt(await group.innerText())
    await group.click()
    await expect(map).toHaveAttribute('aria-busy', 'false')
    if (await group.count()) expect(parseInt(await group.innerText())).toBeLessThanOrEqual(size)
  }
  const pin = map.getByRole('button', { name: /^Killington.*3D/ })
  await expect(pin).toBeVisible()
  await pin.hover()
  await expect(map.getByRole('tooltip')).toContainText(/trails/i)
  await pin.click()
  await checkViewer(page)
  await expect(pin).toBeVisible()
})
test('table numeric sorting, search, filters, contribution and terrain round-trip', async ({ page }) => {
  await page.goto('/explore')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('button', { name: 'Vertical drop', exact: true }).click()
  const drops = (await page.locator('tbody td:nth-child(4)').allInnerTexts()).map((t) =>
    Number(t.replace(/\D/g, '')),
  )
  expect(drops.length).toBeGreaterThan(20)
  expect(drops).toEqual([...drops].sort((a, b) => b - a))
  const search = page.getByRole('searchbox', { name: 'Search mountains' })
  const planned = page.getByRole('row', { name: /Planned/ }).first()
  const name = await planned.getByRole('button').innerText()
  await search.fill(name)
  await planned.click()
  await expect(page.getByRole('dialog').getByText('Contribute on GitHub')).toBeVisible()
  await page.keyboard.press('Escape')
  await search.clear()
  await page.getByLabel('Filter by status').selectOption('live')
  await expect(page.locator('tbody tr')).toHaveCount(20)
  await expect(planned).toHaveCount(0)
  await expect(page.getByRole('row', { name: /^Killington/ })).toBeVisible()
  await search.fill('kill')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByRole('row', { name: /^Killington/ }).click()
  await checkViewer(page)
  await expect(search).toHaveValue('kill')
  await expect(page.locator('tbody tr')).toHaveCount(1)
})
test('direct links and invalid paths recover', async ({ page }) => {
  await page.goto('/m/missing')
  await expect(page.getByText(/Mountain not found/)).toBeVisible()
  await page.goto('/m/killington')
  await checkViewer(page)
})

test('a region polygon changes the table scope and filters are reversible', async ({ page }) => {
  await page.goto('/explore')
  await expect(page.getByLabel('Map scale')).toHaveText(/mi$/)
  const polygon = page.locator('path[data-region="ME"]')
  const hit = await polygon.evaluate((path) => {
    const box = path.getBoundingClientRect()
    for (let y = box.top; y < box.bottom; y += 4)
      for (let x = box.left; x < box.right; x += 4)
        if (document.elementFromPoint(x, y) === path) return { x, y }
  })
  expect(hit).toBeTruthy()
  await page.mouse.click(hit!.x, hit!.y)
  await expect(page.getByRole('button', { name: 'Maine' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('row', { name: /Sugarloaf/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /^Killington/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'All regions' }).click()
  await page.getByRole('checkbox', { name: 'Night skiing' }).check()
  await expect(page.getByRole('row', { name: /Bolton Valley/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /^Killington/ })).toHaveCount(0)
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

test('the switcher remounts real terrain and routes without leaking controls', async ({ page }) => {
  await page.goto('/m/killington')
  for (const [slug, terrain, feature] of [
    ['sugarbush', 'Sugarbush', 'Slide Brook Express Quad'],
    ['mad-river-glen', 'Mad River Glen', 'Single Chair'],
    ['killington', 'Killington', 'K-1 Express Gondola'],
  ]) {
    const select = page.getByLabel('Switch mountain')
    await expect(select.locator('option[value="' + slug + '"]')).toHaveCount(1)
    await select.selectOption(slug)
    await expect(page).toHaveURL(new RegExp('/m/' + slug + '$'))
    const canvas = page.getByRole('img', { name: new RegExp(terrain + ' terrain') })
    await expect(canvas).toBeVisible()
    await expect(page.getByText(/Drawing .*…/)).toHaveCount(0, { timeout: 30000 })
    await page.getByRole('button', { name: 'Find', exact: true }).click()
    await page.getByLabel('Search map').fill(feature)
    await expect(page.locator('#results button').first()).toContainText(feature)
    await expect(page.locator('#map')).toHaveCount(1)
    await expect(page.getByLabel('Switch mountain')).toHaveValue(slug)
    await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: '← All Mountains' }).click()
  await expect(page).toHaveURL(/\/explore$/)
})

test('all four regional cameras resolve live pins without fetching terrain', async ({ page }) => {
  const packs: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('/mountains/')) packs.push(req.url())
  })
  await page.goto('/explore')
  const map = page.getByRole('region', { name: 'Regional map' })
  for (const [area, name] of [
    ['Vermont', 'Pico'],
    ['New Hampshire', 'Cannon'],
    ['Maine', 'Sugarloaf'],
    ['New York', 'Whiteface'],
  ]) {
    await page.getByRole('button', { name: area, exact: true }).click()
    const group = map.getByRole('button', { name: new RegExp('mountains.*' + name) })
    for (let i = 0; i < 8; i++) {
      await expect(map).toHaveAttribute('aria-busy', 'false')
      if (!(await group.count())) break
      await group.first().click()
    }
    const pin = map.getByRole('button', { name: new RegExp('^' + name + '.*3D Live') })
    await expect(pin).toBeVisible()
  }
  expect(packs).toEqual([])
})

test('open every map from the live table and switcher', async ({ page }) => {
  test.setTimeout(600000)
  await page.goto('/explore')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByLabel('Filter by status').selectOption('live')
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(20)
  const requested: string[] = []
  page.on('request', (req) => {
    const pack = new URL(req.url()).pathname.match(/\/mountains\/([a-z0-9-]+)\//)
    if (pack) requested.push(pack[1])
  })
  const names = await rows.getByRole('button').allInnerTexts()
  await rows.first().click()
  const menu = page.getByLabel('Switch mountain')
  for (const [i, name] of names.entries()) {
    if (i)
      await menu.selectOption(
        (await menu
          .locator('option')
          .filter({ hasText: name.trim() + ' ·' })
          .first()
          .getAttribute('value')) as string,
      )
    const terrain = page.getByRole('img', { name: new RegExp('^' + name.trim() + ' terrain') })
    await expect(terrain).toBeVisible({ timeout: 45000 })
    await expect(page.locator('#load')).toHaveCount(0, { timeout: 45000 })
    expect(
      await terrain.evaluate((c) => (c as HTMLCanvasElement).getContext('webgl2')?.isContextLost()),
    ).toBe(false)
    const slug = await menu.inputValue()
    await expect(page).toHaveURL(new RegExp('/m/' + slug + '$'))
    expect([...new Set(requested.splice(0))]).toEqual([slug])
    if (name === 'Bolton Valley') {
      await page.getByRole('button', { name: 'Night', exact: true }).click()
      await expect(page.locator('#nightBadge')).toContainText('5 mapped segments')
    }
    if (name === 'Jay Peak') {
      await page.getByRole('button', { name: 'Find', exact: true }).click()
      await page.getByLabel('Search map').fill('Tram')
      await expect(page.locator('#results button').first()).toContainText(/Tram/i)
      await page.keyboard.press('Escape')
    }
  }
})
test('Northern Vermont switches among real packs and limits the night badge to mapped lights', async ({
  page,
}) => {
  test.setTimeout(180000)
  await page.goto('/m/bolton-valley')
  for (const [slug, lodge] of [
    ['bolton-valley', 'Bolton Valley Base Lodge'],
    ['stowe', 'Cliff House'],
    ['smugglers-notch', 'The Village Lodge'],
  ]) {
    const menu = page.getByLabel('Switch mountain')
    if (slug !== 'bolton-valley') await menu.selectOption(slug)
    await expect(menu).toHaveValue(slug)
    await expect(page.locator('#load')).toHaveCount(0, { timeout: 45000 })
    await page.getByRole('button', { name: 'Night', exact: true }).click()
    await expect(page.locator('#nightBadge')).toHaveCount(slug === 'bolton-valley' ? 1 : 0)
    await page.getByRole('button', { name: 'Find', exact: true }).click()
    await page.getByLabel('Search map').fill(lodge)
    await page.locator('#results button').first().click()
    await expect(page.locator('#lodge h2')).toHaveText(lodge)
    await page.locator('#lodge .dismiss').click()
  }
})
test('Wave 7 switches among real packs and limits the night badge to mapped lights', async ({ page }) => {
  test.setTimeout(180000)
  await page.goto('/m/waterville-valley')
  for (const [slug, lodge] of [
    ['waterville-valley', 'Base Lodge'],
    ['bretton-woods', 'Rosebrook Lodge'],
    ['sunday-river', 'South Ridge Base Lodge'],
  ]) {
    const menu = page.getByLabel('Switch mountain')
    if (slug !== 'waterville-valley') await menu.selectOption(slug)
    await expect(menu).toHaveValue(slug)
    await expect(page.locator('#load')).toHaveCount(0, { timeout: 45000 })
    await page.getByRole('button', { name: 'Night', exact: true }).click()
    await expect(page.locator('#nightBadge')).toHaveCount(slug === 'waterville-valley' ? 0 : 1)
    await page.getByRole('button', { name: 'Find', exact: true }).click()
    await page.getByLabel('Search map').fill(lodge)
    await page.locator('#results button').first().click()
    await expect(page.locator('#lodge h2')).toHaveText(lodge)
    await page.locator('#lodge .dismiss').click()
  }
})
