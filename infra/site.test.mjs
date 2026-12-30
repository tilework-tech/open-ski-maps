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

test('the explorer gets the app shell, and a mountain gets its own page', () => {
  for (const path of ['/explore', '/explore/']) expect(request('openskimaps.com', path).uri).toBe('/index.html')
  const catalog = JSON.parse(readFileSync(new URL('../mountains/index.json', import.meta.url)))
  for (const { slug, aliases = [] } of catalog)
    for (const name of [slug, ...aliases])
      for (const path of ['/m/' + name, `/m/${name}/`])
        expect(request('openskimaps.com', path).uri).toBe(`/m/${name}/index.html`)
  for (const path of ['/m/not-a-file.js', '/m/killington/index.html', '/sitemap.xml', '/robots.txt'])
    expect(request('openskimaps.com', path).uri).toBe(path)
})

test('mountain asset requests retain their path', () => {
  const chunk = '/mountains/killington/field-hash.js'
  expect(request('openskimaps.com', chunk).uri).toBe(chunk)
})

// Live status

const { Resources } = template
const distribution = Resources.SiteDistribution.Properties.DistributionConfig
const behavior = distribution.CacheBehaviors?.find((b) => b.PathPattern === '/api/ops/*')

test('live status requests keep their path and never become the app shell', () => {
  for (const path of ['/api/ops/killington', '/api/ops/explore', '/api/ops/m/x', '/api/anything']) {
    expect(request('openskimaps.com', path).uri).toBe(path)
  }
  expect(request('www.openskimaps.com', '/api/ops/killington').headers.location.value).toBe('https://openskimaps.com/api/ops/killington')
})

test('live status goes to the function, read-only and cached without queries, so nobody can make it read a resort at will', () => {
  const origin = distribution.Origins.find((o) => o.Id === behavior.TargetOriginId)
  expect(origin.CustomOriginConfig.OriginProtocolPolicy).toBe('https-only')
  expect(origin.OriginAccessControlId).toBeDefined()
  // One shield asks for everyone, so that many places at once do not each read the resort.
  expect(origin.OriginShield).toEqual({ Enabled: true, OriginShieldRegion: 'us-east-1' })
  expect(behavior.AllowedMethods).toEqual(['GET', 'HEAD'])
  // Managed-CachingOptimized keeps queries, cookies and headers out of the cache key.
  expect(behavior.CachePolicyId).toBe('658327ea-f89d-4fab-a63d-7e88639e58f6')
  expect(behavior.OriginRequestPolicyId).toBeUndefined()
})

test('only this distribution can call the functions', () => {
  const urls = Object.values(Resources).filter((r) => r.Type === 'AWS::Lambda::Url')
  expect(urls.map((r) => r.Properties.AuthType)).toEqual(['AWS_IAM', 'AWS_IAM'])
  const permissions = Object.values(Resources).filter((r) => r.Type === 'AWS::Lambda::Permission')
  for (const { Properties } of urls) {
    const own = permissions.filter((p) => p.Properties.FunctionName === Properties.TargetFunctionArn)
    // New function URLs need both.
    expect(own.map((p) => p.Properties.Action).sort()).toEqual(['lambda:InvokeFunction', 'lambda:InvokeFunctionUrl'])
  }
  expect(permissions).toHaveLength(4)
  for (const { Properties } of permissions) {
    expect(Properties.Principal).toBe('cloudfront.amazonaws.com')
    expect(Properties.SourceArn).toMatch(/distribution\/\$\{SiteDistribution\}$/)
  }
})

test('the function can read and write history, and nothing else in the bucket', () => {
  const statements = Resources.LiveOpsRole.Properties.Policies.flatMap((p) => p.PolicyDocument.Statement)
  const s3 = statements.filter((s) => JSON.stringify(s.Action).includes('s3:'))
  expect(s3).toEqual([{ Effect: 'Allow', Action: ['s3:GetObject', 's3:PutObject'], Resource: '${SiteBucket.Arn}/ops-history/*' }])
  for (const { Action, Resource } of statements) {
    expect([Action].flat().join()).not.toContain('*')
    expect(Resource).not.toBe('*')
  }
  expect(Resources.LiveOpsRole.Properties.ManagedPolicyArns).toBeUndefined()
})

test('history is private and is gone after a month', () => {
  const denied = Resources.SiteBucketPolicy.Properties.PolicyDocument.Statement.find((s) => s.Effect === 'Deny')
  expect(denied.Principal.Service).toBe('cloudfront.amazonaws.com')
  expect(denied.Resource).toBe('${SiteBucket.Arn}/ops-history/*')
  for (const rule of Resources.SiteBucket.Properties.LifecycleConfiguration.Rules) {
    expect(rule.Prefix).toBe('ops-history/')
    expect(rule.Status).toBe('Enabled')
    // The bucket keeps old versions, which need a rule of their own.
    expect(rule.ExpirationInDays).toBe(30)
    expect(rule.NoncurrentVersionExpiration.NoncurrentDays).toBeLessThanOrEqual(7)
  }
})

test('nothing reads the resorts on a schedule', () => {
  expect(Object.values(Resources).map((r) => r.Type).filter((type) => /Events|Scheduler/.test(type))).toEqual([])
})

// Group sharing

const sharing = distribution.CacheBehaviors.find((b) => b.PathPattern === '/api/group/*')

test('group requests keep their path', () => {
  const path = '/api/group/rooms/ABCDEFGH23/members/abcdefgh'
  expect(request('openskimaps.com', path).uri).toBe(path)
})

test('group requests reach their function with every method, body and header, and no answer is kept', () => {
  const origin = distribution.Origins.find((o) => o.Id === sharing.TargetOriginId)
  expect(origin.Id).not.toBe(behavior.TargetOriginId)
  expect(origin.CustomOriginConfig.OriginProtocolPolicy).toBe('https-only')
  expect(origin.OriginAccessControlId).toBe('GroupShareAccessControl.Id')
  const { OriginAccessControlOriginType, SigningBehavior } = Resources.GroupShareAccessControl.Properties.OriginAccessControlConfig
  expect([OriginAccessControlOriginType, SigningBehavior]).toEqual(['lambda', 'always'])
  expect(sharing.ViewerProtocolPolicy).toBe('redirect-to-https')
  expect([...sharing.AllowedMethods].sort()).toEqual(['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'])
  // Managed-CachingDisabled and Managed-AllViewerExceptHostHeader. A function URL refuses another host's name.
  expect(sharing.CachePolicyId).toBe('4135ea2d-6df8-44a3-9df3-4b5a84be39ad')
  expect(sharing.OriginRequestPolicyId).toBe('b689b0a8-53d0-40ab-baf2-68738e2966ac')
})

test('the group function can use its own table and log, and nothing else', () => {
  const { Policies, ManagedPolicyArns } = Resources.GroupShareRole.Properties
  expect(ManagedPolicyArns).toBeUndefined()
  const statements = Policies.flatMap((p) => p.PolicyDocument.Statement)
  const [table, logs, ...rest] = statements
  expect(rest).toEqual([])
  expect(table).toEqual({
    Effect: 'Allow',
    Action: ['dynamodb:Query', 'dynamodb:PutItem', 'dynamodb:DeleteItem'],
    Resource: 'GroupLocationsTable.Arn',
  })
  expect(logs.Action).toEqual(['logs:CreateLogStream', 'logs:PutLogEvents'])
  expect(logs.Resource).toMatch(/:log-group:\/aws\/lambda\/open-ski-maps-group-share:log-stream:\*$/)
})

test('positions are encrypted, cost nothing at rest and delete themselves', () => {
  const { Type, Properties } = Resources.GroupLocationsTable
  expect(Type).toBe('AWS::DynamoDB::Table')
  expect(Properties.BillingMode).toBe('PAY_PER_REQUEST')
  expect(Properties.KeySchema).toEqual([
    { AttributeName: 'roomId', KeyType: 'HASH' },
    { AttributeName: 'memberId', KeyType: 'RANGE' },
  ])
  expect(Properties.TimeToLiveSpecification).toEqual({ AttributeName: 'ttl', Enabled: true })
  expect(Properties.SSESpecification).toEqual({ SSEEnabled: true })
  // Backups would keep positions after they are due for deletion.
  expect(Properties.PointInTimeRecoverySpecification).toBeUndefined()
  expect(Properties.StreamSpecification).toBeUndefined()
})

test('a flood of group requests has a ceiling', () => {
  const { ReservedConcurrentExecutions, Timeout } = Resources.GroupShareFunction.Properties
  expect(ReservedConcurrentExecutions).toBe(20)
  expect(Timeout).toBeLessThanOrEqual(10)
})
