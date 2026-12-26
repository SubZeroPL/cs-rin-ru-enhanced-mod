/* exported quickReplyPanel */
/* eslint-disable no-undef */

loadConfig();
window.addEventListener('message', receiveConfigMessage);
void loadConfigButton();
const quickReplyPanel = document.getElementById('postform');
function applyForumTheme(themeOptions) {
    let style = document.getElementById('rin-forum-theme-style');
    const palettes = {
        ocean: ['#102332', '#193748', '#80caff'],
        forest: ['#18271e', '#263b2c', '#9cdbab'],
        custom: [themeOptions.theme_background, themeOptions.theme_surface, themeOptions.theme_accent],
    };
    const palette = palettes[themeOptions.forum_theme];
    if (palette && palette.every(color => /^#[0-9a-f]{6}$/i.test(color))) {
        const [background, surface, accent] = palette;
        if (!style) {
            style = document.createElement('style');
            style.id = 'rin-forum-theme-style';
            document.head.append(style);
        }
        style.textContent = `
            html, body, #wrap, #page-body, #page-footer, #page-header {
                background: ${background} !important;
            }
            #wrap :is(.row1,.row2,.row3,.row4,.row1:hover,.row2:hover,.panel,.navbar,.headerbar,
                .forabg,.forumbg,.bg1,.bg2,.bg3,.cat,.cathead,.post,.postbody,.profile,.inner,
                blockquote,pre,.quote,.codebox,.attachbox,.rules,.pagination,.dropdown-contents,
                table,tbody,tr,td,th,fieldset,.postcontainer,.postheader,.topic-actions,
                .dropdown,.menu-select,.content,.cp-main,.tabs,.tab,.tab > a) {
                background: ${surface} !important;
                border-color: ${accent}55 !important;
            }
            #wrap :is(.postbody,.content,.inner,.profile,.postcontainer) {
                background: ${surface} !important;
            }
            #wrap :is(input:not([type=checkbox]):not([type=radio]),textarea,select,button,.button,.btnlite,.btnmain,.button2) {
                background: ${surface} !important;
                color: #eee !important;
                border-color: ${accent}88 !important;
            }
            #wrap :is(a,a:visited,a:hover,.topictitle,.postlink) { color: ${accent} !important; }
            #wrap :is(.postbody,.postdetails,.gensmall,.gen,.content,td,th),
            #page-footer, #page-header { color: #ddd; }
            #wrap :is(a,button):focus-visible { outline-color: ${accent}; }
        `;
    } else if (style) style.remove();
}

if (options.script_enabled) {
    applyForumTheme(options);
    window.addEventListener('message', event => {
        if (event.source !== window || event.origin !== window.location.origin || event.data?.type !== 'rin-enhanced:theme-preview') return;
        const theme = event.data.theme;
        if (!theme || !['original', 'ocean', 'forest', 'custom'].includes(theme.forum_theme)) return;
        applyForumTheme(theme);
    });
    GM_addStyle(`
        .rin-loading { position:fixed;width:40px;height:40px;opacity:.5;z-index:2147483647;pointer-events:none; }
        .rin-page-nav { position:sticky;top:0;z-index:900;width:500px;max-width:100%;font-size:1em; }
        .rin-friend-action { margin-top:6px; }
        a.rin-friend-button { display:inline-flex; }
        .rin-action-feedback { animation:rin-feedback-fade .4s 2s forwards; }
        @keyframes rin-feedback-fade { to { opacity:0; } }
        .rin-special-search { position:relative;display:inline-block; }
        .rin-search-options { position:absolute;background:#1c1c1c;border-top:.5em solid black;text-align:left;z-index:9999; }
        .rin-search-options > div:not(#friends-lists-search) { padding:.5em; }
        .rin-search-options label { color:white; }
        .rin-search-options .rin-search-centered { display:flex;align-items:center;justify-content:center; }
        .rin-chat-panel { position:fixed;right:0;bottom:0;z-index:9998; }
        .rin-quick-reply-open { position:sticky;bottom:0;z-index:9990; }
    `);
    initializeMention();
    if (typeof applySelectedQuoteToEditor === 'function') applySelectedQuoteToEditor();
    addLinkQuote();
    enhanceContent();
    setupPageTitle();
    setupInfiniteScroll();
    allDynamicFunction();
    addShoutbox();
    setupQuickReplyPanel();
    void addProfileButton();
    changeColorOfNewMessage();
    colorizeThePages();
    void specialSearch();
    void setupScsMainTopicLink();
}

/* eslint-enable no-undef */
