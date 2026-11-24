#!/bin/sh
# One command: install, make the place for your key, run the demo with no key.
set -e
cd "$(dirname "$0")"
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<22||(a===22&&b<13)) { console.error("Reader needs Node 22.13 or newer. This is "+process.versions.node+"."); process.exit(1) }'
echo "Installing (this is the slow part)..."
nice -n 10 npm install --no-audit --no-fund
if [ ! -f .env ]; then cp .env.example .env; echo "Made .env. Your key goes there when you want to read your own files."; fi
echo
nice -n 10 node bin/reader.mjs demo
echo
echo "Next: 'READER_DATA=.reader-demo npm run serve' to see the demo's rows on the web screen, or 'npm run reader -- help' for the command."
