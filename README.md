# betterslop

Multi-tab dev cockpit: terminal + Linear + GitHub in one Electron window.

Each tab gives you a persistent terminal (tmux-backed), plus side-by-side Linear and GitHub webviews. Auth persists across restarts.

## Install

```bash
git clone <this-repo>
cd betterslop
npm install
npx electron-rebuild
```

## Run

```bash
npm start
# or
npx betterslop
```

## Config

Create `~/.betterslop.json` to customize behavior:

```json
{
  "cwd": "/path/to/default/terminal/dir"
}
```

All fields are optional. Without a config file, terminals open in `$HOME`.

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| Cmd+T | New tab |
| Cmd+W | Close active browser sub-tab (Linear/GitHub) |
| Cmd+Shift+T | Reopen last closed tab |
| Double-click tab | Rename tab |
| Drag tabs | Reorder tabs |

## How it works

- **Terminals** use tmux sessions (`cockpit-tab-N`) that survive app restarts
- **Linear / GitHub** webviews use Electron partition sessions, so auth cookies persist
- **Session state** (open tabs, URLs, terminal CWD) auto-saves to `.session.json`
- **History** tracks closed tabs with their webview URLs for quick reopen

## Dependencies

- Electron
- node-pty (native module, requires electron-rebuild)
- xterm.js with WebGL/Canvas renderer
- tmux (must be installed on your system)

## License

MIT
