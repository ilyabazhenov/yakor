/** Движок для сквозных тестов: настоящий код, но Mac во временной папке, поддельная связка ключей и выдуманная компания. */
import { createServer } from 'node:http';
import { createServer as secure } from 'node:https';
import type { AddressInfo, Server } from 'node:net';
import { chmodSync, copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCerts } from '../../src/core/cert.ts';
import type { Deps, Engine } from '../../src/engine/engine.ts';
import { serve, type Port } from '../../src/engine/serve.ts';
import { watching } from '../../src/engine/watching.ts';
import { SourceError, type Fetched } from '../../src/sources/git.ts';
import type { SourceProblem } from '../../src/shared/model.ts';
import { from, make, type Made } from './certs.ts';
import { JAVA, Mac } from './mac.ts';

const port = (process as unknown as { parentPort: Port }).parentPort;
const scene = process.env.YAKOR_TEST_SCENE ?? 'first';
const YEAR = 365;
const c27 = make({ name: 'Meridian Root CA 2027', days: [from(-30), from(19 * YEAR + 340)] });
const c24 = make({ name: 'Meridian Root CA 2024', days: [from(-2.8 * YEAR), from(17.2 * YEAR)] });
const c12 = make({ name: 'Meridian Root CA 2012', days: [from(-14.9 * YEAR), from(20.5)] });
const vos = make({
  name: 'Vostok Retail Corporate Root Certification Authority G2',
  days: [from(-7 * YEAR), from(12.7 * YEAR)],
});

const mac = new Mac({ java: !!JAVA, zshenv: scene === 'special' ? 'export NODE_EXTRA_CA_CERTS=~/corp.pem\n' : '' });
if (scene === 'fish') mac.shell = '/opt/homebrew/bin/fish';
const e = mac.raw({ data: process.argv[2]!, lang: process.argv[4] ?? 'ru' });
const { d } = e as unknown as { d: Deps };
const box = { mer: [c27, c24, c12], vos: [vos], fail: '', down: false };
d.git.fetch = (a): Promise<Fetched> => {
  const no = (code: SourceProblem) => Promise.reject(new SourceError(code));
  const list = a.repo.startsWith('meridian/') ? box.mer : a.repo.startsWith('vostok') ? box.vos : null;
  if (box.down) return no('offline');
  if (!list) return no('denied');
  if (box.fail && a.repo.startsWith(box.fail)) return no('denied');
  const at = new Date();
  at.setHours(10, 12, 0, 0);
  if (at.getTime() > Date.now()) at.setDate(at.getDate() - 1);
  return Promise.resolve({
    branch: 'main',
    folder: list === box.mer ? 'certs' : '',
    roots: list.flatMap((c) => readCerts('a.pem', Buffer.from(c.pem)).roots),
    refused: [],
    secrets: list === box.mer ? ['old-server.p12'] : [],
    commit: { author: 'Анна Лебедева', date: at.toISOString() },
  });
};

const MER = 'git@bitbucket.org:meridian/ca-certificates.git';
const VOS = 'https://github.com/vostok-retail-infrastructure/trusted-certificates-for-contractors';
const ok = async (e: Engine, ...l: Made[]) => {
  for (const c of l) await e.approve(c.fp, c.fp);
};
/** Внутренние сайты для поиска корня и сервер, где лежат сертификаты. Все на этом же компьютере. */
const sites: Record<string, string> = {};
async function internet(): Promise<void> {
  const on = (s: Server) =>
    new Promise<number>((ok) => s.listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port)));
  const files: Record<string, Buffer> = {};
  const at = `http://127.0.0.1:${await on(createServer((q, r) => (files[q.url!] ? r.end(files[q.url!]) : r.writeHead(404).end())))}`;
  const site = async (name: string, by: Made | undefined, ...rest: Made[]) => {
    const leaf = make({ name, ca: false, san: 'localhost', ...(by && { by }) });
    sites[name] =
      `https://localhost:${await on(secure({ key: leaf.key, cert: [leaf, ...rest].map((c) => c.pem).join('') }, (_, r) => r.end()))}`;
  };
  const here = make({ name: 'Meridian Issuing CA 1', by: c24 });
  mac.lying.push(c24.der);
  await site('mac', here, here);
  const far = make({ name: 'Meridian Policy CA', by: c27, aia: [`${at}/root-2027.crt`] });
  const low = make({ name: 'Meridian Issuing CA 3', by: far, aia: [`${at}/policy.crt`] });
  files['/policy.crt'] = far.der;
  files['/root-2027.crt'] = c27.der;
  await site('net', low, low);
  const lost = make({ name: 'Vostok Issuing CA', by: vos, aia: ['http://127.0.0.1:1/vostok.crt'] });
  await site('down', lost, lost);
  await site('public', mac.roots[0]);
  await site('self', undefined);
  // Этот корень раздал MDM: macOS ему уже доверяет.
  const given = make({ name: 'Meridian Root CA 2021' });
  mac.chain.set(given.fp, given.der);
  mac.system.add(given.fp);
  await site('trust', given);
}
async function prepare(): Promise<void> {
  if (scene === 'find') await internet();
  if (scene === 'first' || scene === 'find') return;
  await e.start();
  box.mer = scene === 'wait' || scene === 'bad' || scene === 'calm' ? [c24, c12] : [c27, c24, c12];
  await e.connect(MER);
  await e.connect(VOS);
  if (scene === 'queue') return;
  await ok(e, ...(scene === 'wait' || scene === 'bad' || scene === 'calm' ? [] : [c27]), c24, c12, vos);
  if (scene === 'wait' || scene === 'bad') box.mer = [c27, c24, c12];
  if (scene === 'bad') mac.java('21.0.10');
  if (scene === 'gone') box.mer = [c27, c24];
  if (scene === 'left') {
    // Файл Homebrew закрыли, и только потом человек убрал всё.
    chmodSync(mac.brewFile, 0o444);
    chmodSync(join(mac.brewFile, '..'), 0o555);
    await e.wipe();
  }
  if (scene === 'torn') {
    // Движок упал между паролем и записью согласия, а отказаться человек успел раньше.
    const { state } = e.store_;
    state.certs[c12.fp]!.decision = 'no';
  }
  if (scene === 'source') {
    box.fail = 'vostok';
    await e.check();
    await e.check();
  }
}
/** Команды теста: сломать, отказать в пароле, подвесить окно macOS, оборвать установку. */
const orders: Record<string, () => void> = {
  /** Человек выполнил все команды для fish. */
  typed: () => {
    for (const { trouble } of e.snapshot().tools) {
      const m = /^set -Ux (\S+) (.+)$/.exec(trouble?.command ?? '');
      if (m) mac.fish[m[1]!] = m[2]!;
    }
  },
  deny: () => (mac.deny = true),
  allow: () => {
    mac.deny = false;
    mac.hang = false;
  },
  hang: () => (mac.hang = true),
  /** VPN выключен и включён. */
  down: () => (box.down = true),
  up: () => (box.down = false),
  /** Движок упал между паролем и записью согласия: сертификаты в связке есть, а согласия на них нет. */
  slip: () => {
    for (const c of [c24, c12]) e.store_.state.certs[c.fp]!.decision = 'wait';
    d.changed?.();
  },
  break: () => copyFileSync(join(mac.home, 'clean.pem'), mac.brewFile),
};
void prepare().then(() => {
  // О новом терминале говорит своя сцена, остальным он закрыл бы обзор.
  if (scene !== 'fresh') e.gotIt();
  writeFileSync(join(mac.home, 'clean.pem'), mac.roots.map((r) => r.pem).join('\n'));
  writeFileSync(
    join(process.argv[2]!, 'test.json'),
    JSON.stringify({
      home: mac.home,
      sites,
      ...Object.fromEntries(Object.entries({ c27, c24, c12, vos }).map(([k, { fp }]) => [k, { fp }])),
    }),
  );
  const timer = setInterval(() => {
    const f = join(process.argv[2]!, 'order');
    void import('node:fs').then(({ existsSync, readFileSync, rmSync }) => {
      if (!existsSync(f)) return;
      const what = readFileSync(f, 'utf8');
      rmSync(f);
      orders[what]?.();
    });
  }, 50);
  timer.unref();
  serve(e, d, port, watching(e, 300));
});
