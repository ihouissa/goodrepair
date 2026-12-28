# Settings, https and backups

## When it starts
| Name | Standard | What |
|---|---|---|
| `PORT` | 4310 | The port |
| `HOST` | 127.0.0.1 | Who can reach it. `0.0.0.0` opens it to your network without https. A proxy is better |
| `DATA` | `data/` in this folder | Where the database and files are |
| `CLAMD` | off | A virus check with [ClamAV](https://www.clamav.net) on your own computer: `127.0.0.1:3310`, or the path of its socket. When it is on but does not answer, no file is accepted |
| `RATE` | 1200 | Requests in one minute for one visitor. Sign-in gets a twentieth of it, private pages a fifth |
| `TEST_SIGN_IN` | off | Opens the **sample** without a password. See [security](../SECURITY.md) |

Example: `PORT=8080 DATA=/srv/property npm start`. Everything else is in the app, under **Settings**.

## Before other people use it
The server listens only on your own computer. Private pages, phones with a camera and work without signal need an address with https. Do these steps in this order.

1. Start with `npm start`, not with the sample. Make the first account **before** you open the app to others: until then, the first visitor can make it, or restore a backup.
2. Choose one way:
   - **Only your own team:** [Tailscale](https://tailscale.com/kb/1312/serve) is free for a few people. `tailscale serve --bg --https=443 http://127.0.0.1:4310`. Do not use Funnel for this.
   - **Also tenants, owners and contractors:** a proxy with https on the same computer, for example [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy). It gets the certificate by itself. You need a domain name (it costs money each year) and ports 80 and 443 open to the internet. The whole `Caddyfile`:

     ```
     houses.example.org {
       reverse_proxy 127.0.0.1:4310
     }
     ```
3. Another proxy must pass on the `Host`, and set `X-Forwarded-For` and `X-Forwarded-Proto` itself. It must not take these from the visitor. Without them all visitors count as one, and the limits do not work well.
4. Under **Settings > General**, write the address of the app. Emails and labels use it.
5. Switch on the **second step** for all managers, under **Settings > General**.
6. Close the firewall for port 4310, and keep Node and the computer up to date.

We use the Tailscale way every day. The Caddy lines follow its documentation; we did not run them.

## Backups
**Settings > Backup and export** makes one file with everything: database, photos, documents.

- With a password the file is encrypted (AES-256), and the settings for email and the second step are in it. **Without the password nobody can open it, also not we.**
- Without a password the file is open, and those two are left out.
- **Restore** first looks at the file and says what is in it. Then you write RESTORE. The old data stays in a folder `old-…` next to the new data. Delete that folder yourself when you do not need it.
- After a restore everybody signs in again. Private links and people that you stopped after the backup stay stopped, if you restore into the same copy. On a new computer, look at **Settings > Access**.

The app does not make a backup by itself, but it reminds you. When the last backup is a week old, managers with full rights see it on **Today** and in the morning email. Under **Settings > Backup and export** you see the date of the last backup, and you can choose a month, or no reminder. Only a download that is complete counts. A copy that you make in another way does not count.

Keep the file on another computer, and try to restore it once on a second copy. To make a copy at night, copy the `DATA` folder while the server is stopped.

**Export** gives tables and files for people and other programs. It is not a backup.

## Email
The app sends through **your own** mail server: **Settings > General**, Email. Many mail providers need an "app password". The app sends a test first and saves only when that works. A message to tenants or owners goes only when a person presses Send. The provider can have a limit for each day.

## Encrypt the disk
The app does not encrypt its folder: the key would be on the same disk, so a thief would have both. Let the system do it: BitLocker or device encryption on Windows, FileVault on a Mac, LUKS on Linux (choose it when you install). Then a stolen computer that is off shows nothing. The password of email and the secret of the second step are encrypted in the database, but the key `secret.key` is in the same folder.
