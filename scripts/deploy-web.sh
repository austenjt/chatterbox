set -euo pipefail
SP=$(mktemp -d)

# Runs a command with its output kept in a log. If it fails, shows all of it and stops the script.
logged() {
  "$@" >"$SP/step.log" 2>&1 || { local code=$?; cat "$SP/step.log" >&2; echo "FAILED: $*" >&2; exit "$code"; }
}

cd "$(dirname "$0")/../web"
logged npx ng build
grep -iE "warn|error|complete" "$SP/step.log" || true
# Assigned before exporting, so that a failed lookup stops the script.
token=$(az staticwebapp secrets list --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg -n cb-dev-web-d5proe --query properties.apiKey -o tsv)
[ -n "$token" ] || { echo "FAILED: no Static Web App deployment token" >&2; exit 1; }
export SWA_CLI_DEPLOYMENT_TOKEN="$token"
logged npx --yes @azure/static-web-apps-cli@2 deploy dist/web/browser --env production
sed 's/\x1b\[[0-9;]*m//g' "$SP/step.log" | tail -6
