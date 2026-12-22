# IssueHub

IssueHub is an issue tracker for PLC logic. The database is one file in a shared folder on the company server. Every computer with IssueHub installed opens that file. Nobody has to leave the app running for the others to use it.

Projects, issues, programs, and routines live in that file. Each project starts with empty program and routine lists. Each routine belongs to one program, and an issue lists only the routines for the program you pick. Issue types start as Bug, New feature, and Change, and any type you add is shared by every project.

The gear on a project stores the path to a Studio 5000 `.ACD` file and can import that file's program and routine names. Import runs only on a Windows computer that has Studio 5000 version 31 or later and the Logix Designer SDK. IssueHub does not include the SDK. Other computers use the names saved in the shared database.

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

View → Reports opens resolved-issue reports and time reports. Filter them by date, project, program, routine, and type. Time reports show your own time, and combined totals include everyone. Someone who can edit users can see everyone's time and filter by user.

IssueHub shows the account logged into that computer, such as "Logged in as jsmith". Each issue starts unclaimed. Claim records that account on the shared database, so the other computers show who has it. Resolving an issue records who resolved it. Each issue has a priority of Low, Medium, High, or Critical, and an optional due date. Projects in the sidebar can be grouped into folders. Drag a project onto a folder to file it, or drag it back out. Deleting a folder leaves its projects in the main list. Archived Projects is always at the bottom of that list and starts collapsed. Drag a finished project there when you still want its issue history later. That folder cannot be renamed or deleted.

Who can edit users is kept in a text file. Put one account name on each line, without a domain. A line that starts with # is a note. Save the file. The next time that person opens IssueHub, the account is allowed or not. A new installer is not required.

## Run it while developing

Node.js 22 or newer.

```bash
npm install
npm run dev
```

That opens the IssueHub window. Use Database settings to point it at a database file.

## Add records from the command line

The `issuehub` command uses the same database file the app opens. Repeat `--database` with the shared file, or set `ISSUEHUB_DATABASE` to that path. `list issues`, `list programs`, and `list routines` require Node.js 22.12 or newer and an existing, compatible database. They open the file read-only and do not migrate the schema or seed issue types.

```bash
npm run issuehub -- --database /mnt/plc/issuehub.sqlite add project "Line 3 Packer"
npm run issuehub -- --database /mnt/plc/issuehub.sqlite add program --project "Line 3 Packer" MainProgram
npm run issuehub -- --database /mnt/plc/issuehub.sqlite add routine --project "Line 3 Packer" --program MainProgram AutoCycle
npm run issuehub -- --database /mnt/plc/issuehub.sqlite add issue --project "Line 3 Packer" \
  --name "Conveyor will not restart" --program MainProgram --routine AutoCycle --rung 14
npm run issuehub -- --database /mnt/plc/issuehub.sqlite list issues --project "Line 3 Packer"
npm run issuehub -- --database /mnt/plc/issuehub.sqlite list programs --project "Line 3 Packer"
npm run issuehub -- --database /mnt/plc/issuehub.sqlite list routines --project "Line 3 Packer"
```

A project is matched by its name. A program or routine used on an issue has to be added to that project first. A routine is added to one program. If the same routine name exists in more than one program, pass `--program` with the issue. The issue type defaults to Bug, and the priority defaults to Medium. `--due` takes `MM/DD/YYYY`. Run `npm run issuehub -- --help` for the full list.

## Checks

```bash
npm test
npm run typecheck
npm run lint
```
