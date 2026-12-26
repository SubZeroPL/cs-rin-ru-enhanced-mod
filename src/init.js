/* exported quickReplyPanel */
/* eslint-disable no-undef */

loadConfig();
window.addEventListener('message', receiveConfigMessage);
void loadConfigButton();
const quickReplyPanel = document.getElementById('postform');
function applyForumTheme(themeOptions) {
    let style = document.getElementById('rin-forum-theme-style');
    const palettes = {
        ocean: ['#0b1926', '#193748', '#80caff', '#245674', '#142e40', '#dcefff', '#386782'],
        forest: ['#101d16', '#24382a', '#9cdbab', '#36583c', '#1b3022', '#e1efdf', '#45644b'],
        plum: ['#211525', '#38263e', '#e6a8ff', '#593467', '#302036', '#f4e3fa', '#684773'],
        amber: ['#21170d', '#38291a', '#ffc674', '#59401e', '#302315', '#fae8cc', '#705532'],
        custom: [themeOptions.theme_background, themeOptions.theme_surface, themeOptions.theme_accent,
            themeOptions.theme_header || '#303030', themeOptions.theme_rows || '#222222',
            themeOptions.theme_text || '#dddddd', themeOptions.theme_border || '#555555'],
    };
    const palette = palettes[themeOptions.forum_theme];
    if (palette && palette.every(color => /^#[0-9a-f]{6}$/i.test(color))) {
        const [background, surface, accent, header, rows, text, border] = palette;
        if (!style) {
            style = document.createElement('style');
            style.id = 'rin-forum-theme-style';
            document.head.append(style);
        }
        style.textContent = `
            html, body, .bodyline, #wrap, #wrapcentre, #wrapfooter, #page-body, #page-footer, #page-header, .tablebg, .row5, .spacer {
                background: ${background} !important;
                color: ${text};
            }
            body :is(.row1,.row2,.row3,.row4,.row1:hover,.row2:hover,.panel,.navbar,.headerbar,
                .forabg,.forumbg,.bg1,.bg2,.bg3,.cat,.cathead,.post,.postbody,.profile,.inner,
                blockquote,pre,.quote,.codebox,.attachbox,.rules,.pagination,.dropdown-contents,
                table,tbody,tr,td,th,fieldset,.postcontainer,.postheader,.topic-actions,
                .dropdown,.menu-select,.content,.cp-main,.tabs,.tab,.tab > a) {
                background: ${surface} !important;
                border-color: ${border} !important;
            }
            body :is(.row2,.row3,.row4) { background: ${rows} !important; }
            body :is(.cat,.catdiv,.cathead,.headerbar,.forabg,.forumbg,#wrapnav,#pageheader,#datebar) {
                background: ${header} !important;
                border-color: ${border} !important;
            }
            body :is(.postbody,.content,.inner,.profile,.postcontainer) {
                background: ${surface} !important;
            }
            body :is(input:not([type=checkbox]):not([type=radio]),textarea,select,button,.button,.btnlite,.btnmain,.button2):not(#wholeWindow *):not(.rin-toolbar *) {
                background: ${surface} !important;
                color: ${text} !important;
                border-color: ${border} !important;
            }
            body :is(a,a:visited,a:hover,.topictitle,.postlink):not(#wholeWindow *) { color: ${accent} !important; }
            body :is(.postbody,.postdetails,.gensmall,.gen,.content,td,th),
            #page-footer, #page-header { color: ${text} !important; }
            body :is(a,button):focus-visible { outline-color: ${accent}; }
        `;
    } else if (style) style.remove();
}

if (options.script_enabled) {
    applyForumTheme(options);
    window.addEventListener('message', event => {
        if (event.source !== window || event.origin !== window.location.origin || event.data?.type !== 'rin-enhanced:theme-preview') return;
        const theme = event.data.theme;
        if (!theme || !['original', 'ocean', 'forest', 'plum', 'amber', 'custom'].includes(theme.forum_theme)) return;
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
