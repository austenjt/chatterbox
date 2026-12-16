# Deployment and configuration

How ChatterBox is put together in Azure, where each setting lives, and how to release it. Day-to-day operations (rollback, alerts, backups) are in the [runbook](runbook.md).

## Architecture

```
Browser ── static files ──► Static Web App (Angular)
   ├── sign-in ───────────► Entra External ID
   ├── HTTPS + token ─────► Function App (Node.js 22) ──► Cosmos DB (serverless)
   │                          │            ▲                  │
   │                          │            └── change feed ───┘
   └── WebSocket ─────────► SignalR (serverless) ◄── Function App
```

The browser calls the Function App directly, using CORS. The Static Web App has no linked backend.

## Azure resources

Subscription `6a88da8f-a3ab-49f5-92b7-097a0c5e2a39`, resource group `chatterbox-rg`. There is one environment, production; `dev` in resource names is historical.

| Resource | Name | Plan | Defined in |
|---|---|---|---|
| Static Web App (West US 2) | `cb-dev-web-d5proe` | Free | `infra/main.bicep` |
| Function App | `cb-dev-api-d5proe` | on `cb-dev-plan`, Flex Consumption, 2048 MB, up to 40 instances | `infra/main.bicep` |
| Cosmos DB, database `chatterbox` | `chatterboxim-cosmos` | Serverless, key sign-in disabled | `infra/main.bicep` |
| SignalR | `cb-dev-signalr-d5proe` | Free, serverless mode | `infra/main.bicep` |
| Storage (Functions host and deployment package) | `cbd5proe6k4qoy2` | Standard LRS | `infra/main.bicep` |
| Managed identity | `cb-dev-id` | | `infra/main.bicep` |
| Application Insights, Log Analytics | `cb-dev-ai`, `cb-dev-logs` | 30 days kept, 0.5 GB daily cap | `infra/main.bicep` |
| Alerts, budget, workbook | `cb-alerts` and others | | `infra/monitoring.bicep` |
| Policy: deny new Log Analytics workspaces | `cb-deny-extra-log-analytics` | only `cb-dev-logs` allowed | `infra/policy.bicep` |
| Entra External ID tenant | `chatterboxim.onmicrosoft.com` | | set up by hand |

The Function App signs in to Storage, Cosmos DB and SignalR with the managed identity. `main.bicep` grants it **Storage Blob Data Owner**, **Cosmos DB Built-in Data Contributor** and **SignalR Service Owner**.

Cosmos containers (partition key): `users` (`/id`), `communities` (`/id`), `rooms` (`/communityId`), `messages` (`/roomId`), `memberships` (`/userId`), `leases` (`/id`), `previews` (`/id`, expiring), `limits` (`/id`, expiring), `bans` (`/roomId`), `reports` (`/roomId`), `attachments` (`/roomId`: one record per chat file, plus each room's `usage` total).

Chat attachments are stored in the private blob container `attachments` of the Functions storage account, at `<roomId>/<attachmentId>`. Members download them through read-only links, valid for 1 hour, signed with a user delegation key from the managed identity. A lifecycle rule deletes any blob there older than 31 days, as a backstop to the API's own removal. Limits: 10 MB per file (in code), `ROOM_ATTACHMENT_QUOTA_MB` (default 200) per room and `SITE_ATTACHMENT_CAP_MB` (default 5120) for the whole site, both optional app settings.

## Configuration

### API settings

In Azure these are app settings written by `infra/main.bicep`. Locally they are in `api/local.settings.json` (not committed), copied from `api/local.settings.sample.json`.

| Setting | Where | Purpose |
|---|---|---|
| `ENTRA_TENANT_SUBDOMAIN`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` | both | Validate sign-in tokens |
| `COSMOS_ENDPOINT`, `COSMOS_DATABASE` | both | Database used by the API |
| `COSMOS__accountEndpoint` | both | Database watched by the change feed trigger |
| `COSMOS__credential`, `COSMOS__clientId` | Azure | Trigger signs in with the managed identity |
| `CHANGEFEED_PREFIX` | both | Separates each host's place in the change feed: `dev` in Azure, `local` on a developer machine |
| `AzureSignalRConnectionString` | Azure | SignalR endpoint with managed identity sign-in, no key |
| `AzureSignalRConnectionString__serviceUri` | local | SignalR endpoint, using your `az login` |
| `COSMOS_TENANT_ID`, `AZURE_TENANT_ID` | local | Pin local sign-in to the subscription's tenant |
| `AZURE_CLIENT_ID` | Azure | Selects the managed identity |
| `AzureWebJobsStorage__accountName`, `__credential`, `__clientId` | Azure | Functions host storage, by identity |
| `AzureWebJobsStorage` | local | `UseDevelopmentStorage=true` (Azurite) |
| `FUNCTIONS_WORKER_RUNTIME` | local | `node` (Azure sets the runtime in `functionAppConfig`) |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | Azure | Telemetry |
| `Host.CORS` | local | `http://localhost:4200` |

**Deploying `main.bicep` replaces the Function App's app settings and CORS list.** Make lasting changes in the template, not in the portal.

Other API configuration: `api/host.json` (logging, extension bundle 4.x) and `api/src/lib/rate-limit.ts` (per-user limits).

### Web settings

These are fixed at build time. None are secrets.

| File | Holds |
|---|---|
| `web/src/environments/environment.prod.ts` | Production API URL, Entra client ID, tenant subdomain and ID |
| `web/src/environments/environment.ts` | The same for local use, with API URL `/api` |
| `web/proxy.conf.json` | Sends local `/api` to `http://localhost:7071` |
| `web/angular.json` | Production build swaps in `environment.prod.ts`; size budgets |
| `web/public/staticwebapp.config.json` | Single-page fallback, security headers and Content Security Policy |

### Values repeated in more than one file

If one of these changes, change every copy.

| Value | Files |
|---|---|
| API host name | `environment.prod.ts`, `staticwebapp.config.json`, `scripts/deploy-api.sh`, this file, README, runbook |
| SignalR host name | `staticwebapp.config.json`, `local.settings.sample.json`, `monitoring.bicep` |
| Entra tenant and client IDs | `main.bicep`, both environment files, `local.settings.sample.json`, `staticwebapp.config.json` (tenant only) |
| Web origins | CORS in `main.bicep`, redirect URIs on the app registration |
| Subscription, resource group, app names | `scripts/*.sh`, `monitoring.bicep`, runbook |

## Authentication

Microsoft Entra External ID tenant `chatterboxim` (`277b86a7-439c-46e4-83b0-5408b3d505ad`), app registration `chatterbox-spa` (client ID `55d73195-c930-4dbd-80f7-b910f444acf6`), user flow `signupsignin`. These are not created by Bicep.

What the code requires of the registration:

- A **single-page application** redirect URI `<origin>/auth-callback` for every web origin, including `http://localhost:4200` for local work.
- An exposed API scope `api://<client ID>/access_as_user`.
- v2.0 access tokens, with the client ID as audience and an `oid` claim. `name` and `email` are used for the display name when present.

## Deploying

### Before you start

- Node.js 22 (what CI and Azure run), npm, Azure CLI, `zip`.
- `az login --tenant e572ce0a-c6b9-4915-9999-077f8376d152`
- Rights on `chatterbox-rg`. Deploying `main.bicep` also creates role assignments, which needs Owner or User Access Administrator.
- Dependencies installed: `npm ci` in both `api/` and `web/`.
- Changes committed on `main` and tests passing.

### Release the app

Pushing to GitHub does **not** deploy. Run the scripts from the repository root. Deploy infrastructure first if it changed (for example, a new container).

```bash
bash scripts/deploy-api.sh
```

This builds the API, packages it with production dependencies only, and uploads the zip to the Function App.

```bash
bash scripts/deploy-web.sh
```

This builds the web app, reads the Static Web App deployment token with your `az` login (it is not stored), and uploads `web/dist/web/browser` to the production environment.

Each script stops at the first failed step, shows that step's output and exits with a non-zero code. After both succeed, check: `/api/health` returns 200, the site loads and you can sign in, and a message appears in a second tab.

### Infrastructure

```bash
az deployment group create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg --template-file infra/main.bicep --parameters environmentName=dev
```

Keep `environmentName=dev`: it is part of the resource names, so another value creates new resources.

Monitoring is deployed separately. Give your own address and keep it out of the repository:

```bash
az deployment group create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg --name cb-monitoring --template-file infra/monitoring.bicep --parameters alertEmail=YOU@example.com
```

A cost guardrail policy refuses any Log Analytics workspace in `chatterbox-rg` other than `cb-dev-logs`, which Application Insights needs. It is deployed at subscription scope, which needs rights to create policy definitions:

```bash
az deployment sub create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -l eastus --name cb-policy --template-file infra/policy.bicep
```

If you ever rename the workspace in `main.bicep`, change `allowedWorkspaceName` in `infra/policy.bicep` first, or the deployment is refused.

`azure.yaml` describes the two services for the Azure Developer CLI; the release procedure above does not use it.

### Setting up a new copy

The repository is written for the existing deployment. For another one:

1. Create the Entra External ID tenant, app registration and user flow (see Authentication).
2. Create a resource group. Deploy `main.bicep`, overriding `environmentName`, `cosmosAccountName`, `entraTenantSubdomain`, `entraTenantId` and `entraClientId`, and edit its CORS origins.
3. Update every value under "Values repeated in more than one file" from the deployment's resources.
4. Run both deploy scripts.
5. Add the new web origins' redirect URIs to the app registration.
6. Deploy `monitoring.bicep`, overriding `appInsightsName`, `signalrName`, `cosmosAccountName` and `budgetStart`.

## Domain

`chatterbox.im` and `www.chatterbox.im` are custom domains on the Static Web App, with DNS at Namecheap. `www` is a CNAME to `witty-forest-0e9d3431e.6.azurestaticapps.net`. The domains are added by hand, not by Bicep. The two origins keep separate sign-in sessions.

## Continuous integration

`.github/workflows/ci.yml` runs on pull requests and pushes to `main`: API build and tests, web build and tests, and a Bicep compile of `main.bicep`. It holds no Azure credentials and deploys nothing.

## Local development access

Local development uses the production Cosmos DB account and SignalR instance with your own `az login` (see the [README](../README.md#local-development)). Your user needs:

- **SignalR Service Owner** on `cb-dev-signalr-d5proe`.
- The **Cosmos DB Built-in Data Contributor** data-plane role on `chatterboxim-cosmos`. `main.bicep` grants it only to the managed identity.

```bash
az cosmosdb sql role assignment create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg -a chatterboxim-cosmos --role-definition-id 00000000-0000-0000-0000-000000000002 --principal-id "$(az ad signed-in-user show --query id -o tsv)" --scope "/"
```
