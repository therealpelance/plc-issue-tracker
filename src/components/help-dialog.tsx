import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export function HelpDialog({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(40rem,calc(100%-2rem))] flex-col overflow-hidden sm:max-w-xl">
        <DialogHeader className="pr-8">
          <DialogTitle>Help</DialogTitle>
          <DialogDescription>
            How to point IssueHub at a shared database, and how the main parts
            of the app work.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 text-sm leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-medium">Database file</h2>
            <p>
              IssueHub keeps every project and issue in one database file. Put
              that file in a shared folder on the company server. Every
              computer opens the same file, and the file stays available when
              nobody else has the app open.
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Create a shared folder that everyone can read and write. The
                folder also has to allow new files next to the database.
              </li>
              <li>
                Map or mount that folder on each computer before opening
                IssueHub.
              </li>
              <li>
                Open <span className="font-medium">Database settings</span> from
                the File menu, the Help menu, or{" "}
                <span className="font-medium">Database</span> at the bottom of
                the sidebar.
              </li>
              <li>
                Enter the full path, or choose <span className="font-medium">Browse</span>,
                then select <span className="font-medium">Save and open</span>.
              </li>
            </ol>
            <p>
              Use the same path on every computer. The first person to open a
              new path creates the file. On Windows, a path looks like
              \\fileserver\plc\issuehub.sqlite. On a Mac, use the mounted
              folder, such as /Volumes/plc/issuehub.sqlite.
            </p>
            <p>
              The list refreshes while IssueHub is open, so changes from other
              people show up.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Updates folder</h2>
            <p>
              The same Database settings window has an updates folder. Leave it
              blank to look in the folder next to the database. Otherwise enter
              the full path, or choose Browse.
            </p>
            <p>
              IssueHub checks that folder for a newer setup program when it
              opens, and again every hour. Name the file like IssueHub Setup
              1.2.0.exe. If a newer version is there, you can update now or
              postpone it. Postpone leaves an Update button at the top of the
              window. After an update installs, a notice lists what changed.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Projects and folders</h2>
            <p>
              A project is one machine, line, or controller. Use{" "}
              <span className="font-medium">New project</span> in the sidebar.
              The number beside a project is how many issues are still open.
              It turns yellow when something is due today, and red when
              something is overdue.
            </p>
            <p>
              Use <span className="font-medium">New folder</span> to group
              projects. Drag a project onto a folder, or drag it back out. The
              number beside a folder is the open issues in every project inside
              it. Deleting a folder puts its projects back in the main list.
            </p>
            <p>
              Archived Projects stays at the bottom, starts collapsed, and
              cannot be renamed or deleted. Drag a finished project there when
              you still want its issue history later.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Issues</h2>
            <p>
              Open a project and choose{" "}
              <span className="font-medium">New issue</span>. Each issue has a
              name, a description, a program, a routine, a rung, a type, a
              priority, and an optional due date. Type a due date as MM/DD/YYYY
              or pick it from the calendar. You can also Claim the new issue
              for yourself, or Assign it to a registered user, before you save.
            </p>
            <p>
              Priority is Low, Medium, High, or Critical. In the list, Low is
              green, Medium is yellow, High is orange, and Critical is red. An
              issue due today shows a yellow Due Today mark. An issue whose due
              date has passed shows a red Overdue mark.
            </p>
            <p>
              Search the list, filter it, and sort it by type, program, routine,
              rung, or how recently it changed. Resolving an issue moves it to
              the Resolved section at the bottom, which can be collapsed.
              Reopen puts it back with the open issues. The person who resolves
              it is recorded.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Programs, routines, and types</h2>
            <p>
              Program and routine lists start empty for each new project. Each
              routine belongs to one program. On an issue, the routine list
              shows only the routines for the program you selected. With no
              program selected, that list is empty.
            </p>
            <p>
              The gear on a project opens its settings. You can store the
              Studio 5000 .ACD file there and import its program and routine
              names. The computer that runs the import needs Windows, Studio
              5000 version 31 or later, and the Logix Designer SDK. Other
              computers keep using the names saved in the shared database.
            </p>
            <p>
              Issue types start as Bug, New feature, and Change. Add or rename
              types from <span className="font-medium">Issue types</span> at
              the bottom of the sidebar. Types are shared by every project.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Claim, assign, and release</h2>
            <p>
              The name under IssueHub is the account logged into this computer,
              without a domain. An unclaimed issue shows Claim and Assign.
            </p>
            <p>
              Claim takes the issue for you. Other computers then show who has
              it. Assign opens the list of registered users so you can give the
              issue to someone else. It shows up in that person's claims.
            </p>
            <p>
              Once someone has the issue, Claim and Assign are replaced by
              Release. You can release an issue you hold. Someone who is
              allowed to edit users can also release an issue held by someone
              else. For everyone else, Release stays disabled.
            </p>
            <p>
              Start issue begins a timer for you on that issue. The button
              changes to Pause issue while your timer is running. While it is
              running, the issue shows the current session time and the total
              time recorded for that issue. Time is kept for the issue, the
              project, and the person who recorded it. Every recorded session
              is kept. Starting a timer on another issue pauses the one you
              already have running. Resolving an issue stops any timer running
              on that issue.
            </p>
            <p>
              <span className="font-medium">My claims</span> in the sidebar
              lists the open issues claimed by you, grouped by project. Each
              project in that list can be collapsed. Resolved issues are left
              out.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Reports</h2>
            <p>
              <span className="font-medium">Reports</span> under the View menu,
              or in the sidebar, opens resolved-issue reports and time reports.
              Each report uses a list, bar graph, line graph, or pie chart.
              Filter by date, project, program, routine, and type. Dates are
              MM/DD/YYYY. The resolved issues list shows the total time spent
              on each issue, including time recorded by everyone, and you can
              search that list.
            </p>
            <p>
              Time reports show the time you recorded. Combined totals include
              time recorded by everyone. Someone who can edit users can see
              everyone's time and resolved work, and can filter those reports
              by one or more users.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Users</h2>
            <p>
              Opening the database records the signed-in account if it is not
              already there. <span className="font-medium">User Management</span>{" "}
              under the File menu lists each username and full name.
            </p>
            <p>
              Who can edit full names, or remove an account, is kept in a text
              file. Put one account name on each line, without a domain. A line
              that starts with # is a note. Save the file. The next time that
              person opens IssueHub, the permission applies. A new installer is
              not required.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-medium">Appearance</h2>
            <p>
              <span className="font-medium">Appearance</span> under the File
              menu, or at the bottom of the sidebar, changes the color scheme
              on this computer. Other computers keep their own.
            </p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
