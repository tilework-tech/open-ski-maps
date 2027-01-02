import { expect, test } from '@playwright/test'

test('drop in, carve, switch views and return to the mountain', async ({ page, isMobile }) => {
  // Software WebGL draws a new frame for every input, including both entries.
  test.setTimeout(360000)
  if (!isMobile) await page.setViewportSize({ width: 1024, height: 640 })
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('request', (r) => {
    if (r.url().includes('/minigame/')) requests.push(r.url())
  })
  await page.route(/^https:\/\/api\./, (route) =>
    route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }),
  )
  // Observe the camera submitted to WebGL, including any off-centre projection.
  await page.addInitScript(() => {
    const hooks = new EventTarget()
    Object.assign(window, { __THREE_DEVTOOLS__: hooks })
    hooks.addEventListener('observe', (event) => {
      const renderer = (event as CustomEvent).detail
      if (!renderer.isWebGLRenderer) return
      const render = renderer.render
      renderer.render = function (scene, camera) {
        if (camera.isPerspectiveCamera)
          Object.assign(window, { pose: [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements] })
        return render.call(this, scene, camera)
      }
    })
  })
  const camera = () => page.evaluate(() => (window as unknown as { pose: number[] }).pose)
  await page.goto('/m/killington')
  const canvas = page.locator('#map')
  await expect(canvas).toBeVisible({ timeout: 60000 })
  await expect(page.locator('#load')).toHaveCount(0, { timeout: 60000 })
  await canvas.focus()
  const initial = await camera()
  expect(initial).toBeDefined()
  expect(requests).toHaveLength(0)
  await page.keyboard.press('Shift+s')
  const hud = page.locator('#ride')
  await expect(hud).toBeVisible()
  expect((await hud.boundingBox())?.width).toBe((await canvas.boundingBox())?.width)
  await expect(page.locator('#labels .label:visible')).toHaveCount(0)
  await expect(hud.locator('[data-mode] span')).toBeVisible()
  if (!process.env.SITE_URL) expect(requests.length).toBeGreaterThan(0)
  await expect
    .poll(async () => Number(await hud.locator('[data-speed]').innerText()), { timeout: 30000 })
    .toBeGreaterThan(4)
  const before = await camera()
  expect(before).not.toEqual(initial)
  const heading = await hud.locator('[data-heading]').innerText()
  const touch = isMobile ? await page.context().newCDPSession(page) : null
  if (touch) {
    const box = (await hud.getByRole('button', { name: 'Carve right' }).boundingBox())!
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    })
  } else await page.keyboard.down('d')
  await expect
    .poll(async () => {
      const next = Number(await hud.locator('[data-heading]').innerText())
      return ((next - Number(heading) + 540) % 360) - 180
    })
    .toBeGreaterThan(3)
  if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.keyboard.up('d')
  await expect
    .poll(async () => Number(await hud.locator('[data-drop]').innerText()), { timeout: 30000 })
    .toBeGreaterThan(3)
  expect(await camera()).not.toEqual(before)
  await page.keyboard.press('v')
  await expect(hud).toContainText('First person')
  await page.keyboard.press('Tab')
  await expect(hud).toContainText('Snowboard')
  await page.keyboard.press('r')
  await expect(hud.locator('[data-drop]')).toHaveText('0')
  await page.keyboard.press('Escape')
  await expect(hud).toHaveCount(0)
  await expect.poll(camera).toEqual(initial)
  await canvas.click()
  await page.getByRole('button', { name: 'Drop in here' }).click()
  await expect(hud).toBeVisible()
  await hud.getByRole('button', { name: /Exit/ }).click()
  await expect(hud).toHaveCount(0)
  await expect(canvas).toBeVisible()
  expect(errors).toEqual([])
})
