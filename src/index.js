// ⊹ CODE MIRROR PRO ⊹ — entry point.
// Fork of SillyTavern/Extension-CodeMirror (Cohee1207). Author: aceenvw.
import './style.css';

import { loadSettings, mountSettingsPanel, onSettingsChange } from './settings.js';
import { registerDict, setLocale, detectLocale } from './i18n.js';
import { META } from './build-info.js';
import { createScope } from './lifecycle.js';
import { fail } from './log.js';

import enUS from '../i18n/en-us.json';
import ruRU from '../i18n/ru-ru.json';

registerDict('en-us', enUS);
registerDict('ru-ru', ruRU);

const STATE = {
    observer: null,
    settingsRoot: null,
    ready: false,
};
const scope = createScope();
const editors = new Map();
const pending = new Map();

// The editor (CodeMirror + languages) is a separate chunk fetched on first use.
let setupCodeMirror = null;
let loading = null;
const preload = (event) => { if (event.target.closest?.('.editor_maximize')) loadEditor().catch(() => {}); };
function loadEditor() {
    return (loading ||= import(/* webpackChunkName: "editor" */ './editor.js').then((module) => {
        setupCodeMirror = module.setupCodeMirror;
        document.removeEventListener('pointerdown', preload, true);
    }, (error) => { loading = null; throw error; }));
}

function attach(target, dialog) {
    if (!scope.alive || editors.has(target) || !target.isConnected) return;
    const handle = setupCodeMirror(target, dialog, { onCleanup: () => editors.delete(target) });
    if (handle) editors.set(target, { ...handle, dialog });
}

function processAddedNode(node) {
    if (!scope.alive || !(node instanceof HTMLElement)) return;
    const targets = node.matches('textarea.maximized_textarea') ? [node]
        : node.querySelectorAll('textarea.maximized_textarea');
    for (const target of targets) {
        const dialog = target.closest('dialog');
        if (!dialog || editors.has(target) || pending.has(target) || target.classList.contains('displayNone')) continue;
        if (setupCodeMirror) { attach(target, dialog); continue; }
        pending.set(target, loadEditor().then(() => attach(target, dialog), (error) => fail('load editor', error))
            .finally(() => pending.delete(target)));
    }
}

function startObserver() {
    if (STATE.observer || !scope.alive) return;
    STATE.observer = new MutationObserver((mutations) => {
        let removed = false;
        for (const m of mutations) {
            m.addedNodes.forEach(processAddedNode);
            if (m.removedNodes.length) removed = true;
        }
        if (removed) {
            for (const [target, handle] of editors) {
                if (!target.isConnected || !handle.dialog.isConnected) handle.cleanup();
            }
        }
    });
    // SillyTavern appends expanded-editor dialogs directly to <body>.
    STATE.observer.observe(document.body, { childList: true });

    // Catch dialogs already mounted before observer started.
    document.querySelectorAll('dialog').forEach(processAddedNode);
}

function stopObserver() {
    STATE.observer?.disconnect();
    STATE.observer = null;
}

function tryMountSettings() {
    if (!scope.alive || STATE.settingsRoot?.isConnected) return;
    STATE.settingsRoot?.cmpCleanup?.();
    STATE.settingsRoot = mountSettingsPanel();
}

function init() {
    if (STATE.ready || !scope.alive) return;
    STATE.ready = true;

    setLocale(detectLocale(loadSettings().locale));
    startObserver();
    tryMountSettings();
    scope.listen(document, 'pointerdown', preload, true);
    scope.defer(onSettingsChange(settings => setLocale(detectLocale(settings.locale))));
}

// Multi-trigger init. Idempotent via STATE.ready guard.
if (document.readyState === 'loading') {
    scope.listen(document, 'DOMContentLoaded', init, { once: true });
} else {
    init();
}
try {
    const ctx = globalThis.SillyTavern?.getContext?.();
    const ev = ctx?.eventSource;
    const types = ctx?.eventTypes || ctx?.event_types;
    if (ev && types?.APP_READY) {
        const ready = () => { init(); tryMountSettings(); };
        ev.on(types.APP_READY, ready);
        scope.defer(() => ev.removeListener(types.APP_READY, ready));
    }
} catch { /* ignore */ }

const closeEditors = () => { for (const handle of editors.values()) handle.cleanup(); };
scope.listen(window, 'pagehide', () => { stopObserver(); closeEditors(); });
scope.listen(window, 'pageshow', () => { if (STATE.ready) { startObserver(); tryMountSettings(); } });
const cleanup = () => {
    scope.destroy();
    stopObserver();
    closeEditors();
    STATE.settingsRoot?.cmpCleanup?.();
    STATE.settingsRoot?.remove();
    if (globalThis.CodeMirrorPro?.cleanup === cleanup) delete globalThis.CodeMirrorPro;
};

try {
    globalThis.CodeMirrorPro = Object.freeze({
        version: META.version,
        author: META.author,
        selectRange(target, from, to) {
            const select = () => {
                const view = editors.get(target)?.editor;
                if (!view || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > view.state.doc.length) return false;
                view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
                view.focus();
                return true;
            };
            const wait = pending.get(target);
            if (!wait) return select();
            wait.then(select);
            return true;
        },
        stopObserver,
        cleanup,
    });
} catch { /* ignore */ }
