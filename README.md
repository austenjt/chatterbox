# ChatterBox

Community chat app (Angular + Azure Functions + Cosmos DB serverless + Azure SignalR). See [PLAN.md](PLAN.md).

## Local development

```bash
az login --tenant e572ce0a-c6b9-4915-9999-077f8376d152   # the API reads Cosmos DB with your login
cd api && npm ci && cp local.settings.sample.json local.settings.json && npm start   # http://localhost:7071
cd web && npm ci && npx ng serve     # http://localhost:4200 (proxies /api to :7071)
```

Real-time chat uses the Azure SignalR instance `cb-dev-signalr-d5proe`, also with your `az login`. Your user needs data roles on SignalR and Cosmos DB; see [local development access](docs/deployment.md#local-development-access). If your `local.settings.json` is older than the sample, copy the missing settings across and restart `npm start`.

Local development uses the serverless Cosmos DB account `chatterboxim-cosmos` in `chatterbox-rg` (no Cosmos emulator). `npm start` in `api/` also runs Azurite, the local storage emulator that Functions needs, keeping its data in `api/.azurite/`.

## Tests
`cd api && npm test` · `cd web && npx ng test --watch=false`

## Deploy (production)

Live site: https://chatterbox.im · API: https://cb-dev-api-d5proe.azurewebsites.net/api

Pushing to GitHub does not deploy. From the repository root:

```bash
bash scripts/deploy-api.sh
```

```bash
bash scripts/deploy-web.sh
```

Infrastructure, settings, authentication and domain setup are in [deployment and configuration](docs/deployment.md). Checks, rollback, alerts and backups are in the [runbook](docs/runbook.md).
