const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const { loadFunctions } = require('../test-support/load-functions.cjs');

function setup(t, origin) {
    const dom = new JSDOM('<input id="searchBar"><select id="searchScope"><option value="everywhere">Everywhere</option></select>' +
        '<select id="searchTerms"><option value="any">Any</option></select><input id="searchLocation" type="checkbox">' +
        '<input id="showAsPosts" type="checkbox"><input id="searchAuthor">', { url: `${origin}/forum/viewtopic.php?t=42` });
    t.after(() => dom.window.close());
    const location = { href: dom.window.location.href, search: '', pathname: '/forum/viewtopic.php', origin };
    const ctx = {
        document: dom.window.document, window: { location }, location, URL, URLSearchParams,
        FORUM_BASE_URL: `${origin}/forum/`, options: {
            appid_redirect: true,
            special_search_parameter: { searchSubforums: true, searchTopicLocation: 'all', sortResultsBy: 't',
                sortOrderBy: 'd', limitToPrevious: 0, returnFirst: 300 },
        },
        getSearchContext: () => ({ forumId: null, topicId: '42' }),
        notifyRin: () => assert.fail('numeric AppID redirect should not show a notification'),
    };
    loadFunctions(ctx, ['searchURL']);
    return ctx;
}

test('AppID redirects preserve every supported forum origin', t => {
    for (const origin of ['https://cs.rin.ru', 'http://csrinrutkb3tshptdctl5lyei4et35itl22qvk5ktdcat6aeavy6nhid.onion']) {
        const ctx = setup(t, origin);
        ctx.document.getElementById('searchBar').value = '570';
        ctx.searchURL();
        assert.equal(ctx.window.location.href, `${origin}/app/570`);
    }
});

test('invalid AppID-like values remain ordinary enhanced searches', t => {
    const ctx = setup(t, 'https://cs.rin.ru');
    ctx.document.getElementById('searchBar').value = '730 beta';
    ctx.searchURL();
    const result = new URL(ctx.window.location.href);
    assert.equal(result.pathname, '/forum/search.php');
    assert.equal(result.searchParams.get('keywords'), '730 beta');
});
