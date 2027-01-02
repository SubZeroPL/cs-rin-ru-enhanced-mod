const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM, ResourceLoader } = require('jsdom');
const { loadFunctions } = require('../test-support/load-functions.cjs');

test('bundled settings never resolve standalone assets against the forum', t => {
    const requests = [];
    const loader = new class extends ResourceLoader {
        fetch(url) { requests.push(url); return null; }
    }();
    const dom = new JSDOM('<!doctype html><body></body>', {
        url: 'https://cs.rin.ru/forum/viewtopic.php?t=1', resources: loader,
    });
    t.after(() => dom.window.close());
    const context = loadFunctions({}, ['getBundledConfig']);
    const { html } = context.getBundledConfig();
    const parsed = new dom.window.DOMParser().parseFromString(html, 'text/html');
    assert.equal(parsed.querySelector('script, link[rel="stylesheet"]'), null);
    dom.window.document.body.append(dom.window.document.importNode(parsed.body, true));
    assert.ok(dom.window.document.getElementById('wholeWindow'));
    assert.deepEqual(requests, []);
});
