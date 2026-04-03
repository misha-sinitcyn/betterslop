#!/usr/bin/env node

const HELP = `
betterslop - Multi-tab dev cockpit with terminal + Linear + GitHub

  A single Electron window with tabbed terminals (backed by tmux for
  persistence), plus side-by-side Linear and GitHub webviews. Each tab
  is an independent workspace.

USAGE
  betterslop            Launch the app
  betterslop --help     Show this help

CONFIG FILE
  ~/.betterslop.json

  Optional JSON config. All fields are optional:

    {
      "cwd": "/path/to/default/dir"    // Default terminal working directory
    }                                   // (defaults to $HOME if not set)

KEYBOARD SHORTCUTS
  Cmd+T              New tab
  Cmd+W              Close active browser sub-tab (Linear/GitHub)
  Cmd+Shift+T        Reopen last closed tab
  Double-click tab   Rename tab
  Drag tabs          Reorder tabs

NOTES
  - Terminals use tmux sessions that survive app restarts
  - Linear and GitHub auth persists across restarts (Electron partition sessions)
  - Session state (tabs, URLs, layout) saves automatically to .session.json
`;

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(HELP.trim());
  process.exit(0);
}

const { spawn } = require('child_process');
const path = require('path');

const appDir = path.resolve(__dirname, '..');

// Find electron binary
let electronPath;
try {
  electronPath = require('electron');
} catch {
  // If electron isn't resolvable as a module, try finding it in node_modules
  electronPath = path.join(appDir, 'node_modules', '.bin', 'electron');
}

const child = spawn(electronPath, [appDir], {
  stdio: 'inherit',
  detached: true,
});

child.unref();
