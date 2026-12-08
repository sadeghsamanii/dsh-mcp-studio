/**
 * ساخت هر دو نیمهٔ پلاگین MCP استودیو بدون هیچ وابستگی بیرونی.
 * - نیمهٔ Host: همان فایل ESM کپی می‌شود (فقط ماژول‌های داخلی Node).
 * - نیمهٔ مرورگر: به قالب lazy-CJS سیستم ماژول کلاینت DSH پیچیده می‌شود.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, 'lib')
const PACKAGE_NAME = 'dsh-mcp-studio'

await mkdir(outDir, { recursive: true })

await writeFile(join(outDir, 'impl.js'), await readFile(join(here, 'src/host/index.js'), 'utf8'), 'utf8')

// پوستهٔ نازک ورودی: هر بار فعال‌سازی، impl.js را تازه بارگذاری می‌کند تا تغییر
// کد نیمهٔ Host بدون ری‌استارت کل سرور اثر کند.
const hostStub = [
  `/** Entry stub for dsh-mcp-studio: loads the real host module fresh on every activation. */`,
  `export const name = 'mcp-studio'`,
  `export const inject = ['settings']`,
  `export async function apply(ctx) {`,
  `  const url = new URL('./impl.js?rev=' + Date.now(), import.meta.url).href`,
  `  const impl = await import(url)`,
  `  return impl.apply(ctx)`,
  `}`,
  '',
].join('\n')
await writeFile(join(outDir, 'index.js'), hostStub, 'utf8')

let client = await readFile(join(here, 'src/client/index.js'), 'utf8')

// دیکشنری‌ها (`src/client/dict.js`) داخل همان فایل باندل می‌شوند تا خروجی
// تک‌فایلی بماند و هیچ import/fetch زمان‌اجرا نداشته باشد.
let dict = await readFile(join(here, 'src/client/dict.js'), 'utf8')
dict = dict.replace(/^export const /gm, 'const ')
if (/^\s*(import|export)\s/m.test(dict)) {
  throw new Error('dict.js still contains an ESM statement after inlining')
}

client = client.replace(
  /^import \{([^}]+)\} from '\.\/dict\.js'\s*$/m,
  (_match, names) => {
    for (const name of names.split(',').map(item => item.trim())) {
      if (!new RegExp(`^const ${name} = `, 'm').test(dict)) {
        throw new Error(`dict.js does not define ${name}; cannot inline the dictionaries`)
      }
    }
    return `// ---- src/client/dict.js (inline) ----\n${dict.trim()}\n// ---- end of dict.js ----`
  },
)

client = client.replace(
  /^import React, \{([^}]+)\} from 'react'\s*$/m,
  (_match, names) => `const React = require('react')\nconst {${names}} = React`,
)

const exported = []
client = client.replace(/^export (const|function|class) ([A-Za-z0-9_$]+)/gm, (_match, kind, name) => {
  exported.push(name)
  return `${kind} ${name}`
})

if (/^\s*(import|export)\s/m.test(client)) {
  throw new Error('client bundle still contains an ESM statement; the wrapper would be invalid')
}

const body = [
  `window.__ModuleLoader__.load({id:${JSON.stringify(PACKAGE_NAME)},factory:require=>{`,
  'var module={exports:{}};var exports=module.exports;',
  client,
  ...exported.map(name => `exports.${name}=${name};`),
  'return module.exports}});',
].join('\n')

await writeFile(join(outDir, 'client.js'), body, 'utf8')
console.log(`built lib/index.js and lib/client.js (exports: ${exported.join(', ')})`)
