# Chatterbox

Community chat app (Angular + Azure Functions + Cosmos DB serverless + Azure SignalR). See [PLAN.md](PLAN.md).

## Local development

```bash
az login --tenant e572ce0a-c6b9-4915-9999-077f8376d152   # the API reads Cosmos DB with your login
cd api && npm ci && cp local.settings.sample.json local.settings.json && npm start   # http://localhost:7071
cd web && npm ci && npx ng serve     # http://localhost:4200 (proxies /api to :7071)
```

Local development uses the serverless Cosmos DB account `chatterboxim-cosmos` in `chatterbox-rg` (no emulator).

## Tests
`cd api && npm test` · `cd web && npx ng test --watch=false`

## Deploy
`az login`, install [azd](https://aka.ms/azd), then `azd up`.

## Auth
Microsoft Entra External ID tenant `chatterboxim`, app registration `chatterbox-spa`, user flow `signupsignin`.
Before deploying: add the production `/auth-callback` redirect URI to the app and set `apiBaseUrl` for the production build.
