import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { parse } from 'yaml'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const text = read('../.github/workflows/deploy-stack.yml')
const workflow = parse(text)
const jobs = Object.values(workflow.jobs)
const usesAws = (job) => job.steps.some((step) => step.uses?.startsWith('aws-actions/'))
const deploy = jobs.find(usesAws)

// The example account of the AWS documentation.
const ACCOUNT = '123456789012'

/** Runs the commands that follow the sign-in, with an `aws` that only writes down what it was asked. */
function run({ failOn = 'nothing' } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'stack-'))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  const log = join(folder, 'calls')
  writeFileSync(log, '')
  writeFileSync(
    join(folder, 'aws'),
    `#!/bin/sh
printf '%s\\n' "$*" >> "${log}"
case "$*" in
  *"${failOn}"*) exit 1 ;;
  *get-caller-identity*) echo ${ACCOUNT} ;;
esac
`,
  )
  chmodSync(join(folder, 'aws'), 0o755)
  const signIn = deploy.steps.findIndex((step) => step.uses?.startsWith('aws-actions/'))
  const script = deploy.steps
    .slice(signIn + 1)
    .map((step) => step.run ?? '')
    .join('\n')
  // GitHub runs each step with `bash -e`.
  const { status, stdout, stderr } = spawnSync('bash', ['-e', '-c', script], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, RUNNER_TEMP: folder, BUCKET: 'example-bucket', DISTRIBUTION_ID: 'EXAMPLE' },
  })
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean)
  return { status, output: stdout + stderr, calls, of: (command) => calls.find((call) => call.includes(command)) }
}
const option = (call, name) => call.match(new RegExp(`--${name} (\\S+)`))?.[1]

test('the stack changes only when a person asks for it, from main', () => {
  expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch'])
  for (const job of jobs.filter((job) => !job.needs)) expect(job.if).toBe("github.ref == 'refs/heads/main'")
})

test('a stack update and a site deploy wait for each other', () => {
  expect(workflow.concurrency).toEqual(parse(read('../.github/workflows/deploy.yml')).concurrency)
  expect(workflow.concurrency['cancel-in-progress']).toBe(false)
})

test('dependencies run without access to AWS', () => {
  expect(workflow.permissions).toEqual({ contents: 'read' })
  for (const job of jobs) {
    const installs = job.steps.some((step) => /\b(npm|npx|node)\b/.test(step.run ?? ''))
    expect(installs && job.permissions?.['id-token'] === 'write').toBe(false)
  }
  expect(deploy.permissions['id-token']).toBe('write')
})

test('all functions reach the job that packages them', () => {
  const build = jobs.find((job) => job !== deploy)
  const upload = build.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'))
  const folders = Object.values(parse(read('./site.cfn.yaml'), { logLevel: 'silent' }).Resources)
    .filter((resource) => resource.Type === 'AWS::Lambda::Function')
    .map((resource) => resource.Properties.Code.replace('../', ''))
  expect(upload.with.path.trim().split('\n').sort()).toEqual(folders.sort())
})

test('the template is packaged into the private bucket of the account, and the result is deployed', () => {
  const { status, of } = run()
  expect(status).toBe(0)
  const pack = of('cloudformation package')
  expect(option(pack, 'template-file')).toBe('infra/site.cfn.yaml')
  expect(option(pack, 's3-bucket')).toBe(`openskimaps-com-deploy-artifacts-${ACCOUNT}`)
  expect(option(pack, 's3-prefix')).toBe('open-ski-maps')
  const update = of('cloudformation deploy')
  expect(option(update, 'stack-name')).toBe('open-ski-maps-site')
  expect(option(update, 'template-file')).toBe(option(pack, 'output-template-file'))
  expect(update).toContain('--tags Project=open-ski-maps Repository=tilework-tech/open-ski-maps ManagedBy=Nori')
  for (const call of [pack, update]) expect(option(call, 'region')).toBe('us-east-1')
})

test('an update keeps the parameters of the stack, and succeeds when nothing changed', () => {
  const update = run().of('cloudformation deploy')
  expect(update).not.toContain('--parameter-overrides')
  expect(update).toContain('--no-fail-on-empty-changeset')
})

test('nothing is deployed when the account is unknown or the upload fails', () => {
  for (const failOn of ['get-caller-identity', 'cloudformation package']) {
    const { status, of } = run({ failOn })
    expect(status).not.toBe(0)
    expect(of('cloudformation deploy')).toBeUndefined()
  }
})

test('the workflow does not contain the account ID, and its commands do not print it', () => {
  expect(text).not.toMatch(/\b\d{12}\b/)
  expect(run().output).not.toContain(ACCOUNT)
})

test('after an update, and only then, the site learns that the village service is there', () => {
  const announces = ({ calls }) => calls.findIndex((call) => call.includes('s3://example-bucket/live/village.json'))
  const done = run()
  expect(announces(done)).toBeGreaterThan(done.calls.findIndex((call) => call.includes('cloudformation deploy')))
  expect(announces(run({ failOn: 'cloudformation deploy' }))).toBe(-1)
})
