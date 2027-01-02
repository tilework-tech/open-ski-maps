import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { parse } from 'yaml'

// The Actions logs of a public repository are public. GitHub hides secrets in them, but not variables.
const names = ['deploy.yml', 'deploy-stack.yml']
const read = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8')
const steps = (name) => Object.values(parse(read(name)).jobs).flatMap((job) => job.steps)

test.each(names)('%s signs in to AWS without showing the role or the account ID in its log', (name) => {
  const signIns = steps(name).filter((step) => step.uses?.startsWith('aws-actions/configure-aws-credentials@'))
  expect(signIns).toHaveLength(1)
  expect(signIns[0].with['role-to-assume']).toBe('${{ secrets.AWS_DEPLOY_ROLE_ARN }}')
  expect(signIns[0].with['mask-aws-account-id']).toBe(true)
})

test.each(names)('%s gets the role only from the secret', (name) => {
  expect(read(name)).not.toContain('vars.AWS_DEPLOY_ROLE_ARN')
})

test('a deploy stops when a setting is missing, and names it without printing the others', () => {
  const check = steps('deploy.yml').find((step) => step.name === 'Check settings')
  const settings = { BUCKET: 'example-bucket', DISTRIBUTION_ID: 'EXAMPLE', ROLE: 'arn:aws:iam::123456789012:role/example' }
  const run = (env) => spawnSync('bash', ['-e', '-c', check.run], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } })
  expect(run(settings).status).toBe(0)
  for (const missing of Object.keys(settings)) {
    const { status, stdout, stderr } = run({ ...settings, [missing]: '' })
    expect(status).toBe(1)
    expect(stdout).toContain(missing)
    for (const value of Object.values(settings)) expect(stdout + stderr).not.toContain(value)
  }
})
