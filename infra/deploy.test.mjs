import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { parse } from 'yaml'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const { publish } = parse(read('../.github/workflows/deploy.yml')).jobs
const ACCOUNT = '123456789012'

/** Publishes an invented build, with an `aws` that only writes down what it was asked. `refusal` is its answer about the village function. */
function run(refusal) {
  const folder = mkdtempSync(join(tmpdir(), 'deploy-'))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  mkdirSync(join(folder, 'dist/live'), { recursive: true })
  for (const name of ['live-ops', 'group-share', 'village']) writeFileSync(join(folder, name + '.zip'), '')
  writeFileSync(join(folder, 'dist/live/village.json'), read('../web/public/live/village.json'))
  writeFileSync(join(folder, 'refusal'), refusal ?? '')
  writeFileSync(
    join(folder, 'aws'),
    `#!/bin/sh
printf '%s\\n' "$*" >> calls
case "$*" in
  *open-ski-maps-village*) if [ -s refusal ]; then cat refusal >&2; exit 254; fi ;;
  *"s3 sync dist s3:"*) cp dist/live/village.json published.json ;;
esac
`,
  )
  chmodSync(join(folder, 'aws'), 0o755)
  const signIn = publish.steps.findIndex((step) => step.uses?.startsWith('aws-actions/'))
  const script = publish.steps
    .slice(signIn + 1)
    .map((step) => step.run ?? '')
    .join('\n')
  const { status, stdout, stderr } = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], {
    cwd: folder,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, RUNNER_TEMP: folder, BUCKET: 'example-bucket', DISTRIBUTION_ID: 'EXAMPLE' },
  })
  const file = (name) => {
    try {
      return readFileSync(join(folder, name), 'utf8')
    } catch {
      return ''
    }
  }
  return { status, output: stdout + stderr, calls: file('calls').split('\n'), published: JSON.parse(file('published.json') || 'null') }
}

test('a deploy keeps what the functions store in the bucket', () => {
  const sync = run().calls.find((call) => call.includes('--delete'))
  for (const folder of ['ops-history', 'village-cache']) expect(sync).toContain(`--exclude ${folder}/*`)
})

test('a deploy tells the site that the village service is there once its function is', () => {
  const { status, published } = run()
  expect(status).toBe(0)
  expect(published).toEqual({ ready: true })
})

test('until the stack has the village function, a deploy publishes everything else and the site asks for no village', () => {
  const who = `User: arn:aws:sts::${ACCOUNT}:assumed-role/example/GitHubActions`
  for (const refusal of [
    `An error occurred (AccessDeniedException) when calling the UpdateFunctionCode operation: ${who} is not authorized`,
    'An error occurred (ResourceNotFoundException) when calling the UpdateFunctionCode operation: Function not found',
  ]) {
    const { status, published, calls, output } = run(refusal)
    expect(status).toBe(0)
    expect(published).toEqual({ ready: false })
    expect(calls.some((call) => call.includes('create-invalidation'))).toBe(true)
    expect(output).not.toContain(ACCOUNT)
  }
})

test('any other failure of the village function stops the deploy', () => {
  expect(run('An error occurred (InvalidParameterValueException) when calling the UpdateFunctionCode operation: Bad zip').status).not.toBe(0)
})
