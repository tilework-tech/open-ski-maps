# Hosting

[site.cfn.yaml](site.cfn.yaml) creates a private S3 bucket, a CloudFront distribution, a TLS certificate, DNS records, a role that lets the `deploy` workflow publish from `main`, the [live status](#live-status) function with its daily schedule, and the [group sharing](#group-sharing) function with its table. `www` redirects to the apex domain. The viewer-request function routes `/explore` to `/index.html` and `/m/<slug>` to `/m/<slug>/index.html`, with the original query. Missing pages, missing assets and unrelated paths get the app as the error page, with status 404.

The `deploy` workflow publishes the mountain pages but not this function. The mountain addresses serve their own pages only after a stack update (step 2 of [Set up](#set-up)). Until then they serve the homepage's file and still work.

## Set up

1. Get the repository's OIDC subject prefix. It contains permanent IDs, so read it from GitHub:

   ```sh
   gh api repos/OWNER/REPO/actions/oidc/customization/sub --jq .sub_claim_prefix
   ```

2. Build both functions, upload them, and deploy the stack in `us-east-1`. The upload needs any private bucket of the account in that region. Do not use the site bucket.

   ```sh
   npm ci
   node infra/live-ops-lambda/build.mjs
   node infra/group-share-lambda/build.mjs
   aws cloudformation package --region us-east-1 --template-file infra/site.cfn.yaml \
     --s3-bucket ... --s3-prefix open-ski-maps --output-template-file dist-lambda/site.packaged.yaml
   aws cloudformation deploy --region us-east-1 --stack-name open-ski-maps-site \
     --template-file dist-lambda/site.packaged.yaml --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides HostedZoneId=... SiteBucketName=... GitHubOidcProviderArn=... GitHubSubjectPrefix=...
   ```

   Parameters keep their values when you leave them out of an update.

3. Add these GitHub Actions repository variables. The first three are stack outputs.

   | Variable | Value |
   | --- | --- |
   | `SITE_BUCKET` | `SiteBucketName` |
   | `CLOUDFRONT_DISTRIBUTION_ID` | `DistributionId` |
   | `AWS_DEPLOY_ROLE_ARN` | `DeployRoleArn` |
   | `VITE_POSTHOG_KEY` | PostHog public project key. Without it, the site sends no analytics. |
   | `VITE_POSTHOG_HOST` | `https://us.i.posthog.com` |

## Deploy

The `deploy` workflow runs automatically on pushes to `main`. You can also trigger it manually from `main`:

```sh
gh workflow run deploy.yml --ref main
```

Files in `assets/` have a hash in their name, and each map pack in `mountains/` sits in a folder named by its hash. Both are cached for a year and kept after later deploys, so open pages keep working. Everything else is cached for five minutes and invalidated.

`sw.js`, the worker for [offline maps](../docs/offline-maps.md), and `shell.json`, its list of files, are part of everything else and need no header of their own. Browsers skip their HTTP cache when they look for a new worker, because the site registers it with `updateViaCache: 'none'`. If you raise `max-age` for these files or stop the invalidation, give `sw.js`, `shell.json` and `index.html` `Cache-Control: no-cache`. Never cache `sw.js` as immutable, because its address stays the same when its content changes.

A deploy also removes files that are not in the build.

## Live status

CloudFront sends `/api/ops/*` to a function that reads one resort's report on demand, and counts what is open at all of them for `/api/ops/summary`. A daily schedule starts the same function to read every resort. [Live lift and trail status](../docs/live-feeds.md) explains what it reads and answers.

- **History protection:** the [deploy workflow](../.github/workflows/deploy.yml) passes `--exclude "ops-history/*"` to `aws s3 sync ... --delete` so site deploys do not delete saved history.
- **Daily visit:** the rule `LiveOpsDailyRule` starts the function at 17:00 UTC. The rule, its permission and the function's timeout of 300 seconds take effect only after a stack update (step 2 of [Set up](#set-up)). Until then the summary holds only resorts that people looked at. Visits on demand still end after 18 seconds.
- **Access:** only this distribution and the daily rule can call the function. The function can read and write `ops-history/` in the site bucket and nothing else, and CloudFront cannot serve that folder. Its files expire after 30 days.
- **Load:** queries and headers do not reach the function or the cache key, so they cannot get past the cache. At most 20 copies of the function run at once.
- **Update:** the `deploy` workflow publishes both the site and the `open-ski-maps-live-ops` function code on pushes to `main`. Template or IAM changes still use step 2 of [Set up](#set-up).
- **Check:** `curl -s https://openskimaps.com/api/ops/killington`, and the same with `summary` as the name. The log group is `/aws/lambda/open-ski-maps-live-ops`. Each daily visit logs a line that starts with "The daily visit" and counts the resorts with a status.
- **Stop:** set `ReservedConcurrentExecutions` to 0 and deploy the stack. Maps then have no live status, and the table has no open counts. To stop only the daily visit, set `State` of `LiveOpsDailyRule` to `DISABLED` and deploy the stack.

## Group sharing

CloudFront sends `/api/group/*` to a function that keeps the last position of friends who share a link. [Group sharing](../docs/group-sharing.md) explains the requests and the privacy rules.

- **Access:** only this distribution can call the function. The function can read and write its own table and its log, and nothing else.
- **Load:** nothing is cached, so every request reaches the function. At most 20 copies of it run at once. The table is billed by request.
- **Update:** the `deploy` workflow also publishes the `open-ski-maps-group-share` function code on pushes to `main`. It updates a function that the stack already has, and fails without one. Template or IAM changes still use step 2 of [Set up](#set-up).
- **Check:** this starts an empty group, which expires after a day. The answer has a `roomId`. The log group is `/aws/lambda/open-ski-maps-group-share`.

  ```sh
  curl -s -X POST -H 'content-type: application/json' \
    -H "x-amz-content-sha256: $(printf '{}' | sha256sum | cut -d' ' -f1)" \
    -d '{}' https://openskimaps.com/api/group/rooms
  ```

- **Stop:** set `ReservedConcurrentExecutions` to 0 and deploy the stack. Maps then say that group sharing is offline when someone starts or joins a group. Stored positions still expire.
