// Главная страница. Тексты стоят парами: русский, английский.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { speak } from './lang.mjs';
import { cta, doc, ic, mark, released } from './parts.mjs';

export const HOME = {
  ru: [
    'Yakor: сертификаты компании для npm, Java и Python',
    'npm install падает с SELF_SIGNED_CERT_IN_CHAIN, а Safari открывает сайт? Yakor ставит корневые сертификаты компании в Node.js, Java, Python и Homebrew на Mac.',
  ],
  en: [
    'Yakor: company certificates for npm, Java and Python',
    'npm fails with SELF_SIGNED_CERT_IN_CHAIN while Safari works? Yakor adds your company root certificates to Node.js, Java, Python and Homebrew on macOS.',
  ],
};

/** Заголовок страницы и картинки для ссылок. */
export const headline = (t) =>
  t(
    'Чтобы браузер, npm, Java и\u00a0Python доверяли сертификатам компании',
    'Make your browser, npm, Java and\u00a0Python trust company certificates',
  );

export function home(lang, up, fixes) {
  const t = speak(lang);
  const badAlt = t(
    'Окно Yakor: Java 21 не доверяет сертификатам компании, рядом кнопка «Исправить»',
    'Yakor window: Java 21 does not trust the company certificates, with a Fix button',
  );
  // Браузер качает один снимок из четырёх: по теме и ширине. Высота телефонного зависит от языка, берём её из файла.
  const src = (name, media) => {
    const file = `shots/${lang.id}/${name}.webp`;
    const head = readFileSync(join(import.meta.dirname, file));
    const size = `width="${head.readUInt16LE(26)}" height="${head.readUInt16LE(28)}"`;
    return media
      ? `<source media="${media}" srcset="${up}${file}" ${size}>`
      : `<img src="${up}${file}" ${size} loading="lazy" alt="${badAlt}">`;
  };
  const NARROW = '(max-width: 600px)',
    DARK = '(prefers-color-scheme: dark)';
  const shot = `<figure class="win"><div class="crop"><span class="lights" aria-hidden="true"><i></i><i></i><i></i></span><picture>${src('phone-dark', `${NARROW} and ${DARK}`)}${src('phone-light', NARROW)}${src('window-dark', DARK)}${src('window-light')}</picture></div></figure>`;
  const TOOLS = [
    ['key', t('Связка ключей', 'Keychain'), 'Safari, Chrome, Git, curl, pip'],
    ['box', 'Node.js', t('npm, npx, сборщики', 'npm, npx, bundlers')],
    ['java', 'Java', 'Maven, Gradle'],
    ['python', 'Python', 'requests, AWS CLI'],
    ['bolt', 'uv', 'uv sync, uv pip'],
    ['brew', 'Homebrew', 'wget, Ruby, PHP'],
  ];
  const RUNS = [
    [
      'npm',
      'npm install',
      'npm error code <b>SELF_SIGNED_CERT_IN_CHAIN</b>\nnpm error request to https://npm.meridian.example/ui failed, reason: <b>self-signed certificate in certificate chain</b>',
      '<b>added 214 packages in 6s</b>',
    ],
    [
      'Maven',
      'mvn package',
      '[ERROR] Could not transfer artifact from/to corp (https://maven.meridian.example): <b>PKIX path building failed</b>: unable to find valid certification path to requested target',
      '[INFO] <b>BUILD SUCCESS</b>\n[INFO] Total time: 8.412 s',
    ],
    [
      'Python',
      'python report.py',
      'requests.exceptions.SSLError: [SSL: <b>CERTIFICATE_VERIFY_FAILED</b>] certificate verify failed: self-signed certificate in certificate chain',
      '<b>200 OK</b>\nreport.csv, 1204 rows',
    ],
  ];
  const term = `<div class="demo" data-demo>
<div class="demo-bar"><div class="seg" role="group" aria-label="${t('Инструмент', 'Tool')}">${RUNS.map(([n], i) => `<button type="button" data-run="${i}" aria-pressed="${!i}">${n}</button>`).join('')}</div></div>
<div class="term">${RUNS.map(([, c, bad, good], i) => `<div data-out="${i}"${i ? ' class="is-off"' : ''}><p class="cmd">${c}</p><pre class="bad">${bad}</pre><p class="then">${ic('check')}${t('Yakor добавил сертификат компании', 'Yakor added the company certificate')}</p><p class="cmd">${c}</p><pre class="good">${good}</pre></div>`).join('')}</div></div>`;
  const steps = `<ol class="steps">
<li><h3>${t('Подключите репозиторий', 'Connect the repository')}</h3><p>${t('GitHub, Bitbucket или свой сервер. Yakor читает его вашим Git и не спрашивает паролей.', 'GitHub, Bitbucket or your own server. Yakor reads it with your Git and asks for no passwords.')}</p></li>
<li><h3>${t('Сверьте отпечаток', 'Check the fingerprint')}</h3><p>${t('Вставьте отпечаток с портала безопасности: если сертификат подменили, Yakor это заметит. Если macOS ему уже доверяет, просто нажмите «Установить».', 'Paste it from your security portal: if the certificate was swapped, Yakor will notice. If macOS already trusts it, just press Install.')}</p></li>
<li><h3>${t('Работайте дальше', 'Get back to work')}</h3><p>${t('Yakor добавит сертификат в каждый инструмент и раз в час проверит, что он на месте.', 'Yakor adds the certificate to every tool and checks every hour that it is still there.')}</p></li></ol>`;
  const HOW = {
    key: t('Доверие только для сайтов', 'Trust for websites only'),
    box: t('Свой файл и <code>NODE_EXTRA_CA_CERTS</code>', 'Its own file and <code>NODE_EXTRA_CA_CERTS</code>'),
    java: t(
      'Запись в <code>cacerts</code> каждой Java, которую можно менять без пароля',
      'An entry in the <code>cacerts</code> of each Java it can change without a password',
    ),
    python: t('Общий файл: корни macOS и компании', 'One bundle: macOS and company roots'),
    bolt: t('Включает связку ключей', 'Turns on the keychain'),
    brew: t('Дополняет <code>cert.pem</code>', 'Extends <code>cert.pem</code>'),
  };
  const table = `<table class="sup"><thead><tr><th scope="col">${t('Инструмент', 'Tool')}</th><th scope="col">${t('Что заработает', 'What starts working')}</th><th scope="col">${t('Что делает Yakor', 'What Yakor does')}</th></tr></thead><tbody>${TOOLS.map(([i, n, w]) => `<tr><th scope="row"><div><span class="tile">${ic(i)}</span>${n}</div></th><td>${w}</td><td>${HOW[i]}</td></tr>`).join('')}</tbody></table>`;
  const calm = `<ul class="facts">
<li>${ic('code')}<h3>${t('Открытый исходный код', 'Open source')}</h3><p>${t('Можно самому прочитать, что именно Yakor меняет на вашем Mac.', 'Read for yourself exactly what Yakor changes on your Mac.')}</p></li>
<li>${ic('undo')}<h3>${t('Всё можно вернуть', 'Everything can be undone')}</h3><p>${t('Каждое действие с сертификатами отменяется. Одна кнопка в настройках убирает всё, что добавил Yakor.', 'Every certificate change can be undone. One button in Settings removes everything Yakor added.')}</p></li>
<li>${ic('shield')}<h3>${t('Чужое не трогает', 'Leaves the rest alone')}</h3><p>${t('Сертификаты от вашего ИТ\u2011отдела и ваши собственные настройки остаются на месте.', 'Certificates from your IT department and your own settings stay in place.')}</p></li>
<li>${ic('eyeOff')}<h3>${t('Не собирает статистику', 'Collects no analytics')}</h3><p>${t('Обращается к вашим репозиториям, к сайтам, которые вы указали, и к GitHub за обновлениями. Корневой сертификат скачивает, только показав адрес.', 'It contacts your repositories, the sites you enter, and GitHub for updates. It downloads a root certificate only after showing you the address.')}</p></li></ul>`;
  const PEOPLE = 5;
  const dots = (n) =>
    `<span class="dots" aria-hidden="true">${Array.from({ length: PEOPLE }, (_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span>`;
  const heads = `<span class="dots is-people" aria-hidden="true">${ic('person').repeat(PEOPLE)}</span>`;
  const NOW = [
    t('Найти сертификат и проверить его', 'Find the certificate and check it'),
    t('Добавить в связку ключей', 'Add it to the keychain'),
    t('Дописать в файл для Node.js', 'Append it to the Node.js file'),
    t('Внести в каждую Java через <code>keytool</code>', 'Import it into each Java with <code>keytool</code>'),
    t('Пересобрать файл для Python', 'Rebuild the bundle for Python'),
    t('Дописать в <code>cert.pem</code> Homebrew', 'Append it to Homebrew’s <code>cert.pem</code>'),
  ];
  const team = `<div class="team">
<article><header><h3>${t('Сейчас каждый делает всё сам', 'Today everyone does it all')}</h3>${heads}</header><ul>${NOW.map((x) => `<li><span>${x}</span>${dots(PEOPLE)}</li>`).join('')}</ul><p><strong>${NOW.length * PEOPLE}</strong> ${t('ручных действий на всю команду', 'manual steps for the team')}</p></article>
<article class="is-new"><header><h3>${t('С Yakor остаётся сверить отпечаток', 'With Yakor you only check the fingerprint')}</h3>${heads}</header><ul><li><span>${t('Положить сертификат в репозиторий', 'Put the certificate in the repository')}</span>${dots(1)}</li><li><span>${t('Сверить отпечаток и нажать «Установить»', 'Check the fingerprint and press Install')}</span>${dots(PEOPLE)}</li>${[t('Связка ключей', 'Keychain'), 'Node.js, Java', 'Python, uv', 'Homebrew'].map((x) => `<li class="auto"><span>${x}</span><span>${ic('check')}${t('настроит Yakor', 'Yakor does it')}</span></li>`).join('')}</ul><p><strong>${1 + PEOPLE}</strong> ${t('действий на ту же команду', 'steps for the same team')}</p></article></div>
<p class="aside">${t('Отвечаете за сертификаты в компании?', 'Do you look after the certificates at your company?')} <a href="${doc(lang, 'docs/repository.md')}">${t('Как подготовить репозиторий', 'How to set up the repository')}</a></p>`;
  const FAQ = [
    [
      t('Что, если у компании нет такого репозитория?', 'What if my company has no such repository?'),
      t(
        'Начните с файла: Yakor поставит сертификат и из него. А репозиторий — это обычный Git, в котором лежат сертификаты, особой настройки ему не нужно.',
        'Start with a file: Yakor can install a certificate from one. The repository is plain Git with certificates in it and needs no special setup.',
      ),
    ],
    [
      t('Почему Safari открывает сайт, а npm нет?', 'Why does Safari open the site when npm fails?'),
      t(
        'Safari смотрит в связку ключей macOS. У Node.js, Java и Python списки доверия свои, и корневого сертификата вашей компании в них нет.',
        'Safari uses the macOS keychain. Node.js, Java and Python keep their own trust lists, and your company root certificate is not on them.',
      ),
    ],
    [
      t('А если сертификаты подменяет корпоративный прокси?', 'What if a corporate proxy replaces the certificates?'),
      t(
        'Ошибка будет та же: прокси подписывает сайты своим корневым сертификатом. Положите в репозиторий его, и инструменты будут ему доверять.',
        'You get the same errors: the proxy signs sites with its own root certificate. Put that one in the repository and the tools will trust it.',
      ),
    ],
    [
      t('Может, просто отключить проверку сертификатов?', 'Can I just turn certificate checks off?'),
      t(
        'Тогда инструмент примет за настоящий любой сайт, даже поддельный. Yakor проверку не отключает, а добавляет в неё сертификат компании.',
        'Then the tool will accept any site as genuine, even a fake one. Yakor keeps the checks on and adds your company certificate to them.',
      ),
    ],
    [
      t('Нужны ли права администратора?', 'Do I need administrator rights?'),
      t(
        'Обычно нет: macOS только попросит подтвердить изменение связки ключей. Если Java поставил администратор, Yakor даст готовую команду.',
        'Usually not: macOS only asks you to confirm the keychain change. If an administrator installed your Java, Yakor gives you the command to run.',
      ),
    ],
    [
      t('Где взять отпечаток?', 'Where do I get the fingerprint?'),
      t(
        'На портале безопасности, в базе знаний компании или у ИТ-поддержки. Отпечаток из самого репозитория не подойдёт: кто подменит сертификат, подменит и его. Если отпечатка нет, сертификат из репозитория компании или из файла можно поставить после предупреждения.',
        'On your security portal, in the company wiki or from IT support. The one in the repository will not do: whoever swaps the certificate can swap that too. If there is none, a certificate from your company’s repository or a file can be installed after a warning.',
      ),
    ],
    released(
      [
        t('Как убедиться, что файл настоящий?', 'How do I know the download is genuine?'),
        t(
          'macOS сама проверит подпись разработчика и отметку Apple при первом запуске. Проверить вручную: <code>spctl -a -vv /Applications/Yakor.app</code>, в ответе будет <code>Notarized Developer ID</code>.',
          'macOS checks the developer signature and Apple’s notarization on first launch. To check yourself, run <code>spctl -a -vv /Applications/Yakor.app</code> and look for <code>Notarized Developer ID</code>.',
        ),
      ],
      [
        t('Когда можно будет скачать Yakor?', 'When can I download Yakor?'),
        t(
          'Первый выпуск готовится. Он появится на GitHub с подписью Developer ID и проверкой Apple. Чтобы узнать о нём, откройте репозиторий и выберите Watch, Custom, Releases.',
          'The first release is on its way. It will appear on GitHub, signed with Developer ID and notarized by Apple. To hear about it, open the repository and choose Watch, Custom, Releases.',
        ),
      ],
    ),
    [
      t('Чем Java отличается от остальных?', 'What is different about Java?'),
      t(
        'В связке ключей доверие ограничено сайтами. В Java так нельзя: там сертификату поверят и при проверке подписи кода.',
        'Keychain trust is limited to websites. Java cannot do that: it will also trust the certificate for code signing.',
      ),
    ],
    [
      t('Как удалить Yakor?', 'How do I remove Yakor?'),
      t(
        'В настройках нажмите «Убрать всё, что сделал Yakor», затем перетащите приложение в корзину.',
        'In Settings, choose “Remove everything Yakor has done”, then drag the app to the Trash.',
      ),
    ],
  ];
  const faq = `<div class="faq">${FAQ.map(([q, a]) => `<details><summary><h3>${q}</h3>${ic('plus')}</summary><p>${a}</p></details>`).join('')}</div>`;
  const FP = '0B23 89FA 5E0B 9482 810E 10AE 0951 5A09 EF7C B704 9AAA 1434 F0F3 5C9E C588 C30A'.split(' ');
  const BAD = 'E53D B47E 091E 787E F814 C31F 868A 8D07 2AFF 0F48 DED0 8556 1032 996A 41C7 9B0E'.split(' ');
  const cells = (a) => `<span class="fp">${a.map((x) => `<b>${x}</b>`).join('')}</span>`;
  const check = `<div class="check" data-demo data-on="yes">
<div class="seg" role="group" aria-label="${t('Пример', 'Example')}"><button type="button" data-set="yes" aria-pressed="true">${t('Сертификат настоящий', 'Genuine certificate')}</button><button type="button" data-set="no" aria-pressed="false">${t('Его подменили', 'Swapped one')}</button></div>
<p class="lbl">${t('Отпечаток из репозитория', 'Fingerprint in the repository')}</p><div class="good">${cells(FP)}</div><div class="bad">${cells(BAD)}</div>
<p class="lbl">${t('Отпечаток с портала безопасности', 'Fingerprint on the security portal')}</p>${cells(FP)}
<div class="foot"><p class="good">${ic('check')}${t('Отпечатки совпали', 'Fingerprints match')}</p><p class="bad">${ic('alert')}${t('Отпечатки разные. Установить нельзя', 'They differ. Cannot be installed')}</p><span class="fakebtn">${t('Установить', 'Install')}</span></div></div>`;
  const end = `<section class="end band">${mark}<h2>${released(t('Поставьте Yakor на свой Mac', 'Install Yakor on your Mac'), t('Yakor скоро выйдет', 'Yakor is coming soon'))}</h2><p class="lead">${released(t('Подключите репозиторий и сверьте отпечаток. Инструменты он настроит сам.', 'Connect the repository and check the fingerprint. Yakor sets up the tools.'), t('Первый выпуск появится на GitHub. Код там можно прочитать уже сейчас.', 'The first release will appear on GitHub. You can already read the code there.'))}</p>${cta(t, { code: false })}</section>`;

  return `<section class="hero"><div>
<h1>${headline(t)}</h1>
<p class="lead">${t('Внутренний сайт не открывается, а <code>npm install</code> падает с ошибкой сертификата? Yakor возьмёт сертификаты из репозитория компании, поставит их в инструменты на вашем Mac и заметит, если они слетят.', 'An internal site won’t open, and <code>npm install</code> fails with a certificate error? Yakor takes the certificates from your company repository, adds them to the tools on your Mac and notices if they get reset.')}</p>
${cta(t)}</div>${term}</section>
<section><h2>${t('Один добавил\u00a0— получили все', 'One person adds\u00a0it, everyone gets\u00a0it')}</h2><p class="lead">${t('Компания выпустила новый сертификат. В команде пять разработчиков, у каждого стоят все эти инструменты.', 'Your company issues a new certificate. The team has five developers, each with all of these tools.')}</p>${team}</section>
<section class="band"><h2>${t('Ставит только то, что вы проверили', 'Installs only what you have checked')}</h2><div class="how">${steps}${check}</div></section>
<section><h2>${t('Java обновилась, и сертификаты слетели?', 'Java updated and the certificates are gone?')}</h2><p class="lead">${t('Yakor замечает это сам, говорит, что сломалось, и исправляет одной кнопкой.', 'Yakor notices, tells you what broke and fixes it with one button.')}</p>${shot}</section>
<section><h2>${t('Какие инструменты поддерживает', 'Supported tools')}</h2>${table}<p class="aside is-links">${t('Как исправить вручную:', 'Fix it by hand:')} ${fixes.map((x) => `<a href="${x.path}">${x.tool}</a>`).join(' ')}</p></section>
<section><h2>${t('Почему ему можно доверять', 'Why you can trust it')}</h2>${calm}</section>
<section class="ask"><h2>${t('Частые вопросы', 'Questions')}</h2>${faq}</section>${end}`;
}
