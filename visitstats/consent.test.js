const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function consent(choice, cookie = '') {
    const document = { readyState: 'loading', cookie, addEventListener() {} };
    const context = {
        document, window: { location: { protocol: 'https:' } },
        localStorage: { getItem() { return choice; } },
    };
    const source = fs.readFileSync(__dirname + '/visitstats.js', 'utf8')
        .replace(/\}\)\(\);\s*$/, 'globalThis.consent = initConsent; })();');
    vm.runInNewContext(source, context);
    return { allowed: context.consent(), cookie: document.cookie };
}

test('no consent cannot enable tracking and does not touch the modal', () => {
    assert.equal(consent(null).allowed, false);
});
test('existing banner choice is mirrored into a server-readable cookie', () => {
    const result = consent('true');
    assert.equal(result.allowed, true);
    assert.match(result.cookie, /stroyker_cookie_consent=accepted/);
    assert.match(result.cookie, /Secure/);
});
test('rejection revokes a prior accepted cookie', () => {
    const result = consent('false', 'stroyker_cookie_consent=accepted');
    assert.equal(result.allowed, false);
    assert.match(result.cookie, /Max-Age=0/);
});
