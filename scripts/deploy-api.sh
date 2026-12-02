set -e
SP=$(mktemp -d)
cd "$(dirname "$0")/../api"
rm -rf dist && npm run build >/dev/null
rm -rf $SP/apipkg $SP/api.zip && mkdir -p $SP/apipkg
cp -R host.json package.json package-lock.json dist $SP/apipkg/
(cd $SP/apipkg && npm ci --omit=dev --ignore-scripts >/dev/null 2>&1 && zip -qr ../api.zip .)
ls -lh $SP/api.zip | awk '{print $5}'
az functionapp deployment source config-zip --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -g chatterbox-rg -n cb-dev-api-d5proe --src $SP/api.zip -o none 2>&1 | grep -v WARNING | tail -5
