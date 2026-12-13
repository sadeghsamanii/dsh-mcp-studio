/**
 * dsh-mcp-studio — browser half.
 *
 * پنل «مدیریت اتصالات» در نوار کنار: فهرست سرورهای MCP (لوکال stdio و سرویس‌های
 * خارجی HTTP)، افزودن، ویرایش، حذف، فعال/غیرفعال، تست اتصال و دیدن ابزارهای
 * هر سرور. تمام متن رابط فارسی و راست‌به‌چپ است.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EN_DICT, FA_DICT, AR_DICT } from './dict.js'

const h = React.createElement

/** namespace دیکشنری این پلاگین در سرویس locale. */
const NS = 'mcpStudio'
/** تابع ترجمه؛ تا اجرای apply به همان کلید برمی‌گردد. */
let t = (key) => key

/** قالب‌های پیام نیمهٔ Host که با مقدار واقعی ساخته می‌شوند (کلیدهای دارای جای‌نگهدار). */
const HOST_TEMPLATES = Object.keys(EN_DICT)
  .filter(key => /\{[a-z]+\}/i.test(key))
  .map(key => {
    const parts = key.split(/(\{[a-z]+\})/i)
    const names = parts.filter(part => /^\{[a-z]+\}$/i.test(part)).map(part => part.slice(1, -1))
    const source = parts
      .map(part => (/^\{[a-z]+\}$/i.test(part) ? '(.+?)' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      .join('')
    return { key, names, pattern: new RegExp(`^${source}$`) }
  })
  .sort((a, b) => b.key.length - a.key.length)

/**
 * ترجمهٔ پیام نیمهٔ Host. نیمهٔ Host سرویس locale ندارد و همیشه فارسی برمی‌گرداند؛
 * اینجا در زبان فعال ترجمه می‌شود. اگر کلید دقیق باشد همان t(...) کافی است، وگرنه
 * قالب‌های دارای جای‌نگهدار تطبیق داده می‌شوند تا پیام‌هایی که Host با مقدار واقعی
 * ساخته است هم ترجمه شوند.
 */
function tHost(message) {
  const text = String(message ?? '')
  if (text === '') return text
  const exact = t(text)
  if (exact !== text) return exact
  for (const { key, names, pattern } of HOST_TEMPLATES) {
    const match = pattern.exec(text)
    if (match === null) continue
    let out = t(key)
    if (out === key) continue
    // مقدارها خودشان ممکن است پیام دیگری باشند؛ بازگشتی ترجمه می‌شوند.
    names.forEach((name, index) => { out = out.split(`{${name}}`).join(tHost(match[index + 1])) })
    return out
  }
  return text
}

const PANEL_ID = 'mcp'
const STYLE_ID = 'dsh-mcp-studio-style'

const CSS = `
.mc-root{
  --mc-bg:#fafafa;--mc-surface:#ffffff;--mc-surface-2:#f1f2f5;--mc-overlay:#ffffff;--mc-code:#f6f7f9;
  --mc-border:rgba(15,17,21,.14);--mc-border-2:rgba(15,17,21,.26);
  --mc-text:#15171c;--mc-muted:#5d6272;--mc-faint:#878c9a;
  --mc-accent:#3b6ef5;--mc-accent-fg:#ffffff;--mc-danger:#d92d20;--mc-success:#067647;--mc-warn:#b54708;
  color-scheme:light;
  height:100%;overflow:auto;direction:rtl;background:var(--mc-bg);color:var(--mc-text);
  font-family:"Vazirmatn","IRANSans","Segoe UI",system-ui,sans-serif;padding:22px 26px 60px}
body[data-ds-dark-theme] .mc-root,html[data-ds-dark-theme] .mc-root,html[data-theme="dark"] .mc-root{
  --mc-bg:#151517;--mc-surface:#1e1e22;--mc-surface-2:#26262c;--mc-overlay:#1c1c21;--mc-code:#121214;
  --mc-border:rgba(255,255,255,.12);--mc-border-2:rgba(255,255,255,.22);
  --mc-text:#e9e9ec;--mc-muted:#b6b6c0;--mc-faint:#7c7c88;
  --mc-accent:#4f7cff;--mc-accent-fg:#ffffff;--mc-danger:#ff7a7a;--mc-success:#4ade80;--mc-warn:#fbbf24;
  color-scheme:dark}
.mc-wrap{max-width:1180px;margin:0 auto}
.mc-head{display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap;margin-bottom:18px}
.mc-title{font-size:20px;font-weight:700;margin:0 0 4px}
.mc-sub{margin:0;font-size:12.5px;color:var(--mc-muted);line-height:1.9}
.mc-head-actions{margin-inline-start:auto;display:flex;gap:8px;align-items:center}
.mc-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--mc-border);background:var(--mc-surface);color:var(--mc-text);border-radius:10px;padding:8px 13px;font-size:12.5px;font-family:inherit;cursor:pointer;transition:background .15s,border-color .15s;white-space:nowrap}
.mc-btn:hover{background:var(--mc-surface-2);border-color:var(--mc-border-2)}
.mc-btn:disabled{opacity:.5;cursor:not-allowed}
.mc-btn--primary{background:var(--mc-accent);border-color:transparent;color:var(--mc-accent-fg);font-weight:600}
.mc-btn--primary:hover{background:var(--mc-accent);filter:brightness(1.1)}
.mc-btn--danger{color:var(--mc-danger);border-color:color-mix(in srgb,var(--mc-danger) 45%,transparent)}
.mc-btn--ghost{background:transparent}
.mc-btn--sm{padding:5px 10px;font-size:11.5px;border-radius:8px}
.mc-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:22px 0 18px}
.mc-stat{background:var(--mc-surface);border:1px solid var(--mc-border);border-radius:12px;padding:14px 16px}
.mc-stat b{display:block;font-size:18px;font-weight:700;line-height:1.4}
.mc-stat span{font-size:11.5px;color:var(--mc-muted)}
.mc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px;margin-top:4px}
.mc-card{background:var(--mc-surface);border:1px solid var(--mc-border);border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:12px;transition:border-color .15s;margin-bottom:18px}
.mc-card:hover{border-color:var(--mc-border-2)}
.mc-card-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mc-name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;font-weight:700;direction:ltr;unicode-bidi:isolate}
.mc-badge{font-size:10.5px;padding:2px 8px;border-radius:999px;border:1px solid var(--mc-border);color:var(--mc-muted);white-space:nowrap}
.mc-badge--http{color:var(--mc-accent);border-color:color-mix(in srgb,var(--mc-accent) 45%,transparent)}
.mc-badge--ok{color:var(--mc-success);border-color:color-mix(in srgb,var(--mc-success) 45%,transparent)}
.mc-badge--bad{color:var(--mc-danger);border-color:color-mix(in srgb,var(--mc-danger) 45%,transparent)}
.mc-badge--warn{color:var(--mc-warn);border-color:color-mix(in srgb,var(--mc-warn) 45%,transparent)}
.mc-target{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px;direction:ltr;text-align:left;color:var(--mc-faint);background:var(--mc-code);border-radius:7px;padding:6px 9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-meta{font-size:11.5px;color:var(--mc-muted);line-height:1.9}
.mc-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px}
.mc-tools{background:var(--mc-code);border-radius:9px;padding:8px 10px;max-height:180px;overflow:auto;display:flex;flex-direction:column;gap:4px}
.mc-tool{font-family:ui-monospace,monospace;font-size:11px;direction:ltr;text-align:left;color:var(--mc-text);opacity:.9}
.mc-empty{text-align:center;padding:56px 20px;color:var(--mc-muted);font-size:13px;border:1px dashed var(--mc-border);border-radius:14px}
.mc-error{background:color-mix(in srgb,var(--mc-danger) 12%,transparent);border:1px solid color-mix(in srgb,var(--mc-danger) 45%,transparent);color:var(--mc-danger);padding:10px 12px;border-radius:10px;font-size:12px;line-height:1.9}
.mc-ok{background:color-mix(in srgb,var(--mc-success) 12%,transparent);border:1px solid color-mix(in srgb,var(--mc-success) 40%,transparent);color:var(--mc-success);padding:9px 12px;border-radius:10px;font-size:11.5px;line-height:1.9}
.mc-loading{padding:40px;text-align:center;color:var(--mc-muted);font-size:12.5px}
.mc-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:24px;z-index:60;direction:rtl}
.mc-modal{background:var(--mc-overlay);border:1px solid var(--mc-border-2);border-radius:16px;width:min(760px,100%);max-height:88vh;display:flex;flex-direction:column;box-shadow:0 24px 70px rgba(0,0,0,.5);overflow:hidden}
.mc-modal--sm{width:min(470px,100%)}
.mc-modal-head{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--mc-border)}
.mc-modal-title{font-size:14px;font-weight:700;margin:0}
.mc-modal-sub{font-family:ui-monospace,monospace;font-size:11px;direction:ltr;color:var(--mc-faint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-modal-body{padding:16px 18px;overflow:auto;display:flex;flex-direction:column;gap:12px}
.mc-modal-foot{display:flex;gap:8px;padding:12px 18px;border-top:1px solid var(--mc-border);justify-content:flex-end}
.mc-field{display:flex;flex-direction:column;gap:6px}
.mc-label{font-size:12px;color:var(--mc-muted)}
.mc-hint{font-size:11.5px;color:var(--mc-faint);line-height:1.9;margin:0}
.mc-input,.mc-select,.mc-area{background:var(--mc-code);border:1px solid var(--mc-border);border-radius:10px;padding:9px 12px;color:var(--mc-text);font-family:inherit;font-size:12.5px;outline:none;width:100%}
.mc-input:focus,.mc-select:focus,.mc-area:focus{border-color:var(--mc-accent)}
.mc-input--ltr{direction:ltr;text-align:left;font-family:ui-monospace,monospace}
.mc-area{direction:ltr;text-align:left;font-family:ui-monospace,monospace;min-height:70px;resize:vertical}
.mc-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.mc-kv{display:flex;gap:6px;align-items:center}
.mc-toggle{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--mc-text);cursor:pointer}
.mc-toggle input{width:16px;height:16px;accent-color:var(--mc-accent)}
.mc-chip-row{display:flex;gap:8px;flex-wrap:wrap}
.mc-chip{border:1px solid var(--mc-border);background:transparent;color:var(--mc-muted);border-radius:999px;padding:5px 11px;font-size:11.5px;font-family:inherit;cursor:pointer}
.mc-chip[data-on="1"]{background:color-mix(in srgb,var(--mc-accent) 18%,transparent);border-color:color-mix(in srgb,var(--mc-accent) 55%,transparent);color:var(--mc-text)}
.mc-toast{position:fixed;inset-block-end:22px;inset-inline-start:50%;transform:translateX(-50%);background:var(--mc-overlay);border:1px solid var(--mc-border-2);color:var(--mc-text);padding:10px 18px;border-radius:999px;font-size:12.5px;z-index:80;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.mc-toast[data-kind="error"]{border-color:color-mix(in srgb,var(--mc-danger) 60%,transparent);color:var(--mc-danger)}
.mc-warn{background:color-mix(in srgb,var(--mc-warn) 12%,transparent);border:1px solid color-mix(in srgb,var(--mc-warn) 42%,transparent);color:var(--mc-warn);padding:9px 12px;border-radius:10px;font-size:11.5px;line-height:1.9}
.mc-imp-actions{display:flex;gap:6px;flex-wrap:wrap}
.mc-imp-list{display:flex;flex-direction:column;gap:6px}
.mc-imp-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;background:var(--mc-code);border:1px solid var(--mc-border);border-radius:9px;padding:7px 10px}
.mc-imp-reason{font-size:11.5px;color:var(--mc-muted);line-height:1.85}
@media (max-width:720px){.mc-root{padding:16px 14px 50px}.mc-grid{grid-template-columns:1fr}.mc-row{grid-template-columns:1fr}.mc-head-actions{width:100%;margin-inline-start:0}}
.mc-tabs{display:flex;gap:6px;margin:0 0 16px;border-bottom:1px solid var(--mc-border)}
.mc-tab{border:1px solid transparent;border-bottom:none;background:transparent;color:var(--mc-muted);
  padding:9px 16px;border-radius:10px 10px 0 0;font-family:inherit;font-size:13.5px;cursor:pointer;margin-bottom:-1px}
.mc-tab:hover{color:var(--mc-text)}
.mc-tab[data-on="1"]{background:var(--mc-surface);border-color:var(--mc-border);color:var(--mc-text);font-weight:600}
.mc-ztop{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap}
.mc-zlogo{width:38px;height:38px;border-radius:10px;background:#ff4f00;display:grid;place-items:center;color:#fff;font-weight:800;font-size:17px;flex:none}
.mc-zhead{display:flex;align-items:center;gap:12px}
.mc-zname{font-size:15px;font-weight:700;margin:0}
.mc-zdesc{margin:2px 0 0;font-size:12.5px;color:var(--mc-muted);line-height:1.9}
.mc-zgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;margin-top:16px}
.mc-zbox{background:var(--mc-code);border:1px solid var(--mc-border);border-radius:12px;padding:14px 16px;min-width:0;display:flex;flex-direction:column;gap:6px}
.mc-zbox b{display:block;font-size:12.5px;color:var(--mc-text)}
.mc-zbox span{font-size:12px;color:var(--mc-muted);line-height:2;word-break:break-word;overflow-wrap:anywhere;unicode-bidi:plaintext}
.mc-market{display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:16px;margin-top:16px}
.mc-app{background:var(--mc-surface);border:1px solid var(--mc-border);border-radius:13px;padding:16px;display:flex;flex-direction:column;gap:10px;min-width:0}
.mc-app-top{display:flex;align-items:center;gap:10px;min-width:0}
.mc-app-icon{width:30px;height:30px;border-radius:8px;background:var(--mc-code);object-fit:contain;flex:none}
.mc-app-name{font-size:13px;font-weight:600;margin:0;line-height:1.5;overflow-wrap:anywhere}
.mc-app-desc{font-size:11.5px;color:var(--mc-muted);line-height:1.85;margin:0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.mc-app-foot{display:flex;align-items:center;gap:8px;margin-top:auto}
.mc-search{flex:1;min-width:210px;background:var(--mc-code);border:1px solid var(--mc-border);border-radius:10px;
  padding:9px 12px;color:var(--mc-text);font-family:inherit;font-size:13px}
.mc-search:focus{outline:2px solid var(--mc-accent);outline-offset:1px}
.mc-more{display:flex;justify-content:center;margin:18px 0 4px}
.mc-dot{width:8px;height:8px;border-radius:50%;display:inline-block;margin-inline-end:6px}
.mc-dot--ok{background:var(--mc-success)}
.mc-spin{display:inline-block;width:12px;height:12px;border:2px solid var(--mc-border);border-top-color:var(--mc-accent);
  border-radius:50%;animation:mc-rot .8s linear infinite;vertical-align:-1px}
@keyframes mc-rot{to{transform:rotate(360deg)}}

`

function ensureStyle() {
  if (typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID) !== null) return
  const el = document.createElement('style')
  el.id = STYLE_ID
  el.setAttribute('data-plugin', 'dsh-mcp-studio')
  el.textContent = CSS
  document.head.append(el)
}

function apiUrl(path) {
  return new URL(`mcp-studio/api/${path}`, document.baseURI).href
}

async function api(path, options) {
  const settings = options ?? {}
  const init = { credentials: 'same-origin', method: settings.method ?? 'GET' }
  if (settings.body !== undefined) {
    init.body = settings.body
    init.headers = { 'content-type': 'application/json' }
  }
  const response = await fetch(apiUrl(path), init)
  const text = await response.text()
  let payload = {}
  try {
    payload = text === '' ? {} : JSON.parse(text)
  } catch {
    throw new Error(t('پاسخ سرور خوانده نشد؛ احتمالاً نشست شما منقضی شده است. صفحه را دوباره باز کنید.'))
  }
  if (!response.ok) throw new Error(payload.error ? tHost(payload.error) : t('خطای سرور ({status})').replace('{status}', String(response.status)))
  return payload
}

const ICONS = {
  plug: ['M9 3v6M15 3v6', 'M7 9h10v4a5 5 0 0 1-5 5 5 5 0 0 1-5-5z', 'M12 18v3'],
  plus: ['M12 5v14M5 12h14'],
  refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 5v6h-6'],
  edit: ['M4 20h4l10-10-4-4L4 16z', 'M13.5 6.5l4 4'],
  trash: ['M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13'],
  bolt: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  close: ['M6 6l12 12M18 6L6 18'],
  power: ['M12 3v9', 'M6.5 7a8 8 0 1 0 11 0'],
  list: ['M4 6h16M4 12h16M4 18h16'],
  braces: ['M9 4H8a2 2 0 0 0-2 2v3a2 2 0 0 1-2 2 2 2 0 0 1 2 2v3a2 2 0 0 0 2 2h1', 'M15 4h1a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2 2 2 0 0 0-2 2v3a2 2 0 0 1-2 2h-1'],
  paste: ['M9 4h6v3H9z', 'M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2', 'M8 12h8M8 16h5'],
}

function Icon({ name, size }) {
  const paths = ICONS[name] ?? []
  return h(
    'svg',
    {
      width: size ?? 16, height: size ?? 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
    },
    paths.map((d, index) => h('path', { key: index, d })),
  )
}

/** برچسب فارسی وضعیت اتصال. */
function statusLabel(status) {
  const state = status?.state ?? 'unknown'
  if (state === 'connected') return { text: status.toolCount === undefined ? t('متصل') : t('متصل — {count} ابزار').replace('{count}', String(status.toolCount)), kind: 'ok' }
  if (state === 'connecting') return { text: t('در حال اتصال (تلاش {attempt})').replace('{attempt}', String(status.attempt ?? 1)), kind: 'warn' }
  if (state === 'reconnecting') return { text: t('اتصال مجدد (تلاش {attempt})').replace('{attempt}', String(status.attempt ?? 1)), kind: 'warn' }
  if (state === 'disabled') return { text: t('غیرفعال'), kind: '' }
  if (state === 'waiting-credentials') return { text: t('منتظر اعتبارنامه'), kind: 'warn' }
  if (state === 'closed') return { text: t('بسته'), kind: '' }
  if (state === 'failed') return { text: status.reason === undefined ? t('خطا') : t('خطا ({reason})').replace('{reason}', String(status.reason)), kind: 'bad' }
  return { text: t('نامعلوم'), kind: '' }
}

function Modal({ title, subtitle, onClose, children, footer, small }) {
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return h(
    'div',
    { className: 'mc-overlay', onMouseDown: event => { if (event.target === event.currentTarget) onClose() } },
    h(
      'div',
      { className: `mc-modal${small === true ? ' mc-modal--sm' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h(
        'div',
        { className: 'mc-modal-head' },
        h('div', { style: { minWidth: 0, flex: 1 } },
          h('h3', { className: 'mc-modal-title' }, title),
          subtitle ? h('div', { className: 'mc-modal-sub', title: subtitle }, subtitle) : null),
        h('button', { type: 'button', className: 'mc-btn mc-btn--ghost mc-btn--sm', onClick: onClose, 'aria-label': t('بستن') }, h(Icon, { name: 'close', size: 14 })),
      ),
      h('div', { className: 'mc-modal-body' }, children),
      footer ? h('div', { className: 'mc-modal-foot' }, footer) : null,
    ),
  )
}

/** ویرایشگر جفت‌های کلید/مقدار. */
function KeyValueEditor({ rows, onChange, keyPlaceholder, valuePlaceholder }) {
  const list = rows.length === 0 ? [{ key: '', value: '' }] : rows
  const update = (index, part, value) => {
    const next = list.map((row, position) => (position === index ? { ...row, [part]: value } : row))
    onChange(next)
  }
  return h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
    list.map((row, index) => h(
      'div',
      { className: 'mc-kv', key: index },
      h('input', { className: 'mc-input mc-input--ltr', placeholder: keyPlaceholder, value: row.key, onChange: event => update(index, 'key', event.target.value) }),
      h('input', { className: 'mc-input mc-input--ltr', placeholder: valuePlaceholder, value: row.value, onChange: event => update(index, 'value', event.target.value) }),
      h('button', {
        type: 'button', className: 'mc-btn mc-btn--sm mc-btn--ghost', 'aria-label': t('حذف سطر'),
        onClick: () => onChange(list.filter((_, position) => position !== index)),
      }, h(Icon, { name: 'trash', size: 13 })),
    )),
    h('button', {
      type: 'button', className: 'mc-btn mc-btn--sm', style: { alignSelf: 'flex-start' },
      onClick: () => onChange([...list, { key: '', value: '' }]),
    }, h(Icon, { name: 'plus', size: 13 }), t(' افزودن سطر')),
  )
}

/**
 * تشخیص حالت احراز هویت از هدرهای ذخیره‌شدهٔ یک سرور.
 * «bearer» یعنی هدر `Authorization: Bearer …` وجود دارد و توکنش جدا می‌شود تا در
 * فیلد توکن نشان داده شود؛ بقیهٔ هدرها به‌عنوان هدر اضافی نگه داشته می‌شوند.
 * @param headersRaw - هدرهای خام سرور.
 * @returns حالت احراز، توکن استخراج‌شده و هدرهای دیگر.
 */
function detectAuth(headersRaw) {
  const rows = Object.entries(headersRaw ?? {}).map(([key, value]) => ({ key, value: String(value ?? '') }))
  const auth = rows.find(row => row.key.toLowerCase() === 'authorization')
  const rest = rows.filter(row => row.key.toLowerCase() !== 'authorization')
  if (auth === undefined) return { mode: rest.length > 0 ? 'custom' : 'none', token: '', rows: rest }
  const match = /^bearer\s+(.+)$/i.exec(auth.value.trim())
  if (match !== null) return { mode: 'bearer', token: match[1], rows: rest }
  return { mode: 'custom', token: '', rows }
}

/** حدس نام سرور از دامنهٔ آدرس (برای پُرکردن خودکار نام). */
function guessNameFromUrl(value) {
  try {
    const host = new URL(String(value)).hostname.replace(/^www\./i, '')
    const first = host.split('.')[0].replace(/[^A-Za-z0-9_-]/g, '-')
    return first.slice(0, 32)
  } catch {
    return ''
  }
}

/**
 * نام یکتا از یک نام پیشنهادی: اگر تکراری باشد پسوند -2 و -3 … می‌گیرد تا هرگز
 * سرور موجودی ناخواسته جایگزین نشود.
 * @param base - نام پیشنهادی.
 * @param taken - مجموعهٔ نام‌های موجود.
 * @returns نام آزاد.
 */
function uniqueName(base, taken) {
  if (base === '' || !taken.has(base)) return base
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${base.slice(0, 28)}-${index}`
    if (!taken.has(candidate)) return candidate
  }
  return base
}

/** نمایش پوشاندهٔ توکن برای پیش‌نمایش هدر. */
function maskToken(token) {
  const text = String(token ?? '')
  if (text === '') return '••••'
  return text.length <= 8 ? '••••' : `${text.slice(0, 4)}••••${text.slice(-4)}`
}

function ServerForm({ server, existingNames, onClose, onSaved, notify }) {
  const editing = server !== null
  const taken = useMemo(() => new Set(existingNames ?? []), [existingNames])
  const detected = useMemo(() => detectAuth(server?.headersRaw), [server])
  const [name, setName] = useState(server?.name ?? '')
  const [original, setOriginal] = useState(server?.name ?? '')
  const [transport, setTransport] = useState(server?.transport === 'streamable-http' ? 'streamable-http' : 'stdio')
  const [url, setUrl] = useState(server?.url ?? '')
  const [authMode, setAuthMode] = useState(detected.mode)
  const [token, setToken] = useState(detected.token)
  const [headers, setHeaders] = useState(() => detected.rows)
  const [command, setCommand] = useState(server?.command ?? '')
  const [args, setArgs] = useState(() => (server?.args ?? []).join('\n'))
  const [env, setEnv] = useState(() => Object.entries(server?.envRaw ?? {}).map(([key, value]) => ({ key, value })))
  const [cwd, setCwd] = useState(server?.cwd ?? '')
  const [enabled, setEnabled] = useState(server?.enabled !== false)
  const [startupTimeoutMs, setStartupTimeoutMs] = useState(String(server?.startupTimeoutMs ?? 30000))
  const [reconnectEnabled, setReconnectEnabled] = useState(server?.reconnectEnabled === true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(null)

  // نام هدف با سرور دیگری تداخل دارد؟ (جلوگیری از پاک‌شدن ناخواستهٔ سرور موجود)
  const collides = name.trim() !== '' && name.trim() !== original && taken.has(name.trim())

  const save = useCallback(async allowOverwrite => {
    setBusy(true)
    setError(null)
    if (transport === 'streamable-http' && authMode === 'bearer' && token.trim() === '') {
      setError(t('در حالت «توکن Bearer» توکن را وارد کنید، یا حالت احراز هویت را روی «بدون احراز» بگذارید.'))
      setBusy(false)
      return
    }
    if (collides && allowOverwrite !== true) {
      setConflict(name.trim())
      setBusy(false)
      return
    }
    try {
      const entry = transport === 'stdio'
        ? {
            transport, enabled, command, args: args.split('\n').map(line => line.trim()).filter(line => line !== ''),
            env: env.filter(row => row.key.trim() !== ''), cwd, startupTimeoutMs,
            reconnect: reconnectEnabled ? {} : { enabled: false },
          }
        : {
            transport, enabled, url, startupTimeoutMs,
            headers: authMode === 'custom'
              ? headers.filter(row => row.key.trim() !== '')
              : headers.filter(row => row.key.trim() !== '' && row.key.toLowerCase() !== 'authorization'),
            ...(authMode === 'bearer' ? { token: token.trim() } : {}),
            reconnect: reconnectEnabled ? {} : { enabled: false },
          }
      await api('save', { method: 'POST', body: JSON.stringify({ name: name.trim(), original, entry, ...(allowOverwrite === true ? { overwrite: true } : {}) }) })
      notify(t('سرور «{name}» ذخیره شد.').replace('{name}', name.trim()))
      onSaved()
    } catch (caught) {
      setError(tHost(caught.message))
      setBusy(false)
    }
  }, [args, authMode, collides, command, cwd, enabled, env, headers, name, notify, onSaved, original, reconnectEnabled, startupTimeoutMs, token, transport, url])

  return h(
    Modal,
    {
      title: editing ? t('ویرایش سرور MCP') : t('افزودن سرور MCP'),
      subtitle: editing ? original : t('stdio برای سرورهای لوکال، streamable-http برای سرویس‌های خارجی'),
      onClose,
      footer: [
        h('button', { key: 'cancel', type: 'button', className: 'mc-btn', onClick: onClose }, t('انصراف')),
        conflict === null
          ? h('button', { key: 'save', type: 'button', className: 'mc-btn mc-btn--primary', onClick: () => void save(false), disabled: busy || name.trim() === '' }, busy ? t('در حال ذخیره…') : t('ذخیره'))
          : [
              h('button', { key: 'rename', type: 'button', className: 'mc-btn', onClick: () => { setConflict(null) } }, t('نام را عوض می‌کنم')),
              h('button', { key: 'force', type: 'button', className: 'mc-btn mc-btn--danger', onClick: () => { setConflict(null); void save(true) } }, t('جایگزینی «{name}»').replace('{name}', conflict)),
            ],
      ],
    },
    error === null ? null : h('div', { className: 'mc-error' }, error),
    conflict === null ? null : h('div', { className: 'mc-warn' },
      t('⚠️ سروری با نام «{name}» از قبل وجود دارد. اگر ادامه دهید، آن سرور و همهٔ ابزارهایش با این تنظیمات جایگزین می‌شود. اگر منظورتان افزودن سرور تازه است، نام دیگری بگذارید.').replace('{name}', conflict)),
    h('div', { className: 'mc-field' },
      h('label', { className: 'mc-label' }, t('نام سرور (کلید یکتا — پیشوند ابزارها می‌شود)')),
      h('input', {
        className: 'mc-input mc-input--ltr', placeholder: 'github', value: name,
        onChange: event => { setName(event.target.value); setConflict(null) },
      }),
      collides ? h('p', { className: 'mc-hint', style: { color: 'var(--mc-warn)' } }, t('«{name}» از قبل هست؛ ذخیره، آن سرور را جایگزین می‌کند.').replace('{name}', name.trim())) : null),
    h('div', { className: 'mc-field' },
      h('label', { className: 'mc-label' }, t('نوع اتصال')),
      h('div', { className: 'mc-chip-row' },
        h('button', { type: 'button', className: 'mc-chip', 'data-on': transport === 'stdio' ? '1' : '0', onClick: () => setTransport('stdio') }, t('لوکال (stdio)')),
        h('button', { type: 'button', className: 'mc-chip', 'data-on': transport === 'streamable-http' ? '1' : '0', onClick: () => setTransport('streamable-http') }, t('خارجی (streamable-http)')))),
    transport === 'stdio'
      ? [
          h('div', { className: 'mc-field', key: 'command' },
            h('label', { className: 'mc-label' }, t('دستور اجرا (command)')),
            h('input', { className: 'mc-input mc-input--ltr', placeholder: 'npx', value: command, onChange: event => setCommand(event.target.value) })),
          h('div', { className: 'mc-field', key: 'args' },
            h('label', { className: 'mc-label' }, t('آرگومان‌ها (هر خط یک آرگومان)')),
            h('textarea', { className: 'mc-area', placeholder: '-y\n@modelcontextprotocol/server-filesystem\n/srv/data', value: args, onChange: event => setArgs(event.target.value) })),
          h('div', { className: 'mc-field', key: 'env' },
            h('label', { className: 'mc-label' }, t('متغیرهای محیطی')),
            h(KeyValueEditor, { rows: env, onChange: setEnv, keyPlaceholder: 'API_KEY', valuePlaceholder: t('مقدار') })),
          h('div', { className: 'mc-field', key: 'cwd' },
            h('label', { className: 'mc-label' }, t('پوشهٔ اجرا (اختیاری)')),
            h('input', { className: 'mc-input mc-input--ltr', placeholder: '/srv/data', value: cwd, onChange: event => setCwd(event.target.value) })),
        ]
      : [
          h('div', { className: 'mc-field', key: 'url' },
            h('label', { className: 'mc-label' }, t('آدرس سرور (url)')),
            h('input', {
              className: 'mc-input mc-input--ltr', placeholder: 'https://mcp.example.com/mcp', value: url,
              onChange: event => setUrl(event.target.value),
              onBlur: () => {
                if (name.trim() !== '') return
                const guessed = guessNameFromUrl(url)
                if (guessed !== '') setName(uniqueName(guessed, taken))
              },
            })),
          h('div', { className: 'mc-field', key: 'auth' },
            h('label', { className: 'mc-label' }, t('احراز هویت')),
            h('div', { className: 'mc-chip-row' },
              h('button', { type: 'button', className: 'mc-chip', 'data-on': authMode === 'none' ? '1' : '0', onClick: () => setAuthMode('none') }, t('بدون احراز')),
              h('button', { type: 'button', className: 'mc-chip', 'data-on': authMode === 'bearer' ? '1' : '0', onClick: () => setAuthMode('bearer') }, t('توکن Bearer')),
              h('button', { type: 'button', className: 'mc-chip', 'data-on': authMode === 'custom' ? '1' : '0', onClick: () => setAuthMode('custom') }, t('هدر سفارشی'))),
            authMode === 'bearer'
              ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 } },
                  h('input', {
                    className: 'mc-input mc-input--ltr', placeholder: t('توکن را اینجا بچسبانید (بدون کلمهٔ Bearer)'),
                    value: token, onChange: event => setToken(event.target.value), autoComplete: 'off', spellCheck: false,
                  }),
                  h('p', { className: 'mc-hint' },
                    t('فقط توکن را بچسبانید؛ پنل خودش هدر '), h('code', { dir: 'ltr' }, 'Authorization: Bearer …'),
                    t(' را می‌سازد. اگر کلمهٔ «Bearer» را هم همراه توکن کپی کرده‌اید، خودکار حذف می‌شود.')),
                  h('div', { className: 'mc-target', title: 'Authorization: Bearer …' }, `Authorization: Bearer ${maskToken(token)}`))
              : null,
            authMode === 'custom'
              ? h('div', { style: { marginTop: 4 } },
                  h(KeyValueEditor, { rows: headers, onChange: setHeaders, keyPlaceholder: 'Authorization', valuePlaceholder: 'Bearer …' }))
              : null,
            authMode === 'bearer' && headers.length > 0
              ? h('div', { className: 'mc-field', style: { marginTop: 4 } },
                  h('label', { className: 'mc-label' }, t('هدرهای اضافی (اختیاری)')),
                  h(KeyValueEditor, { rows: headers, onChange: setHeaders, keyPlaceholder: 'X-Api-Key', valuePlaceholder: t('مقدار') }))
              : null,
            authMode === 'bearer' && headers.length === 0
              ? h('button', {
                  type: 'button', className: 'mc-btn mc-btn--sm mc-btn--ghost', style: { alignSelf: 'flex-start', marginTop: 4 },
                  onClick: () => setHeaders([{ key: '', value: '' }]),
                }, t('+ هدر اضافی'))
              : null),
        ],
    h('div', { className: 'mc-row' },
      h('div', { className: 'mc-field' },
        h('label', { className: 'mc-label' }, t('مهلت راه‌اندازی (میلی‌ثانیه)')),
        h('input', { className: 'mc-input mc-input--ltr', value: startupTimeoutMs, onChange: event => setStartupTimeoutMs(event.target.value) })),
      h('div', { className: 'mc-field' },
        h('label', { className: 'mc-label' }, t('وضعیت')),
        h('label', { className: 'mc-toggle' }, h('input', { type: 'checkbox', checked: enabled, onChange: event => setEnabled(event.target.checked) }), t('فعال باشد')))),
    h('label', { className: 'mc-toggle' }, h('input', { type: 'checkbox', checked: reconnectEnabled, onChange: event => setReconnectEnabled(event.target.checked) }), t('اتصال مجدد خودکار در صورت قطع شدن')),
    h('p', { className: 'mc-hint' }, t('مقادیر حساس هدرها و متغیرهای محیطی فقط به‌صورت پوشانده‌شده در فهرست نمایش داده می‌شوند؛ هنگام ویرایش، مقدارها از نو نوشته می‌شوند.')),
    h('p', { className: 'mc-hint' }, t('به‌جای نوشتن توکن به‌صورت خام، از قالب اعتبارنامه استفاده کنید: '), h('code', { dir: 'ltr' }, '${credential:GITHUB_TOKEN}'), t(' — مقدار واقعی در کلید اعتبارنامهٔ همان نام نگه داشته می‌شود.')),
  )
}

function ServerCard({ server, onEdit, onDelete, onProbe, onRestart, onToggle, busy }) {
  const status = statusLabel(server.status)
  const target = server.transport === 'streamable-http' ? server.url : [server.command, ...(server.args ?? [])].join(' ')
  return h(
    'article',
    { className: 'mc-card' },
    h('div', { className: 'mc-card-top' },
      h('span', { className: 'mc-name' }, server.name),
      h('span', { className: `mc-badge${server.transport === 'streamable-http' ? ' mc-badge--http' : ''}` }, server.transport === 'streamable-http' ? t('خارجی HTTP') : t('لوکال stdio')),
      h('span', { className: `mc-badge${status.kind === '' ? '' : ` mc-badge--${status.kind}`}` }, status.text),
      server.enabled ? null : h('span', { className: 'mc-badge mc-badge--warn' }, t('خاموش'))),
    h('div', { className: 'mc-target', title: target }, target || '—'),
    h('div', { className: 'mc-meta' }, `${t('{count} ابزار شناخته‌شده').replace('{count}', String((server.tools ?? []).length))}${server.reconnectEnabled ? ' ' + t('· اتصال مجدد خودکار') : ''}`),
    (server.tools ?? []).length > 0
      ? h('div', { className: 'mc-tools' }, server.tools.slice(0, 8).map(name => h('span', { className: 'mc-tool', key: name }, name)),
          server.tools.length > 8 ? h('span', { className: 'mc-tool' }, t('… و {count} ابزار دیگر').replace('{count}', String(server.tools.length - 8))) : null)
      : null,
    h('div', { className: 'mc-actions' },
      h('button', { type: 'button', className: 'mc-btn mc-btn--sm', onClick: () => onProbe(server), disabled: busy }, h(Icon, { name: 'bolt', size: 13 }), t(' تست اتصال')),
      h('button', { type: 'button', className: 'mc-btn mc-btn--sm', onClick: () => onRestart(server), disabled: busy }, h(Icon, { name: 'refresh', size: 13 }), t(' راه‌اندازی مجدد')),
      h('button', { type: 'button', className: 'mc-btn mc-btn--sm', onClick: () => onEdit(server) }, h(Icon, { name: 'edit', size: 13 }), t(' ویرایش')),
      h('button', { type: 'button', className: 'mc-btn mc-btn--sm', onClick: () => onToggle(server), disabled: busy }, h(Icon, { name: 'power', size: 13 }), server.enabled ? t(' خاموش کن') : t(' روشن کن')),
      h('button', { type: 'button', className: 'mc-btn mc-btn--sm mc-btn--danger', onClick: () => onDelete(server) }, h(Icon, { name: 'trash', size: 13 }), t(' حذف')),
    ),
  )
}

/** قالب نمونهٔ JSON که کاربر می‌تواند مستقیم جای‌گذاری کند. */
function importSample() {
  return `{
  "mcpServers": {
    "my-server": {
      "type": "http",
      "url": "https://example.com/mcp",
      "token": "${t('توکن-خود-را-اینجا-بچسبانید')}"
    }
  }
}`
}

/**
 * مودال «افزودن از JSON»: متن JSON را همان‌طور که از تنظیمات کلاینت‌های دیگر
 * کپی شده جای‌گذاری می‌کند و همهٔ سرورهای داخلش را یک‌جا اضافه می‌کند.
 */
export function ImportModal({ onClose, onDone, notify }) {
  const [text, setText] = useState('')
  const [overwrite, setOverwrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const run = useCallback(async dryRun => {
    setBusy(true)
    setError(null)
    try {
      const payload = await api('import', { method: 'POST', body: JSON.stringify({ text, overwrite, dryRun }) })
      setResult(payload)
      if (dryRun !== true && (payload.imported ?? []).length > 0) {
        notify(t('{count} سرور MCP افزوده شد.').replace('{count}', String(payload.imported.length)))
        onDone()
      }
    } catch (caught) {
      setError(tHost(caught.message))
      setResult(null)
    } finally {
      setBusy(false)
    }
  }, [notify, onDone, overwrite, text])

  const pasteFromClipboard = useCallback(async () => {
    try {
      const clip = await navigator.clipboard.readText()
      if (clip.trim() === '') {
        notify(t('کلیپ‌بورد خالی است.'), 'error')
        return
      }
      setText(clip)
      setResult(null)
      setError(null)
    } catch {
      notify(t('دسترسی به کلیپ‌بورد ممکن نشد؛ متن را دستی جای‌گذاری کنید.'), 'error')
    }
  }, [notify])

  const imported = result?.imported ?? []
  const skipped = result?.skipped ?? []
  const warnings = result?.warnings ?? []

  return h(
    Modal,
    {
      title: t('افزودن سرور از JSON'),
      subtitle: t('mcpServers / servers / نقشهٔ خام «نام → سرور»'),
      onClose,
      footer: [
        h('button', { key: 'cancel', type: 'button', className: 'mc-btn', onClick: onClose }, t('انصراف')),
        h('button', {
          key: 'check', type: 'button', className: 'mc-btn',
          onClick: () => void run(true), disabled: busy || text.trim() === '',
        }, busy ? '…' : t('بررسی')),
        h('button', {
          key: 'import', type: 'button', className: 'mc-btn mc-btn--primary',
          onClick: () => void run(false), disabled: busy || text.trim() === '',
        }, busy ? t('در حال افزودن…') : t('افزودن')),
      ],
    },
    h('p', { className: 'mc-hint' },
      t('قطعهٔ JSON را همان‌طور که از تنظیمات کلاینت‌های دیگر (Claude Desktop، Cursor، VS Code) کپی کرده‌اید اینجا جای‌گذاری کنید. '),
      t('قالب‌های '), h('code', { dir: 'ltr' }, '{"mcpServers":{…}}'), t('، '), h('code', { dir: 'ltr' }, '{"servers":{…}}'),
      t(' و نقشهٔ خام '), h('code', { dir: 'ltr' }, t('{"نام":{…}}')), t(' پذیرفته می‌شوند. '),
      t('نوع '), h('code', { dir: 'ltr' }, 'http'), t(' به '), h('code', { dir: 'ltr' }, 'streamable-http'),
      t(' ترجمه می‌شود و سرور '), h('code', { dir: 'ltr' }, 'command'), t('-دار به‌صورت stdio ثبت می‌شود.')),
    h('p', { className: 'mc-hint' },
      t('🔑 اگر سرور فقط «آدرس + توکن» می‌دهد، لازم نیست هدر بنویسید: کلید '),
      h('code', { dir: 'ltr' }, '"token"'), t(' (یا '), h('code', { dir: 'ltr' }, '"apiKey"'), ' / ',
      h('code', { dir: 'ltr' }, '"access_token"'), t(') را بگذارید تا خودکار به هدر '),
      h('code', { dir: 'ltr' }, 'Authorization: Bearer …'), t(' تبدیل شود. '),
      t('برای چند هدر دلخواه هم '), h('code', { dir: 'ltr' }, '"headers"'), t(' کار می‌کند.')),
    h('div', { className: 'mc-field' },
      h('label', { className: 'mc-label' }, t('متن JSON')),
      h('textarea', {
        className: 'mc-area',
        style: { minHeight: 190 },
        spellCheck: false,
        placeholder: importSample(),
        value: text,
        onChange: event => { setText(event.target.value); setResult(null); setError(null) },
      })),
    h('div', { className: 'mc-imp-actions' },
      h('button', { type: 'button', className: 'mc-btn mc-btn--sm', onClick: () => void pasteFromClipboard() },
        h(Icon, { name: 'paste', size: 13 }), t(' چسباندن از کلیپ‌بورد')),
      h('button', {
        type: 'button', className: 'mc-btn mc-btn--sm',
        onClick: () => { setText(importSample()); setResult(null); setError(null) },
      }, h(Icon, { name: 'braces', size: 13 }), t(' گذاشتن قالب نمونه')),
      h('button', {
        type: 'button', className: 'mc-btn mc-btn--sm mc-btn--ghost',
        onClick: () => { setText(''); setResult(null); setError(null) },
      }, t(' پاک کردن'))),
    h('label', { className: 'mc-toggle' },
      h('input', { type: 'checkbox', checked: overwrite, onChange: event => setOverwrite(event.target.checked) }),
      t('جایگزینی سرورهای هم‌نام (در غیر این صورت سرورهای موجود دست‌نخورده می‌مانند)')),
    error === null ? null : h('div', { className: 'mc-error' }, error),
    result === null ? null : h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
      h('div', { className: imported.length > 0 ? 'mc-ok' : 'mc-error' }, tHost(result.message ?? '')),
      imported.length === 0 ? null : h('div', { className: 'mc-imp-list' },
        imported.map(row => h('div', { className: 'mc-imp-row', key: row.name },
          h('span', { className: 'mc-name' }, row.name),
          h('span', { className: `mc-badge${row.transport === 'streamable-http' ? ' mc-badge--http' : ''}` },
            row.transport === 'streamable-http' ? t('خارجی HTTP') : t('لوکال stdio')),
          h('span', { className: `mc-badge${row.replaced ? ' mc-badge--warn' : ' mc-badge--ok'}` },
            row.replaced ? t('جایگزین شد') : t('جدید')),
          h('span', { className: 'mc-imp-reason', style: { direction: 'ltr', textAlign: 'left', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
            row.url !== '' ? row.url : row.command)))),
      skipped.length === 0 ? null : h('div', { className: 'mc-imp-list' },
        skipped.map(row => h('div', { className: 'mc-imp-row', key: row.name },
          h('span', { className: 'mc-name' }, row.name),
          h('span', { className: 'mc-badge mc-badge--bad' }, t('رد شد')),
          h('span', { className: 'mc-imp-reason', style: { flex: 1, minWidth: 0 } }, tHost(row.reason))))),
      warnings.length === 0 ? null : h('div', { className: 'mc-warn' },
        warnings.map((warning, index) => h('div', { key: index }, tHost(warning)))),
    ),
  )
}

export function McpStudio() {
  const [tab, setTab] = useState('active')
  const [zState, setZState] = useState(null)
  const [state, setState] = useState({ status: 'loading', error: null, data: null })
  const [editing, setEditing] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [probe, setProbe] = useState(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState(null)
  const timer = useRef(null)

  const notify = useCallback((message, kind) => {
    setToast({ message, kind: kind ?? 'ok' })
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), 4000)
  }, [])

  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current) }, [])

  const load = useCallback(async (quiet) => {
    if (quiet !== true) setState(current => ({ ...current, status: current.data === null ? 'loading' : 'refreshing' }))
    try {
      const data = await api('state')
      setState({ status: 'ready', error: null, data })
    } catch (error) {
      setState({ status: 'error', error: tHost(error.message), data: null })
    }
  }, [])

  const loadZapier = useCallback(async () => {
    try { setZState(await zapierApi('state')) } catch { setZState(current => current ?? { connected: false }) }
  }, [])

  useEffect(() => {
    void load()
    void loadZapier()
    const id = setInterval(() => void load(true), 6000)
    return () => clearInterval(id)
  }, [load, loadZapier])

  const servers = (state.data?.servers ?? []).filter(server => server.transient !== true || server.configured === true)

  const stats = useMemo(() => {
    const connected = servers.filter(server => server.status?.state === 'connected').length
    const disabled = servers.filter(server => server.enabled === false).length
    const tools = (state.data?.mcpToolNames ?? []).length
    return { total: servers.length, connected, disabled, tools }
  }, [servers, state.data])

  const runProbe = useCallback(async server => {
    setBusy(true)
    setProbe({ server, loading: true })
    try {
      const result = await api('probe', { method: 'POST', body: JSON.stringify({ name: server.name }) })
      setProbe({ server, loading: false, result })
    } catch (error) {
      setProbe({ server, loading: false, error: tHost(error.message) })
    } finally {
      setBusy(false)
    }
  }, [])

  const runRestart = useCallback(async server => {
    setBusy(true)
    try {
      await api('restart', { method: 'POST', body: JSON.stringify({ name: server.name }) })
      notify(t('سرور «{name}» دوباره راه‌اندازی شد.').replace('{name}', server.name))
      void load(true)
    } catch (error) {
      notify(tHost(error.message), 'error')
    } finally {
      setBusy(false)
    }
  }, [load, notify])

  const runToggle = useCallback(async server => {
    setBusy(true)
    try {
      await api('toggle', { method: 'POST', body: JSON.stringify({ name: server.name, enabled: server.enabled === false }) })
      notify(server.enabled === false ? t('سرور «{name}» روشن شد.').replace('{name}', server.name) : t('سرور «{name}» خاموش شد.').replace('{name}', server.name))
      void load(true)
    } catch (error) {
      notify(tHost(error.message), 'error')
    } finally {
      setBusy(false)
    }
  }, [load, notify])

  const doDelete = useCallback(async () => {
    if (confirm === null) return
    try {
      await api('delete', { method: 'POST', body: JSON.stringify({ name: confirm.name }) })
      setConfirm(null)
      notify(t('سرور «{name}» حذف شد.').replace('{name}', confirm.name))
      void load()
    } catch (error) {
      setConfirm(null)
      notify(tHost(error.message), 'error')
    }
  }, [confirm, load, notify])

  // مقادیر خام هدرها/محیط برای ویرایش از سرور خوانده می‌شود (فهرست پوشانده‌شده است)
  const openEdit = useCallback(async server => {
    try {
      const data = await api(`entry?name=${encodeURIComponent(server.name)}`)
      const entry = data.entry ?? {}
      setEditing({
        ...server,
        transport: entry.transport ?? server.transport,
        url: entry.url ?? server.url,
        command: entry.command ?? server.command,
        args: Array.isArray(entry.args) ? entry.args : (server.args ?? []),
        cwd: entry.cwd ?? server.cwd,
        enabled: entry.enabled !== false,
        startupTimeoutMs: entry.startupTimeoutMs ?? server.startupTimeoutMs,
        reconnectEnabled: entry.reconnect?.enabled === true,
        headersRaw: entry.headers ?? {},
        envRaw: entry.env ?? {},
      })
      setFormOpen(true)
    } catch (error) {
      notify(tHost(error.message), 'error')
    }
  }, [notify])

  return h(
    'div',
    { className: 'mc-root', dir: 'rtl' },
    h('div', { className: 'mc-wrap' },
      h('header', { className: 'mc-head' },
        h('div', null,
          h('h1', { className: 'mc-title' }, t('مدیریت اتصالات')),
          h('p', { className: 'mc-sub' }, t('سرورهای MCP لوکال (stdio) و سرویس‌های خارجی (streamable-http) را اضافه، ویرایش، خاموش/روشن و تست کنید.'))),
        h('div', { className: 'mc-head-actions' },
          h('button', { type: 'button', className: 'mc-btn', onClick: () => { void load(); void loadZapier() }, disabled: state.status === 'loading' || state.status === 'refreshing' }, h(Icon, { name: 'refresh', size: 14 }), state.status === 'refreshing' ? t(' در حال بازخوانی…') : t(' بازخوانی')),
          tab === 'active' ? h('button', { type: 'button', className: 'mc-btn', onClick: () => setImportOpen(true) }, h(Icon, { name: 'braces', size: 14 }), t(' افزودن از JSON')) : null,
          tab === 'active' ? h('button', { type: 'button', className: 'mc-btn mc-btn--primary', onClick: () => { setEditing(null); setFormOpen(true) } }, h(Icon, { name: 'plus', size: 14 }), t(' افزودن سرور')) : null)),
      h(Tabs, {
        value: tab,
        onChange: setTab,
        tabs: [
          { id: 'active', label: t('اتصالات فعال') },
          { id: 'market', label: t('مارکت‌پلیس') },
        ],
      }),
      tab === 'market'
        ? h(Marketplace, { zState, notify, onGoActive: () => setTab('active') })
        : null,
      tab === 'active'
        ? h(ZapierCard, { zState, notify, onChanged: () => void loadZapier() })
        : null,
      tab === 'active' ? h('div', { className: 'mc-stats' },
        h('div', { className: 'mc-stat' }, h('b', null, String(stats.total)), h('span', null, t('سرور MCP'))),
        h('div', { className: 'mc-stat' }, h('b', null, String(stats.connected)), h('span', null, t('متصل'))),
        h('div', { className: 'mc-stat' }, h('b', null, String(stats.disabled)), h('span', null, t('خاموش'))),
        h('div', { className: 'mc-stat' }, h('b', null, String(stats.tools)), h('span', null, t('ابزار در دسترس')))) : null,
      tab === 'active' && state.status === 'loading' ? h('div', { className: 'mc-loading' }, t('در حال خواندن سرورها…')) : null,
      tab === 'active' && state.error !== null ? h('div', { className: 'mc-error' }, state.error) : null,
      tab === 'active' && state.status !== 'loading' && state.error === null && servers.length === 0
        ? h('div', { className: 'mc-empty' }, t('هنوز هیچ سرور MCPی تنظیم نشده است. با دکمهٔ «افزودن سرور» یکی بسازید یا با «افزودن از JSON» قطعهٔ mcpServers را جای‌گذاری کنید.'))
        : null,
      tab === 'active' ? h('div', { className: 'mc-grid' }, servers.map(server => h(ServerCard, {
        key: server.name, server, busy,
        onEdit: openEdit,
        onDelete: setConfirm,
        onProbe: runProbe,
        onRestart: runRestart,
        onToggle: runToggle,
      }))) : null,
    ),
    formOpen
      ? h(ServerForm, {
          server: editing,
          existingNames: servers.map(row => row.name),
          onClose: () => { setFormOpen(false); setEditing(null) },
          onSaved: () => { setFormOpen(false); setEditing(null); void load() },
          notify,
        })
      : null,
    importOpen
      ? h(ImportModal, {
          onClose: () => setImportOpen(false),
          onDone: () => { setImportOpen(false); void load() },
          notify,
        })
      : null,
    confirm === null ? null : h(
      Modal,
      {
        title: t('حذف سرور MCP'), subtitle: confirm.name, small: true, onClose: () => setConfirm(null),
        footer: [
          h('button', { key: 'cancel', type: 'button', className: 'mc-btn', onClick: () => setConfirm(null) }, t('انصراف')),
          h('button', { key: 'delete', type: 'button', className: 'mc-btn mc-btn--danger', onClick: () => void doDelete() }, t('حذف قطعی')),
        ],
      },
      h('p', { className: 'mc-hint', style: { fontSize: 12.5 } }, t('سرور «{name}» و همهٔ ابزارهایش از این پروفایل حذف می‌شود.').replace('{name}', confirm.name)),
    ),
    probe === null ? null : h(
      Modal,
      {
        title: t('نتیجهٔ تست اتصال'),
        subtitle: probe.server.name,
        onClose: () => setProbe(null),
        footer: [h('button', { key: 'close', type: 'button', className: 'mc-btn', onClick: () => setProbe(null) }, t('بستن'))],
      },
      probe.loading ? h('div', { className: 'mc-loading' }, t('در حال اتصال به سرور…')) : null,
      probe.error !== undefined && probe.error !== null ? h('div', { className: 'mc-error' }, probe.error) : null,
      probe.result !== undefined && probe.result !== null
        ? probe.result.ok === true
          ? [
              h('div', { className: 'mc-ok', key: 'ok' }, `${t('اتصال موفق در {ms} میلی‌ثانیه').replace('{ms}', String(probe.result.durationMs ?? '?'))}${probe.result.serverInfo?.name ? ` — ${probe.result.serverInfo.name} ${probe.result.serverInfo.version ?? ''}` : ''}`),
              h('p', { className: 'mc-hint', key: 'count' }, `${t('{count} ابزار پیدا شد').replace('{count}', String((probe.result.toolNames ?? []).length))}${probe.result.truncated === true ? ' ' + t('(فهرست بریده شده است)') : ''}:`),
              h('div', { className: 'mc-tools', key: 'tools' }, (probe.result.toolNames ?? []).map(name => h('span', { className: 'mc-tool', key: name }, `mcp__${probe.server.name}__${name}`))),
            ]
          : h('div', { className: 'mc-error' }, t('اتصال ناموفق بود (مرحلهٔ {stage}): {message}').replace('{stage}', String(probe.result.stage ?? '?')).replace('{message}', String(probe.result.message ?? t('بدون توضیح'))))
        : null,
    ),
    toast === null ? null : h('div', { className: 'mc-toast', 'data-kind': toast.kind }, toast.message),
  )
}

const ZAPIER_API = 'zapier-mcp/api/'

function zapierUrl(path) {
  return new URL(`${ZAPIER_API}${path}`, document.baseURI).href
}

async function zapierApi(path, options) {
  const settings = options ?? {}
  const init = { credentials: 'same-origin', method: settings.method ?? 'GET' }
  if (settings.body !== undefined) {
    init.headers = { 'content-type': 'application/json' }
    init.body = JSON.stringify(settings.body)
  }
  const response = await fetch(zapierUrl(path), init)
  let payload = null
  try { payload = await response.json() } catch { payload = null }
  if (!response.ok) {
    // پیام خطا از نیمهٔ Host می‌آید و فارسی است؛ همین‌جا ترجمه می‌شود تا همهٔ
    // نمایش‌دهنده‌ها (setError/notify) در زبان فعال دیده شوند.
    const error = new Error(t(payload?.error ?? 'درخواست Zapier انجام نشد.'))
    error.detail = payload?.detail ?? null
    throw error
  }
  return payload
}

const faDateTime = value => {
  if (!value) return '—'
  try { return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
  catch { return '—' }
}

/** نوار تب ساده. */
function Tabs({ tabs, value, onChange }) {
  return h('div', { className: 'mc-tabs', role: 'tablist' },
    tabs.map(tab => h('button', {
      key: tab.id, type: 'button', role: 'tab', 'aria-selected': value === tab.id,
      className: 'mc-tab', 'data-on': value === tab.id ? '1' : '0',
      onClick: () => onChange(tab.id),
    }, tab.label)))
}

/** کارت اتصال Zapier: وضعیت، اپ‌های متصل، اکشن‌ها و قطع اتصال. */
function ZapierCard({ zState, onChanged, notify }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [details, setDetails] = useState(null)
  const [confirming, setConfirming] = useState(false)

  const connect = async () => {
    try {
      const result = await zapierApi('start')
      window.location.href = result.url
    } catch (failure) { setError(failure.message) }
  }

  const loadDetails = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      setDetails(await zapierApi('connections'))
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }, [])

  useEffect(() => { if (zState?.connected) void loadDetails() }, [zState?.connected, loadDetails])

  const disconnect = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await zapierApi('disconnect', { method: 'POST' })
      notify(result.revoked ? t('اتصال Zapier قطع و دسترسی از سمت Zapier لغو شد.') : t('اتصال Zapier قطع شد.'))
      setConfirming(false)
      setDetails(null)
      onChanged()
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }

  const syncTools = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await zapierApi('sync-tools', { method: 'POST' })
      notify(t('{count} ابزار برای ایجنت فعال شد.').replace('{count}', String((result.tools ?? []).length)))
      await loadDetails()
      onChanged()
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }

  if (zState === null) {
    return h('div', { className: 'mc-card' }, h('span', { className: 'mc-spin' }), t(' در حال خواندن وضعیت Zapier…'))
  }

  return h('section', { className: 'mc-card' },
    h('div', { className: 'mc-ztop' },
      h('div', { className: 'mc-zhead' },
        h('div', { className: 'mc-zlogo' }, 'Z'),
        h('div', null,
          h('h2', { className: 'mc-zname' }, 'Zapier'),
          h('p', { className: 'mc-zdesc' }, zState.connected
            ? t('متصل به {account} — دسترسی به بیش از ۱۰٬۰۰۰ اپ.').replace('{account}', zState.email || t('حساب Zapier'))
            : t('با یک بار ورود به Zapier، بیش از ۱۰٬۰۰۰ اپ (جی‌میل، درایو، کلندر، شیتس، اسلک و…) در اختیار ایجنت قرار می‌گیرد.')))),
      h('div', { className: 'mc-actions' },
        zState.connected
          ? h('span', { className: 'mc-badge mc-badge--ok' }, h('span', { className: 'mc-dot mc-dot--ok' }), t('متصل'))
          : h('span', { className: 'mc-badge' }, t('وصل نیست')),
        zState.connected
          ? h('button', { type: 'button', className: 'mc-btn mc-btn--sm', disabled: busy, onClick: () => void syncTools() }, t('همگام‌سازی ابزارها'))
          : null,
        zState.connected
          ? (confirming
            ? h('span', { className: 'mc-actions' },
              h('span', { className: 'mc-label' }, t('دسترسی لغو شود؟')),
              h('button', { type: 'button', className: 'mc-btn mc-btn--danger mc-btn--sm', disabled: busy, onClick: () => void disconnect() }, t('بله، قطع کن')),
              h('button', { type: 'button', className: 'mc-btn mc-btn--sm', disabled: busy, onClick: () => setConfirming(false) }, t('انصراف')))
            : h('button', { type: 'button', className: 'mc-btn mc-btn--danger mc-btn--sm', disabled: busy, onClick: () => setConfirming(true) }, t('قطع اتصال')))
          : h('button', { type: 'button', className: 'mc-btn mc-btn--primary', disabled: !zState.redirectUri, onClick: () => void connect() }, t('اتصال به Zapier')))),
    error === null ? null : h('div', { className: 'mc-error', style: { marginTop: 12 } }, error),
    zState.connected
      ? h('div', { className: 'mc-zgrid' },
        h('div', { className: 'mc-zbox' }, h('b', null, t('حساب')), h('span', null, zState.email || '—')),
        h('div', { className: 'mc-zbox' }, h('b', null, t('وضعیت در ایجنت')), h('span', null, zState.entryEnabled ? t('فعال — ابزارها در دسترس ایجنت است') : t('در انتظار فعال‌سازی'))),
        h('div', { className: 'mc-zbox' }, h('b', null, t('تاریخ اتصال')), h('span', null, faDateTime(zState.connectedAt))),
        h('div', { className: 'mc-zbox' }, h('b', null, t('انقضای توکن')), h('span', null, faDateTime(zState.expiresAt))))
      : null,
    zState.connected && details !== null
      ? h('div', { style: { marginTop: 14 } },
        h('div', { className: 'mc-row', style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 } },
          h('b', null, t('اپ‌ها و اکشن‌های متصل')),
          h('button', { type: 'button', className: 'mc-btn mc-btn--sm', disabled: busy, onClick: () => void loadDetails() }, t('بازخوانی'))),
        details.apps?.length
          ? h('div', { className: 'mc-zgrid' }, details.apps.map((row, index) => h('div', { className: 'mc-zbox', key: `${row.app}-${index}` },
            h('b', null, row.app || t('اپ')),
            h('span', null, row.connections > 0
              ? `${t('{count} حساب متصل').replace('{count}', String(row.connections))}${row.account ? ` — ${row.account}` : ''} · ${t('{count} اکشن').replace('{count}', String(row.actionCount))}`
              : t('بدون حساب متصل'))))
          )
          : h('p', { className: 'mc-zdesc' }, details.error ? t(details.error) : t('هنوز اپلیکیشنی وصل نشده است. از تب «مارکت‌پلیس» یکی را وصل کنید.')))
      : null,
    !zState.connected
      ? h('div', { className: 'mc-hint' },
        t('روی «اتصال به Zapier» بزنید، در صفحهٔ خود Zapier وارد حساب شوید و اجازه بدهید. بعد از بازگشت، از تب «مارکت‌پلیس» هر اپی را که می‌خواهید وصل کنید — بدون نیاز به هیچ تنظیم دیگری.'))
      : null)
}

/** تب مارکت‌پلیس: فهرست اپ‌های قابل اتصال Zapier با جست‌وجو و دسته‌بندی. */
function Marketplace({ zState, notify, onGoActive }) {
  const [apps, setApps] = useState([])
  const [categories, setCategories] = useState([])
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState(null)
  const [busyApp, setBusyApp] = useState(null)
  const [connected, setConnected] = useState([])
  const [pendingApp, setPendingApp] = useState(null)

  const load = useCallback(async pages => {
    setStatus('loading')
    setError(null)
    try {
      const [catalog, cats] = await Promise.all([
        zapierApi(`catalog?pages=${pages ?? 3}`),
        zapierApi('categories'),
      ])
      setApps(catalog.apps ?? [])
      setCategories(cats.items ?? [])
      setStatus('ready')
    } catch (failure) {
      setError(failure.message)
      setStatus('error')
    }
  }, [])

  const loadConnected = useCallback(async () => {
    if (!zState?.connected) { setConnected([]); return }
    try {
      const data = await zapierApi('connections')
      setConnected(data.connectedApps ?? [])
    } catch { setConnected([]) }
  }, [zState?.connected])

  useEffect(() => { void load(3) }, [load])
  useEffect(() => { void loadConnected() }, [loadConnected])

  const connectApp = async app => {
    if (!zState?.connected) {
      onGoActive()
      notify(t('اول اتصال Zapier را برقرار کنید.'), 'error')
      return
    }
    setBusyApp(app.slug)
    setError(null)
    try {
      const result = await zapierApi('connect-app', {
        method: 'POST',
        body: { app: { slug: app.slug, name: app.name, selectedApi: app.selectedApi ?? '' } },
      })
      if (result.url) window.open(result.url, '_blank', 'noopener')
      notify(t('صفحهٔ اتصال «{name}» در Zapier باز شد؛ آنجا حساب را وصل کنید و بعد «بازخوانی ابزارها» را بزنید.').replace('{name}', app.name))
      setPendingApp(app.name)
    } catch (failure) { setError(failure.message) } finally { setBusyApp(null) }
  }

  const syncTools = async () => {
    try {
      const result = await zapierApi('sync-tools', { method: 'POST' })
      notify(t('{count} ابزار فعال شد.').replace('{count}', String((result.tools ?? []).length)))
      setPendingApp(null)
      await loadConnected()
    } catch (failure) { setError(failure.message) }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return apps.filter(app => {
      if (category !== 'all' && !(app.categories ?? []).includes(category)) return false
      if (needle === '') return true
      return app.name.toLowerCase().includes(needle)
        || app.slug.includes(needle)
        || (app.description ?? '').toLowerCase().includes(needle)
    })
  }, [apps, category, query])

  const shown = filtered.slice(0, 120)

  if (status === 'loading') return h('div', { className: 'mc-card' }, h('span', { className: 'mc-spin' }), t(' در حال خواندن فهرست اپ‌های Zapier…'))
  if (status === 'error') return h('div', { className: 'mc-card' }, h('div', { className: 'mc-error' }, error ?? t('خطا در خواندن فهرست')))

  return h('div', null,
    h('div', { className: 'mc-card' },
      h('div', { className: 'mc-actions' },
        h('input', {
          className: 'mc-search', placeholder: t('جست‌وجو در اپ‌های Zapier (مثلاً: Gmail، Drive، Slack)…'),
          value: query, onChange: event => setQuery(event.target.value),
        }),
        h('button', { type: 'button', className: 'mc-btn', onClick: () => void load(10) }, t('بارگذاری اپ‌های بیشتر')),
        h('button', { type: 'button', className: 'mc-btn', onClick: () => void load(3) }, t('بازخوانی'))),
      h('p', { className: 'mc-zdesc', style: { marginTop: 10 } },
        t('{count} اپ در فهرست فعلی — از مجموع ۱۰٬۶۹۷ اپ Zapier. برای دیدن همه، «بارگذاری اپ‌های بیشتر» را بزنید.').replace('{count}', String(filtered.length))),
      categories.length
        ? h('div', { className: 'mc-chip-row', style: { marginTop: 10 } },
          h('button', { type: 'button', className: 'mc-chip', 'data-on': category === 'all' ? '1' : '0', onClick: () => setCategory('all') }, t('همه')),
          categories.map(item => h('button', {
            key: item.slug, type: 'button', className: 'mc-chip',
            'data-on': category === item.slug ? '1' : '0',
            onClick: () => setCategory(item.slug),
          }, t(item.title))))
        : null,
    pendingApp === null ? null : h('div', { className: 'mc-hint' },
      t('«{name}» را در صفحهٔ Zapier که باز شد وصل کنید — اگر وارد حساب Zapier نشده‌اید اول وارد شوید. بعد از دیدن پیام موفقیت، ').replace('{name}', pendingApp),
      h('button', { type: 'button', className: 'mc-btn mc-btn--sm', onClick: () => void syncTools() }, t('بازخوانی و فعال‌سازی ابزارها')),
      t(' را بزنید.')),
    error === null ? null : h('div', { className: 'mc-error' }, error),
    h('div', { className: 'mc-market' },
      shown.map(app => h('div', { className: 'mc-app', key: app.slug },
        h('div', { className: 'mc-app-top' },
          app.image ? h('img', { className: 'mc-app-icon', src: app.image, alt: '', loading: 'lazy' }) : h('div', { className: 'mc-app-icon' }),
          h('h3', { className: 'mc-app-name' }, app.name)),
        h('p', { className: 'mc-app-desc' }, app.description || '—'),
        h('div', { className: 'mc-app-foot' },
          h('button', {
            type: 'button', className: 'mc-btn mc-btn--sm mc-btn--primary',
            disabled: busyApp === app.slug,
            onClick: () => void connectApp(app),
          }, busyApp === app.slug ? t('در حال باز کردن…') : (connected.includes(app.name) ? t('افزودن حساب دیگر') : t('اتصال'))),
          connected.includes(app.name) ? h('span', { className: 'mc-badge mc-badge--ok' }, t('متصل')) : null,
          h('a', { className: 'mc-btn mc-btn--sm', href: app.url, target: '_blank', rel: 'noreferrer' }, t('جزئیات'))))))),
    filtered.length > shown.length
      ? h('div', { className: 'mc-more' }, h('button', { type: 'button', className: 'mc-btn', onClick: () => void load(10) }, t('نمایش بیشتر ({count} مورد دیگر)').replace('{count}', String(filtered.length - shown.length))))
      : null)
}

function McpPanelIcon({ size }) {
  return h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size ?? 18, height: size ?? 18 } },
    h(Icon, { name: 'plug', size: size ?? 18 }))
}

export const inject = ['slots', 'layout', 'locale']

/** ثبت پنل «مدیریت اتصالات» در نوار کنار و ستون اصلی. */
export function apply(ctx) {
  ensureStyle()
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL_ID, order: 2, label: () => t('مدیریت اتصالات'),
  }, McpPanelIcon))
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, McpStudio))

  // ترجمه: دیکشنری سه‌زبانهٔ این پلاگین را در سرویس locale ثبت می‌کنیم.
  t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, 'en', EN_DICT), 'mcpStudio: en')
  ctx.effect(() => ctx.locale.register(NS, 'fa', FA_DICT), 'mcpStudio: fa')
  ctx.effect(() => ctx.locale.register(NS, 'ar', AR_DICT), 'mcpStudio: ar')
}
