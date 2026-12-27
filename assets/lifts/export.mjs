// Rewrites k1/, snowdon/ and skye/ GLBs from the generators in src/models.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { model } from './src/models/index.js'
import { triangles } from './src/models/parts.js'

// GLTFExporter needs this browser API to assemble a binary file.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}

for (const [index, folder] of ['k1', 'snowdon', 'skye'].entries()) {
  for (const part of ['carrier', 'tower', 'terminal']) {
    const mesh = model(index, part)
    const data = await new GLTFExporter().parseAsync(mesh, { binary: true, trs: true })
    const reloaded = await new GLTFLoader().parseAsync(data, '')
    assert.equal(triangles(reloaded.scene), triangles(mesh))
    await writeFile(new URL(`./${folder}/${part}.glb`, import.meta.url), new Uint8Array(data))
    console.log(`${folder}/${part}.glb`, triangles(mesh), 'triangles')
  }
}
