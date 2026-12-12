const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const code = readFileSync(join(__dirname, '../src/game-previews.js'), 'utf8');
const base = 'https://cs.rin.ru/forum/';

function setup(t, { forum = '10', style = 'cover', mode = 'list', previewsEnabled = true } = {}) {
    const dom = new JSDOM('<table id="topics"><tbody><tr><td><a class="topictitle" href="./viewtopic.php?f=' + forum + '&t=42">[Info] Valheim</a></td></tr></tbody></table>', {
        url: `${base}viewforum.php?f=${forum}`, pretendToBeVisual: true,
    });
    t.after(() => dom.window.close());
    const { window } = dom;
    const topic = new window.DOMParser().parseFromString(
        '<table><tr><td><div class="postbody"><a href="https://store.steampowered.com/app/892970/">Steam</a></div></td></tr></table>',
        'text/html');
    const requests = [];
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
        GM_getValue: () => ({}), GM_setValue: () => {}, GM_addStyle: () => {},
        rinText: value => value,
    };
    vm.createContext(context);
    vm.runInContext(code, context);
    return { ...context, requests };
}

const flush = async () => {
    for (let index = 0; index < 8; index++) await new Promise(resolve => setImmediate(resolve));
};

test('Steam preview styles only take over game forums 10 and 22', t => {
    for (const forum of ['10', '22']) assert.equal(setup(t, { forum }).setupGameTopicPreviews(), true);
    assert.equal(setup(t, { forum: '14' }).setupGameTopicPreviews(), false);
    assert.equal(setup(t, { forum: '10', style: 'forum' }).setupGameTopicPreviews(), false);
    assert.equal(setup(t, { forum: '10', previewsEnabled: false }).setupGameTopicPreviews(), false);
});

test('cover list mode is configured by the Enhanced menu and lazily renders Steam data', async t => {
    const ctx = setup(t);
    assert.equal(ctx.setupGameTopicPreviews(), true);
    const row = ctx.document.querySelector('tr');
    const card = ctx.document.querySelector('#rin-game-grid [data-topic-id="42"]');
    assert.ok(row.classList.contains('rin-game-source-row'));
    assert.equal(card.textContent, 'Valheim');
    assert.equal(ctx.document.querySelectorAll('#rin-game-grid').length, 1);
    card.dispatchEvent(new ctx.window.MouseEvent('mouseenter'));
    await flush();
    assert.equal(card.querySelector('.rin-game-preview-title').textContent, 'Valheim');
    assert.match(card.textContent, /90%/);
    assert.match(card.textContent, /Survival/);
    assert.equal(ctx.requests.some(url => url.includes('/api/storesearch/')), false, 'the first post AppID is preferred');
    assert.equal(ctx.requests.filter(url => url.includes('/api/appdetails')).length, 1);
    ctx.setupGameTopicPreviews();
    assert.equal(ctx.document.querySelectorAll('#rin-game-grid [data-topic-id="42"]').length, 1);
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
