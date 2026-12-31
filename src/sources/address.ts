export interface Address {
  /** Адрес для Git, без имени и пароля. */
  url: string;
  host: string;
  /** «company/certificates». */
  repo: string;
  /** Ветка и папка одной строкой из ссылки браузера: где граница, видно только по списку веток. */
  rest: string;
  branch: string;
  folder: string;
}

const NAME = /^[\w.~][\w.~-]*$/;
const clean = (parts: string[]) => parts.length > 0 && parts.every((p) => NAME.test(p) && p !== '..' && p !== '.');
const bare = (s: string) => s.replace(/\.git$/, '');

/** Ссылка из браузера или адрес для `git clone`. `null` — это не адрес репозитория. */
export function parseAddress(input: string): Address | null {
  const s = input.trim();
  if (!s || s.startsWith('-') || /[\s\p{Cc}]/u.test(s)) return null;
  const scp = /^(?:([\w.-]+)@)([\w.-]+):(?!\/\/)\/?(.+?)\/?$/.exec(s);
  if (scp && !s.includes('://')) {
    const parts = bare(scp[3]!).split('/');
    if (scp[1]!.startsWith('-') || scp[2]!.startsWith('-') || parts.length < 2 || !clean(parts)) return null;
    return {
      url: `${scp[1]}@${scp[2]}:${scp[3]}`,
      host: scp[2]!.toLowerCase(),
      repo: parts.slice(-2).join('/'),
      rest: '',
      branch: '',
      folder: '',
    };
  }
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (
    (u.protocol !== 'https:' && u.protocol !== 'ssh:') ||
    !u.hostname ||
    u.hostname.startsWith('-') ||
    u.username.startsWith('-')
  )
    return null;
  let parts: string[];
  try {
    parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const make = (path: string[], shown: string[], rest = '', branch = '', folder = ''): Address | null => {
    if (
      !clean(path) ||
      shown.length < 2 ||
      [rest, branch, folder].some((x) => x.split('/').includes('..') || x.startsWith('-'))
    )
      return null;
    // Пароль и токен из адреса выбрасываем сразу: вход остаётся за помощником Git.
    const user = u.protocol === 'ssh:' && u.username ? `${u.username}@` : '';
    return {
      url: `${u.protocol}//${user}${u.host}/${path.join('/')}`,
      host: u.hostname.toLowerCase(),
      repo: bare(shown.join('/')),
      rest,
      branch,
      folder,
    };
  };
  if (u.protocol === 'ssh:') return make(parts, parts.slice(-2));
  // Bitbucket Data Center: /projects/KEY/repos/name/browse/folder?at=refs/heads/x
  const dc = parts.findIndex((p, i) => (p === 'projects' || p === 'users') && parts[i + 2] === 'repos');
  if (dc !== -1 && parts[dc + 3]) {
    const key = parts[dc] === 'users' ? `~${parts[dc + 1]}` : parts[dc + 1]!.toLowerCase();
    const branch = (u.searchParams.get('at') ?? '').replace(/^refs\/heads\//, '');
    return make(
      [...parts.slice(0, dc), 'scm', key, `${parts[dc + 3]}.git`],
      [parts[dc + 1]!, parts[dc + 3]!],
      '',
      branch,
      parts[dc + 4] === 'browse' ? parts.slice(5 + dc).join('/') : '',
    );
  }
  const scm = parts.indexOf('scm');
  if (scm !== -1) return make(parts, parts.slice(scm + 1));
  // GitLab: /group/name/-/tree/main/certs
  const cut = parts.findIndex((p, i) => i >= 2 && (p === '-' || p === 'tree' || p === 'blob' || p === 'src'));
  const path = cut === -1 ? parts : parts.slice(0, cut);
  const tail = cut === -1 ? [] : parts.slice(parts[cut] === '-' ? cut + 2 : cut + 1);
  if (path.length < 2) return null;
  return make([...path.slice(0, -1), `${bare(path.at(-1)!)}.git`], path.slice(-2), tail.join('/'));
}

export const hostName = (host: string): string =>
  host === 'github.com'
    ? 'GitHub'
    : /(^|\.)bitbucket\./.test(host)
      ? 'Bitbucket'
      : /(^|\.)gitlab\./.test(host)
        ? 'GitLab'
        : host;

/** Делит «feature/x/certs» на ветку и папку по списку настоящих веток. */
export function splitRest(rest: string, heads: string[]): { branch: string; folder: string } | null {
  const hit = heads.filter((h) => rest === h || rest.startsWith(`${h}/`)).sort((a, b) => b.length - a.length)[0];
  return hit === undefined ? null : { branch: hit, folder: rest.slice(hit.length + 1) };
}
