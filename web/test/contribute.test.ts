// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.doUnmock('virtual:packs')
  vi.unstubAllGlobals()
  vi.resetModules()
})
test('a mountain without a map asks for help instead of opening', async () => {
  vi.doMock('virtual:packs', () => ({ default: { killington: () => '/killington/' } }))
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  // happy-dom has no Option constructor.
  vi.stubGlobal('Option', function (text: string, value: string) {
    return Object.assign(document.createElement('option'), { text, value })
  })
  const page = readFileSync('web/index.html', 'utf8')
  document.head.innerHTML = page.match(/<link rel="canonical"[^>]*>/)![0]
  document.body.innerHTML = page.match(/<body>([\s\S]*)<\/body>/)![1]
  await import('../src/main')

  document.querySelector<HTMLElement>('#show-table')!.click()
  const row = [...document.querySelectorAll<HTMLElement>('tbody tr')].find((r) => r.textContent!.startsWith('Stowe'))!
  expect(row.textContent).toContain('Planned')
  row.click()

  const dialog = document.querySelector('dialog')!
  expect(dialog.open).toBe(true)
  expect(dialog.querySelector('h2')!.textContent).toMatch(/^Stowe/)
  expect(dialog.querySelector('a.primary')!.textContent).toContain('Contribute on GitHub')
})
