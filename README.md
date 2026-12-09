# Rungbook

Rungbook is a desktop issue tracker for PLC logic. You install it and run it on your own computer. Projects, issues, and the program and routine lists are stored in a local SQLite file. Nothing is sent to a server.

Each project starts with empty program and routine lists. Names you add are available on every issue in that project, and only that project. Issue types start as Bug, New feature, and Change, and any type you add is shared by every project.

## Run it while developing

Node.js 22 or newer.

```bash
npm install
npm run dev
```

That opens the Rungbook window.

## Install a build

On the computer where you want the app:

```bash
npm install
npm run dist
```

The installer is written to `release/`.

- Windows: NSIS setup program
- macOS: disk image
- Linux: `.deb` package and an AppImage

Build on the operating system you are installing for. `npm start` after `npm run build` runs the packaged window without creating an installer.

## Where your data lives

- Windows: `%APPDATA%\Rungbook\rungbook.sqlite`
- macOS: `~/Library/Application Support/Rungbook/rungbook.sqlite`
- Linux: `~/.config/Rungbook/rungbook.sqlite`

Help → Show data file, or Saved on this computer in the sidebar, opens that file. Quit Rungbook before copying the database. A second copy of the app will not open while one is already running.

## Checks

```bash
npm test
npm run typecheck
npm run lint
```
