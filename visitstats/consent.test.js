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

function session(initialAccepted = false) {
    let choice = initialAccepted ? 'true' : null;
    let cookie = initialAccepted ? 'stroyker_cookie_consent=accepted' : '';
    const listeners = {};
    const calls = [];
    const document = {
        readyState: 'loading',
        body: { getAttribute() { return 'true'; } },
        querySelectorAll() { return []; },
        addEventListener(name, fn) { listeners[name] = fn; },
        dispatchEvent() {},
    };
    Object.defineProperty(document, 'cookie', {
        get() { return cookie; },
        set(value) { cookie = value.includes('Max-Age=0') ? '' : value.split(';')[0]; },
    });
    const context = {
        document, console,
        window: { location: { protocol: 'https:', origin: 'https://example.test' },
            addEventListener(name, fn) { listeners[name] = fn; } },
        localStorage: { getItem() { return choice; } },
        Event: function (type) { this.type = type; },
        fetch(url) {
            let finish;
            const promise = new Promise(resolve => { finish = resolve; });
            calls.push({url, finish() { finish({ok: true, json: () => Promise.resolve({recorded: true})}); }});
            return promise;
        },
    };
    const source = fs.readFileSync(__dirname + '/visitstats.js', 'utf8')
        .replace(/\}\)\(\);\s*$/, `
            globalThis.start = function () { initLikes = function(){}; initShares = function(){}; init(); };
            globalThis.allowed = function () { return trackingAllowed; };
        })();`);
    vm.runInNewContext(source, context);
    context.start();
    return {calls, allowed: context.allowed, grant(value) {
        choice = value ? 'true' : 'false';
        listeners.cookieConsentChanged({detail: {value: choice}});
    }, storage() { listeners.storage({key: 'unrelated'}); }};
}

test('accepted page uses middleware registration without a bootstrap POST', () => {
    const s = session(true);
    assert.equal(s.calls.length, 0);
    assert.equal(s.allowed(), true);
    s.storage();
    s.grant(true);
    assert.equal(s.calls.length, 0);
});

test('fresh accept bootstraps once and only then enables tracking', async () => {
    const s = session();
    assert.equal(s.calls.length, 0);
    s.grant(true);
    assert.equal(s.calls.length, 1);
    assert.equal(s.allowed(), false);
    s.grant(true);
    assert.equal(s.calls.length, 1);
    s.calls[0].finish();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(s.allowed(), true);
    s.grant(true);
    assert.equal(s.calls.length, 1);
});

test('revocation invalidates a bootstrap that is still in flight', async () => {
    const s = session();
    s.grant(true);
    s.grant(false);
    s.calls[0].finish();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(s.allowed(), false);
});
