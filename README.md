<p align="center"><img src="docs/brand/goodrepair.svg" width="112" height="112" alt="Goodrepair icon: a house and a tick on a teal tile"></p>

<h1 align="center">Goodrepair</h1>

<p align="center"><b>Every room, its condition and its history, in one place.</b></p>

<p align="center">For property managers and landlords: the houses, the tenants, the rent, the owners, the repairs. Made first for rental homes in New Zealand, and it works for larger buildings too. It runs on your own computer or server.</p>

<p align="center">
  <img alt="status: in development" src="https://img.shields.io/badge/status-in%20development-0e7490?style=flat-square">
  <img alt="runs on: your own computer" src="https://img.shields.io/badge/runs%20on-your%20own%20computer-0e7490?style=flat-square">
  <img alt="inspections: work without signal" src="https://img.shields.io/badge/inspections-work%20without%20signal-0e7490?style=flat-square">
  <img alt="cloud account: not needed" src="https://img.shields.io/badge/cloud%20account-not%20needed-0e7490?style=flat-square">
  <img alt="licence: MIT" src="https://img.shields.io/badge/licence-MIT-0e7490?style=flat-square">
</p>

<p align="center"><a href="https://github.com/ihouissa/all-hands-build"><img src="docs/brand/allhandsbuild.svg" width="18" height="18" align="center" alt=""></a> Part of <a href="https://github.com/ihouissa/all-hands-build"><b>All Hands Build</b></a>: open-source construction software, built together.</p>

<p align="center"><a href="#a-tour">A tour</a> · <a href="#start-it">Start it</a> · <a href="#build-it-with-us">Build it with us</a> · <a href="#what-it-cannot-do">Limits</a> · <a href="#how-it-works">How it works</a></p>

<p align="center"><img src="docs/pictures/today.png" alt="The first page: what needs you today, tasks, and the next 30 days"></p>

<p align="center"><sub><b>Your day:</b> what is late, what comes, and who waits for an answer.</sub></p>

> [!NOTE]
> **Goodrepair is for everybody who looks after a building.** Property managers, landlords, inspectors, tradespeople, tenants. You do not need to write code to help. [Come and say hello](https://github.com/ihouissa/goodrepair/discussions).

## What it does

**Every day**
- **Today.** Late rent, reports from tenants, visits, viewings, jobs and dates in one list, with the most important first. Open the visits of a day as one route in Google Maps.
- **Rent.** Who paid and until when. Read the CSV of your bank; the app suggests who it is, you accept. For late rent it counts the days as the law does and prepares the letters. Payment plans, water and other charges.
- **One portal for four people.** Tenants, owners and maintenance people sign in at the same address, by invitation. The **tenant** reports a problem with photos, follows it and sees the rent. The **owner** says "yes" or "no" to a cost, and sees repairs, reports and statements. **Maintenance** sees the jobs, gives a price, chooses a time and sends photos and the bill. One request goes through all of them, and each sees who must act next. [How it works for each person](docs/portal.md).
- **Private links** for people who do not want an account, and a page where people who look for a home choose a viewing and apply.
- **Messages.** Email to one tenant or many, through your own mail server, with a record at each house. A person presses Send.
- **Owners.** Bills, management fee, a monthly statement that nobody can change later, an invoice with GST, and the year for the accountant.
- **Letting.** Advert, viewings and applications, up to the new tenancy. It asks for only what the Privacy Commissioner allows at each step, and deletes the others after 30 days.

**The house**
- **A house in one minute.** Say how many bedrooms and bathrooms, and the rooms are there. No plan needed.
- **Healthy Homes.** Answer the questions for the five standards. The app compares them with the government numbers, says what is missing, and keeps the proof.
- **Visits by the rules.** It warns about 48 hours of notice, the time of day and the 4 weeks, and writes the notice.
- **Start and end of a tenancy,** compared room by room. Sign a PDF on the screen. One PDF for the Tenancy Tribunal.
- **Keys, meters, pets, QR labels** for machines and doors.
- **Plans.** Add a PDF or a picture, set the scale, draw rooms, doors and windows. "Suggest rooms" finds them for you to accept.
- **A simple 3D model** from the plans, coloured by condition. In an IFC or glTF model, a part can belong to a room.
- **Inspections on a phone.** Grade each room, take photos next to the last ones, say what to watch, repair or change. It works without signal and sends later.
- **Maintenance.** A problem becomes a job, prices next to each other, photos before and after. Repeating work, certificates and contracts with end dates.
- **Looking ahead:** what needs replacing, in which year, at what cost, with all assumptions on the screen.

**The office**
- **Numbers:** days with a tenant, late rent, how long repairs take, cost of each home, in time.
- **Import** properties, items and tenancies from CSV or Excel. **Export** everything. **Backup and restore** in one file, with a password.
- **People:** managers with all or some properties, with or without amounts; inspectors; and tenants, owners and maintenance people with only their own pages. A second step at sign-in.
- **Arabic,** from right to left. A computer wrote it; please help to [correct it](docs/languages.md).

## A tour

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/pictures/rental.png" alt="The rental page of a house"><br><b>One rental house.</b> Healthy Homes, smoke alarms, the tenancy.</td>
    <td width="50%" valign="top"><img src="docs/pictures/plan.png" alt="A plan with rooms"><br><b>The plan, if you have one.</b> Rooms, grades and pins.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/pictures/model.png" alt="A house in 3D, coloured by condition"><br><b>3D from the plans.</b> Also for a tower. The colour is the last grade.</td>
    <td valign="top"><img src="docs/pictures/tenancy.png" alt="Rent, letters and bond of a tenancy"><br><b>Rent.</b> What is late, and what you may do now.</td>
  </tr>
  <tr>
    <td valign="top" align="center"><img src="docs/pictures/portal-tenant.png" width="260" alt="The page of a tenant on a phone"><br><b>The tenant</b> follows a request.</td>
    <td valign="top" align="center"><img src="docs/pictures/portal-work.png" width="260" alt="A job on the phone of a maintenance person"><br><b>Maintenance</b> has the job, the time and the key.</td>
  </tr>
</table>

Everything in the pictures is made up: people, companies, properties and prices.

## Status

In development. Everything under "What it does" works, and automatic tests cover the main parts. It was tried on a computer with made-up properties, and in the engines of Chrome and Safari at computer and phone size. **Not yet:** a property manager, a real iPhone, a real bank file, an accountant, a lawyer.

## Start it

You need [Node](https://nodejs.org) 22.18 or newer. Nothing else.

```bash
npm install
npm run demo
```

Open **http://localhost:4310**. The sample opens without a password. You are Aroha, the manager.

1. **Today** shows what needs you. Press **Priya Example**: the rent is late, a payment plan is behind, and the app says what is possible now.
2. Under **Properties**, press **4B Harakeke Street**, then **Rental**. The heater is too small for the room.
3. Under **Owners**, press **M. Sample** and close the month. Make the private link and open it in another browser.
4. Open **Inspections**, then the one at 12 Rimu Lane. Look at **The visit**, press **Start** and grade a room.
5. Under **Inspections**, open **End of tenancy**. It is compared with the start.
6. At the top, choose another person. **Kit Specimen** is a tenant: say if the light in the hall is fixed. **Ari Fixit** does maintenance. **M. Sample** is an owner: say yes to the new cylinder. **Tom** is an inspector: he sees only three houses, and no amounts.

A sample with a tower, villas and offices: `npm run demo:gulf`.

**For your own properties:** `npm start`. It begins empty, and the first page makes your account. Your data is in the folder `data`; the sample is in `data-sample`.

## Build it with us
Goodrepair is free and open source, and it is at an early stage. It gets better with help from people who manage, own, repair or rent a home. **You do not need to write code.**

- **Tell us how you work.** [Share an idea](https://github.com/ihouissa/goodrepair/issues/new/choose), or talk about it in [Discussions](https://github.com/ihouissa/goodrepair/discussions).
- **Try it for one week.** [One page](docs/trial.md) says how, and what we would like to know.
- **Correct the Arabic,** or [add your language](docs/languages.md).
- **Write code.** [CONTRIBUTING.md](CONTRIBUTING.md) shows how to set up, test and propose a change.

New here, or not sure? Ask. Simple questions are welcome, and we follow a short [code of conduct](CODE_OF_CONDUCT.md).

## What it cannot do

- **It moves no money and is not a trust account.** It writes down what your bank did. No bank connection, no tax returns.
- No text messages (each one costs money), no credit checks, no adverts on other websites. You copy the text.
- The New Zealand rules are for ordinary rental homes. The app refuses tenancies in boarding houses.
- The government tenancy agreement is not in the app, because it has a copyright. You fill it in and add the PDF.
- Rent, owners and letting need a connection. The day, houses, jobs and inspections work without one.
- "Suggest rooms" found 73 of 100 rooms on eight real plans. Old scans are harder, and a person must accept each room.
- It does not tell people by email that it is their turn. They look at their page, or you write to them.
- It does not make a backup by itself. It reminds you when the last one is old.

**A grade is what one person saw on one day.** It is not a structural, fire or safety survey. **It is not legal advice.** "Meets the numbers" compares what you typed with numbers from the government site. It does not replace the signed compliance statement, an assessment by a specialist, or your own reading of the rules. The costs are a rough guide, not a reserve fund study.

## Where it goes

[All modules](docs/modules.md): what is here, what comes next, and the big ideas. Tell us what you need first.

## How to

- [One portal for four people](docs/portal.md)
- [Do an inspection](docs/inspect.md)
- [Rental houses in New Zealand](docs/new-zealand.md)
- [Plans and 3D](docs/plans.md)
- [Settings, https and backups](docs/settings.md)
- [Try it for one week](docs/trial.md), one page for a property manager
- [Other languages](docs/languages.md)

## How it works

One Node server, one SQLite file and a folder with files. No account, no cloud service, no payment. The names on a plan are read on your own computer. More in [how it works](docs/how-it-works.md) and [design](DESIGN.md).

## All Hands Build

[All Hands Build](https://github.com/ihouissa/all-hands-build) is a family of six open-source apps for people who build things and look after them. They share one look, and each works alone.

<table>
  <tr>
    <td width="33%" align="center" valign="top"><a href="https://github.com/ihouissa/unclash"><img src="docs/brand/unclash.svg" width="40" height="40" alt=""><br><b>Unclash</b></a><br>Find the clashes in a building before the builders do.</td>
    <td width="33%" align="center" valign="top"><a href="https://github.com/ihouissa/barrow"><img src="docs/brand/barrow.svg" width="40" height="40" alt=""><br><b>Barrow</b></a><br>The building site, in your pocket.</td>
    <td width="33%" align="center" valign="top"><a href="https://github.com/ihouissa/yardwright"><img src="docs/brand/yardwright.svg" width="40" height="40" alt=""><br><b>Yardwright</b></a><br>One plan for every boat in the yard.</td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top"><a href="https://github.com/ihouissa/vouch"><img src="docs/brand/vouch.svg" width="40" height="40" alt=""><br><b>Vouch</b></a><br>Change the building. See what it costs.</td>
    <td width="33%" align="center" valign="top"><a href="https://github.com/ihouissa/sitehand"><img src="docs/brand/sitehand.svg" width="40" height="40" alt=""><br><b>Sitehand</b></a><br>Do the work. Let Sitehand hold the paper.</td>
    <td width="33%" align="center" valign="top"><img src="docs/brand/goodrepair.svg" width="40" height="40" alt=""><br><b>Goodrepair</b><br>Every room, its condition and its history, in one place.</td>
  </tr>
</table>

## Contributing, licence and credits

[How to contribute](CONTRIBUTING.md). [What changed](CHANGELOG.md). [Security](SECURITY.md). [MIT licence](LICENSE). Fonts, icons, libraries and sample photos have their own licences: see [LICENCES.md](LICENCES.md).

Started by [Ibrahim Houissa](https://github.com/ihouissa). Everybody who helps is welcome.
