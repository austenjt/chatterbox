# ChatterBox production runbook

There is one environment, **production**. Some Azure resource names contain `dev`; renaming them would mean recreating them, so they stay.

| What | Where |
|---|---|
| Site | https://chatterbox.im (Static Web App `cb-dev-web-d5proe`) |
| API | https://cb-dev-api-d5proe.azurewebsites.net/api (Function App `cb-dev-api-d5proe`) |
| Data | Cosmos DB `chatterboxim-cosmos`, database `chatterbox` |
| Live updates | SignalR `cb-dev-signalr-d5proe` (Free: 20 connections, 20k messages a day) |
| Logs | None kept in Azure. There is no Log Analytics or Application Insights, and a policy refuses them (cost guardrail) |
| Azure | subscription `6a88da8f-a3ab-49f5-92b7-097a0c5e2a39`, resource group `chatterbox-rg` |

## Deploy
Settings and setup are in [deployment and configuration](deployment.md). Commit on `main`, check that tests pass (see the README), then:

```bash
bash scripts/deploy-api.sh
```

```bash
bash scripts/deploy-web.sh
```

Check afterwards: `/api/health` returns 200, the site loads and you can sign in, a message appears in a second tab.

A change that adds a database container needs that container created first (`infra/main.bicep` lists them all).

## Roll back
Redeploy the last good commit from a separate folder, leaving your working copy alone. Replace `GOOD` with the commit.

```bash
git worktree add ../chatterbox-rollback GOOD
```

```bash
(cd ../chatterbox-rollback/api && npm ci) && (cd ../chatterbox-rollback/web && npm ci)
```

```bash
bash ../chatterbox-rollback/scripts/deploy-api.sh && bash ../chatterbox-rollback/scripts/deploy-web.sh
```

```bash
git worktree remove --force ../chatterbox-rollback
```

Data is not rolled back. Older code ignores newer containers and fields, but a release before moderation does not enforce blocks or know the moderator role.

## Stop everything
If something is running away with cost or being abused, stop the API. The site stays up but cannot load data.

```bash
az functionapp stop --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg -n cb-dev-api-d5proe
```

```bash
az functionapp start --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg -n cb-dev-api-d5proe
```

## Alerts and budget
Defined in `infra/monitoring.bicep`, emailed to the address given when deploying it:

| Alert | Fires when | First look |
|---|---|---|
| `cb-database-usage` | over 50,000 request units in 15 minutes | Cosmos DB Metrics in the portal; a caller hammering a route |
| `cb-live-connections` | more than 16 live connections | Free SignalR stops at 20; move to Standard (paid) |
| `cb-monthly` (budget) | 80% and 100% of $10 in a month | Cost Management; a budget only warns, it stops nothing |

```bash
az deployment group create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg --name cb-monitoring --template-file infra/monitoring.bicep --parameters alertEmail=YOU@example.com
```

There is no alert on API errors: Flex Consumption has no free 5xx metric, and log-based alerts would need Application Insights. To investigate a problem, reproduce it with a local copy of the API (see the README), which prints its logs to the terminal, or check the Function App's Metrics (executions, memory, instances) in the portal.

## Backups
Cosmos DB uses periodic backup: every 4 hours, kept for **8 hours**. A restore is requested through Azure support. For longer or self-service recovery, switch the account to continuous backup (a one-way change with its own cost).

## Deleted rooms
When the owner leaves, the room and its messages are deleted at once. If that stops partway, the hourly `sweepClosedRooms` function finishes it.

## Rate limits
Per signed-in user, set in `api/src/lib/rate-limit.ts` and counted in the `limits` container. Over the limit the API answers 429 with `retry-after`.

## Moderation
The person who created a room owns it. The owner appoints moderators. Owners and moderators can delete messages, remove (and block) people, unblock them and handle reports, all from the room's Info panel. Moderators cannot act on the owner or on each other. Reports do not send a notification; check the panel.

## Known limits
- Security headers are in `web/public/staticwebapp.config.json`. A new outside service (images are allowed from any `https` address) must be added to its `connect-src`.
- `npm audit --omit=dev` is clean. Development tools (`azure-functions-core-tools`, `azurite`) still carry advisories with no compatible fix.

## Load test, 2026-12-02
A temporary room, 15 extra live connections from one account, 190 sends through a **local** copy of the API against the production database and SignalR (so Function App cold starts and scaling were not measured).

| Measure | Result |
|---|---|
| Sends accepted / refused by the rate limit / failed | 180 / 10 (deliberate burst of 40) / 0 |
| Live deliveries | 2,700 of 2,700 |
| Steady sending (about 27 a minute), send time | median 1.0 s, 95th percentile 1.0 s |
| Burst of 30 at once, send time | median 4.1 s, worst 6.6 s |
| Database usage | about 14,000 request units in all (roughly 75 a message) |

No indexing change was made: usage is far below the alert level.
