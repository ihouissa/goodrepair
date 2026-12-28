# How it works

```
 phone or computer                          your computer or server
┌──────────────────────────┐               ┌──────────────────────────────┐
│ screens (React)          │   https       │ one Node server (Fastify)    │
│ saved inspections + queue├──────────────►│  who may do what · rules     │
│ (in the browser)         │               │  data.sqlite  +  files/      │
└──────────────────────────┘               └──────────────────────────────┘
```

**Everything hangs on the place:** property > building > floor > room > item. Grades, problems, jobs, photos and papers point to a place, so each room and each item has its own record.

**Grades** go from 1 (very good) to 5 (very poor), as in the condition grading of the [IPWEA practice notes](https://higherlogicdownload.s3.amazonaws.com/IPWEA/e5f045c3-43de-4e66-b9ad-8af5523dc4e2/UploadedImages/Bookshop/PN%20Preamble_lp_v2.pdf). The words in the app are our own. Some other guides count the other way, so the word is always next to the number. What must happen (watch, repair, change) is separate from the grade.

**Plans.** The browser turns a PDF page into a picture. Rooms are corners on that picture. The scale belongs to the floor, so a new scale corrects every size. "Suggest rooms" looks for areas closed in by dark lines. It tries several widths of doors and takes the best result for each area. Tesseract, a free text reader, reads printed names in the browser; no picture leaves the device. Nothing is saved until a person accepts.

**3D.** Each room becomes a floor and walls with the height of its storey. Doors, windows and a simple roof come from the plan. IFC and glTF files are shown as they are. A person can say which part belongs to which room; then the part gets the colour of its grade.

**Without signal.** The device keeps the day, houses, jobs and inspections, encrypted. Opening an inspection saves all of it. Each change goes to the device first, together with a line in a queue. The queue is sent when there is a connection. Every line has its own id, so sending it two times does no harm. When two people change the same room, the newest change wins. What the server refuses stays in the queue with the reason.

**A finished inspection** keeps a copy of all names and grades. The report does not change when a room gets another name.

**Repeating work** counts from its first date, so the 31st does not become the 28th for ever. When a job is done, the next date follows.

**Rent** is calculated each time from the start date, the history of the rent and the payments. The oldest rent is paid first. Nothing is "posted", so a corrected payment corrects everything after it.

**A closed month** of an owner keeps a copy of all lines. After that, no line with a date in that month can be added or removed.

**The portal.** People outside the office have the role `outside`. This role opens no request of the office. Its rights are lines in the table `parts`: tenant of this tenancy, this owner, this contractor, own maintenance. `server/portal.ts` has one set of rules with two doors: `/api/my/…` for an account, and `/api/open/…` for a private link (`/t/…`, `/o/…`, `/c/…`, `/l/…`).

**A request** is a problem with its job. Its state is not saved: `shared/request.ts` works it out each time from the job, the prices and the answers, so it cannot be wrong. The same file says who must act next. `server/requests.ts` has the messages: each has a list of readers.

**Email** waits in a list in the database and goes out through your own mail server. When the server does not answer, it tries again up to five times.

**Backup.** One ZIP with a copy of the database, all files and a list of their digests, encrypted in parts when there is a password. A restore checks everything in a new folder first, then changes the folders. The old one stays.

**Languages.** The screens are in English. A small program changes the words on the page before the browser shows them: [languages](languages.md).

**Looking ahead.** Year of replacement = year installed + expected life. When an item has a grade, the grade decides how much life is left: 75, 45, 27, 15 and 0% for grades 1 to 5. These start values follow the ranges in the [Curtin University guide](https://s38508.pcdn.co/wp-content/uploads/sites/5/2021/02/pfd-condition-assessment-guide-buildings-v2.3.pdf), which counts from 5 to 1. Costs go up each year by a percentage that you choose.

**Money** is saved as whole numbers in the smallest unit of the currency. A property can have its own currency. Amounts in two currencies are never added together.
