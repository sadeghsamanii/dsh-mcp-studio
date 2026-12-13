/**
 * dsh-mcp-studio — host half.
 *
 * مدیریت کامل سرورهای MCP از رابط کاربری وب: فهرست، افزودن، ویرایش، حذف،
 * فعال/غیرفعال کردن، تست اتصال و مشاهدهٔ ابزارهای هر سرور.
 *
 * منبع حقیقت همان تنظیمات پلاگین رسمی `mcp-manager` است؛ نوشتن از راه سرویس
 * `ctx.settings` انجام می‌شود که به‌صورت زنده (volatile) روی پروفایل اثر می‌گذارد
 * و در `cordis.patch.yml` پروفایل ذخیره می‌شود. هیچ روش دیگری برای افزودن/حذف
 * سرور در موتور وجود ندارد.
 */

export const name = 'mcp-studio'
export const inject = ['settings']

const ROUTE = '/mcp-studio/api'
const NAMESPACE = 'mcp-manager'
const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/
const MAX_BODY_BYTES = 8 * 1024 * 1024
const RECONNECT_DEFAULTS = { enabled: true, initialDelayMs: 1000, maxDelayMs: 30_000, maxAttempts: 5 }

/** خطای HTTP با کد وضعیت و پیام فارسی. */
class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** خواندن بدنهٔ JSON درخواست با سقف حجم. */
async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'حجم درخواست بیش از حد مجاز است.')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'بدنهٔ درخواست JSON معتبر نیست.')
  }
}

/** مقدار عددی اختیاری با مرزهای امن. */
function optionalNumber(value, min, max) {
  if (value === undefined || value === null || value === '') return undefined
  const number = Number(value)
  if (!Number.isFinite(number)) throw new HttpError(400, 'مقدار عددی نامعتبر است.')
  if (number < min || number > max) throw new HttpError(400, `مقدار عددی باید بین ${min} و ${max} باشد.`)
  return number
}

/** یک جفت کلید/مقدار را به شیء تبدیل می‌کند. */
function toRecord(input, label) {
  if (input === undefined || input === null) return {}
  if (typeof input === 'object' && !Array.isArray(input)) {
    const out = {}
    for (const [key, value] of Object.entries(input)) {
      const name = String(key).trim()
      if (name === '') continue
      out[name] = String(value ?? '')
    }
    return out
  }
  if (Array.isArray(input)) {
    const out = {}
    for (const row of input) {
      const name = String(row?.key ?? '').trim()
      if (name === '') continue
      out[name] = String(row?.value ?? '')
    }
    return out
  }
  throw new HttpError(400, `${label} باید فهرست کلید/مقدار باشد.`)
}

/**
 * نرمال‌سازی یک ورودی سرور: همهٔ فیلدهای اسکیما با مقدار پیش‌فرض برگردانده
 * می‌شوند تا نوشتن روی تنظیمات، فیلدهای سرور قبلی را باقی نگذارد.
 * @param input - ورودی خام فرم.
 * @param existing - ورودی فعلی همان سرور (برای نگه‌داشتن مقادیر خالی‌شده).
 * @returns ورودی آمادهٔ ذخیره.
 */
function normalizeEntry(input, existing = {}) {
  const transport = input.transport === 'streamable-http' ? 'streamable-http' : 'stdio'
  const enabled = input.enabled === undefined ? existing.enabled !== false : input.enabled === true || input.enabled === 'true'
  const common = {
    transport,
    enabled,
    startupTimeoutMs: optionalNumber(input.startupTimeoutMs, 1, 2_147_483_647) ?? existing.startupTimeoutMs ?? 30_000,
  }
  const toolCallTimeoutMs = optionalNumber(input.toolCallTimeoutMs, 1, 2_147_483_647)
  const closeTimeoutMs = optionalNumber(input.closeTimeoutMs, 1, 2_147_483_647)
  if (toolCallTimeoutMs !== undefined) common.toolCallTimeoutMs = toolCallTimeoutMs
  if (closeTimeoutMs !== undefined) common.closeTimeoutMs = closeTimeoutMs

  if (input.reconnect !== undefined && input.reconnect !== null) {
    const source = input.reconnect === true ? {} : input.reconnect
    common.reconnect = {
      enabled: source.enabled === undefined ? RECONNECT_DEFAULTS.enabled : source.enabled === true || source.enabled === 'true',
      initialDelayMs: optionalNumber(source.initialDelayMs, 1, 2_147_483_647) ?? RECONNECT_DEFAULTS.initialDelayMs,
      maxDelayMs: optionalNumber(source.maxDelayMs, 1, 2_147_483_647) ?? RECONNECT_DEFAULTS.maxDelayMs,
      maxAttempts: optionalNumber(source.maxAttempts, 1, Number.MAX_SAFE_INTEGER) ?? RECONNECT_DEFAULTS.maxAttempts,
    }
  }

  if (transport === 'stdio') {
    const command = String(input.command ?? '').trim()
    if (command === '') throw new HttpError(400, 'برای سرور stdio وارد کردن «دستور» (command) الزامی است.')
    return {
      ...common,
      command,
      args: Array.isArray(input.args)
        ? input.args.map(value => String(value)).filter(value => value !== '')
        : String(input.args ?? '').split('\n').map(line => line.trim()).filter(line => line !== ''),
      env: toRecord(input.env, 'متغیرهای محیطی'),
      cwd: String(input.cwd ?? '').trim(),
      url: '',
      headers: {},
    }
  }

  const url = String(input.url ?? '').trim()
  if (url === '') throw new HttpError(400, 'برای سرور HTTP وارد کردن «آدرس» (url) الزامی است.')
  if (!/^https?:\/\//i.test(url)) throw new HttpError(400, 'آدرس سرور HTTP باید با http:// یا https:// شروع شود.')
  return {
    ...common,
    command: '',
    args: [],
    env: {},
    cwd: '',
    url,
    headers: withBearer(toRecord(input.headers, 'هدرها'), input.token),
  }
}

/**
 * افزودن هدر `Authorization: Bearer …` از یک «توکن خام».
 * کاربر فقط توکن را می‌دهد؛ اگر خودش «Bearer » را هم چسبانده باشد تکراری نمی‌شود،
 * و اگر هدر Authorization از قبل ست شده باشد همان حرف کاربر مقدم است.
 * @param headers - هدرهای فعلی.
 * @param token - توکن خام (اختیاری).
 * @returns هدرهای نهایی.
 */
function withBearer(headers, token) {
  const raw = String(token ?? '').trim()
  if (raw === '') return headers
  const hasAuth = Object.keys(headers).some(key => key.toLowerCase() === 'authorization')
  if (hasAuth) return headers
  const bare = raw.replace(/^bearer\s+/i, '').trim()
  if (bare === '') return headers
  return { ...headers, Authorization: `Bearer ${bare}` }
}

/**
 * استخراج فهرست سرورها از یک شیء JSON چسبانده‌شده.
 * قالب‌های پذیرفته‌شده: `{"mcpServers":{…}}` (کلود/کرسر)، `{"servers":{…}}`،
 * `{"mcp":{…}}`، نقشهٔ خام «نام → سرور»، و یک ورودی تک‌سرور با `url`/`command`.
 * @param parsed - خروجی JSON.parse یا شیء آماده.
 * @returns آرایهٔ جفت‌های [نام, ورودی خام].
 */
function serversFromParsed(parsed) {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'ساختار JSON باید یک شیء باشد.')
  }
  const hasOwnServerShape = typeof parsed.url === 'string' || typeof parsed.command === 'string'
  if (hasOwnServerShape) {
    const name = String(parsed.name ?? parsed.id ?? '').trim()
    if (name === '') throw new HttpError(400, 'این JSON یک سرور تک‌نفره است؛ برای آن کلید «name» بگذارید یا آن را داخل «mcpServers» قرار دهید.')
    return [[name, parsed]]
  }
  const container = parsed.mcpServers ?? parsed.servers ?? parsed.mcp ?? parsed
  if (container === null || typeof container !== 'object' || Array.isArray(container)) {
    throw new HttpError(400, 'کلید mcpServers باید یک شیء از سرورها باشد.')
  }
  const entries = Object.entries(container).filter(([, value]) => value !== null && typeof value === 'object' && !Array.isArray(value))
  if (entries.length === 0) throw new HttpError(400, 'هیچ سرور MCPای در این JSON پیدا نشد.')
  return entries
}

/**
 * خواندن متن JSON چسبانده‌شده و برگرداندن فهرست سرورها.
 * @param text - متن خام (رشتهٔ JSON).
 * @returns آرایهٔ جفت‌های [نام, ورودی خام].
 */
export function parseImportText(text) {
  const trimmed = String(text ?? '').trim()
  if (trimmed === '') throw new HttpError(400, 'متنی برای افزودن وارد نشده است.')
  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch (error) {
    throw new HttpError(400, `JSON معتبر نیست: ${error instanceof Error ? error.message : String(error)}`)
  }
  return serversFromParsed(parsed)
}

/**
 * تبدیل یک ورودی خام قالب‌های استاندارد MCP به ورودی اسکیمای mcp-manager.
 * `type: "http"`/`"streamableHttp"` به streamable-http و `sse` هم با هشدار به
 * همان streamable-http نگاشت می‌شود؛ `command` بدون url یعنی stdio.
 * @param name - نام سرور (کلید).
 * @param raw - ورودی خام از JSON.
 * @param warnings - آرایهٔ هشدارها برای گزارش به کاربر.
 * @returns ورودی نرمال‌شده و آمادهٔ ذخیره.
 */
function entryFromImport(name, raw, warnings) {
  const declared = String(raw.type ?? raw.transport ?? '').trim().toLowerCase()
  const command = typeof raw.command === 'string' ? raw.command.trim() : ''
  const url = typeof raw.url === 'string' ? raw.url.trim() : ''
  const wantsStdio = declared === 'stdio' || declared === 'local'
  const wantsHttp = declared === 'http' || declared === 'streamable-http' || declared === 'streamablehttp' || declared === 'streamable_http' || declared === 'sse' || declared === 'remote'

  let transport
  if (wantsStdio) transport = 'stdio'
  else if (wantsHttp) transport = 'streamable-http'
  else if (url !== '') transport = 'streamable-http'
  else if (command !== '') transport = 'stdio'
  else throw new HttpError(400, 'نه «url» دارد و نه «command»؛ نوع اتصال قابل تشخیص نیست.')

  if (declared === 'sse') {
    warnings.push(`«${name}»: نوع sse پشتیبانی نمی‌شود و به streamable-http تبدیل شد؛ اگر سرور فقط SSE دارد، آدرس streamable آن را وارد کنید.`)
  }
  if (transport === 'streamable-http' && url === '') throw new HttpError(400, 'نوع HTTP اعلام شده ولی «url» خالی است.')
  if (transport === 'stdio' && command === '') throw new HttpError(400, 'نوع stdio اعلام شده ولی «command» خالی است.')
  if (transport === 'streamable-http' && command !== '') warnings.push(`«${name}»: چون url دارد، به‌عنوان سرور HTTP ثبت شد و command نادیده گرفته شد.`)

  const enabled = raw.disabled === true
    ? false
    : raw.enabled === false
      ? false
      : raw.enabled === true || raw.disabled === false || raw.enabled === undefined

  const input = {
    transport,
    enabled,
    startupTimeoutMs: raw.startupTimeoutMs,
    toolCallTimeoutMs: raw.toolCallTimeoutMs,
    closeTimeoutMs: raw.closeTimeoutMs,
    reconnect: raw.reconnect,
  }
  if (transport === 'stdio') {
    input.command = command
    input.args = raw.args
    input.env = raw.env
    input.cwd = raw.cwd
  } else {
    input.url = url
    input.headers = raw.headers
    input.token = raw.token ?? raw.apiKey ?? raw.api_key ?? raw.authToken ?? raw.auth_token
      ?? raw.access_token ?? raw.accessToken ?? raw.bearerToken ?? raw.bearer ?? raw.secret
    const tokenText = String(input.token ?? '').trim()
    if (tokenText !== '') {
      const hasAuthHeader = raw.headers !== null && typeof raw.headers === 'object'
        && Object.keys(raw.headers).some(key => key.toLowerCase() === 'authorization')
      if (hasAuthHeader) {
        warnings.push(`«${name}»: هم هدر Authorization داشت و هم توکن؛ هدر Authorization مقدم شمرده شد.`)
      } else {
        warnings.push(`«${name}»: توکن به هدر «Authorization: Bearer …» تبدیل شد.`)
      }
    }
  }
  try {
    return normalizeEntry(input)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new HttpError(400, `«${name}»: ${message}`)
  }
}

/** پوشاندن مقادیر حساس هدرها برای نمایش. */
function maskHeaders(headers) {
  const out = {}
  for (const [key, value] of Object.entries(headers ?? {})) {
    const sensitive = /authorization|token|key|secret|password|cookie/i.test(key)
    out[key] = sensitive && value !== '' ? `${String(value).slice(0, 4)}••••••` : String(value ?? '')
  }
  return out
}

/** خواندن سرورهای پیکربندی‌شده از تنظیمات پلاگین رسمی mcp-manager. */
function configuredServers(ctx) {
  let descriptor
  try {
    descriptor = ctx.settings.describe().find(row => row.ns === NAMESPACE)
  } catch (error) {
    throw new HttpError(500, `تنظیمات mcp-manager خوانده نشد: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (descriptor === undefined) {
    throw new HttpError(409, 'ردیف پلاگین mcp-manager در این پروفایل فعال نیست؛ ابتدا آن را فعال کنید.')
  }
  const value = descriptor.value ?? {}
  const servers = value.servers !== null && typeof value.servers === 'object' ? value.servers : {}
  return { servers, revision: descriptor.revision }
}

/** نمای زندهٔ وضعیت سرورها از سرویس mcpManager. */
function liveViews(ctx) {
  const manager = ctx.get('mcpManager')
  if (manager === undefined) return new Map()
  try {
    return new Map(manager.list().map(view => [view.name, view]))
  } catch {
    return new Map()
  }
}

/** فهرست ابزارهای MCP ثبت‌شده در رجیستری ابزارها. */
function registeredMcpTools(ctx) {
  const tools = ctx.get('tools')
  if (tools === undefined) return []
  let definitions = []
  try {
    definitions = tools.definitions()
  } catch {
    return []
  }
  return definitions
    .map(definition => definition.name)
    .filter(name => typeof name === 'string' && name.startsWith('mcp__'))
    .sort()
}

/** مسیریابی و پاسخ‌دهی. */
export async function handle(ctx, httpCtx, req, res) {
  const rejection = httpCtx.connection.requestRejection({ headers: req.headers })
  if (rejection !== undefined) {
    res.writeHead(rejection, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ error: 'دسترسی به این سرویس مجاز نیست.' }))
    return
  }

  const url = new URL(req.url ?? '/', 'http://localhost')
  const route = url.pathname.slice(ROUTE.length) || '/'
  const method = req.method ?? 'GET'

  const send = (status, payload) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(payload))
  }

  try {
    if (method === 'GET' && (route === '/' || route === '/state')) {
      const { servers, revision } = configuredServers(ctx)
      const views = liveViews(ctx)
      const tools = registeredMcpTools(ctx)
      const rows = Object.entries(servers).map(([entryName, entry]) => {
        const view = views.get(entryName)
        return {
          name: entryName,
          configured: true,
          transport: entry?.transport ?? 'stdio',
          enabled: entry?.enabled !== false,
          url: entry?.url ?? '',
          command: entry?.command ?? '',
          args: Array.isArray(entry?.args) ? entry.args : [],
          cwd: entry?.cwd ?? '',
          envMasked: maskHeaders(entry?.env),
          headersMasked: maskHeaders(entry?.headers),
          startupTimeoutMs: entry?.startupTimeoutMs ?? 30_000,
          toolCallTimeoutMs: entry?.toolCallTimeoutMs ?? null,
          reconnectEnabled: entry?.reconnect?.enabled === true,
          status: view?.status ?? (entry?.enabled === false ? { state: 'disabled' } : { state: 'unknown' }),
          tools: tools.filter(name => name.startsWith(`mcp__${entryName}__`)),
        }
      })
      for (const [entryName, view] of views) {
        if (rows.some(row => row.name === entryName)) continue
        rows.push({
          name: entryName,
          configured: view.configured === true,
          transport: 'stdio',
          enabled: false,
          status: view.status ?? { state: 'unknown' },
          tools: tools.filter(name => name.startsWith(`mcp__${entryName}__`)),
          transient: true,
        })
      }
      rows.sort((a, b) => a.name.localeCompare(b.name, 'en'))
      let namespaces = []
      try {
        namespaces = ctx.settings.describe().map(row => row.ns)
      } catch {
        namespaces = []
      }
      send(200, { namespace: NAMESPACE, revision: revision ?? null, servers: rows, mcpToolNames: tools, namespaces })
      return
    }

    if (method === 'POST' && route === '/save') {
      const body = await readJson(req)
      const entryName = String(body.name ?? '').trim()
      // پیش‌فرض «original» عمداً خالی است (نه نام هدف): هر نوشتنی که صریحاً
      // ویرایش یک سرور موجود را اعلام نکند، از گارد جایگزینی رد می‌شود.
      const original = body.original === undefined || body.original === null ? '' : String(body.original).trim()
      if (!SERVER_NAME_PATTERN.test(entryName)) {
        throw new HttpError(400, 'نام سرور باید ۱ تا ۳۲ نویسه از حروف انگلیسی، رقم، خط تیره یا زیرخط باشد.')
      }
      const { servers } = configuredServers(ctx)
      const previous = original !== '' && servers[original] !== undefined ? servers[original] : {}
      // گارد ضد پاک‌شدن ناخواسته: اگر نام هدف سرور دیگری باشد، فقط با تأیید صریح
      // جایگزین می‌شود؛ در غیر این صورت ۴۰۹ با پیام روشن برمی‌گردد.
      if (servers[entryName] !== undefined && original !== entryName && body.overwrite !== true) {
        throw new HttpError(409, `سروری با نام «${entryName}» از قبل وجود دارد (${servers[entryName]?.url || servers[entryName]?.command || '—'}). برای جایگزینی آن تأیید کنید یا نام دیگری بگذارید.`)
      }
      const entry = normalizeEntry(body.entry ?? {}, previous)
      await ctx.settings.update(NAMESPACE, { servers: { [entryName]: entry } })
      if (original !== '' && original !== entryName && servers[original] !== undefined) {
        await ctx.settings.mutate(NAMESPACE, [{ op: 'unset', path: ['servers', original] }])
      }
      send(200, { ok: true, name: entryName, entry })
      return
    }

    if (method === 'POST' && route === '/import') {
      const body = await readJson(req)
      const dryRun = body.dryRun === true
      const overwrite = body.overwrite === true
      const entries = body.json !== undefined && body.json !== null
        ? serversFromParsed(body.json)
        : parseImportText(body.text)
      const { servers } = configuredServers(ctx)
      const imported = []
      const skipped = []
      const warnings = []
      const patch = {}
      for (const [rawName, raw] of entries) {
        const entryName = String(rawName ?? '').trim()
        if (!SERVER_NAME_PATTERN.test(entryName)) {
          skipped.push({ name: entryName, reason: 'نام سرور باید ۱ تا ۳۲ نویسه از حروف انگلیسی، رقم، خط تیره یا زیرخط باشد.' })
          continue
        }
        const exists = servers[entryName] !== undefined
        if (exists && !overwrite) {
          skipped.push({ name: entryName, reason: 'از قبل وجود دارد؛ برای جایگزینی گزینهٔ «جایگزینی سرورهای همنام» را روشن کنید.' })
          continue
        }
        let entry
        try {
          entry = entryFromImport(entryName, raw, warnings)
        } catch (error) {
          skipped.push({ name: entryName, reason: error instanceof Error ? error.message : String(error) })
          continue
        }
        patch[entryName] = entry
        imported.push({
          name: entryName,
          transport: entry.transport,
          url: entry.url,
          command: entry.command,
          replaced: exists,
        })
      }
      if (!dryRun && Object.keys(patch).length > 0) {
        await ctx.settings.update(NAMESPACE, { servers: patch })
      }
      send(200, {
        ok: imported.length > 0,
        dryRun,
        imported,
        skipped,
        warnings,
        message: imported.length === 0
          ? 'هیچ سروری افزوده نشد.'
          : dryRun
            ? `${imported.length} سرور آمادهٔ افزودن است (پیش‌نمایش، چیزی ذخیره نشد).`
            : `${imported.length} سرور افزوده شد.`,
      })
      return
    }

    if (method === 'POST' && route === '/delete') {
      const body = await readJson(req)
      const entryName = String(body.name ?? '').trim()
      if (entryName === '') throw new HttpError(400, 'نام سرور ارسال نشده است.')
      const { servers } = configuredServers(ctx)
      if (servers[entryName] === undefined) throw new HttpError(404, 'این سرور در تنظیمات پیدا نشد.')
      await ctx.settings.mutate(NAMESPACE, [{ op: 'unset', path: ['servers', entryName] }])
      send(200, { ok: true })
      return
    }

    if (method === 'POST' && route === '/toggle') {
      const body = await readJson(req)
      const entryName = String(body.name ?? '').trim()
      const { servers } = configuredServers(ctx)
      const current = servers[entryName]
      if (current === undefined) throw new HttpError(404, 'این سرور در تنظیمات پیدا نشد.')
      await ctx.settings.update(NAMESPACE, { servers: { [entryName]: { enabled: body.enabled === true } } })
      send(200, { ok: true, enabled: body.enabled === true })
      return
    }

    if (method === 'POST' && route === '/probe') {
      const body = await readJson(req)
      const entryName = String(body.name ?? '').trim()
      const manager = ctx.get('mcpManager')
      if (manager === undefined) throw new HttpError(409, 'سرویس mcpManager در این پروفایل فعال نیست.')
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20_000)
      try {
        const result = await manager.probe(entryName, { signal: controller.signal, timeoutMs: 15_000 })
        send(200, {
          ok: result?.ok === true,
          stage: result?.stage ?? null,
          message: result?.message ?? null,
          serverInfo: result?.serverInfo ?? null,
          toolNames: Array.isArray(result?.toolNames) ? result.toolNames : [],
          truncated: result?.truncated === true,
          durationMs: result?.durationMs ?? null,
        })
      } finally {
        clearTimeout(timer)
      }
      return
    }

    if (method === 'POST' && route === '/restart') {
      const body = await readJson(req)
      const entryName = String(body.name ?? '').trim()
      const manager = ctx.get('mcpManager')
      if (manager === undefined) throw new HttpError(409, 'سرویس mcpManager در این پروفایل فعال نیست.')
      await manager.restart(entryName)
      send(200, { ok: true })
      return
    }

    if (method === 'GET' && route === '/entry') {
      const entryName = url.searchParams.get('name') ?? ''
      const { servers } = configuredServers(ctx)
      const entry = servers[entryName]
      if (entry === undefined) throw new HttpError(404, 'این سرور در تنظیمات پیدا نشد.')
      send(200, { name: entryName, entry })
      return
    }

    if (method === 'GET' && route === '/tools') {
      const tools = registeredMcpTools(ctx)
      const byServer = {}
      for (const name of tools) {
        const parts = name.split('__')
        const server = parts.length >= 3 ? parts[1] : '?'
        if (!byServer[server]) byServer[server] = []
        byServer[server].push(name)
      }
      send(200, { tools, byServer })
      return
    }

    throw new HttpError(404, 'این مسیر وجود ندارد.')
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500
    if (status === 500) ctx.logger?.warn?.('mcp-studio: %s', error instanceof Error ? error.stack : String(error))
    send(status, { error: error instanceof Error ? error.message : 'خطای ناشناخته' })
  }
}

/**
 * ثبت مسیر HTTP مدیریت MCP روی سرور وب همین Host.
 * @param ctx - context پلاگین.
 */

export function apply(ctx) {
  // فقط پروفایل‌هایی که وب‌سرور دارند مسیر مدیریت MCP می‌گیرند.
  ctx.inject(['webServer', 'connection'], routeCtx => {
    routeCtx.effect(
      () => routeCtx.webServer.register({ kind: 'prefix', path: ROUTE, handler: (req, res) => handle(ctx, routeCtx, req, res) }),
      'mcp-studio: routes',
    )
  })
}
