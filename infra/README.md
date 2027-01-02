# Hosting

[site.cfn.yaml](site.cfn.yaml) creates a private S3 bucket, a CloudFront distribution, a TLS certificate, DNS records, a role that lets the `deploy` workflow publish from `main`, the [live status](#live-status) function with its daily schedule, the [group sharing](#group-sharing) function with its table, and the [village places](#village-places) function. `www` redirects to the apex domain. The viewer-request function routes `/explore`, `/feed`, `/account` and `/u/<name>` to `/index.html`, and `/m/<slug>` to `/m/<slug>/index.html`, with the original query. Missing pages, missing assets and unrelated paths get the app as the error page, with status 404.

The `deploy` workflow publishes the mountain pages but not this function, which changes only with a stack update (step 2 of [Set up](#set-up)). Until the stack has the routes for `/feed`, `/account` and `/u/<name>`, these pages still work, but answer with status 404.

The [rules and indexes of Firestore](../docs/accounts.md#publish-the-rules) are not part of this stack, and no workflow publishes them.

## Set up

1. Get the repository's OIDC subject prefix. It contains permanent IDs, so read it from GitHub:

   ```sh
   gh api repos/OWNER/REPO/actions/oidc/customization/sub --jq .sub_claim_prefix
   ```

2. Update the stack `open-ski-maps-site` with the [deploy-stack workflow](../.github/workflows/deploy-stack.yml). Never update it from a computer.

   ```sh
   gh workflow run deploy-stack.yml --ref main
   gh run list --workflow deploy-stack.yml --limit 1
   ```

   The workflow runs only when someone starts it, and only from `main`. It builds the three functions, uploads them to the private bucket `openskimaps-com-deploy-artifacts-<account ID>` and deploys [site.cfn.yaml](site.cfn.yaml) in `us-east-1`. Parameters keep the values that the stack has, and a new one starts with its default. Each run also publishes the current code of the three functions, and then tells the site that [village places](#village-places) are there.

   - **First time:** the workflow signs in with a role that the stack creates, so it cannot create the stack. An administrator of the AWS account creates the upload bucket and the stack once, with the parameters `HostedZoneId`, `SiteBucketName`, `GitHubOidcProviderArn` and `GitHubSubjectPrefix` (the prefix from step 1).
   - **Permissions:** the template gives the role only what the `deploy` workflow needs. An administrator adds the rest as the inline policy `deploy-stack`. It covers the live status and group sharing functions, the daily rule, the viewer-request function and the upload folder. A change to IAM, DNS, the table, the site bucket or the distribution needs more, so an administrator extends the policy first.
   - **First update with village places:** an administrator extends the `deploy-stack` policy first. It must allow creating the function `open-ski-maps-village` with its URL, permissions, reserved concurrency, log group, IAM role and CloudFront origin access control, and updating the distribution and the deploy role.
   - **After a failure:** CloudFormation rolls the stack back, which can also restore older function code. Run the `deploy` workflow to publish the current code again.
   - **Waiting:** the workflow shares a queue with `deploy`. GitHub keeps only the newest waiting run and cancels the older one, so start it when no `deploy` run is waiting. If a merge cancels it, start it again.

3. Add these GitHub Actions repository variables. The first two are stack outputs.

   | Variable | Value |
   | --- | --- |
   | `SITE_BUCKET` | `SiteBucketName` |
   | `CLOUDFRONT_DISTRIBUTION_ID` | `DistributionId` |
   | `VITE_POSTHOG_KEY` | PostHog public project key. Without it, the site sends no analytics. |
   | `VITE_POSTHOG_HOST` | `https://us.i.posthog.com` |
   | `VITE_FIREBASE_PROJECT_ID` | ID of the Firebase project. This value and the next three come from the settings of its web app. |
   | `VITE_FIREBASE_API_KEY` | Web API key |
   | `VITE_FIREBASE_AUTH_DOMAIN` | Domain for the Google window |
   | `VITE_FIREBASE_APP_ID` | ID of the web app |
   | `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Optional. Site key of reCAPTCHA v3 for App Check. Read [how to switch it on](../docs/accounts.md#roll-out-the-abuse-protections) before you set it. |

   Without all of the first four Firebase variables, the build has [no accounts and no shared notes](../docs/accounts.md#settings), and nobody can start a group. The workflow warns about each missing one of these, but not about the optional one.

4. Add the stack output `DeployRoleArn` as the GitHub Actions repository secret `AWS_DEPLOY_ROLE_ARN`, never as a variable. It contains the AWS account ID, and the Actions logs of this repository are public. GitHub hides only secrets in them.

   ```sh
   gh secret set AWS_DEPLOY_ROLE_ARN --repo OWNER/REPO
   ```

## Deploy

The `deploy` workflow publishes the site and the code of the three functions. It runs automatically on pushes to `main`. You can also trigger it manually from `main`:

```sh
gh workflow run deploy.yml --ref main
```

Files in `assets/` have a hash in their name, and each map pack in `mountains/` sits in a folder named by its hash. Both are cached for a year and kept after later deploys, so open pages keep working. Everything else is cached for five minutes and invalidated.

`sw.js`, the worker for [offline maps](../docs/offline-maps.md), and `shell.json`, its list of files, are part of everything else and need no header of their own. Browsers skip their HTTP cache when they look for a new worker, because the site registers it with `updateViaCache: 'none'`. If you raise `max-age` for these files or stop the invalidation, give `sw.js`, `shell.json` and `index.html` `Cache-Control: no-cache`. Never cache `sw.js` as immutable, because its address stays the same when its content changes.

A deploy also removes all other files that are not in the build, except in `ops-history/` and `village-cache/`, which belong to the functions.

## Live status

CloudFront sends `/api/ops/*` to a function that reads one resort's report on demand, and counts what is open at all of them for `/api/ops/summary`. A daily schedule starts the same function to read every resort. [Live lift and trail status](../docs/live-feeds.md) explains what it reads and answers.

- **History protection:** the [deploy workflow](../.github/workflows/deploy.yml) passes `--exclude "ops-history/*"` to `aws s3 sync ... --delete` so site deploys do not delete saved history.
- **Daily visit:** the rule `LiveOpsDailyRule` starts the function at 17:00 UTC. The rule, its permission and the function's timeout of 300 seconds change only with a stack update (step 2 of [Set up](#set-up)). Visits on demand still end after 18 seconds. A row of the table lasts [six hours at most](../docs/live-feeds.md#summary), so in the evening the table shows dashes for each resort whose map nobody opened since. A second visit in the evening needs a change of `LiveOpsDailyRule` in [site.cfn.yaml](site.cfn.yaml) and a run of the [deploy-stack workflow](../.github/workflows/deploy-stack.yml).
- **Access:** only this distribution and the daily rule can call the function. The function can read and write `ops-history/` in the site bucket and nothing else, and CloudFront cannot serve that folder. Its files expire after 30 days.
- **Load:** queries and headers do not reach the function or the cache key, so they cannot get past the cache. At most 20 copies of the function run at once.
- **Update:** the `deploy` workflow publishes both the site and the `open-ski-maps-live-ops` function code on pushes to `main`. Template or IAM changes still use step 2 of [Set up](#set-up).
- **Check:** `curl -s https://openskimaps.com/api/ops/killington`, and the same with `summary` as the name. The log group is `/aws/lambda/open-ski-maps-live-ops`. Each daily visit logs a line that starts with "The daily visit" and counts the resorts with a status.
- **Stop:** set `ReservedConcurrentExecutions` to 0 and update the stack. Maps then have no live status, and the table has no open counts. To stop only the daily visit, set `State` of `LiveOpsDailyRule` to `DISABLED` and update the stack.

## Group sharing

CloudFront sends `/api/group/*` to a function that keeps the last position of friends who share a link. [Group sharing](../docs/group-sharing.md) explains the requests and the privacy rules.

- **Access:** only this distribution can call the function. In AWS, the function can read and write its own table and its log, and nothing else. It also reads Google's public keys, to check who is signed in.
- **Accounts:** only people with an [account](../docs/accounts.md) and a confirmed email address can start a group. The parameter `FirebaseProjectId` names the project and must match `VITE_FIREBASE_PROJECT_ID`. The function has the same default as the template, so the `deploy` workflow alone is enough to require both. Another project needs a stack update with that parameter.
- **Load:** nothing is cached, so every request reaches the function. At most 20 copies of it run at once. The table is billed by request.
- **Update:** the `deploy` workflow also publishes the `open-ski-maps-group-share` function code on pushes to `main`. It updates a function that the stack already has, and fails without one. Template or IAM changes still use step 2 of [Set up](#set-up).
- **Check:** this asks for a group without signing in. The answer must be status 401 with "Sign in first", and nothing is stored. The log group is `/aws/lambda/open-ski-maps-group-share`.

  ```sh
  curl -s -w '\n%{http_code}\n' -X POST -H 'content-type: application/json' \
    -H "x-amz-content-sha256: $(printf '{}' | sha256sum | cut -d' ' -f1)" \
    -d '{}' https://openskimaps.com/api/group/rooms
  ```

- **Stop:** set `ReservedConcurrentExecutions` to 0 and update the stack. Maps then say that group sharing is offline when someone starts or joins a group. Stored positions still expire.

## Village places

CloudFront sends `/api/village/*` to a function that asks OpenStreetMap for the places in town around a mountain. [Village places](../docs/village-places.md) explains what it chooses and answers.

- **Access:** only this distribution can call the function. In AWS, the function can read and write `village-cache/` in the site bucket and its log, and nothing else.
- **Kept answers:** `village-cache/<slug>.json` holds the last answer for a mountain. The function asks again after 14 days, and the files do not expire. The [deploy workflow](../.github/workflows/deploy.yml) passes `--exclude "village-cache/*"` to `aws s3 sync ... --delete`, so site deploys do not delete them. They hold only public map data, so no rule keeps CloudFront from serving the folder, unlike `ops-history/`.
- **Load:** queries and headers do not reach the function or the cache key, so they cannot get past the cache. At most 5 copies of the function run at once, because the server of OpenStreetMap data asks for a notice before more than ten requests at once.
- **Update:** the `deploy` workflow also publishes the `open-ski-maps-village` function code on pushes to `main`. Until the stack has the function, the workflow warns and publishes the rest without it. Any other failure of this step stops the deploy. Template or IAM changes still use step 2 of [Set up](#set-up).
- **Switch for the site:** maps ask the function only when `/live/village.json` says `{ "ready": true }`. Both workflows write it, as [Before the service exists](../docs/village-places.md#before-the-service-exists) explains.
- **Check:** `curl -s https://openskimaps.com/api/village/killington`. The answer must have `places`. With `"unavailable": true`, OpenStreetMap was out of reach, so try again after two minutes. The log group is `/aws/lambda/open-ski-maps-village`.
- **Stop:** set `ReservedConcurrentExecutions` of `VillageFunction` to 0 and update the stack. Maps then say that village places are out of reach, except where a cache still holds an answer.
