# ChatterBox

Community chat app (Angular + Azure Functions + Cosmos DB serverless + Azure SignalR). See [PLAN.md](PLAN.md).

## Local development

```bash
az login --tenant e572ce0a-c6b9-4915-9999-077f8376d152   # the API reads Cosmos DB with your login
cd api && npm ci && cp local.settings.sample.json local.settings.json && npm start   # http://localhost:7071
cd web && npm ci && npx ng serve     # http://localhost:4200 (proxies /api to :7071)
```

Real-time chat uses the Azure SignalR instance `cb-dev-signalr-d5proe`, also with your `az login`: your user needs the **SignalR Service Owner** role on that resource. Copy the `AzureSignalRConnectionString__serviceUri` and `AZURE_TENANT_ID` settings from `local.settings.sample.json` into an older `local.settings.json`, along with `COSMOS__accountEndpoint` and `CHANGEFEED_PREFIX` (the unread-count trigger needs them; each environment uses its own prefix), then restart `npm start`.

Local development uses the serverless Cosmos DB account `chatterboxim-cosmos` in `chatterbox-rg` (no Cosmos emulator). `npm start` in `api/` also runs Azurite, the local storage emulator that Functions needs, keeping its data in `api/.azurite/`.

## Tests
`cd api && npm test` · `cd web && npx ng test --watch=false`

## Deploy (production)
See the [runbook](docs/runbook.md) for checks, rollback, alerts and backups.

Live site: https://witty-forest-0e9d3431e.6.azurestaticapps.net · API: https://cb-dev-api-d5proe.azurewebsites.net/api

Infrastructure (the `dev` in the parameter and resource names is historical: this is production, and changing it would create new resources):

```bash
az deployment group create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg --template-file infra/main.bicep --parameters environmentName=dev
```

```bash
bash scripts/deploy-api.sh
```

```bash
bash scripts/deploy-web.sh
```

Custom domain: `chatterbox.im` (DNS at Namecheap).

## Auth
Microsoft Entra External ID tenant `chatterboxim`, app registration `chatterbox-spa`, user flow `signupsignin`.
New web origins need an `/auth-callback` SPA redirect URI on the app registration and a CORS entry in `infra/main.bicep`.
