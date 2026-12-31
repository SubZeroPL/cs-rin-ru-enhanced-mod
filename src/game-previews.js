/* exported setupGameTopicPreviews */
/* eslint-disable no-undef */
// Compact integration inspired by the MIT-licensed GreasyFork scripts 560361 and 580613.
const GAME_PREVIEW_FORUMS = new Set(['10', '22']);
const GAME_PREVIEW_CACHE_KEY = 'rin-enhanced:game-previews:v1';
const GAME_PREVIEW_CACHE_TTL = 24 * 60 * 60 * 1000;
const GAME_PREVIEW_NOT_FOUND = 'RIN_GAME_PREVIEW_NOT_FOUND';
const gamePreviewBindings = new WeakMap();
const gamePreviewRequests = new Map();
let gamePreviewCache;
let gamePreviewTip;
let gamePreviewHovered = false;
let gamePreviewHideTimer;
let gamePreviewStylesAdded = false;
let gamePreviewActiveRequests = 0;
const gamePreviewQueue = [];

function gamePreviewForumId() {
    const current = forumLink(window.location.href, 'viewforum.php');
    const id = current?.searchParams.get('f');
    return GAME_PREVIEW_FORUMS.has(id) ? id : null;
}

function cleanGamePreviewTitle(value) {
    return String(value || '')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\s+(?:discussion|information|info|support)\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function gamePreviewSource(link) {
    if (!link?.matches?.('a.topictitle') || link.closest('.postbody, .quotecontent, .signature, #rin-topic-preview')) return null;
    const url = forumLink(link.getAttribute('href'), 'viewtopic.php');
    const topicId = url?.searchParams.get('t');
    const row = link.closest('tr');
    if (!row || !/^[1-9]\d*$/.test(topicId) || row.querySelector(':scope > th, :scope > td.cat')) return null;
    const rawTitle = link.textContent.trim();
    const title = cleanGamePreviewTitle(rawTitle);
    return title ? { link, row, topicId, title, rawTitle, url: url.href } : null;
}

function readGamePreviewCache() {
    if (gamePreviewCache) return gamePreviewCache;
    let stored = {};
    try { stored = GM_getValue(GAME_PREVIEW_CACHE_KEY, {}) || {}; } catch { stored = {}; }
    const now = Date.now();
    gamePreviewCache = new Map(Object.entries(stored).filter(([, record]) =>
        record && Number.isFinite(record.saved) && now - record.saved < GAME_PREVIEW_CACHE_TTL && record.data));
    return gamePreviewCache;
}

function saveGamePreviewCache() {
    const records = Array.from(readGamePreviewCache().entries())
        .sort((left, right) => right[1].saved - left[1].saved)
        .slice(0, 150);
    try { GM_setValue(GAME_PREVIEW_CACHE_KEY, Object.fromEntries(records)); } catch { /* Memory caching still works. */ }
}

function scheduleGamePreviewRequest(task) {
    return new Promise((resolve, reject) => {
        gamePreviewQueue.push({ task, resolve, reject });
        const pump = () => {
            while (gamePreviewActiveRequests < 3 && gamePreviewQueue.length) {
                const job = gamePreviewQueue.shift();
                gamePreviewActiveRequests++;
                Promise.resolve().then(job.task).then(job.resolve, job.reject).finally(() => {
                    gamePreviewActiveRequests--;
                    pump();
                });
            }
        };
        pump();
    });
}

async function requestGamePreviewJson(url) {
    return JSON.parse(await scheduleGamePreviewRequest(() => requestExternalText(url)));
}

function firstPostSteamAppId(page) {
    const firstPost = getPosts(page)[0]?.querySelector('.postbody');
    if (!firstPost) return null;
    const links = Array.from(firstPost.querySelectorAll('a[href]')).filter(link => !link.closest('.quotecontent'));
    for (const link of links) {
        const id = getSteamAppId(link.href, 'store.steampowered.com');
        if (id) return id;
    }
    return null;
}

async function searchSteamAppId(title) {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=english&cc=US`;
    const data = await requestGamePreviewJson(url);
    const items = Array.isArray(data.items) ? data.items : [];
    const normalized = cleanGamePreviewTitle(title).toLowerCase();
    const exact = items.find(item => cleanGamePreviewTitle(item.name).toLowerCase() === normalized);
    return String((exact || items[0])?.id || '') || null;
}

function reviewLabel(summary) {
    const total = Number(summary?.total_reviews || 0);
    const positive = Number(summary?.total_positive || 0);
    if (!total) return { text: rinText('No Steam reviews'), percent: null, total: 0 };
    const percent = Math.round(positive * 100 / total);
    return { text: summary.review_score_desc || `${percent}%`, percent, total };
}

async function fetchGamePreview(source) {
    let appId = null;
    try { appId = firstPostSteamAppId(await fetchForumDocument(source.url)); }
    catch (error) { console.warn('CS.RIN.RU Enhanced: topic AppID lookup failed', error); }
    if (!appId && source.allowSearch !== false) appId = await searchSteamAppId(source.title);
    if (!/^[1-9]\d*$/.test(appId || '')) {
        const error = new Error(rinText('Steam game not found'));
        error.code = GAME_PREVIEW_NOT_FOUND;
        throw error;
    }
    const [detailsResponse, reviewsResponse] = await Promise.all([
        requestGamePreviewJson(`https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&cc=US`),
        requestGamePreviewJson(`https://store.steampowered.com/appreviews/${appId}?json=1&language=all&purchase_type=all&num_per_page=0`)
            .catch(() => ({ query_summary: null })),
    ]);
    const details = detailsResponse?.[appId]?.data;
    if (!detailsResponse?.[appId]?.success || !details) throw new Error(rinText('Steam details unavailable'));
    const release = details.release_date?.date || '';
    const year = release.match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
    return {
        appId,
        name: details.name || source.title,
        description: details.short_description || '',
        header: details.header_image || '',
        cover: details.capsule_imagev5 || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900_2x.jpg`,
        fallbackCover: details.header_image || '',
        year,
        genres: Array.from(details.genres || [], item => item.description).filter(Boolean).slice(0, 6),
        screenshots: Array.from(details.screenshots || [], item => item.path_thumbnail || item.path_full).filter(Boolean).slice(0, 4),
        review: reviewLabel(reviewsResponse?.query_summary),
        steamUrl: `https://store.steampowered.com/app/${appId}/`,
        steamDbUrl: `https://steamdb.info/app/${appId}/`,
        topicUrl: source.url,
    };
}

function loadGamePreview(source) {
    const cached = readGamePreviewCache().get(source.topicId);
    if (cached) return Promise.resolve(cached.data);
    if (!gamePreviewRequests.has(source.topicId)) {
        const request = fetchGamePreview(source).then(data => {
            readGamePreviewCache().set(source.topicId, { saved: Date.now(), data });
            saveGamePreviewCache();
            return data;
        }).finally(() => gamePreviewRequests.delete(source.topicId));
        gamePreviewRequests.set(source.topicId, request);
    }
    return gamePreviewRequests.get(source.topicId);
}

function gamePreviewImage(src, alt, fallback = '') {
    const image = document.createElement('img');
    image.src = src;
    image.alt = alt;
    image.loading = 'lazy';
    if (fallback && fallback !== src) image.addEventListener('error', () => {
        if (image.src !== fallback) image.src = fallback;
    }, { once: true });
    return image;
}

function gamePreviewMeta(data) {
    const meta = document.createElement('div');
    meta.className = 'rin-game-preview-meta';
    if (data.year) {
        const year = document.createElement('span'); year.textContent = data.year; meta.append(year);
    }
    const app = document.createElement('button');
    app.type = 'button'; app.textContent = `AppID ${data.appId}`; app.title = rinText('Copy Steam AppID');
    app.addEventListener('click', () => navigator.clipboard?.writeText(data.appId));
    const database = document.createElement('a');
    database.href = data.steamDbUrl; database.target = '_blank'; database.rel = 'noopener'; database.textContent = 'SteamDB';
    meta.append(app, database);
    return meta;
}

function renderCoverPreview(data, topicLink = null, showDescription = false) {
    const card = document.createElement('article');
    card.className = 'rin-cover-preview-card';
    const target = document.createElement('a');
    target.href = topicLink || data.topicUrl;
    target.append(gamePreviewImage(data.cover, data.name, data.fallbackCover));
    const body = document.createElement('div');
    const title = document.createElement('a'); title.href = topicLink || data.topicUrl; title.className = 'rin-game-preview-title'; title.textContent = data.name;
    const review = document.createElement('div'); review.className = 'rin-game-preview-review';
    review.textContent = data.review.percent === null ? data.review.text : `${data.review.percent}% · ${data.review.total.toLocaleString()} reviews`;
    const tags = document.createElement('div'); tags.className = 'rin-game-preview-tags'; tags.textContent = data.genres.join(' · ');
    body.append(title, gamePreviewMeta(data));
    if (showDescription && data.description) {
        const description = document.createElement('p');
        description.className = 'rin-game-preview-description';
        description.textContent = data.description;
        body.append(description);
    }
    body.append(review, tags);
    card.append(target, body);
    return card;
}

function renderSteamPreview(data) {
    const card = document.createElement('article');
    card.className = 'rin-steam-preview-card';
    card.append(gamePreviewImage(data.header, data.name));
    const body = document.createElement('div'); body.className = 'rin-steam-preview-body';
    const title = document.createElement('a'); title.href = data.topicUrl; title.className = 'rin-game-preview-title'; title.textContent = data.name;
    const description = document.createElement('p'); description.textContent = data.description;
    const review = document.createElement('strong');
    review.className = 'rin-game-preview-review';
    review.textContent = data.review.percent === null ? data.review.text : `${data.review.text} · ${data.review.percent}% (${data.review.total.toLocaleString()})`;
    const tags = document.createElement('div'); tags.className = 'rin-game-preview-tags'; tags.textContent = data.genres.join(' · ');
    const media = document.createElement('div'); media.className = 'rin-steam-preview-media';
    data.screenshots.forEach(src => {
        const link = document.createElement('a'); link.href = src; link.target = '_blank'; link.rel = 'noopener';
        link.append(gamePreviewImage(src, data.name)); media.append(link);
    });
    const actions = document.createElement('div'); actions.className = 'rin-steam-preview-actions';
    for (const [label, href] of [[rinText('Open on Steam'), data.steamUrl], ['SteamDB', data.steamDbUrl], [rinText('Open topic'), data.topicUrl]]) {
        const action = document.createElement('a'); action.href = href; action.target = '_blank'; action.rel = 'noopener'; action.textContent = label; actions.append(action);
    }
    body.append(title, gamePreviewMeta(data), description, review, tags, media, actions);
    card.append(body);
    return card;
}

function ensureGamePreviewTip() {
    if (gamePreviewTip?.isConnected) return gamePreviewTip;
    gamePreviewTip = document.createElement('div');
    gamePreviewTip.id = 'rin-game-preview';
    gamePreviewTip.hidden = true;
    gamePreviewTip.addEventListener('mouseenter', () => {
        gamePreviewHovered = true;
        clearTimeout(gamePreviewHideTimer);
    });
    gamePreviewTip.addEventListener('mouseleave', () => {
        gamePreviewHovered = false;
        hideGamePreview();
    });
    document.body.append(gamePreviewTip);
    return gamePreviewTip;
}

function hideGamePreview(delay = 120) {
    clearTimeout(gamePreviewHideTimer);
    gamePreviewHideTimer = setTimeout(() => {
        gamePreviewHovered = false;
        if (gamePreviewTip) gamePreviewTip.hidden = true;
    }, delay);
}

function useNativeTopicPreview(source, replay = false) {
    gamePreviewBindings.set(source.link, 'forum');
    if (typeof previewElement !== 'function' || typeof getTopicPreviewLink !== 'function' || typeof getTopicPreviewIndex !== 'function') return false;
    const link = getTopicPreviewLink(source.link);
    if (!link) return false;
    previewElement(source.link, link, getTopicPreviewIndex);
    if (replay) source.link.dispatchEvent(new Event('mouseover', { bubbles: true }));
    return true;
}

function bindGamePreview(source, style) {
    const current = gamePreviewBindings.get(source.link);
    if (current === style) return;
    gamePreviewBindings.set(source.link, style);
    let timer;
    let active = false;
    source.link.addEventListener('mouseenter', () => {
        if (gamePreviewBindings.get(source.link) !== style) return;
        active = true;
        clearTimeout(gamePreviewHideTimer);
        clearTimeout(timer);
        timer = setTimeout(async () => {
            const tip = ensureGamePreviewTip();
            tip.className = `rin-game-preview rin-game-preview-${style}`;
            tip.textContent = rinText('Loading...');
            tip.hidden = false;
            try {
                const data = await loadGamePreview(source);
                if (!active && !gamePreviewHovered && document.activeElement !== source.link) { tip.hidden = true; return; }
                tip.replaceChildren(renderSteamPreview(data));
            } catch (error) {
                if (error.code === GAME_PREVIEW_NOT_FOUND && useNativeTopicPreview(source, active)) {
                    tip.hidden = true;
                    return;
                }
                if (!active && !gamePreviewHovered && document.activeElement !== source.link) { tip.hidden = true; return; }
                tip.textContent = error.message || rinText('Steam details unavailable');
            }
        }, Math.max(0, Number(options.topic_preview_timeout) || 0) * 1000);
    });
    source.link.addEventListener('mouseleave', () => {
        active = false;
        clearTimeout(timer);
        // Give the pointer time to reach the centered card and its links.
        hideGamePreview(400);
    });
    source.link.addEventListener('focus', () => source.link.dispatchEvent(new Event('mouseenter')));
    source.link.addEventListener('blur', () => { active = false; hideGamePreview(); });
}

function renderNativeGridCard(card, source) {
    const title = document.createElement('a');
    title.href = source.url;
    title.className = 'rin-game-preview-title';
    title.textContent = source.rawTitle || source.title;
    card.replaceChildren(title);
    card.dataset.rinLoaded = 'native';
    gamePreviewBindings.set(title, 'forum');
    if (typeof previewElement === 'function' && typeof getTopicPreviewLink === 'function' && typeof getTopicPreviewIndex === 'function') {
        const link = getTopicPreviewLink(source.link);
        if (link) previewElement(title, link, getTopicPreviewIndex);
    }
}

function isNativeGridTopic(source) {
    // Topic type icons identify announcements and stickies even on translated forums.
    const markers = Array.from(source.row.querySelectorAll('img, [class*="topic_"]'));
    return markers.some(element => /(?:announce|sticky|(?:^|[/_-])global(?:[_.-]|$))/i.test([
        element.getAttribute('src'), element.getAttribute('class'),
        element.getAttribute('alt'), element.getAttribute('title'),
    ].join(' '))) || /^(?:\[(?:global\s+announcement|announcement|sticky)\]|(?:global\s+announcement|announcement|sticky)\s*:)/i.test(source.rawTitle || '');
}

function loadGameGridCard(card, source) {
    if (card.dataset.rinLoaded) return;
    card.dataset.rinLoaded = 'pending';
    loadGamePreview(source).then(data => {
        if (card.isConnected) card.replaceChildren(renderCoverPreview(data, source.url, card.closest('.rin-game-grid-list') !== null));
        card.dataset.rinLoaded = 'done';
    }).catch(error => {
        if (error.code === GAME_PREVIEW_NOT_FOUND) {
            if (card.isConnected) renderNativeGridCard(card, source);
            return;
        }
        card.dataset.rinLoaded = 'error';
        card.textContent = error.message || rinText('Steam details unavailable');
    });
}

function observeGameGridCard(card, source) {
    if (typeof IntersectionObserver !== 'function') {
        card.addEventListener('mouseenter', () => loadGameGridCard(card, source), { once: true });
        return;
    }
    const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); loadGameGridCard(card, source); }
    }, { rootMargin: '500px' });
    observer.observe(card);
}

function setupGameGrid(root, mode) {
    const sources = Array.from(root.querySelectorAll('a.topictitle'), gamePreviewSource).filter(source => source && !isNativeGridTopic(source));
    if (!sources.length) return;
    let grid = document.getElementById('rin-game-grid');
    if (!grid) {
        grid = document.createElement('section');
        grid.id = 'rin-game-grid';
        const row = sources[0].row;
        const holder = document.createElement('tr');
        holder.className = 'rin-game-grid-holder';
        const cell = document.createElement('td');
        cell.colSpan = Math.max(1, Array.from(row.cells).reduce((total, item) => total + item.colSpan, 0));
        cell.append(grid);
        holder.append(cell);
        row.before(holder);
    }
    grid.className = `rin-game-grid rin-game-grid-${mode}`;
    for (const source of sources) {
        source.allowSearch = false;
        source.row.classList.add('rin-game-source-row');
        if (grid.querySelector(`[data-topic-id="${source.topicId}"]`)) continue;
        const card = document.createElement('article');
        card.className = 'rin-game-grid-card';
        card.dataset.topicId = source.topicId;
        const title = document.createElement('a'); title.href = source.url; title.textContent = source.title;
        card.append(title);
        grid.append(card);
        observeGameGridCard(card, source);
    }
    if (mode === 'grid') balanceGameGrid(grid);
}

function balanceGameGrid(grid) {
    function layout() {
        const cards = Array.from(grid.children);
        const width = grid.clientWidth;
        if (!width || !cards.length) return;
        const gap = 10;
        const capacity = Math.max(1, Math.floor((width + gap) / (170 + gap)));
        const rows = Math.ceil(cards.length / capacity);
        const base = Math.floor(cards.length / rows);
        const extra = cards.length % rows;
        let index = 0;
        for (let row = 0; row < rows; row++) {
            const count = base + (row < extra ? 1 : 0);
            for (let col = 0; col < count; col++) {
                cards[index++].style.flex = `0 0 calc((100% - ${gap * (count - 1)}px) / ${count})`;
            }
        }
    }
    layout();
    if (!grid.rinGridObserver && typeof ResizeObserver === 'function') {
        grid.rinGridObserver = new ResizeObserver(layout);
        grid.rinGridObserver.observe(grid);
    } else if (!grid.rinGridObserver && !grid.rinGridResize) {
        grid.rinGridResize = layout;
        window.addEventListener('resize', layout);
    }
}

function addGamePreviewStyles() {
    if (gamePreviewStylesAdded) return;
    gamePreviewStylesAdded = true;
    GM_addStyle(`
        #rin-game-preview {
            position:fixed;left:50%;top:50%;transform:translate(-50%, -50%);z-index:2147482000;
            max-width:min(620px,calc(100vw - 24px));max-height:75vh;overflow:auto;overflow-wrap:anywhere;
            padding:8px;border:1px solid #5c5c5c;background:#1c1c1c;color:#c1cccc;box-shadow:0 3px 14px #000b;box-sizing:border-box;
        }
        #rin-game-preview[hidden] { display:none; }
        .rin-cover-preview-card { display:grid;grid-template-columns:130px minmax(0,1fr);gap:10px;min-width:min(360px,calc(100vw - 42px)); }
        .rin-cover-preview-card > a > img { width:130px;height:195px;object-fit:cover;background:#111; }
        .rin-game-preview-title { display:block;margin-bottom:7px;color:#99d2f7!important;font:bold 14px/1.3 Verdana,sans-serif;text-decoration:none; }
        .rin-game-preview-meta,.rin-steam-preview-actions { display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:5px 0; }
        .rin-game-preview-meta button,.rin-game-preview-meta a,.rin-steam-preview-actions a { border:0;background:transparent;color:#9fcbe8!important;font:11px Verdana,sans-serif;text-decoration:underline;cursor:pointer;padding:0; }
        .rin-game-preview-review { display:block;margin:6px 0;color:#a8d59b; }
        .rin-game-preview-tags { color:#aaa;font-size:11px;line-height:1.5; }
        .rin-game-preview-description { margin:6px 0;color:#c6c6c6;font:12px/1.45 Verdana,sans-serif; }
        .rin-steam-preview-card > img { display:block;width:100%;max-height:230px;object-fit:cover; }
        .rin-steam-preview-body { padding:9px 5px 3px; }
        .rin-steam-preview-body p { margin:7px 0;line-height:1.45; }
        .rin-steam-preview-media { display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:8px; }
        .rin-steam-preview-media img { display:block;width:100%;height:64px;object-fit:cover; }
        #rin-game-grid { margin:8px 0 14px; }
        .rin-game-grid-grid { display:flex;flex-wrap:wrap;gap:10px; }
        .rin-game-grid-grid > .rin-game-grid-card { min-width:0;flex:0 0 170px; }
        .rin-game-grid-list { display:grid;grid-template-columns:1fr;gap:6px; }
        .rin-game-source-row { display:none!important; }
        .rin-game-grid-card { min-height:80px;padding:7px;border:1px solid #454545;background:#202020;box-sizing:border-box; }
        .rin-game-grid-card > .rin-cover-preview-card { min-width:0;grid-template-columns:110px minmax(0,1fr); }
        .rin-game-grid-card > .rin-cover-preview-card > a > img { width:110px;height:165px; }
        .rin-game-grid-grid .rin-game-grid-card > .rin-cover-preview-card { display:block; }
        .rin-game-grid-grid .rin-game-grid-card > .rin-cover-preview-card > a > img { width:100%;height:auto;aspect-ratio:2/3; }
        @media(max-width:520px){.rin-cover-preview-card{grid-template-columns:95px minmax(0,1fr)}.rin-cover-preview-card>a>img{width:95px;height:143px}.rin-steam-preview-media{grid-template-columns:repeat(2,1fr)}}
    `);
}

function setupGameTopicPreviews(root = document) {
    const style = options.topic_preview_style;
    if (options.previews_enabled === false || !options.topic_preview || style !== 'steam' || !gamePreviewForumId()) return false;
    addGamePreviewStyles();
    const sources = Array.from(root.querySelectorAll('a.topictitle'), gamePreviewSource).filter(Boolean);
    for (const source of sources.filter(isNativeGridTopic)) {
        if (gamePreviewBindings.get(source.link) === 'forum') continue;
        const link = getTopicPreviewLink(source.link);
        if (link) {
            gamePreviewBindings.set(source.link, 'forum');
            previewElement(source.link, link, getTopicPreviewIndex);
        }
    }
    if (['list', 'grid'].includes(options.cover_view_mode)) {
        setupGameGrid(root, options.cover_view_mode);
        return true;
    }
    sources.filter(source => !isNativeGridTopic(source))
        .forEach(source => bindGamePreview(source, style));
    return true;
}

/* eslint-enable no-undef */
