set -e
cd "$(dirname "$0")/../web"
npx ng build 2>&1 | grep -iE "warn|error|complete"
export SWA_CLI_DEPLOYMENT_TOKEN=$(az staticwebapp secrets list --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg -n cb-dev-web-d5proe --query properties.apiKey -o tsv 2>/dev/null)
npx --yes @azure/static-web-apps-cli@2 deploy dist/web/browser --env production 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tail -6
