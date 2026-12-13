const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const { loadFunctions } = require('../test-support/load-functions.cjs');

const base = 'https://cs.rin.ru/forum/';

function context(t, html = '', url = 'viewtopic.php?t=42') {
    const dom = new JSDOM(html, { url: base + url, pretendToBeVisual: true });
    t.after(() => dom.window.close());
    return {
        window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser,
        Event: dom.window.Event, URL, URLSearchParams, console,
        FORUM_BASE_URL: base, options: {}, rinText: value => value,
    };
}

test('loading indicator reference-counts requests and respects its option', t => {
    const ctx = context(t);
    ctx.options.display_ajax_loader = true;
    ctx.getBundledImage = () => 'loading.gif';
    loadFunctions(ctx, ['showAjaxLoader']);
    ctx.showAjaxLoader(true); ctx.showAjaxLoader(true); ctx.showAjaxLoader(false);
    assert.equal(ctx.document.getElementById('ajaxload').hidden, false);
    ctx.showAjaxLoader(false);
    assert.equal(ctx.document.getElementById('ajaxload').hidden, true);
});

test('external requests reject network and HTTP failures as Error objects', async t => {
    for (const kind of ['network', 'http']) {
        const ctx = context(t);
        ctx.GM_xmlhttpRequest = request => kind === 'network' ? request.onerror({ status: 0 }) : request.onload({ status: 503 });
        loadFunctions(ctx, ['requestExternalText']);
        await assert.rejects(ctx.requestExternalText('https://store.steampowered.com/app/1/'), error =>
            error instanceof Error && (kind === 'network' ? /Network request failed/.test(error.message) : /HTTP 503/.test(error.message)));
    }
});

test('SCS filtering, topic link targets and unread-message coloring use structural metadata', t => {
    const ctx = context(t, '<div id="pageheader"><a class="titles" href="./viewforum.php?f=14">Forum</a></div>' +
        '<table><tr id="topic"><td><a class="topictitle" href="./viewtopic.php?t=42"><img src="./styles/topic_tags/scs_on.png">Game</a></td>' +
        '<td><a href="./viewtopic.php?t=42&p=99#p99">Last</a></td></tr></table>' +
        '<a id="messages" href="./ucp.php?i=pm&folder=inbox">2 new messages</a>');
    ctx.SELECTORS = { NEW_MESSAGES: '#messages' };
    ctx.options = { hide_scs: 2, apply_in_scs: false, change_topic_link: 2, colorize_new_messages: true };
    loadFunctions(ctx, ['hideScs', 'changeTopicLink', 'changeColorOfNewMessage']);
    ctx.hideScs(); ctx.changeTopicLink(); ctx.changeColorOfNewMessage();
    assert.equal(ctx.document.getElementById('topic').style.display, 'none');
    assert.equal(new URL(ctx.document.querySelector('.topictitle').href).searchParams.get('p'), '99');
    assert.equal(ctx.document.getElementById('messages').style.color, 'red');
});

test('profile previews bind only native profile routes', t => {
    const ctx = context(t, '<a id="profile" class="postlink" href="./memberlist.php?mode=viewprofile&u=7">Alice</a>' +
        '<a class="postlink" href="https://example.org/memberlist.php?mode=viewprofile&u=8">Fake</a>');
    ctx.options.profile_preview = true;
    const calls = [];
    ctx.previewElement = (...args) => calls.push(args);
    loadFunctions(ctx, ['setupProfilePreview']);
    ctx.setupProfilePreview();
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0][1]).searchParams.get('u'), '7');
});

test('Steam user tags clear a failed pending state and can retry successfully', async t => {
    const ctx = context(t, '<div class="postbody"><a href="https://store.steampowered.com/app/892970/">Store</a>' +
        '<strong>Genre(s):</strong><br></div>');
    ctx.options.add_users_tag = true;
    ctx.getSteamAppId = () => '892970';
    let attempts = 0;
    ctx.requestExternalText = async () => {
        if (++attempts === 1) throw new Error('offline');
        return '<div class="glance_tags"><a class="app_tag">Survival</a><a class="app_tag">Co-op</a></div>';
    };
    loadFunctions(ctx, ['addUsersTag']);
    const body = ctx.document.querySelector('.postbody');
    ctx.addUsersTag();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(body.dataset.rinSteamTags, undefined);
    ctx.addUsersTag();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(body.dataset.rinSteamTags, 'done');
    assert.match(body.textContent, /Survival, Co-op/);
});

test('a failed friends-list request is not cached and succeeds on retry', async t => {
    const ctx = context(t);
    ctx.CONNECTED = true;
    ctx.FRIENDS_LIST = [];
    let attempts = 0;
    ctx.fetchForumDocument = async () => {
        if (++attempts === 1) throw new Error('offline');
        return new ctx.DOMParser().parseFromString('<div id="ucp"><select name="usernames[]"><option>Alice</option></select></div>', 'text/html');
    };
    loadFunctions(ctx, ['retrievesFriendsLists']);
    await ctx.retrievesFriendsLists();
    await ctx.retrievesFriendsLists();
    assert.equal(attempts, 2);
    assert.deepEqual(ctx.FRIENDS_LIST, ['Alice']);
});

test('quick quoting keeps one blank line between an existing draft and the quote', async t => {
    const ctx = context(t, '<form id="quick"><textarea name="message">Draft\n</textarea></form>' +
        '<a id="quote" href="./posting.php?mode=quote&p=123">Quote</a>');
    ctx.options.add_link_quote = false;
    ctx.quickReplyPanel = ctx.document.getElementById('quick');
    ctx.fetchForumDocument = async () => new ctx.DOMParser().parseFromString('<textarea name="message">[quote="A"]Hello[/quote]</textarea>', 'text/html');
    ctx.showActionFeedback = () => {};
    ctx.notifyRin = () => {};
    ctx.addLinkToQuote = value => value;
    loadFunctions(ctx, ['quotify']);
    ctx.quotify();
    ctx.document.getElementById('quote').dispatchEvent(new ctx.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(ctx.document.querySelector('textarea').value, 'Draft\n\n[quote="A"]Hello[/quote]');
});
