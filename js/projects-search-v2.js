(function (root, factory) {
    var api = factory();
    root.ProjectSearchCore = api;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function normalizeSearchText(value) {
        var normalized = String(value || '')
            .normalize('NFKC')
            .toLocaleLowerCase('ru')
            .replace(/ё/g, 'е')
            .replace(/кв\.?\s*м(?:\s*2)?/g, ' м2 ')
            .replace(/м\s*2/g, ' м2 ')
            .replace(/([0-9])(?=м2)/g, '$1 ')
            .replace(/[^a-zа-я0-9]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return normalized.split(' ').map(function (token) {
            return ['дома', 'домов', 'дому', 'домом', 'доме'].indexOf(token) !== -1
                ? 'дом'
                : token;
        }).join(' ');
    }

    function tokenizeSearchQuery(value) {
        var normalized = normalizeSearchText(value);
        return normalized ? normalized.split(' ') : [];
    }

    function matchesProject(title, category, query) {
        var haystack = normalizeSearchText(title + ' ' + category);
        var haystackTokens = haystack.split(' ');
        return tokenizeSearchQuery(query).every(function (token) {
            if (token === 'до' || token === 'от' || token === 'м2' || /^\d+$/.test(token)) {
                return haystackTokens.indexOf(token) !== -1;
            }
            return haystack.indexOf(token) !== -1;
        });
    }

    function buildSearchUrl(href, query) {
        var url = new URL(href);
        url.username = '';
        url.password = '';
        url.searchParams.delete('page');
        if (query.trim()) url.searchParams.set('q', query.trim());
        else url.searchParams.delete('q');
        return url;
    }

    function init() {
        var input = document.getElementById('projects-search-input');
        var container = document.querySelector('[data-projects-search-root]');
        if (!input || !container) return;

        var timer;
        var controller;
        var requestNumber = 0;
        function filter() {
            clearTimeout(timer);
            if (controller) controller.abort();
            controller = new AbortController();
            var current = ++requestNumber;
            var url = buildSearchUrl(window.location.href, input.value);
            fetch(url.href, { credentials: 'same-origin', signal: controller.signal,
                headers: { 'X-Requested-With': 'XMLHttpRequest' }
            }).then(function (response) {
                if (!response.ok) throw new Error('Project search failed');
                return response.text();
            }).then(function (html) {
                if (current !== requestNumber) return;
                var parsed = new DOMParser().parseFromString(html, 'text/html');
                var result = parsed.querySelector('[data-projects-results]');
                var destination = document.querySelector('[data-projects-results]');
                if (!result || !destination) throw new Error('Project search markup missing');
                destination.innerHTML = result.innerHTML;
                var noCards = !destination.querySelector('.project-card');
                var message = destination.querySelector('[data-projects-empty]');
                if (message) message.hidden = !noCards;
                window.history.replaceState(null, '', url.pathname + url.search);
                document.querySelectorAll('.catalog-item__link, .pagination a').forEach(function (link) {
                    if (!link.href || !link.href.startsWith(window.location.origin)) return;
                    var target = new URL(link.href);
                    if (input.value.trim()) target.searchParams.set('q', input.value.trim());
                    else target.searchParams.delete('q');
                    link.href = target.href;
                });
            }).catch(function (error) {
                if (error.name !== 'AbortError' && current === requestNumber) window.location.assign(url.href);
            });
        }

        input.addEventListener('input', function () {
            clearTimeout(timer);
            timer = setTimeout(filter, 350);
        });
        input.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                filter();
            }
        });
        var button = document.querySelector('.projects-search__button');
        if (button) button.addEventListener('click', filter);
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', init);
        } else {
            init();
        }
    }

    return {
        normalizeSearchText: normalizeSearchText,
        tokenizeSearchQuery: tokenizeSearchQuery,
        matchesProject: matchesProject,
        buildSearchUrl: buildSearchUrl
    };
});
