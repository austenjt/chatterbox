# Chatterbox

Community chat app (Angular + Azure Functions + Cosmos DB serverless + Azure SignalR). See [PLAN.md](PLAN.md).

## Local development

```bash
docker compose up -d                 # Cosmos emulator + Azurite
cd api && npm ci && cp local.settings.sample.json local.settings.json && npm start   # http://localhost:7071
cd web && npm ci && npx ng serve     # http://localhost:4200 (proxies /api to :7071)
```

## Tests
`cd api && npm test` · `cd web && npx ng test --watch=false`

## Deploy
`az login`, install [azd](https://aka.ms/azd), then `azd up`.
