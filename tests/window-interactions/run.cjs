const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (process.platform !== 'win32') {
    console.error('This regression checks Windows native hit testing. Run it on Windows.');
    process.exit(1);
}
const repo = path.resolve(__dirname, '../..');
const resultsRoot = path.join(repo, 'test-results');
fs.mkdirSync(resultsRoot, { recursive: true });
const output = fs.mkdtempSync(path.join(resultsRoot, 'window-'));
const executable = process.env.GEEKEZ_ELECTRON_EXECUTABLE || require('electron');
if (!fs.existsSync(path.join(repo, 'out/main/index.js'))) {
    throw new Error('Run npm run build before npm run test:window.');
}
const env = { ...process.env, GEEKEZ_TEST_OUTPUT: output, GEEKEZ_TEST_ENTRY: path.join(__dirname, 'main.cjs') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.ELECTRON_RENDERER_URL;
const result = spawnSync(executable, [path.join(__dirname, 'main.cjs')], {
    cwd: repo, env, stdio: 'inherit', timeout: 240000
});
console.log(`Window regression results: ${output}`);
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
