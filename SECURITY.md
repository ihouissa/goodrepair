# Security

## Report a problem
Please do not open a public issue. On GitHub, open the **Security** tab of this repository and press **Report a vulnerability**. Only the maintainers can read it. Say what you did, what happened, and which version you used. This app is made in spare time: there is no fixed answer time and no reward. Only the newest version gets fixes.

## What the app does to protect data
- Every request is checked on the server. An inspector gets only the properties that a manager gave, and no amounts. A manager can have some properties only, or no amounts. Tests try to break this.
- **Tenants, owners and maintenance people** have accounts only by invitation: one link, one use, 14 days. Their role opens nothing of the office. Each request looks again at what belongs to them, so stopped access ends at once. [Who sees what](docs/portal.md#who-sees-what).
- A message has a list of readers. Only the office and these readers get it.
- Names, phone and email of tenants: managers, and the person with an open visit or job there. Maintenance from outside sees the name and the phone after accepting the job, an owner never. Agreements and papers with prices: only people who may see amounts.
- Passwords are saved as scrypt digests, sessions and links as SHA-256 digests. Ten wrong passwords, then a wait of 15 minutes. All requests have limits.
- A **second step** at sign-in with an authenticator app, and recovery codes. It can be a must for managers.
- "Forgot password" goes by email, works one time, for 30 minutes. A new password ends all sessions, reset links and calendar links of that person.
- The session cookie is closed to scripts, and `Secure` behind https. Requests from other websites are refused.
- The content of an upload decides what it is, not its name. Pictures are made again as new files, so the place and the phone in them are removed. In PDF, Word and Excel files the author is removed where that is safe; a warning says what stayed. This work runs beside the server and is stopped after 15 seconds.
- Documents and models are always downloads. They never open as a page of the app. A virus check with your own ClamAV is possible.
- What a phone keeps for work without signal is encrypted. With a code for the device, it stays closed after a restart.
- A backup with a password is encrypted (AES-256-GCM). A backup that somebody changed is refused: foreign programs in the database, or files outside the folder.
- The log of changes cannot be edited through the app or with normal database commands.

## The sample without a password
`TEST_SIGN_IN` (used by `npm run demo`) opens the app without a password. It is off by default. It is refused in production, without the sample data, when the server listens to other computers, and for good after a backup was restored in that copy. It answers only this computer and your own Tailscale network, and only under their own names. At the top of the page you can choose another person. **Do not type real data into the sample:** the sample stays open. A proxy that hides both the name and the address of the visitor looks like this computer, so never put one in front of the sample.

## The review
On 27 December 2026 an independent AI agent, which did not write the code, attacked a copy of the app. It found 4 high, 7 medium and 8 low weaknesses, all with proof. All are fixed, and `tests/review.test.ts` and `tests/test-signin.test.ts` repeat its attacks. On 28 December 2026 another independent agent reviewed the access rules of the portal. What it found is fixed, and `tests/portal.test.ts` has a test for each point. **This is not the same as a security test by an outside company.** Nobody has done that yet.

## What is not protected
- **A private link works like a key.** Everybody who has it can open that page until it ends or you stop it: **Settings > Access**.
- **The first account.** On a new copy, the first visitor can make it or restore a backup. Do it before you open the app to others: [settings](docs/settings.md).
- **The disk.** The app does not encrypt its folder. Let the system do it: [how](docs/settings.md#encrypt-the-disk).
- An unlocked phone with the app open shows what the app shows.
- Large files can make the server slow for a moment. A person with a private link can send up to 10 or 30 files.
- The server needs https and updates, and that is your work. The app does not make backups by itself.
