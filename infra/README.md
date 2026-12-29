# Hosting

[site.cfn.yaml](site.cfn.yaml) creates a private S3 bucket, a CloudFront distribution, a TLS certificate, DNS records, and a role that lets the `deploy` workflow publish from `main`. `www` redirects to the apex domain. The viewer-request function routes `/explore` and `/m/<slug>` to `/index.html` with the original query. Update the stack before serving deep links from an older distribution. Missing assets and unrelated paths retain status 404.

## Set up

1. Get the repository's OIDC subject prefix. It contains permanent IDs, so read it from GitHub:

   ```sh
   gh api repos/OWNER/REPO/actions/oidc/customization/sub --jq .sub_claim_prefix
   ```

2. Deploy the stack in `us-east-1`:

   ```sh
   aws cloudformation deploy --region us-east-1 --stack-name open-ski-maps-site \
     --template-file infra/site.cfn.yaml --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides HostedZoneId=... SiteBucketName=... GitHubOidcProviderArn=... GitHubSubjectPrefix=...
   ```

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

A deploy also removes files that are not in the build, including any published live status. Read [Publish](../docs/live-feeds.md#publish) before you publish any.
