const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const path = require('node:path');

async function main() {
    const page = process.argv[2];
    if (!page) throw new Error('Provide the saved forum HTML path.');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rin-theme-'));
    const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
        '--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files',
        '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
    ], { windowsHide: true, stdio: 'ignore' });
    try {
        const portFile = path.join(profile, 'DevToolsActivePort');
        for (let attempt = 0; !fs.existsSync(portFile) && attempt < 100; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
        const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        const socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
        await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
        let sequence = 0;
        const pending = new Map();
        socket.addEventListener('message', event => {
            const message = JSON.parse(event.data);
            if (pending.has(message.id)) {
                pending.get(message.id)(message);
                pending.delete(message.id);
            }
        });
        const send = (method, params = {}) => new Promise(resolve => {
            const id = ++sequence;
            pending.set(id, resolve);
            socket.send(JSON.stringify({ id, method, params }));
        });
        await send('Page.enable');
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: pathToFileURL(path.resolve(page)).href });
        for (let attempt = 0; attempt < 100; attempt++) {
            const ready = await send('Runtime.evaluate', { expression: "document.readyState === 'complete' && !!document.querySelector('.row1')", returnByValue: true });
            if (ready.result?.result?.value) break;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        const source = fs.readFileSync('src/init.js', 'utf8');
        const functionSource = source.slice(source.indexOf('function applyForumTheme('), source.indexOf('\nif (options.script_enabled)'));
        for (const theme of ['ocean', 'forest', 'plum', 'amber', 'original']) {
            const result = await send('Runtime.evaluate', {
                expression: `(() => { ${functionSource}
                    applyForumTheme({forum_theme: ${JSON.stringify(theme)}});
                    return Object.fromEntries(['.bodyline','.tablebg','.cat','.catdiv','.row1','.row2','#wrapnav'].map(selector => {
                        const element = document.querySelector(selector);
                        const css = element && getComputedStyle(element);
                        return [selector, css && [css.backgroundColor, css.backgroundImage]];
                    }));
                })()`, returnByValue: true,
            });
            console.log(theme, JSON.stringify(result.result?.result?.value));
            const screenshot = await send('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(path.join(os.tmpdir(), `rin-theme-${theme}.png`), Buffer.from(screenshot.result.data, 'base64'));
        }
        socket.close();
    } finally {
        browser.kill();
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
