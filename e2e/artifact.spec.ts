import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'

const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
let site: string
test.beforeAll(() => {
  test.setTimeout(300000)
  site = mkdtempSync(join(tmpdir(), 'artifact-'))
  execFileSync('npx', ['vite', 'build', '--mode', 'artifact', '--outDir', join(site, 'dist'), '--logLevel', 'error'], {
    env: { ...process.env, TERRAIN_STORE: join(site, 'store'), ONLY: 'saskadena-six' },
  })
})
test.afterAll(() => rmSync(site, { recursive: true, force: true }))

test('explorer map in the sandboxed preview makes no request outside its own files', async ({ page }) => {
  const outside: string[] = [],
    problems: string[] = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  await page.route('**', (route) => {
    const { origin, pathname } = new URL(route.request().url())
    const file = join(site, 'dist', pathname === '/' ? 'index.html' : pathname)
    if (origin === 'https://sandbox.test' && existsSync(file))
      return route.fulfill({ body: readFileSync(file), contentType: types[extname(file)] ?? 'application/octet-stream' })
    outside.push(route.request().url())
    return route.abort()
  })
  await page.goto('https://sandbox.test/')
  const map = page.getByRole('region', { name: 'Regional map' })
  await page.getByRole('button', { name: 'New England', exact: true }).click()
  await page.getByRole('button', { name: 'Vermont', exact: true }).click()
  await expect(map).toHaveAttribute('aria-busy', 'false')
  const reds = () =>
    page.locator('#relief').evaluate((node) => {
      const canvas = node as HTMLCanvasElement
      const { data } = canvas.getContext('2d')!.getImageData(0, canvas.height >> 1, canvas.width, 1)
      return Array.from({ length: canvas.width }, (_, x) => data[4 * x])
    })
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values)
  await page.getByRole('button', { name: 'All regions' }).click()
  await expect(map).toHaveAttribute('aria-busy', 'false')
  // From afar the relief comes with the build.
  await expect.poll(async () => spread(await reds())).toBeGreaterThan(30)
  await page.getByRole('button', { name: 'New England', exact: true }).click()
  await page.getByRole('button', { name: 'Vermont', exact: true }).click()
  await expect(map).toHaveAttribute('aria-busy', 'false')
  const plus = map.getByLabel('Zoom in')
  for (let i = 0; i < 20 && (await plus.isEnabled()); i++) {
    await plus.click()
    await expect(map).toHaveAttribute('aria-busy', 'false')
  }
  await expect(plus).toBeDisabled()
  // The land is plain here instead of stretched: neighboring pixels in the middle of Vermont match.
  await expect(page.locator('#relief')).toHaveAttribute('data-loading', 'false')
  const plain = await reds()
  expect(spread(plain)).toBeLessThan(6)
  // Land, which is lighter than the sea.
  expect(Math.min(...plain)).toBeGreaterThan(45)
  await page.waitForTimeout(1000)
  expect(outside).toEqual([])
  expect(problems).toEqual([])
})
