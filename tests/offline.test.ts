import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { expect, it } from 'vitest';

/** Сами тесты сети не требуют, а запрет должен действовать и на запущенные программы. */
it.runIf(process.env.YAKOR_OFFLINE)('сеть закрыта и для тестов, и для программ', async () => {
  const code = await new Promise((ok) => {
    const s = connect({ host: '1.1.1.1', port: 443, timeout: 3000 });
    s.on('connect', () => ok('открыта'));
    s.on('error', (e: NodeJS.ErrnoException) => ok(e.code));
    s.on('timeout', () => ok('timeout'));
  });
  expect(code).toBe('EPERM');
  expect(() => execFileSync('/usr/bin/curl', ['-sS', '-m', '3', 'https://1.1.1.1'], { stdio: 'pipe' })).toThrow();
});
