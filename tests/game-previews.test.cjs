const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const code = readFileSync(join(__dirname, '../src/game-previews.js'), 'utf8');
const base = 'https://cs.rin.ru/forum/';

function setup(t, { forum = '10', style = 'steam', mode = 'list', previewsEnabled = true, gameFound = true, title = '[Info] Valheim' } = {}) {
    const dom = new JSDOM('<table id="topics"><tbody><tr><td><a class="topictitle" href="./viewtopic.php?f=' + forum + '&t=42"></a></td></tr></tbody></table>', {
        url: `${base}viewforum.php?f=${forum}`, pretendToBeVisual: true,
    });
    t.after(() => dom.window.close());
    const { window } = dom;
    window.document.querySelector('.topictitle').textContent = title;
    const topic = new window.DOMParser().parseFromString(
        `<table><tr><td><div class="postbody">${gameFound ? '<a href="https://store.steampowered.com/app/892970/">Steam</a>' : 'Forum announcement'}</div></td></tr></table>`,
        'text/html');
    const requests = [];
    const previewCalls = [];
    const context = {
        window, document: window.document, navigator: window.navigator, Event: window.Event,
        URL, URLSearchParams, console, Date, Promise, Map, Set, WeakMap,
        setTimeout: window.setTimeout.bind(window), clearTimeout: window.clearTimeout.bind(window),
        options: { previews_enabled: previewsEnabled, topic_preview: true, topic_preview_style: style, cover_view_mode: mode, topic_preview_timeout: 0 },
        forumLink(value, file) {
            try {
                const url = new URL(value, base);
                return url.origin === 'https://cs.rin.ru' && url.pathname === `/forum/${file}` ? url : null;
            } catch { return null; }
        },
        getPosts: page => [...page.querySelectorAll('tr')],
        getSteamAppId: value => new URL(value).pathname.match(/\/app\/(\d+)/)?.[1] || null,
        fetchForumDocument: async () => topic,
        requestExternalText: async url => {
            requests.push(url);
            if (url.includes('/api/storesearch/')) return JSON.stringify({ items: gameFound ? [{ id: 892970, name: 'Valheim' }] : [] });
            if (url.includes('/api/appdetails')) return JSON.stringify({ 892970: { success: true, data: {
                name: 'Valheim', short_description: 'A brutal exploration game.',
                header_image: 'https://cdn.example/header.jpg', capsule_imagev5: 'https://cdn.example/cover.jpg',
                release_date: { date: '2 Feb, 2021' }, genres: [{ description: 'Survival' }], screenshots: [],
            } } });
            if (url.includes('/appreviews/')) return JSON.stringify({ query_summary: {
                total_reviews: 100, total_positive: 90, review_score_desc: 'Very Positive',
            } });
            throw new Error(`Unexpected request: ${url}`);
        },
        GM_getValue: () => ({}), GM_setValue: () => {}, GM_addStyle: css => {
            const sheet = window.document.createElement('style');
            sheet.textContent = css;
            window.document.head.append(sheet);
        },
        previewElement: (...args) => previewCalls.push(args),
        getTopicPreviewLink: link => link.href,
        getTopicPreviewIndex: () => 0,
        rinText: value => value,
    };
    vm.createContext(context);
    vm.runInContext(code, context);
    return { ...context, runtime: context, requests, previewCalls };
}

const flush = async () => {
    for (let index = 0; index < 8; index++) await new Promise(resolve => setImmediate(resolve));
};

const waitFor = async predicate => {
    for (let index = 0; index < 50; index++) {
        if (predicate()) return;
        await new Promise(resolve => setImmediate(resolve));
    }
    assert.fail('Timed out waiting for the preview state');
};

test('Steam preview styles only take over game forums 10 and 22', t => {
    for (const forum of ['10', '22']) assert.equal(setup(t, { forum }).setupGameTopicPreviews(), true);
    assert.equal(setup(t, { forum: '14' }).setupGameTopicPreviews(), false);
    assert.equal(setup(t, { forum: '10', style: 'forum' }).setupGameTopicPreviews(), false);
    assert.equal(setup(t, { forum: '10', style: 'cover' }).setupGameTopicPreviews(), false);
    assert.equal(setup(t, { forum: '10', previewsEnabled: false }).setupGameTopicPreviews(), false);
});

test('Steam cover list mode is configured by the Enhanced menu and lazily renders Steam data', async t => {
    const ctx = setup(t);
    assert.equal(ctx.setupGameTopicPreviews(), true);
    const row = ctx.document.querySelector('tr:not(.rin-game-grid-holder)');
    const card = ctx.document.querySelector('#rin-game-grid [data-topic-id="42"]');
    assert.ok(row.classList.contains('rin-game-source-row'));
    assert.equal(card.textContent, 'Valheim');
    assert.equal(ctx.document.querySelectorAll('#rin-game-grid').length, 1);
    card.dispatchEvent(new ctx.window.MouseEvent('mouseenter'));
    await flush();
    assert.equal(card.querySelector('.rin-game-preview-title').textContent, 'Valheim');
    assert.match(card.textContent, /90%/);
    assert.match(card.textContent, /Survival/);
    assert.equal(card.querySelector('.rin-game-preview-description').textContent, 'A brutal exploration game.');
    assert.equal(ctx.requests.some(url => url.includes('/api/storesearch/')), false, 'the first post AppID is preferred');
    assert.equal(ctx.requests.filter(url => url.includes('/api/appdetails')).length, 1);
    ctx.setupGameTopicPreviews();
    assert.equal(ctx.document.querySelectorAll('#rin-game-grid [data-topic-id="42"]').length, 1);
});

test('cover grid balances the final rows instead of leaving a single card', t => {
    const ctx = setup(t, { mode: 'grid' });
    const grid = ctx.document.createElement('section');
    Object.defineProperty(grid, 'clientWidth', { value: 710, configurable: true });
    for (let index = 0; index < 10; index++) grid.append(ctx.document.createElement('article'));
    ctx.runtime.balanceGameGrid(grid);
    assert.match(grid.children[0].style.flex, /0\.25/);
    assert.match(grid.children[4].style.flex, /0\.333/);
    assert.equal(grid.children[4].style.flex, grid.children[9].style.flex);
});

test('rich Steam cards include details, review text and the expected actions', t => {
    const ctx = setup(t, { style: 'steam', mode: 'hover' });
    const card = ctx.renderSteamPreview({
        appId: '892970', name: 'Valheim', description: 'A brutal exploration game.',
        header: 'header.jpg', genres: ['Survival'], screenshots: [], year: '2021',
        review: { text: 'Very Positive', percent: 90, total: 100 },
        topicUrl: `${base}viewtopic.php?t=42`, steamUrl: 'https://store.steampowered.com/app/892970/',
        steamDbUrl: 'https://steamdb.info/app/892970/',
    });
    assert.match(card.textContent, /Very Positive/);
    assert.match(card.textContent, /A brutal exploration game/);
    assert.deepEqual([...card.querySelectorAll('.rin-steam-preview-actions a')].map(link => link.textContent),
        ['Open on Steam', 'SteamDB', 'Open topic']);
});

test('non-game topics fall back to the native forum preview in hover and grid modes', async t => {
    const hover = setup(t, { mode: 'hover', gameFound: false });
    hover.setupGameTopicPreviews();
    hover.document.querySelector('.topictitle').dispatchEvent(new hover.window.MouseEvent('mouseenter'));
    await waitFor(() => hover.previewCalls.length === 1);
    assert.equal(hover.previewCalls.length, 1);
    assert.equal(hover.document.getElementById('rin-game-preview').hidden, true);

    const grid = setup(t, { mode: 'grid', gameFound: false });
    grid.setupGameTopicPreviews();
    const row = grid.document.querySelector('tr:not(.rin-game-grid-holder)');
    grid.document.querySelector('.rin-game-grid-card').dispatchEvent(new grid.window.MouseEvent('mouseenter'));
    await waitFor(() => grid.previewCalls.length === 1);
    assert.equal(row.classList.contains('rin-game-source-row'), true);
    assert.ok(grid.document.getElementById('rin-game-grid'));
    assert.equal(grid.document.querySelector('.rin-game-grid-card').dataset.rinLoaded, 'native');
    assert.equal(grid.document.querySelector('.rin-game-grid-card').textContent, '[Info] Valheim');
    assert.equal(grid.previewCalls.length, 1);
    assert.equal(grid.requests.length, 0, 'grid fallback does not call Steam search or detail APIs');
});

test('announcements and stickies remain in native rows in every cover mode', t => {
    for (const mode of ['hover', 'list', 'grid']) {
        for (const icon of ['topic_announce.png', 'global_announce.png', 'global_unread.png', 'topic_sticky.png']) {
            const ctx = setup(t, { mode, title: 'Forum news' });
            const row = ctx.document.querySelector('tr');
            row.insertAdjacentHTML('afterbegin', '<td><img src="' + icon + '"></td>');
            ctx.setupGameTopicPreviews();
            assert.equal(row.classList.contains('rin-game-source-row'), false);
            assert.equal(ctx.document.querySelector('.rin-game-grid-card'), null);
            assert.equal(ctx.previewCalls.length, 1, 'native forum preview is bound');
            ctx.setupGameTopicPreviews();
            assert.equal(ctx.previewCalls.length, 1, 'binding is not duplicated');
            row.querySelector('a').dispatchEvent(new ctx.window.MouseEvent('mouseenter'));
            assert.equal(ctx.requests.length, 0);
        }
    }
});

test('Steam hover stays centered as its content changes and the pointer moves onto the card', async t => {
    const ctx = setup(t, { mode: 'hover' });
    let resolvePreview;
    ctx.runtime.loadGamePreview = () => new Promise(resolve => { resolvePreview = resolve; });
    ctx.setupGameTopicPreviews();
    const link = ctx.document.querySelector('.topictitle');
    link.dispatchEvent(new ctx.window.MouseEvent('mouseenter'));
    await waitFor(() => resolvePreview);
    const tip = ctx.document.getElementById('rin-game-preview');
    const style = ctx.window.getComputedStyle(tip);
    assert.equal(style.position, 'fixed');
    assert.equal(style.left, '50%');
    assert.equal(style.top, '50%');
    assert.equal(style.transform, 'translate(-50%, -50%)');
    assert.equal(style.maxHeight, '75vh');
    assert.equal(style.overflow, 'auto');
    link.dispatchEvent(new ctx.window.MouseEvent('mouseleave'));
    tip.dispatchEvent(new ctx.window.MouseEvent('mouseenter'));
    resolvePreview({ name: 'Valheim', genres: [], screenshots: [], review: { percent: null, text: '' } });
    await flush();
    assert.equal(tip.hidden, false);
    assert.equal(tip.querySelector('.rin-game-preview-title').textContent, 'Valheim');
    assert.equal(tip.style.left, '');
    assert.equal(tip.style.top, '');
});

test('leaving during an async Steam lookup always hides the loading tip', async t => {
    const ctx = setup(t, { mode: 'hover' });
    let resolveDetails;
    const details = new Promise(resolve => { resolveDetails = resolve; });
    const originalRequest = ctx.requestExternalText;
    ctx.runtime.requestExternalText = url => url.includes('/api/appdetails') ? details : originalRequest(url);
    ctx.setupGameTopicPreviews();
    const link = ctx.document.querySelector('.topictitle');
    link.dispatchEvent(new ctx.window.MouseEvent('mouseenter'));
    while (!resolveDetails || !ctx.document.getElementById('rin-game-preview')) await new Promise(resolve => setImmediate(resolve));
    assert.equal(ctx.document.getElementById('rin-game-preview').textContent, 'Loading...');
    link.dispatchEvent(new ctx.window.MouseEvent('mouseleave'));
    resolveDetails(JSON.stringify({ 892970: { success: true, data: {
        name: 'Valheim', short_description: '', header_image: '', capsule_imagev5: '',
        release_date: { date: '' }, genres: [], screenshots: [],
    } } }));
    await flush();
    assert.equal(ctx.document.getElementById('rin-game-preview').hidden, true);
});
