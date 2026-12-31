// Тесты без сети: под sandbox-exec открыт только этот компьютер. Так видны и запросы программ, которые запускает движок.
import { spawnSync } from 'node:child_process';

const args = ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)];
const RULES = `(version 1)(allow default)(deny network-outbound)
(allow network-outbound (remote ip "localhost:*"))(allow network-outbound (remote unix-socket))`;
const mac = process.platform === 'darwin';
const [bin, all] = mac ? ['/usr/bin/sandbox-exec', ['-p', RULES, process.execPath, ...args]] : [process.execPath, args];
const r = spawnSync(bin, all, { stdio: 'inherit', env: { ...process.env, YAKOR_OFFLINE: mac ? '1' : '' } });
process.exit(r.status ?? 1);
