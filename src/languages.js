// Language detection (field hints → content sniff → default) and cached language packs.
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { markdown } from '@codemirror/lang-markdown';
import { LANGUAGES } from './options.js';
export { LANGUAGES } from './options.js';

const FACTORIES = { markdown, css, html };
const CACHE = new Map();

export function getFieldPurpose(textarea) {
    const hint = `${textarea?.dataset?.for || ''} ${textarea?.name || ''} ${textarea?.id || ''}`.toLowerCase();
    if (/customcss|custom[_-]?css|\bcss\b/.test(hint)) return 'css';
    if (/html/.test(hint)) return 'html';
    if (/desc|personality|scenario|example|first[_-]?mes|system|prompt|note|summary|greeting|character|persona|worldinfo|lorebook|entry[_-]?content/.test(hint)) return 'prose';
    return null;
}

export function detectLanguage(textarea, settings) {
    const purpose = getFieldPurpose(textarea);
    if (purpose) return purpose === 'prose' ? 'markdown' : purpose;
    const v = textarea?.value?.trim() || '';
    const s = v.slice(0, 200);
    if (/^<!doctype\s+html\b|^<html(?:\s|>)/i.test(s) || /^<(div|p|span|section|article|ul|table|style)\b[^>]*>[\s\S]*<\/\1>/i.test(v)) return 'html';
    if (/\{[\s\S]*?:[\s\S]*?;[\s\S]*?\}/.test(s) && /[.#][\w-]/.test(s)) return 'css';
    return LANGUAGES.includes(settings?.defaultLanguage) ? settings.defaultLanguage : 'markdown';
}

export function loadLanguageExtension(id) {
    if (!FACTORIES[id]) return null;
    if (!CACHE.has(id)) CACHE.set(id, FACTORIES[id]());
    return CACHE.get(id);
}
