const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const repo = path.resolve(__dirname, '../..');
const output = process.env.GEEKEZ_TEST_OUTPUT;
assert.ok(output && path.dirname(output) === path.join(repo, 'test-results'), 'isolated test output required');
const profile = path.join(output, 'profile');
fs.mkdirSync(path.join(profile, 'BrowserProfiles'), { recursive: true });
app.setName('GeekEZ Window Regression');
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app.setAppPath(repo);
app.setAppUserModelId('local.geekez.window-regression');
const fixtures = Array.from({ length: 48 }, (_, index) => ({
    id: `window-fixture-${index}`, name: `${index + 1}. Test environment 中文 🚀 ${index === 4 ? 'Long name '.repeat(25) : ''}`,
    tags: [index % 2 ? 'group-b' : 'group-a'], proxyStr: '', preProxyOverride: 'off',
    fingerprint: { screen: { width: 1280, height: 720 } }
}));
fs.writeFileSync(path.join(profile, 'BrowserProfiles/profiles.json'), JSON.stringify(fixtures));
fs.writeFileSync(path.join(profile, 'BrowserProfiles/settings.json'), JSON.stringify({
    theme: 'geek', lang: 'en', enableApiServer: false, closeBehavior: 'tray'
}));
const run = promisify(execFile);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
const errors = [];
let win;
let launch;
let completed = false;
const deadline = setTimeout(() => finish(new Error('Window regression timed out')), 210000);

function finish(error) {
    if (completed) return;
    completed = true;
    clearTimeout(deadline);
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({
        passed: !error, electron: process.versions.electron, checks: results.length,
        results, rendererErrors: errors, error: error?.stack
    }, null, 2));
    console.log(error ? `WINDOW_REGRESSION_FAILED: ${error.message}` : `WINDOW_REGRESSION_PASSED (${results.length} checks)`);
    app.exit(error ? 1 : 0);
}

const js = source => win.webContents.executeJavaScript(source);
async function checkHits(label, modal = false) {
    await pause(140);
    const spec = await js(`(() => {
        const header = document.querySelector('.header').getBoundingClientRect();
        const logo = document.querySelector('.logo').getBoundingClientRect();
        const actions = document.querySelector('.top-actions').getBoundingClientRect();
        const settings = document.querySelector('[title="Settings"]').getBoundingClientRect();
        return {innerWidth, points: [
            {name:'title left', x:120, y:18, expected:2},
            {name:'title middle', x:innerWidth / 2, y:18, expected:2},
            {name:'header blank', x:(logo.right + actions.left) / 2, y:header.top + 15, expected:${modal ? 1 : 2}},
            {name:'settings control', x:settings.x + settings.width / 2, y:settings.y + settings.height / 2, expected:1},
            {name:'body content', x:innerWidth / 2, y:innerHeight - 50, expected:1}
        ]};
    })()`);
    const pointsPath = path.join(output, 'hit-points.json');
    fs.writeFileSync(pointsPath, JSON.stringify(spec));
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
        path.join(__dirname, 'hit-test.ps1'), '-WindowHandle', win.getNativeWindowHandle().readBigUInt64LE().toString(),
        '-PointsPath', pointsPath], { windowsHide: true, timeout: 12000 });
    const hits = JSON.parse(stdout.trim());
    results.push({ label, hits });
    for (const hit of hits) {
        assert.equal(hit.answered, true, `${label}: ${hit.name} answered`);
        assert.equal(hit.hit, hit.expected, `${label}: ${hit.name}`);
    }
}

async function click(selector) {
    const point = await js(`(() => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node) throw new Error('Missing click target');
        const r = node.getBoundingClientRect();
        return {x:Math.round(r.x + r.width / 2),y:Math.round(r.y + r.height / 2)};
    })()`);
    win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
    win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
    await pause(250);
}

async function scrollList(position) {
    await js(`document.querySelector('#profileList').scrollTop = ${position}`);
    await pause(100);
}

const packagedApp = process.env.GEEKEZ_TEST_APP_ASAR;
if (packagedApp) assert.ok(path.resolve(packagedApp).startsWith(path.join(repo, 'dist') + path.sep));
require(packagedApp || path.join(repo, 'out/main/index.js'));
// Keep the real IPC/preload/renderer integration, replacing only external update
// requests and browser launches. The entire writable profile is a fresh fixture.
for (const channel of ['check-app-update', 'check-xray-update']) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, () => ({ update: false }));
}
ipcMain.removeHandler('launch-profile');
ipcMain.handle('launch-profile', (_event, id, watermark) => {
    launch = { id, watermark };
    return { success: true };
});

app.whenReady().then(async () => {
    try {
        for (let attempt = 0; attempt < 160; attempt++) {
            win = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes('renderer/index.html'));
            if (win && !win.webContents.isLoading()) break;
            await pause(100);
        }
        assert.ok(win, 'management window opened');
        win.setTitle('GeekEZ Window Regression — isolated data');
        win.webContents.on('console-message', event => {
            if (event.level === 'error') errors.push(event.message);
        });
        await pause(2500);
        assert.equal(await js('window.profileStore.profiles.length'), 48);
        assert.equal(await js('window.settingsStore.watermarkStyle'), 'off');
        results.push({ label: 'fixture data and watermark default', profiles: 48, watermark: 'off' });
        await checkHits('initial');
        for (const mode of ['list', 'grid']) {
            await js(`window.profileStore.viewMode = ${JSON.stringify(mode)}`);
            await pause(100);
            for (const position of [0, 120, 250, 420, 800, 100000]) {
                await scrollList(position);
                await checkHits(`${mode} scroll ${position}`);
            }
        }
        if (process.env.GEEKEZ_TEST_PACKAGED_SMOKE === '1') { finish(); return; }
        await js("window.profileStore.viewMode = 'list'");
        for (const theme of ['geek', 'light', 'dark', 'tech-gray']) {
            for (const language of ['cn', 'en']) {
                await js(`window.uiStore.setTheme(${JSON.stringify(theme)}, false);window.uiStore.setLanguage(${JSON.stringify(language)}, false)`);
                await scrollList(420);
                await checkHits(`${theme} ${language} scrolled`);
            }
        }
        for (const zoom of [0.8, 1.25, 1.5, 1]) {
            win.webContents.setZoomFactor(zoom);
            await pause(200);
            await checkHits(`zoom ${zoom}`);
        }
        for (const size of [[900, 600], [1200, 800]]) {
            win.setSize(...size);
            await pause(200);
            await checkHits(`size ${size.join('x')}`);
        }
        win.maximize(); await pause(250); await checkHits('maximized while scrolled');
        win.unmaximize(); await pause(250); await checkHits('restored while scrolled');
        win.minimize(); await pause(200); win.restore(); await pause(250); await checkHits('minimized and restored');
        win.close(); await pause(250);
        assert.equal(win.isDestroyed(), false);
        assert.equal(win.isVisible(), false);
        app.emit('activate'); await pause(250); await checkHits('close to tray and reopen');
        await js("window.profileStore.searchText = 'no-such-fixture'");
        await checkHits('empty search');
        await js("window.profileStore.searchText = '';window.profileStore.selectedTag = 'group-a'");
        await scrollList(420); await checkHits('filtered list');
        await js("window.profileStore.selectedTag = ''");
        await scrollList(0);
        await click('.batch-checkbox');
        assert.equal(await js('window.profileStore.selectedIds.length'), 1);
        results.push({ label: 'checkbox receives pointer input' });
        await js("localStorage.setItem('geekez_watermark_style','enhanced')");
        await click('.profile-item .actions button');
        assert.deepEqual(launch, { id: fixtures[0].id, watermark: 'off' });
        results.push({ label: 'launch control and legacy watermark cache', watermark: launch.watermark });
        await click('[title="Settings"]');
        assert.equal(await js('window.uiStore.settingsModalVisible'), true);
        await js('window.uiStore.settingsModalVisible = false');
        results.push({ label: 'settings receives pointer input' });

        const modalFlags = ['addModalVisible','editModalVisible','proxyModalVisible','settingsModalVisible','helpModalVisible',
            'exportModalVisible','exportSelectModalVisible','passwordModalVisible','subEditModalVisible',
            'confirmModalVisible','alertModalVisible','inputModalVisible','progressModalVisible','batchAddProxyModalVisible'];
        await js(`window.uiStore.currentEditId = ${JSON.stringify(fixtures[0].id)}`);
        for (const flag of modalFlags) {
            await js(`window.uiStore[${JSON.stringify(flag)}] = true`);
            await pause(200);
            const visible = await js(`Array.from(document.querySelectorAll('.modal-overlay')).some(node => getComputedStyle(node).display !== 'none')`);
            assert.equal(visible, true, `${flag} opened`);
            await checkHits(`${flag} open`, true);
            await js("document.querySelectorAll('.modal-body,.sync-dialog-body,#settingsContent,.proxy-list-container').forEach(node => node.scrollTop = 100000)");
            await checkHits(`${flag} scrolled`, true);
            await js(`window.uiStore[${JSON.stringify(flag)}] = false`);
        }
        await js("window.uiStore.settingsModalVisible = true;window.settingsStore.setTab('advanced')");
        await pause(250);
        await js("document.querySelectorAll('details').forEach(node => node.open = true);document.querySelector('#settingsContent').scrollTop = 100000");
        await checkHits('expanded advanced settings scrolled', true);
        // Open the actual teleported history dialog with synthetic IPC results;
        // never connect a test to a user's WebDAV server.
        ipcMain.removeHandler('config-sync-history');
        ipcMain.handle('config-sync-history', () => ({ success: true, data: Array.from({ length: 32 }, (_, i) => ({
            id: `test-version-${i}`, at: '2026-01-01T00:00:00Z', profileCount: i + 1, device: 'test-device', current: i === 0
        })) }));
        await js(`(() => {
            document.querySelector('.webdav-settings').open = true;
            const button = document.querySelector('.webdav-settings button[title="' + window.t('syncHistory') + '"]');
            button.disabled = false;
            button.click();
        })()`);
        await pause(300);
        assert.equal(await js("!!document.querySelector('.sync-dialog-overlay')"), true);
        await js("document.querySelector('.sync-dialog-body').scrollTop = 800");
        await checkHits('nested WebDAV history scrolled', true);
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
        await pause(200);
        assert.equal(await js("!!document.querySelector('.sync-dialog-overlay')"), false);
        results.push({ label: 'nested history closes with Escape' });
        for (const tab of ['extensions', 'advanced', 'default-bookmarks', 'default-passwords']) {
            await js(`window.settingsStore.setTab(${JSON.stringify(tab)})`);
            await pause(200);
            await js("document.querySelector('#settingsContent').scrollTop = 100000");
            await checkHits(`settings tab ${tab} scrolled`, true);
        }
        for (const style of ['enhanced', 'banner', 'off']) {
            await js(`window.settingsStore.saveWatermarkStyle(${JSON.stringify(style)})`);
            await js('window.settingsStore.loadSettings()');
            assert.equal(await js('window.settingsStore.watermarkStyle'), style);
        }
        results.push({ label: 'explicit watermark preferences persist' });
        await js('window.uiStore.settingsModalVisible = false');
        await scrollList(420);
        await checkHits('after all dialogs closed');
        const { stdout: dragOutput } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', path.join(__dirname, 'drag-window.ps1'), '-WindowHandle', win.getNativeWindowHandle().readBigUInt64LE().toString()],
            { windowsHide: true, timeout: 15000 });
        const drag = JSON.parse(dragOutput.trim());
        assert.equal(drag.ActualMouseDragPassed, true);
        results.push({ label: 'actual Windows mouse drag after scrolling', ...drag });
        fs.writeFileSync(path.join(output, 'scrolled-window.png'), (await win.webContents.capturePage()).toPNG());
        const beforeReload = JSON.parse(fs.readFileSync(path.join(profile, 'BrowserProfiles/profiles.json'), 'utf8'));
        assert.equal(beforeReload.length, fixtures.length);
        assert.deepEqual(beforeReload.map(item => item.id), fixtures.map(item => item.id));
        await new Promise(resolve => { win.webContents.once('did-finish-load', resolve); win.webContents.reload(); });
        await pause(2500);
        await scrollList(420);
        await checkHits('renderer reload then scroll');
        assert.equal(await js('window.settingsStore.watermarkStyle'), 'off');
        assert.equal(errors.length, 0, `renderer errors: ${errors.join('; ')}`);
        finish();
    } catch (error) { finish(error); }
});
