# Rungbook

Rungbook is an issue tracker for PLC logic. The database runs on one computer. Everyone else installs the same app and points it at that database, so a change on one computer shows up on the others.

Projects, issues, programs, and routines live in a SQLite file that only the database server opens. Each project starts with empty program and routine lists. Names you add are available on every issue in that project, and only that project. Issue types start as Bug, New feature, and Change, and any type you add is shared by every project.

## Install it

Install the same build on every computer that should use the tracker, including the computer that will hold the database.

```bash
npm install
npm run dist
```

The installer is written to `release/`.

- Windows: NSIS setup program
- macOS: disk image
- Linux: `.deb` package and an AppImage

Build on the operating system you are installing for. Share that installer. People do not need Node.js to run the installed app.

## Share one database

On the computer that should keep the data:

1. Open Rungbook.
2. Choose **Database** in the sidebar, or File → Database settings.
3. Under **Host the database on this computer**, choose where to save the database file and select **Start hosting**.
4. Copy the address it shows, such as `http://172.16.4.20:47421`.

On every other computer:

1. Install and open Rungbook.
2. Open **Database** settings.
3. Enter that address under **Connect to a database server** and select **Save and connect**.

If you set an access key while hosting, enter the same key on the other computers. Leave the key blank when anyone on the network who has the app should be able to edit.

Hosting keeps running after you close the window, so other people can still reach the database. Use **Stop hosting** in Database settings when you want it to stop. Allow the port through the computer's firewall if the other computers cannot connect.

The database file should stay on the computer that hosts it. Do not put that file on a shared network folder. Two programs writing one SQLite file across a network can damage it. Other computers talk to the server instead.

## Run it while developing

Node.js 22 or newer.

```bash
npm install
npm run dev
```

That opens the Rungbook window. Use Database settings to host a file or to connect to a server.

To run only the database, without the window:

```bash
npm run server -- --data /path/to/rungbook.sqlite --port 47421
```

Set `RUNGBOOK_TOKEN` in the environment before that command when clients must send an access key. An installed app can do the same job with `Rungbook --server --data /path/to/rungbook.sqlite --port 47421`.

## Checks

```bash
npm test
npm run typecheck
npm run lint
```
