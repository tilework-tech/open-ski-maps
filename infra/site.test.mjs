import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { expect, test } from 'vitest'
import { parse } from 'yaml'

// Runs the viewer-request function exactly as it is written in the template.
const template = parse(readFileSync(new URL('./site.cfn.yaml', import.meta.url), 'utf8'), { logLevel: 'silent' })
const code = template.Resources.ViewerRequestFunction.Properties.FunctionCode

function request(host, uri, querystring = {}) {
  const event = { request: { method: 'GET', uri, querystring, headers: { host: { value: host } } } }
  return vm.runInNewContext(`${code}\nhandler(event)`, { event })
}

test('www redirects to the apex domain and keeps the path and query', () => {
  const response = request('www.openskimaps.com', '/killington', {
    layer: { value: 'glades' },
    tag: { value: 'a', multiValue: [{ value: 'a' }, { value: 'b' }] },
    q: { value: 'a%26b' },
  })
  expect(response.statusCode).toBe(301)
  expect(response.headers.location.value).toBe('https://openskimaps.com/killington?layer=glades&tag=a&tag=b&q=a%26b')
})

test('a www path cannot send the visitor to another site', () => {
  const { headers } = request('www.openskimaps.com', '//evil.example/x')
  expect(new URL(headers.location.value).hostname).toBe('openskimaps.com')
})

test('the apex domain is served without a redirect', () => {
  const querystring = { layer: { value: 'glades' } }
  const result = request('openskimaps.com', '/killington', querystring)
  expect(result.uri).toBe('/killington')
  expect(result.querystring).toEqual(querystring)
  expect(result.statusCode).toBeUndefined()
})

test('the app owns region and mountain deep links, but not missing assets', () => {
  for (const path of ['/explore','/explore/', '/m/mad-river-glen','/m/killington/']) {
    expect(request('openskimaps.com',path).uri).toBe('/index.html')
  }
  expect(request('openskimaps.com','/m/not-a-file.js').uri).toBe('/m/not-a-file.js')
})

test('all live deep links get the app shell and mountain asset requests retain their path', () => {
  const catalog = JSON.parse(readFileSync(new URL('../mountains/index.json', import.meta.url)))
  for (const {slug} of catalog.filter(m => m.status === 'live')) {
    expect(request('openskimaps.com','/m/' + slug).uri).toBe('/index.html')
    const chunk = '/mountains/' + slug + '/field-hash.js'
    expect(request('openskimaps.com',chunk).uri).toBe(chunk)
  }
})
