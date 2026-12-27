// A very small mail server for tests. It keeps what it gets and sends nothing.
import { createServer, type Socket } from 'node:net'
export type Caught = { from: string; to: string[]; data: string; subject: string; text: string }
export async function catcher(o: { refuse?: RegExp } = {}) {
  const got: Caught[] = [], open = new Set<Socket>(), s = createServer(c => {
    open.add(c); c.on('close', () => open.delete(c)); c.on('error', () => undefined); let m: { from: string; to: string[] } = { from: '', to: [] }, body: string | null = null, buf = ''; const say = (x: string) => c.write(`${x}\r\n`); say('220 test')
    c.on('data', d => { buf += d; for (;;) {
      if (body !== null) { const e = buf.indexOf('\r\n.\r\n'); if (e < 0) return; body = buf.slice(0, e); buf = buf.slice(e + 5); const [head, ...rest] = body.split('\r\n\r\n'), enc = /Content-Transfer-Encoding: (\S+)/i.exec(head)?.[1], raw = rest.join('\r\n\r\n'), word = (x: string) => x.replace(/=\?UTF-8\?(B|Q)\?(.*?)\?=\s*/gi, (_, k, v) => k.toUpperCase() === 'B' ? Buffer.from(v, 'base64').toString() : Buffer.from(v.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/g, (_y: string, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString())
        got.push({ ...m, data: body, subject: word(/^Subject: (.*(?:\r\n .*)*)/m.exec(head)?.[1].replace(/\r\n /g, ' ') ?? ''), text: enc === 'base64' ? Buffer.from(raw, 'base64').toString() : enc === 'quoted-printable' ? Buffer.from(raw.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString() : raw }); m = { from: '', to: [] }; body = null; say('250 ok'); continue }
      const e = buf.indexOf('\r\n'); if (e < 0) return; const l = buf.slice(0, e); buf = buf.slice(e + 2); if (/^(EHLO|HELO)/i.test(l)) say('250 test'); else if (/^MAIL FROM:/i.test(l)) { m.from = /<(.*?)>/.exec(l)![1]; say('250 ok') } else if (/^RCPT TO:/i.test(l)) { const to = /<(.*?)>/.exec(l)![1]; if (o.refuse?.test(to)) say('550 no such person'); else { m.to.push(to); say('250 ok') } } else if (/^DATA/i.test(l)) { say('354 go'); body = '' } else if (/^QUIT/i.test(l)) { say('221 bye'); c.end() } else say('250 ok')
    } })
  }); await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok)); return { got, port: (s.address() as { port: number }).port, stop: () => new Promise<void>(ok => { for (const c of open) c.destroy(); s.close(() => ok()) }) }
}
export const until = async (f: () => unknown, ms = 4000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('It did not happen in time'); await new Promise(r => setTimeout(r, 20)) } }
