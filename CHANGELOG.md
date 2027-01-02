# Changes

## 0.1.0, not released yet
New: one portal for managers, tenants, owners and maintenance people. A manager invites them, and each has a home page of their own. One maintenance request goes from the report of the tenant to the end, with the yes of the owner, a time, photos, "fixed" or "not fixed", and messages that say who can read them. The private links still work.

Changed: a cost above the limit of the owner is asked by itself, and the work waits for the answer. A manager can go on when it is urgent. The page of the owner does not show the name of the tenant in reports any more.

New: the first page reminds a manager with full rights when the last backup is a week old, or a month if you choose that. Settings shows the date of the last backup.

Fixed: a wrong number for a meter could not be removed. After "14690" in place of "1469", the app refused every right reading from then on. Now each reading has a bin, and the messages say what to do. The log keeps the number that you removed.

Fixed: the invoice for the management fee showed the percentage of today, also for an older month. After a change from 8% to 9%, it said "9%" next to an amount of 8%. Now it shows the percentage of its own month. The amounts were right.

Fixed: an amount with a comma for the cents, such as "450,50", was saved as 45,050. Now it is 450.50, in every form, in lists that you import and in the file of the bank. "1,250" is still 1250. Commas that make no sense are refused. A fee of "8,5" percent was 85, and is 8.5 now.

Fixed: a person who applied for a home, and whom you declined, could not come back to the list, and was deleted after 30 days. Now "Back to the list" brings the person to the same step as before, with the application and the checks.

Fixed: when a manager opened a finished inspection again, the water meter reading of the start or end of a tenancy was gone, and the next report had none. And the summary that you type at the end stays now when you press "Not yet" and go back to a room.

Fixed: a rent payment that you wrote down by hand was counted a second time when the same payment came in the file of the bank. Now the app sees that it is the same money, and says so at the line.

Fixed: on a phone, the charts of the last 12 months and of the coming years hid the last column. Now each month or year has its own line there.

Fixed: a task that you tick stays on the first page until the end of your day. In New Zealand it disappeared at once before 1 pm.

Fixed: after a restore, the message that says where the old data is could disappear before you read it.

First version: properties, buildings, floors, rooms and items; plans from PDF or picture; a simple 3D model; inspections that work without signal; reports; problems, jobs, repeating work and certificates; looking ahead; export. For rental houses in New Zealand: a house from a few numbers, tenancy, notice and visit times, Healthy Homes, smoke alarms, start and end of tenancy. For the office: today, rent and bank lines, letters, bond, owners and statements, letting, tasks, and private pages for tenants and owners.

Later in the same version: email and messages, import from CSV and Excel, backup and restore, a second step at sign-in, managers with fewer rights, work without signal for the day and new inspections, pages for contractors and for people who look for a home, prices next to each other, keys, meters, water charges, payment plans, pets, signatures, one PDF for the Tribunal, invoices with GST, the year for the accountant, numbers, QR labels, calendar link, a route for the visits, a currency for each property, province days, doors, windows and roof in 3D, models with rooms, better suggested rooms with names, and Arabic. An independent review by an AI agent found 19 weaknesses in the security; all are fixed.
