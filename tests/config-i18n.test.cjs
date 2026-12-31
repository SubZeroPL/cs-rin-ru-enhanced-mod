const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const html = readFileSync(join(__dirname, '..', 'config.html'), 'utf8');
const script = readFileSync(join(__dirname, '..', 'config.js'), 'utf8');
const css = readFileSync(join(__dirname, '..', 'config.css'), 'utf8');

function setup(t, { preview = false, connected = true, language = 'en' } = {}) {
    const dom = new JSDOM(html, { url: preview ? 'http://localhost:4181/config.html' : 'https://cs.rin.ru/forum/viewtopic.php?t=1', runScripts: 'outside-only', pretendToBeVisual: true });
    t.after(() => dom.window.close());
    const { window } = dom;
    const { document } = window;
    const root = document.getElementById('wholeWindow');
    document.documentElement.lang = language;
    if (!preview) root.dataset.rinInjected = 'true';
    if (connected) document.body.insertAdjacentHTML('beforeend', '<a href="./ucp.php?mode=logout&sid=abc">Выход</a>');
    else document.body.insertAdjacentHTML('beforeend', '<a href="./ucp.php?mode=login">Anmelden</a>');
    const messages = [];
    window.postMessage = (data, origin) => messages.push({ data, origin });
    window.eval(script);
    const api = window.RinEnhancedConfig;
    api.init();
    return { window, document, root, api, messages };
}

function change(ctx, id, value) {
    const field = ctx.document.getElementById(id);
    if (field.type === 'checkbox') field.checked = value;
    else field.value = value;
    field.dispatchEvent(new ctx.window.Event('input', { bubbles: true }));
    field.dispatchEvent(new ctx.window.Event('change', { bubbles: true }));
    return field;
}

function submit(ctx) {
    ctx.document.getElementById('rin-config-form').dispatchEvent(new ctx.window.Event('submit', { bubbles: true, cancelable: true }));
}

test('settings codes round-trip Unicode and search options without saving invalid imports', t => {
    const ctx = setup(t);
    ctx.api.open();
    change(ctx, 'mentioning', '[b]Привет %m[/b]');
    let code;
    ctx.window.prompt = (message, value) => { code = value; return null; };
    ctx.document.getElementById('rin-export').click();
    assert.match(code, /^RIN1\./);
    change(ctx, 'mentioning', 'different');
    ctx.window.prompt = () => code;
    ctx.document.getElementById('rin-import').click();
    assert.equal(ctx.document.getElementById('mentioning').value, '[b]Привет %m[/b]');
    ctx.window.prompt = () => 'RIN1.invalid';
    ctx.document.getElementById('rin-import').click();
    assert.equal(ctx.document.getElementById('mentioning').value, '[b]Привет %m[/b]');
    assert.match(ctx.document.getElementById('messages').textContent, /Invalid/);
});


test('settings are self-contained, vanilla and include one mention field plus all new options', t => {
    assert.doesNotMatch(script, /\bjQuery\b|\$\(/);
    assert.doesNotMatch(html, /on(?:click|change|keydown)\s*=|<script[^>]+https?:/i);
    assert.doesNotMatch(css, /@font-face|url\(https?:/i);
    const ctx = setup(t);
    for (const id of ['mentioning', 'ui_language', 'friend_buttons', 'dynamic_content', 'appid_redirect', 'scs_main_topic_link',
        'topic_preview_style', 'cover_view_mode']) {
        assert.equal(ctx.document.querySelectorAll('#' + id).length, 1);
    }
    assert.equal(ctx.document.querySelector('#mentioning').type, 'text');
    assert.equal(ctx.document.querySelector('#mention_author_template, #mention_post_template'), null);
    assert.ok(ctx.document.querySelector('#configButton svg'));
    assert.ok(ctx.document.querySelector('#rin-config-close svg'));
    assert.ok(ctx.document.querySelector('.rin-help-link svg'));
    assert.equal(ctx.document.querySelector('[data-originalValue]'), null);
    const previews = ctx.document.getElementById('rin-preview-settings');
    assert.ok(previews.querySelector('#previews_enabled'));
    for (const id of ['previews_enabled', 'topic_preview', 'post_preview', 'profile_preview', 'topic_preview_timeout']) {
        assert.ok(previews.contains(ctx.document.getElementById(id)), id);
    }
});

test('Russian covers every labeled text and language changes are immediate and reversible', async t => {
    const ctx = setup(t, { language: 'ru-RU' });
    assert.equal(ctx.api.getLanguage(), 'ru');
    for (const element of ctx.root.querySelectorAll('[data-i18n]')) {
        assert.match(element.textContent, /[А-Яа-яЁё]/, element.dataset.i18n);
    }
    ctx.api.open();
    change(ctx, 'ui_language', 'en');
    assert.equal(ctx.root.lang, 'en');
    assert.equal(ctx.document.getElementById('rin-settings-title').textContent, 'Settings');
    ctx.api.close();
    assert.equal(ctx.document.getElementById('ui_language').value, 'auto');
    assert.equal(ctx.root.lang, 'ru');
    ctx.document.documentElement.lang = 'en';
    await new Promise(resolve => ctx.window.setTimeout(resolve, 0));
    assert.equal(ctx.root.lang, 'en');
    ctx.document.documentElement.removeAttribute('lang');
    ctx.document.documentElement.setAttribute('xml:lang', 'ru');
    await new Promise(resolve => ctx.window.setTimeout(resolve, 0));
    assert.equal(ctx.root.lang, 'ru');
});

test('saving sends only changed values with the original types, once, and never reloads', t => {
    const ctx = setup(t);
    ctx.api.init();
    ctx.window.eval(script);
    ctx.api.open();
    submit(ctx);
    assert.equal(ctx.messages.filter(message => message.data.type === 'rin-enhanced:config').length, 0);
    change(ctx, 'mentioning', '');
    change(ctx, 'friend_buttons', false);
    change(ctx, 'topic_preview_timeout', '8');
    change(ctx, 'searchSubforums', false);
    change(ctx, 'sortOrderBy', 'a');
    submit(ctx);
    assert.equal(ctx.messages.length, 1);
    const payload = JSON.parse(JSON.stringify(ctx.messages[0].data));
    assert.deepEqual(payload, { type: 'rin-enhanced:config', options: { mentioning: '', friend_buttons: false,
        topic_preview_timeout: 8, special_search_parameter: { searchSubforums: false, sortOrderBy: 'a' } } });
    assert.equal(ctx.messages[0].origin, 'https://cs.rin.ru');
    assert.equal(ctx.window.location.pathname, '/forum/viewtopic.php');
    assert.equal(ctx.root.hidden, true);
    ctx.api.open();
    submit(ctx);
    assert.equal(ctx.messages.length, 1);
});

test('preview style and fractional delay are saved through the existing settings dialog', t => {
    const ctx = setup(t);
    ctx.api.open();
    change(ctx, 'topic_preview', true);
    change(ctx, 'topic_preview_style', 'steam');
    change(ctx, 'cover_view_mode', 'grid');
    change(ctx, 'topic_preview_timeout', '0.05');
    submit(ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.messages[0].data)), {
        type: 'rin-enhanced:config', options: {
            topic_preview: true, topic_preview_style: 'steam', cover_view_mode: 'grid', topic_preview_timeout: 0.05,
        },
    });
});

test('dependent settings are grouped as trees and AppID redirect follows enhanced search', t => {
    const ctx = setup(t);
    const special = ctx.document.getElementById('special_search');
    const appId = ctx.document.getElementById('appid_redirect');
    const searchChildren = special.closest('.rin-setting').nextElementSibling;
    assert.ok(searchChildren.classList.contains('rin-setting-children'));
    assert.equal(searchChildren.querySelectorAll('[data-search-option]').length, 9);
    assert.equal(searchChildren.contains(appId), true);
    assert.equal(appId.closest('.rin-setting-children'), searchChildren);
    change(ctx, 'special_search', false);
    assert.ok([...searchChildren.querySelectorAll('[data-search-option]')].every(input => input.disabled));
    assert.equal(appId.disabled, true);
    change(ctx, 'special_search', true);
    assert.ok([...searchChildren.querySelectorAll('[data-search-option]:not([need-connected])')].every(input => !input.disabled));

    const previewChildren = ctx.document.getElementById('rin-preview-children');
    change(ctx, 'previews_enabled', false);
    assert.ok([...previewChildren.querySelectorAll('[data-option]')].every(input => input.disabled));
    change(ctx, 'previews_enabled', true);
    assert.equal(ctx.document.getElementById('topic_preview').disabled, false);
    assert.equal(ctx.document.getElementById('post_preview').disabled, false);
    assert.equal(ctx.document.getElementById('profile_preview').disabled, false);
    assert.equal(ctx.document.getElementById('topic_preview_timeout').disabled, false);

    const topicChildren = ctx.document.getElementById('topic_preview').closest('.rin-setting').nextElementSibling;
    assert.ok(topicChildren.classList.contains('rin-setting-children'));
    assert.ok(ctx.document.getElementById('cover_view_mode').closest('#rin-topic-style-children'));
    assert.ok(ctx.document.getElementById('topic_preview_option').closest('#rin-topic-style-children'));
    change(ctx, 'topic_preview', true);
    change(ctx, 'topic_preview_style', 'forum');
    assert.equal(ctx.document.getElementById('topic_preview_option').disabled, false);
    assert.equal(ctx.document.getElementById('cover_view_mode').disabled, true);
    change(ctx, 'topic_preview_style', 'steam');
    assert.equal(ctx.document.getElementById('topic_preview_option').disabled, true);
    assert.equal(ctx.document.getElementById('cover_view_mode').disabled, false);
    assert.ok(ctx.document.getElementById('dynamic_content').closest('.rin-setting-children'));
    assert.ok(ctx.document.getElementById('apply_in_scs').closest('.rin-setting-children'));

    for (const childrenId of ['rin-dynamic-children', 'rin-preview-children', 'rin-topic-preview-children',
        'rin-topic-style-children', 'rin-scs-filter-children', 'rin-search-children']) {
        const children = ctx.document.getElementById(childrenId);
        const toggle = ctx.document.querySelector(`[aria-controls="${childrenId}"]`);
        assert.ok(toggle, childrenId);
        toggle.click();
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(children.hidden, true);
        toggle.click();
        assert.equal(toggle.getAttribute('aria-expanded'), 'true');
        assert.equal(children.hidden, false);
    }
});

test('AppID redirect is opt-in, depends on enhanced search, migrates the old option and saves a boolean', t => {
    const ctx = setup(t, { connected: false });
    ctx.api.setOptions({ special_search: false });
    const field = ctx.document.getElementById('appid_redirect');
    assert.equal(field.checked, false);
    assert.equal(field.disabled, true);
    assert.equal(field.closest('[role="tabpanel"]').id, 'rin-panel-search');
    ctx.api.open();
    change(ctx, 'special_search', true);
    change(ctx, 'appid_redirect', true);
    submit(ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.messages[0].data)), {
        type: 'rin-enhanced:config', options: { special_search: true, appid_redirect: true },
    });
    ctx.api.setOptions({ special_search: false, appid_search: true });
    assert.equal(field.checked, true);
    assert.equal(field.disabled, true);
    assert.equal(ctx.document.getElementById('special_search').checked, false);
    ctx.api.open();
    change(ctx, 'special_search', true);
    change(ctx, 'appid_redirect', false);
    submit(ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.messages[1].data)), {
        type: 'rin-enhanced:config', options: { special_search: true, appid_redirect: false },
    });
});

test('the SCS main-topic link is enabled by default and can be disabled', t => {
    const ctx = setup(t);
    const field = ctx.document.getElementById('scs_main_topic_link');
    assert.equal(field.checked, true);
    assert.equal(field.closest('[role="tabpanel"]').id, 'rin-panel-reading');
    ctx.api.open();
    change(ctx, 'scs_main_topic_link', false);
    submit(ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.messages[0].data)), {
        type: 'rin-enhanced:config', options: { scs_main_topic_link: false },
    });
});

test('cancel and Escape restore fields, focus and the page scroll state', t => {
    const ctx = setup(t);
    const trigger = ctx.document.getElementById('configButton');
    ctx.document.body.style.overflow = 'auto';
    trigger.focus();
    trigger.click();
    const initial = ctx.document.getElementById('mentioning').value;
    change(ctx, 'mentioning', 'Discard %m');
    ctx.document.getElementById('rin-config-cancel').click();
    assert.equal(ctx.document.getElementById('mentioning').value, initial);
    assert.equal(ctx.document.activeElement, trigger);
    assert.equal(ctx.document.body.style.overflow, 'auto');
    trigger.click();
    change(ctx, 'ui_language', 'ru');
    ctx.document.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(ctx.root.hidden, true);
    assert.equal(ctx.document.getElementById('ui_language').value, 'auto');
    assert.equal(ctx.messages.filter(message => message.data.type === 'rin-enhanced:config').length, 0);
});

test('focus remains in the dialog and keyboard tabs select their corresponding panels', t => {
    const ctx = setup(t);
    ctx.api.open();
    const first = ctx.document.getElementById('rin-config-close');
    first.focus();
    ctx.document.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    assert.equal(ctx.document.activeElement.id, 'rin-config-cancel');
    ctx.document.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assert.equal(ctx.document.activeElement, first);
    const tab = ctx.document.getElementById('rin-tab-general');
    tab.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    assert.equal(ctx.document.getElementById('rin-panel-reading').hidden, false);
    assert.equal(ctx.document.getElementById('rin-panel-general').hidden, true);
    assert.equal(ctx.document.activeElement.id, 'rin-tab-reading');
});

test('account detection ignores translated text and dependent controls retain their values', t => {
    const loggedIn = setup(t, { connected: true });
    assert.equal(loggedIn.document.getElementById('friend_buttons').disabled, false);
    change(loggedIn, 'dynamic_function', false);
    assert.equal(loggedIn.document.getElementById('dynamic_content').disabled, true);
    assert.equal(loggedIn.document.getElementById('dynamic_content').checked, true);
    assert.equal(Object.hasOwn(loggedIn.api.getChanges(), 'dynamic_content'), false);
    const loggedOut = setup(t, { connected: false });
    assert.equal(loggedOut.document.getElementById('friend_buttons').disabled, true);
    assert.equal(loggedOut.document.getElementById('rin-login-note').hidden, false);
    assert.equal(loggedOut.document.getElementById('infinite_scrolling').disabled, false);
});

test('local preview opens automatically and saves only to its dedicated browser storage', t => {
    const ctx = setup(t, { preview: true });
    assert.equal(ctx.root.hidden, false);
    assert.equal(ctx.root.dataset.rinPreview, 'true');
    assert.equal(ctx.document.getElementById('rin-preview-badge').hidden, false);
    change(ctx, 'ui_language', 'ru');
    change(ctx, 'mentioning', 'Preview %m');
    submit(ctx);
    assert.equal(ctx.messages.length, 0);
    const stored = JSON.parse(ctx.window.localStorage.getItem('rin-enhanced:config-preview:v1'));
    assert.equal(stored.ui_language, 'ru');
    assert.equal(stored.mentioning, 'Preview %m');
    assert.equal(ctx.window.localStorage.length, 1);
    assert.equal(ctx.root.hidden, false);
});
