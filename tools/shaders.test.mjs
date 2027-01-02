import { expect, test } from 'vitest'
import { build } from 'vite'
import { shaders } from './shaders.mjs'

test('leave shader explanations in source and keep directives on their own lines', async () => {
  const id = '/engine/fixture.js'
  const [{ output }] = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [{
      name: 'ground', enforce:'pre',
      resolveId: (file) => file === id ? id : null,
      load: (file) => file === id ? 'export const src = `uniform float high;\n  // full line\n#if PASS\nfloat h = high;\n#endif`' : null,
    }, shaders()],
    build: { write: false, minify: false, lib: { entry: id, formats: ['es'], fileName: 'terrain' } },
  })
  expect(output[0].code).not.toContain('full line')
  expect(output[0].code).toContain('#if PASS')
  expect(output[0].code).toContain('float h = high;')
})
