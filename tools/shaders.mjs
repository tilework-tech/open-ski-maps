/**
 * JS minification leaves the comments inside GLSL intact. Remove whole lines
 * only, preserving newlines for preprocessor directives and compiler diagnostics.
 * @returns {import('vite').Plugin}
 */
export function shaders() {
  return {
    name: 'compact-map-shaders',
    apply: 'build',
    transform(code, id) {
      if (!id.includes('/engine/') || !id.endsWith('.js') || !code.includes('//')) return
      const edits = []
      function visit(node) {
        if (!node || typeof node !== 'object') return
        if (node.type === 'TemplateElement') {
          const text = code.slice(node.start, node.end)
          if (/\b(vec[234]|uniform|float|gl_Position)\b/.test(text)) {
            const compact = text.replace(/^[ \t]*\/\/[^\r\n]*/gm, '')
            if (text !== compact) edits.push({ start: node.start, end: node.end, compact })
          }
        } else for (const child of Object.values(node)) visit(child)
      }
      visit(this.parse(code))
      if (!edits.length) return
      for (const { start, end, compact } of edits.sort((a, b) => b.start - a.start))
        code = code.slice(0, start) + compact + code.slice(end)
      return { code, map: null }
    },
  }
}
