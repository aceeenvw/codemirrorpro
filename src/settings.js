import { t, setLocale, detectLocale, getAvailableLocales, onLocaleChange, ownTranslations, translateElements } from './i18n.js';
import { DEFAULTS, normalizeSettings, patchSettings } from './settings-model.js';
import { LANGUAGES, THEME_IDS as THEMES } from './options.js';
import { warn, fail } from './log.js';
export { DEFAULTS } from './settings-model.js';

const KEY = 'codeMirrorPro';

const LISTENERS = new Set();
let cached;
let store;

function getStore() {
    if (store) return store;
    try { store = globalThis.SillyTavern?.getContext?.()?.extensionSettings; } catch { /* ignore */ }
    return (store ||= globalThis.extension_settings || null);
}

export function loadSettings() {
    const store = getStore();
    cached = normalizeSettings(store?.[KEY] || cached || DEFAULTS);
    if (store) store[KEY] = cached;
    return cached;
}

export function getSettings() {
    const store = getStore();
    return !cached || (store && store[KEY] !== cached) ? loadSettings() : cached;
}

export function saveSettings(patch) {
    const store = getStore();
    const current = getSettings();
    const next = patchSettings(current, patch);
    if (JSON.stringify(next) === JSON.stringify(current)) return current;
    cached = next;
    if (store) store[KEY] = next;
    try {
        const ctx = globalThis.SillyTavern?.getContext?.();
        (ctx?.saveSettingsDebounced || globalThis.saveSettingsDebounced)?.();
    } catch (error) { warn('settings save', error); }
    notify(next);
    return next;
}

export function resetSettings() {
    return saveSettings(normalizeSettings(DEFAULTS));
}

function notify(settings) {
    for (const fn of LISTENERS) {
        try { fn(settings); } catch (e) { fail('settings listener', e); }
    }
}

export function onSettingsChange(fn) {
    LISTENERS.add(fn);
    return () => LISTENERS.delete(fn);
}

// Settings drawer built from SillyTavern's native controls; text via data-i18n, values via data-cmp.
const i18n = (key) => `data-i18n="cmp.settings.${key}"`;
const check = (key, label) => `<label class="checkbox_label"><input type="checkbox" data-cmp="${key}"><span ${i18n(label)}></span></label>`;
const row = (key, label, control) => `<div class="flex-row"><label for="cmp_set_${key.replace('.', '_')}" ${i18n(label)}></label>${control}</div>`;
const select = (key, label, options) => row(key, label, `<select id="cmp_set_${key.replace('.', '_')}" class="flex1" data-cmp="${key}">${options
    .map(([value, text]) => `<option value="${value}"${text ? ` ${i18n(text)}>` : `>${value}`}</option>`).join('')}</select>`);
const number = (key, label, min, max, step) => row(key, label,
    `<input type="number" id="cmp_set_${key}" class="text_pole flex1" data-cmp="${key}" min="${min}" max="${max}" step="${step}" inputmode="decimal">`);
const section = (icon, title, body) => `<details class="cmp--section"><summary><h4><i class="fa-solid fa-${icon}" aria-hidden="true"></i><span ${i18n(`section_${title}`)}></span></h4></summary>${body}</details>`;

const TEMPLATE = `<div class="cmp--settings inline-drawer">
<div class="inline-drawer-toggle inline-drawer-header"><b ${i18n('title')}></b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
<div class="inline-drawer-content"><div class="cmp--set">
<p class="cmp--set-intro" ${i18n('subtitle')}></p>
${select('locale', 'locale', [['auto', 'locale_auto']])}
${section('palette', 'appearance', select('theme', 'theme', THEMES.map(id => [id, `theme_${id.replace(/-/g, '_')}`])) + number('fontSize', 'font_size', 10, 28, 1))}
${section('code', 'editor', [['lineNumbers', 'line_numbers'], ['lineWrap', 'line_wrap'], ['highlightActiveLine', 'highlight_active_line'],
        ['bracketMatching', 'bracket_matching'], ['closeBrackets', 'close_brackets'], ['codeFolding', 'code_folding'],
        ['foldOnOpen', 'fold_on_open'], ['autocomplete', 'autocomplete'], ['rememberFullscreen', 'remember_fullscreen']]
        .map(([key, label]) => check(key, label)).join('')
    + select('indentSize', 'indent_size', [[2], [4], [8]]) + number('lineHeight', 'line_height', 1, 2.4, 0.1))}
${section('list-ul', 'languages', check('fieldProfiles', 'field_profiles')
    + select('defaultLanguage', 'default_language', LANGUAGES.map(id => [id, `language_${id}`])))}
${section('toolbox', 'toolbar', check('toolbar.show', 'toolbar_show')
    + select('toolbar.position', 'toolbar_position', [['top', 'toolbar_position_top'], ['bottom', 'toolbar_position_bottom']]))}
${section('mobile-screen', 'mobile', check('mobileToolbar', 'mobile_toolbar') + check('fullscreenOnMobile', 'mobile_fullscreen'))}
<button type="button" class="menu_button" data-cmp-action="reset"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i><span ${i18n('reset')}></span></button>
</div></div></div>`;

function getNested(obj, path) {
    return path.split('.').reduce((o, k) => (o != null ? o[k] : undefined), obj);
}
function setNested(obj, path, val) {
    const parts = path.split('.');
    const last = parts.pop();
    let cur = obj;
    for (const p of parts) {
        if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = {};
        cur = cur[p];
    }
    cur[last] = val;
}

function syncInputs(root, settings) {
    root.querySelectorAll('[data-cmp]').forEach(el => {
        const val = getNested(settings, el.dataset.cmp);
        if (el.type === 'checkbox') el.checked = !!val;
        else el.value = val == null ? '' : String(val);
    });
}

function populateLocaleOptions(root) {
    const sel = root.querySelector('[data-cmp="locale"]');
    if (!sel) return;
    const existing = new Set(Array.from(sel.options).map(o => o.value));
    for (const loc of getAvailableLocales()) {
        if (existing.has(loc.code)) continue;
        const opt = document.createElement('option');
        opt.value = loc.code;
        opt.textContent = loc.label;
        sel.appendChild(opt);
    }
}

export function mountSettingsPanel() {
    const host = document.getElementById('extensions_settings') || document.getElementById('extensions_settings2');
    if (!host) return null;
    if (host.querySelector('.cmp--settings')) return host.querySelector('.cmp--settings');

    const wrap = document.createElement('div');
    wrap.innerHTML = TEMPLATE;
    const root = wrap.firstElementChild;
    ownTranslations(root);
    host.appendChild(root);

    const rerender = () => {
        translateElements(root);
        populateLocaleOptions(root);
        syncInputs(root, getSettings());
    };
    rerender();

    root.addEventListener('change', ev => {
        const el = ev.target;
        const path = el.dataset?.cmp;
        if (!path) return;
        const value = el.type === 'checkbox' ? el.checked : /^\d+(\.\d+)?$/.test(el.value) ? Number(el.value) : el.value;
        const patch = {};
        setNested(patch, path, value);
        // Write back the normalized value (e.g. out-of-range numbers).
        saveSettings(patch);
        syncInputs(root, getSettings());
        if (path === 'locale') setLocale(detectLocale(value));
    });
    root.addEventListener('click', async ev => {
        if (!ev.target.closest?.('[data-cmp-action="reset"]')) return;
        if (await confirmReset() && root.isConnected) resetSettings();
    });

    // Refresh when settings change from the quick-settings popover or elsewhere.
    const offSettings = onSettingsChange(settings => syncInputs(root, settings));
    const offLocale = onLocaleChange(rerender);
    root.cmpCleanup = () => { offSettings(); offLocale(); };

    return root;
}

async function confirmReset() {
    const msg = t('cmp.settings.reset_confirm');
    try {
        // Prefer SillyTavern's popup if available, else window.confirm
        const ctx = globalThis.SillyTavern?.getContext?.();
        if (ctx?.Popup?.show?.confirm) return Boolean(await ctx.Popup.show.confirm(msg));
    } catch { /* ignore */ }
    return globalThis.confirm ? globalThis.confirm(msg) : false;
}
