/* حاج عرفة — دليل المنتجات
   Plain JS, no build step, no network calls. Data comes from data.js. */

(function () {
    'use strict';

    var CATALOG = window.CATALOG || { categories: [], products: [] };
    var categories = CATALOG.categories;
    var products = CATALOG.products;

    /* ---------- Arabic-aware search ---------- */

    var MARKS = /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;

    function normalise(text) {
        return String(text || '')
            .toLowerCase()
            .replace(MARKS, '')
            .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
            .replace(/\u0629/g, '\u0647')
            .replace(/[\u0649\u0626]/g, '\u064A')
            .replace(/\u0624/g, '\u0648')
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .trim();
    }

    function tokensOf(text) {
        var out = [];
        var parts = normalise(text).split(' ');
        for (var i = 0; i < parts.length; i += 1) {
            var raw = parts[i];
            if (!raw) continue;
            var word = raw.length > 3 && raw.indexOf('\u0627\u0644') === 0 ? raw.slice(2) : raw;
            if (word) out.push(word);
        }
        return out;
    }

    function withinEditDistance(a, b, max) {
        if (Math.abs(a.length - b.length) > max) return false;
        var prev = [];
        var j;
        for (j = 0; j <= b.length; j += 1) prev[j] = j;
        for (var i = 1; i <= a.length; i += 1) {
            var row = [i];
            var best = i;
            for (j = 1; j <= b.length; j += 1) {
                var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
                var value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
                row[j] = value;
                if (value < best) best = value;
            }
            if (best > max) return false;
            prev = row;
        }
        return prev[b.length] <= max;
    }

    function matchesToken(query, words) {
        for (var i = 0; i < words.length; i += 1) {
            var word = words[i];
            if (word === query) return true;
            if (query.length >= 2 && word.indexOf(query) === 0) return true;
            if (query.length >= 3 && word.indexOf(query) !== -1) return true;
            if (query.length >= 4 && withinEditDistance(query, word, 1)) return true;
            if (query.length >= 6 && withinEditDistance(query, word, 2)) return true;
        }
        return false;
    }

    var entries = products.map(function (product, index) {
        var body = [product.i, product.b, product.u, product.s, product.o, product.t]
            .filter(Boolean)
            .join(' ');
        return {
            product: product,
            index: index,
            name: normalise(product.n),
            body: normalise(body),
            nameWords: tokensOf(product.n),
            bodyWords: tokensOf(body)
        };
    });

    var categoryCounts = categories.map(function (_, i) {
        var n = 0;
        for (var k = 0; k < products.length; k += 1) if (products[k].c === i) n += 1;
        return n;
    });

    function searchEntries(query, category) {
        var pool = category === null
            ? entries
            : entries.filter(function (e) { return e.product.c === category; });
        var trimmed = query.trim();
        if (!trimmed) return pool;
        var words = tokensOf(trimmed);
        if (words.length === 0) return pool;
        var whole = normalise(trimmed);
        var scored = [];
        for (var i = 0; i < pool.length; i += 1) {
            var entry = pool[i];
            var score = 0;
            var matchedAll = true;
            for (var w = 0; w < words.length; w += 1) {
                if (matchesToken(words[w], entry.nameWords)) {
                    score += 40;
                } else if (matchesToken(words[w], entry.bodyWords)) {
                    score += 8;
                } else {
                    matchedAll = false;
                    break;
                }
            }
            if (!matchedAll) continue;
            if (entry.name === whole) score += 120;
            else if (entry.name.indexOf(whole) === 0) score += 60;
            else if (entry.name.indexOf(whole) !== -1) score += 30;
            scored.push({ entry: entry, score: score });
        }
        scored.sort(function (a, b) {
            return b.score - a.score || a.entry.index - b.entry.index;
        });
        return scored.map(function (s) { return s.entry; });
    }

    /* ---------- fields ---------- */

    var FIELDS = [
        { key: 'i', label: 'المكونات', lines: false },
        { key: 'b', label: 'الفوائد', lines: true },
        { key: 'u', label: 'الاستخدام', lines: true },
        { key: 's', label: 'نوع البشرة', lines: false },
        { key: 'o', label: 'بلد المنشأ', lines: false },
        { key: 't', label: 'ملاحظات', lines: true }
    ];

    function gistOf(product) {
        var source = product.b || product.u || product.t || product.i || '';
        return String(source).split(' / ')[0].trim();
    }

    function segments(text) {
        return String(text).split(' / ').map(function (part) {
            return part.trim();
        }).filter(Boolean);
    }

    /* ---------- dom helpers ---------- */

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    var qInput = document.getElementById('q');
    var clearBtn = document.getElementById('clear');
    var chipsBox = document.getElementById('chips');
    var view = document.getElementById('view');
    var totalEl = document.getElementById('total');
    var installBtn = document.getElementById('install');

    totalEl.textContent = String(products.length);

    var state = { query: '', category: null, open: null };

    /* ---------- routing ---------- */

    function indexFromHash() {
        var match = /^#\/p\/(\d+)$/.exec(location.hash || '');
        if (!match) return null;
        var index = Number(match[1]);
        return index >= 0 && index < products.length ? index : null;
    }

    function hashFor(index) {
        return '#/p/' + index;
    }

    /* ---------- chips ---------- */

    function renderChips() {
        chipsBox.textContent = '';
        chipsBox.appendChild(chip('الكل', products.length, state.category === null, function () {
            setCategory(null);
        }));
        categories.forEach(function (name, i) {
            chipsBox.appendChild(chip(name, categoryCounts[i], state.category === i, function () {
                setCategory(state.category === i ? null : i);
            }));
        });
    }

    function chip(label, count, on, onClick) {
        var b = el('button', on ? 'chip is-on' : 'chip');
        b.type = 'button';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.appendChild(el('span', null, label));
        b.appendChild(el('span', 'chip-n', String(count)));
        b.addEventListener('click', onClick);
        return b;
    }

    function setCategory(value) {
        state.category = value;
        state.open = null;
        clearHash();
        renderChips();
        render();
        window.scrollTo(0, 0);
    }

    /* ---------- render ---------- */

    function clearHash() {
        if (location.hash) {
            history.replaceState(null, '', location.pathname + location.search);
        }
    }

    function render() {
        view.textContent = '';
        if (state.open !== null && entries[state.open]) {
            view.className = 'view is-detail';
            view.appendChild(detailView(entries[state.open]));
            return;
        }
        view.className = 'view is-list';
        var results = searchEntries(state.query, state.category);
        if (state.query.trim() || state.category !== null) {
            view.appendChild(el('p', 'count', results.length + ' من ' + products.length + ' صنف'));
        }
        if (results.length === 0) {
            view.appendChild(emptyView());
            return;
        }
        for (var i = 0; i < results.length; i += 1) {
            view.appendChild(cardView(results[i]));
        }
    }

    function cardView(entry) {
        var product = entry.product;
        var b = el('button', 'card');
        b.type = 'button';
        b.appendChild(el('span', 'card-name', product.n));
        var meta = el('span', 'card-meta');
        meta.appendChild(el('span', 'card-cat', categories[product.c]));
        var gist = gistOf(product);
        if (gist) meta.appendChild(el('span', 'card-gist', gist));
        b.appendChild(meta);
        b.addEventListener('click', function () { openProduct(entry.index); });
        return b;
    }

    function emptyView() {
        var box = el('div', 'empty');
        box.appendChild(el('p', 'empty-title', 'لا يوجد صنف بهذا البحث'));
        box.appendChild(el('p', 'empty-body', 'جرّب كلمة أقصر، أو امسح البحث لعرض كل الأصناف.'));
        var reset = el('button', 'reset', 'امسح البحث والتصفية');
        reset.type = 'button';
        reset.addEventListener('click', function () {
            state.query = '';
            state.category = null;
            qInput.value = '';
            clearBtn.hidden = true;
            clearHash();
            renderChips();
            render();
        });
        box.appendChild(reset);
        return box;
    }

    function detailView(entry) {
        var product = entry.product;
        var box = el('div', 'detail');

        var back = el('button', 'back');
        back.type = 'button';
        back.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M11.5 4.5 6 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        back.appendChild(el('span', null, 'رجوع إلى القائمة'));
        back.addEventListener('click', function () { closeProduct(); });
        box.appendChild(back);

        box.appendChild(el('p', 'detail-cat', categories[product.c]));
        box.appendChild(el('h2', 'detail-name', product.n));

        if (product.x) {
            var internal = el('div', 'internal');
            internal.appendChild(el('p', 'internal-label', 'ملاحظة داخلية لا تُعرض للعملاء'));
            internal.appendChild(el('p', 'internal-text', product.x));
            box.appendChild(internal);
        }

        var any = false;
        FIELDS.forEach(function (field) {
            var value = product[field.key];
            if (typeof value !== 'string' || !value) return;
            any = true;
            var section = el('section', 'field');
            section.appendChild(el('h3', 'field-label', field.label));
            if (field.lines) {
                var body = el('div', 'field-body');
                segments(value).forEach(function (line) {
                    body.appendChild(el('p', null, line));
                });
                section.appendChild(body);
            } else {
                section.appendChild(el('p', 'field-body', value));
            }
            box.appendChild(section);
        });

        if (!any) {
            box.appendChild(el('p', 'field-empty', 'لا توجد تفاصيل لهذا الصنف في ملف المحل.'));
        }
        return box;
    }

    /* ---------- actions ---------- */

    function openProduct(index) {
        state.open = index;
        history.pushState({ p: index }, '', hashFor(index));
        render();
        window.scrollTo(0, 0);
        var back = view.querySelector('.back');
        if (back) back.focus();
    }

    function closeProduct() {
        if (history.state && history.state.p !== undefined) {
            history.back();
        } else {
            state.open = null;
            clearHash();
            render();
        }
    }

    qInput.addEventListener('input', function () {
        state.query = qInput.value;
        clearBtn.hidden = !state.query;
        if (state.open !== null) {
            state.open = null;
            clearHash();
        }
        render();
    });

    qInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && state.open === null) {
            var results = searchEntries(state.query, state.category);
            if (results.length > 0) openProduct(results[0].index);
        }
        if (event.key === 'Escape') {
            qInput.value = '';
            state.query = '';
            clearBtn.hidden = true;
            render();
        }
    });

    clearBtn.addEventListener('click', function () {
        qInput.value = '';
        state.query = '';
        clearBtn.hidden = true;
        render();
        qInput.focus();
    });

    window.addEventListener('popstate', function () {
        state.open = indexFromHash();
        render();
        if (state.open === null) window.scrollTo(0, 0);
    });

    /* ---------- install prompt ---------- */

    var deferredPrompt = null;

    window.addEventListener('beforeinstallprompt', function (event) {
        event.preventDefault();
        deferredPrompt = event;
        installBtn.hidden = false;
    });

    installBtn.addEventListener('click', function () {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function () {
            deferredPrompt = null;
            installBtn.hidden = true;
        });
    });

    window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        installBtn.hidden = true;
    });

    /* ---------- service worker ---------- */

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('./sw.js').catch(function () {
                /* offline support is a bonus; the app still works online */
            });
        });
    }

    /* ---------- start ---------- */

    state.open = indexFromHash();
    renderChips();
    render();
})();
