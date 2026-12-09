# IssueHub

IssueHub is an issue tracker for PLC logic. The database is one file in a shared folder on the company server. Every computer with IssueHub installed opens that file. Nobody has to leave the app running for the others to use it.

Projects, issues, programs, and routines live in that file. Each project starts with empty program and routine lists. Names you add are available on every issue in that project, and only that project. Issue types start as Bug, New feature, and Change, and any type you add is shared by every project.

## Install it

Install the same build on every computer.

```bash
npm install
npm run dist
```

The installer is written to `release/`.

- Windows: NSIS setup program
- macOS: disk image
- Linux: `.deb` package and an AppImage

Build on the operating system you are installing for. Share that installer. People do not need Node.js to run the installed app.

## Use one shared database

1. On the company server, create a shared folder that everyone can read and write. The folder also has to allow new files next to the database, because SQLite keeps a short-lived journal file there while someone saves.
2. On each computer, open IssueHub and choose **Database** in the sidebar, or File → Database settings.
3. Enter the full path to the database file and select **Save and open**.

Use the same file on every computer. The first person to open a new path creates it.

- Windows: `\\fileserver\plc\issuehub.sqlite`
- Mac: `/Volumes/plc/issuehub.sqlite`
- Linux: `/mnt/plc/issuehub.sqlite`

Map or mount the shared folder on each computer before opening IssueHub. The share needs normal file locking, which a Windows file share provides. The list refreshes while IssueHub is open, so changes from other people show up.

IssueHub shows the account logged into that computer, such as "Logged in as jsmith". Each issue starts unclaimed. Claim records that account on the shared database, so the other computers show who has it. Resolving an issue records who resolved it. Each issue has a priority of Low, Medium, High, or Critical, and an optional due date. Projects in the sidebar can be grouped into folders. Drag a project onto a folder to file it, or drag it back out. Deleting a folder leaves its projects in the main list.

## Run it while developing

Node.js 22 or newer.

```bash
npm install
npm run dev
```

That opens the IssueHub window. Use Database settings to point it at a database file.

## Checks

```bash
npm test
npm run typecheck
npm run lint
```
