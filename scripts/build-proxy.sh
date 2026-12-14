#!/bin/sh
# bundles the proxy into deploy/gullak-proxy/ (one file, no node_modules), ready for `vercel deploy`
set -e
cd "$(dirname "$0")/.."
rm -rf deploy/gullak-proxy && mkdir -p deploy/gullak-proxy/api
node_modules/.bin/esbuild server/vercel.ts --bundle --platform=node --target=node22 --format=esm \
  --outfile="deploy/gullak-proxy/api/index.mjs" --log-level=warning \
  --banner:js="import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);"
cat > deploy/gullak-proxy/package.json <<'JSON'
{ "name": "gullak-proxy", "private": true, "type": "module" }
JSON
cat > deploy/gullak-proxy/vercel.json <<'JSON'
{
  "functions": { "api/index.mjs": { "maxDuration": 60 } },
  "rewrites": [{ "source": "/api/:path*", "destination": "/api?__p=:path*" }]
}
JSON
cp site/* deploy/gullak-proxy/
echo "built deploy/gullak-proxy"
