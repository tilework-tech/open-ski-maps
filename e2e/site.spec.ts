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
    if (req.url().includes('posthog')) issues.push(req.url())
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
