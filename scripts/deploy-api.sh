set -euo pipefail
SP=$(mktemp -d)

# Runs a command quietly. If it fails, shows all its output and stops the script.
quiet() {
  "$@" >"$SP/step.log" 2>&1 || { local code=$?; cat "$SP/step.log" >&2; echo "FAILED: $*" >&2; exit "$code"; }
}

cd "$(dirname "$0")/../api"
rm -rf dist
quiet npm run build
mkdir -p "$SP/apipkg"
cp -R host.json package.json package-lock.json dist "$SP/apipkg/"
(cd "$SP/apipkg" && quiet npm ci --omit=dev --ignore-scripts && quiet zip -qr ../api.zip .)
ls -lh "$SP/api.zip" | awk '{print $5}'
quiet az functionapp deployment source config-zip --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg -n cb-dev-api-d5proe --src "$SP/api.zip" -o none
echo "API deployed"
