`vendor/brain.js` se genera con esbuild a partir de `entry.js`:

    npm i 3d-force-graph@1.80.2 three@0.187.0 three-spritetext@1.10.0 esbuild@0.25
    npx esbuild entry.js --bundle --minify --format=iife --legal-comments=eof --outfile=../vendor/brain.js
