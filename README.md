# dsh-mcp-studio

**English** | [Persian](README.fa.md)

Manage every MCP server from the DSH web UI — local `stdio` servers and remote `streamable-http` services — including pasting a server definition as JSON.

## Features

| Feature | What it does |
|---|---|
| Server list | Live connection state («connected — N tools», connecting, error, off), transport type, URL or command, and the tools known for each server |
| Add / edit | Name (a unique key that prefixes the tools), transport, then either `url` + headers or `command` + args + env + cwd, plus startup timeout and auto-reconnect |
| "URL + token" (Bearer) mode | For services that only hand out a URL and a token: pick *remote (streamable-http)*, choose *Bearer token* under authentication and paste the token — the panel builds the `Authorization: Bearer …` header itself (a copied-in `Bearer` prefix is not duplicated) |
| Import from JSON | Paste a full `{"mcpServers": {…}}` snippet and add every server inside at once, with a dry-run preview and an optional "replace same-name servers" switch |
| Delete / toggle / restart / probe | Delete with confirmation, enable or disable, restart, and test a connection — the probe lists the server's real tools under their full `mcp__<server>__<tool>` names |
| Summary counters | Number of servers, connected, off, and total MCP tools available |

### Accepted import formats

`{"mcpServers":{…}}`, `{"servers":{…}}`, `{"mcp":{…}}`, a raw map `{"name":{…}}`, or a single server entry with `name` plus `url`/`command`.

Type mapping: `type: "http"` / `"streamableHttp"` → `streamable-http`; `sse` → `streamable-http` (with a warning); an entry with `command` → `stdio`. The keys `disabled` / `enabled` are honoured. Any of `token`, `apiKey`, `api_key`, `authToken`, `access_token`, `bearerToken` is converted into an `Authorization: Bearer …` header.

## Requirements

| | |
|---|---|
| **DSH** | `0.2.x` — `engines.dsh` is `>=0.2.0 <0.3.0` (built and tested against `0.2.2-rc.5`) |
| **Node.js** | 18 or newer (whatever your DSH install already uses) |
| **npm packages** | none — the plugin ships zero dependencies |
| **Build step** | none — `lib/` is committed |
| **DSH plugin** | the official `mcp-manager` settings row must be active in your profile |
| **For `stdio` servers** | the `command` must exist and be executable on the machine running DSH |
| **For remote servers** | network access to the service's `http(s)://` URL |

## Install

### Scripted (recommended)

From the repository root:

```bash
./install.sh --only dsh-mcp-studio
```

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1 -Only dsh-mcp-studio
```

Both installers accept the same options:

| `install.sh` | `install.ps1` | Meaning |
|---|---|---|
| `--list` | `-List` | list the bundled plugins and exit |
| `--dry-run` | `-DryRun` | print what would change, change nothing |
| `--only a,b` | `-Only a,b` | install only the named plugin folders |
| `--profile web` | `-Profile web` | target profile (default: `web`, then `desktop`, then the first one found) |
| `--data ~/.dsh` | `-Data <path>` | DSH data directory |

The data directory is auto-detected as `$DSH_HOME` → `$DSH_DATA` → `~/.dsh` → `/home/dsh/.dsh`; on Windows `%USERPROFILE%\.dsh` → `%APPDATA%\dsh`.

Omit `--only` / `-Only` to install all seven plugins. Re-running is safe: a plugin that is already registered is left alone.

For each plugin the installer:

1. copies `packages/<folder>/` to `<dsh>/plugins/<folder>/`
2. links `<dsh>/profiles/<profile>/node_modules/<package-name>` to that folder (a symlink; on Windows it falls back to a junction, then to a plain copy)
3. inserts one block into `<dsh>/profiles/<profile>/cordis.patch.yml`, immediately **before** the `# reload-marker:` line

```yaml
- insert:
 - id: mcp-studio
 name: dsh-mcp-studio
```

`<dsh>` is `~/.dsh` on Linux/macOS and `%USERPROFILE%\.dsh` on Windows.

### Manual

1. **Copy** the folder into the DSH data directory:

```bash
cp -a packages/dsh-mcp-studio ~/.dsh/plugins/
```

2. **Link** it into the profile so DSH resolves the package by name:

```bash
ln -s ~/.dsh/plugins/dsh-mcp-studio ~/.dsh/profiles/web/node_modules/dsh-mcp-studio
```

```powershell
New-Item -ItemType SymbolicLink `
 -Path "$env:USERPROFILE\.dsh\profiles\web\node_modules\dsh-mcp-studio" `
 -Target "$env:USERPROFILE\.dsh\plugins\dsh-mcp-studio"
```

3. **Register** it in `<dsh>/profiles/<profile>/cordis.patch.yml` — add the block shown above **before** the `# reload-marker:` line. The `id` must be unique: a duplicate `id` replaces the earlier block and breaks the configuration.

4. **Restart DSH.** The host half is loaded at startup.

### After installing

Restart DSH once. After that, **UI changes need no restart**: DSH serves plugin client bundles from disk, so a browser refresh is enough.

## Usage

- **Sidebar panel** — Connections, plus its main view. This is the only place MCP servers are managed.
- **Per server** — add, edit, delete, toggle, restart and probe. The probe shows the real tool list.
- **Import** — the "add from JSON" button accepts a snippet from any other MCP client and can preview it before writing.

### How it works

The source of truth is the official `mcp-manager` plugin's settings. The DSH engine has no runtime API for adding or removing a server (`register()` is for plugins and is not persisted), so this plugin goes through the official **Settings** path:

- read: `ctx.settings.describe()` (the volatile `servers` field)
- write: `ctx.settings.update('mcp-manager', { servers: { … } })`
- delete: `ctx.settings.mutate('mcp-manager', [{ op: 'unset', path: ['servers', name] }])`

Those writes take effect **live** (`loader/volatile-update`) and are persisted into the profile's `cordis.patch.yml`, so no restart is needed.

### HTTP API

All routes live under `/mcp-studio/api`, behind the connection trust guard:

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/state` | servers, live status, tools, settings namespaces |
| `GET` | `/entry?name=` | the raw entry of one server for editing |
| `GET` | `/tools` | all `mcp__*` tools grouped by server |
| `POST` | `/save` | `{ name, original?, entry }` — add or edit (renaming is supported) |
| `POST` | `/import` | `{ text }` or `{ json }` + `overwrite?` + `dryRun?` |
| `POST` | `/delete` | `{ name }` |
| `POST` | `/toggle` | `{ name, enabled }` |
| `POST` | `/probe` | `{ name }` — test the connection and list its tools |
| `POST` | `/restart` | `{ name }` |

Server-side validation: the server name must match `^[A-Za-z0-9_-]{1,32}$`, `command` is required for `stdio`, `url` must be `http(s)://` for `streamable-http`, and fields from the previous transport are cleared when you switch type.

### Overwrite guard

`POST /save` returns `409` with a clear message and changes nothing when the target name collides with a **different** server and the request does not explicitly carry `overwrite: true`. In the UI a duplicate name shows a yellow warning and saving splits into "rename it" / "replace …" buttons.

## Configuration

| Variable | Meaning |
|---|---|
| `DSH_HOME` | DSH data directory; defaults to `~/.dsh` (`%USERPROFILE%\.dsh` on Windows) |
| `DSH_PROFILE` | profile folder that owns `cordis.patch.yml` |

There are no plugin-specific variables — everything is stored in the `mcp-manager` settings namespace of the active profile.

## Troubleshooting

1. **Every write fails with `Configuration for "mcp-manager" is overridden by a home patch or command-line overlay`.** The `mcp-manager` row is also defined in the *home* layer (`<dsh>/cordis.patch.yml`). The source of truth must live only in the profile layer (`<dsh>/profiles/<profile>/cordis.patch.yml`); remove the `servers` key from the home patch.
2. **Saving returns `409`.** The name collides with a different existing server. Pick another name, or deliberately confirm the replacement.
3. **A `stdio` server stays in error.** The `command` is not on `PATH` for the DSH process, the `cwd` is wrong, or startup exceeds the configured timeout. Run the same command by hand from that working directory.
4. **The server is connected but no tools show up.** Use *probe* to fetch the live list; some servers expose tools lazily. Tools are addressed as `mcp__<server>__<tool>`, so a changed server name changes every tool name.
5. **Code edits have no effect.** Run `node build.mjs` in the plugin folder. The host entry stub re-imports `lib/impl.js` on every activation, so a content change in `cordis.patch.yml` is enough to reload the host half; refresh the browser for the client half.

## Notes and limitations

- **The UI is currently Persian (RTL).** Strings live in `src/client/index.js`.
- The edit form shows sensitive values (tokens, headers) in clear text so they can be corrected.
- `sse` entries are mapped to `streamable-http` with a warning rather than rejected.
- Servers are persisted through the settings service, so a home-layer `mcp-manager` definition overrides the panel (see above).
- `lib/` is committed. If you edit `src/`, run `node build.mjs` (it writes `lib/index.js`, `lib/impl.js` and `lib/client.js`) and commit the output.

## License

[MIT](../../LICENSE)
