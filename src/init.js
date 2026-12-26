/* exported quickReplyPanel */
/* eslint-disable no-undef */

loadConfig();
window.addEventListener('message', receiveConfigMessage);
void loadConfigButton();
const quickReplyPanel = document.getElementById('postform');
function applyForumTheme(themeOptions) {
    let style = document.getElementById('rin-forum-theme-style');
    const palettes = {
        ocean: ['#14191f', '#20272f', '#9bbfdf', '#293746', '#242d36', '#d8dfe6', '#36414c'],
        forest: ['#171c19', '#242c26', '#a2c6a9', '#303c33', '#283129', '#dce3db', '#39443b'],
        plum: ['#1c181f', '#29232d', '#c4acd6', '#392f40', '#302835', '#e4dce7', '#403747'],
        amber: ['#1e1a16', '#2c261f', '#d6b485', '#3c3125', '#322a21', '#e8dfd3', '#453b30'],
        custom: [themeOptions.theme_background, themeOptions.theme_surface, themeOptions.theme_accent,
            themeOptions.theme_header || '#303030', themeOptions.theme_rows || '#222222',
            themeOptions.theme_text || '#dddddd', themeOptions.theme_border || '#555555'],
    };
    const palette = palettes[themeOptions.forum_theme];
    if (palette && palette.every(color => /^#[0-9a-f]{6}$/i.test(color))) {
        const [background, surface, accent, header, rows, text, border] = palette;
        const finishes = {
            ocean: { radius: '8px', edge: '3px', gradient: '135deg', shadow: '#0005' },
            forest: { radius: '3px', edge: '4px', gradient: '90deg', shadow: '#0003' },
            plum: { radius: '12px', edge: '2px', gradient: '115deg', shadow: '#0006' },
            amber: { radius: '2px', edge: '3px', gradient: '90deg', shadow: '#0004' },
            custom: { radius: '6px', edge: '3px', gradient: '120deg', shadow: '#0004' },
        };
        const finish = finishes[themeOptions.forum_theme];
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
            body :is(.panel,.navbar,.bg1,.bg2,.bg3,.postbody,.profile,
                blockquote,pre,.quote,.codebox,.attachbox,.rules,.dropdown-contents,
                fieldset,.postheader,.topic-actions,.menu-select,.cp-main,.tab > a) {
                background: ${surface} !important;
                border-color: ${border} !important;
            }
            body :is(td,th).row1, body :is(td,th).row4 { background: ${surface} !important; }
            body :is(td,th).row2, body :is(td,th).row3 { background: ${rows} !important; }
            body :is(td,th).row1:hover, body :is(td,th).row2:hover { background: ${header} !important; }
            body :is(.cat,.catdiv,.cathead,.headerbar,.forabg,.forumbg,#wrapnav,#pageheader,#datebar) {
                background: ${header} !important;
                border-color: ${border} !important;
            }
            body :is(.postbody,.profile) {
                background: ${surface} !important;
            }
            body :is(input:not([type=checkbox]):not([type=radio]),textarea,select,button,.button,.btnlite,.btnmain,.button2):not(#wholeWindow *):not(.rin-toolbar *) {
                background: ${surface} !important;
                color: ${text} !important;
                border-color: ${border} !important;
            }
            body :is(a,a:visited,a:hover,.topictitle,.postlink):not(#wholeWindow *):not([style*="color"]) { color: ${accent} !important; }
            body :is(.postbody,.postdetails,.gensmall,.gen,.content,td,th),
            #page-footer, #page-header { color: ${text} !important; }
            /* Give the forum's data tables a distinct, continuous frame. */
            table.tablebg:not(#wholeWindow *) {
                background: ${surface} !important;
                border: 1px solid ${border} !important;
                border-collapse: separate !important;
                border-spacing: 0 !important;
                border-radius: ${finish.radius};
                overflow: hidden;
                box-shadow: 0 3px 10px ${finish.shadow};
            }
            table.tablebg > tbody > tr > :is(td,th) {
                border: 0 !important;
                border-bottom: 1px solid ${border} !important;
            }
            table.tablebg > tbody > tr:last-child > :is(td,th) {
                border-bottom: 0 !important;
            }
            table.tablebg > tbody > tr > :is(.cat,.catleft,.catright,th) {
                background: linear-gradient(${finish.gradient}, ${header}, ${surface}) !important;
                color: ${text} !important;
                border-bottom: ${finish.edge} solid ${border} !important;
            }
            table.tablebg > tbody > tr > :is(.cat,.catleft,.catright,th) a {
                color: ${text} !important;
            }
            table.tablebg > tbody > tr > :is(.row1,.row2,.row3,.row4) {
                padding-top: 5px;
                padding-bottom: 5px;
                transition: background-color .15s ease;
            }
            table.tablebg > tbody > tr:hover > :is(.row1,.row2,.row3,.row4) {
                background: ${header} !important;
            }
            body :is(.postbody,.profile) {
                border-color: ${border} !important;
            }
            body :is(.postbody,.profile) a:not([style*="color"]):hover {
                text-decoration: underline;
            }
            body :is(.pagination,.topic-actions) {
                background: ${rows} !important;
                border-color: ${border} !important;
            }
            body :is(input[type="submit"],button[type="submit"]):not(#wholeWindow *) {
                background: ${header} !important;
                border: 1px solid ${border} !important;
                border-radius: ${finish.radius};
            }
            body :is(h1,h2,.forumtitle,.maintitle):not(#wholeWindow *) {
                color: ${text} !important;
            }
            body :is(h2,.forumtitle):not(#wholeWindow *) {
                border-left: ${finish.edge} solid ${accent};
                padding-left: 9px;
            }
            body :is(.postbody,.profile) { padding: 10px 12px; }
            body :is(blockquote,.quote,.codebox) {
                border: 1px solid ${border} !important;
                border-left: 3px solid ${accent} !important;
                border-radius: 4px;
            }
            body :is(.pagination,.topic-actions) { border-radius: 4px; }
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
