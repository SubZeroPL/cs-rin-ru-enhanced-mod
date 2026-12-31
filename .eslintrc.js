module.exports = {
    "env": {
        "browser": true,
        "es2022": true,
        "greasemonkey": true
    },
    "extends": "eslint:recommended",
    "parserOptions": {
        "ecmaVersion": 2023,
        "sourceType": "script"
    },
    "rules": {},
    "overrides": [{
        "files": ["src/*.js"],
        "parserOptions": { "sourceType": "script" },
        "globals": {
            "FORUM_BASE_URL": "readonly", "options": "readonly", "CONNECTED": "readonly",
            "FRIENDS_LIST": "readonly", "USERNAME": "readonly", "rinText": "readonly",
            "contentItemKey": "readonly", "getPagination": "readonly", "rinPaginationState": "readonly",
            "enhanceContent": "readonly", "addLinkToQuote": "readonly",
            "fetchForumDocument": "readonly", "parseForumDocument": "readonly",
            "forumLink": "readonly", "getPosts": "readonly", "getSteamAppId": "readonly",
            "requestExternalText": "readonly", "getForumPageCandidates": "readonly"
        }
    }, {
        "files": ["tests/**/*.cjs", "test-support/**/*.cjs", "scripts/**/*.cjs"],
        "env": { "node": true, "es2022": true },
        "parserOptions": { "ecmaVersion": 2023, "sourceType": "script" }
    }]
};
