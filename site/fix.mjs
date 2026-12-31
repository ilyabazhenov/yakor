// Страницы об ошибках: сначала ручное решение, потом Yakor. Тексты стоят парами: русский, английский.
// Каждую команду перед правкой выполняем на одноразовом корне. Дата проверки видна внизу страницы.
import { speak } from './lang.mjs';
import { markSmall, released } from './parts.mjs';

const CHECKED = '2026-12-31';
// Слова с дефисом не рвём на переносе строки: `-cacerts` и `company-root.pem` должны читаться целиком.
const code = (x) =>
  `<pre class="code"><code>${x
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\S*-\S*/g, '<span>$&</span>')}</code></pre>`;
const step = (title, text, ...commands) => `<li><h3>${title}</h3><p>${text}</p>${commands.map(code).join('')}</li>`;

/** Первые два шага у всех одинаковые. Штатный openssl из macOS сам двоичный файл не узнаёт, поэтому пробуем оба формата. */
const save = (t) =>
  step(
    t('Сохраните корневой сертификат', 'Save the root certificate'),
    t(
      'Возьмите его на портале безопасности компании или спросите в ИТ\u2011отделе. Дальше нужен текстовый формат PEM. Эта команда примет и текстовый, и двоичный файл <code>.cer</code>:',
      'Get it from your security portal or IT department. The next steps need it in PEM, the text format. This command takes both a text and a binary <code>.cer</code> file:',
    ),
    'mkdir -p ~/certs\nopenssl x509 -in ~/Downloads/company.cer -out ~/certs/company-root.pem 2>/dev/null ||\nopenssl x509 -inform der -in ~/Downloads/company.cer -out ~/certs/company-root.pem',
  ) +
  step(
    t('Сверьте отпечаток', 'Check the fingerprint'),
    t(
      'Он должен совпасть с тем, что опубликовала компания. С чужим корневым сертификатом кто-то другой сможет выдать себя за любой сайт.',
      'It must match the one your company published. With the wrong root certificate, someone else can pose as any site.',
    ),
    'openssl x509 -in ~/certs/company-root.pem -noout -fingerprint -sha256',
  );

export const FIXES = [
  {
    tool: 'npm',
    path: 'npm-self-signed-cert-in-chain/',
    link: 'npm: SELF_SIGNED_CERT_IN_CHAIN',
    ru: [
      'npm: ошибка SELF_SIGNED_CERT_IN_CHAIN на Mac, как исправить',
      'npm не знает корневой сертификат вашей компании или корпоративного прокси. Как добавить его через NODE_EXTRA_CA_CERTS и не отключать проверку.',
    ],
    en: [
      'Fix npm SELF_SIGNED_CERT_IN_CHAIN on macOS',
      'npm does not know the root certificate of your company or corporate proxy. Add it with NODE_EXTRA_CA_CERTS and keep certificate checks on.',
    ],
    body: (t) => ({
      h1: t(
        'npm: ошибка SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN на\u00a0Mac',
        'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN on\u00a0a\u00a0Mac',
      ),
      lead: t(
        'npm не знает корневой сертификат вашей компании. Сохраните его в файл и укажите этот файл в <code>NODE_EXTRA_CA_CERTS</code>.',
        'npm does not know your company’s root certificate. Save it to a file and point <code>NODE_EXTRA_CA_CERTS</code> at that file.',
      ),
      run: 'npm install',
      error:
        'npm error code <b>SELF_SIGNED_CERT_IN_CHAIN</b>\nnpm error request to https://npm.meridian.example/ui failed, reason: <b>self-signed certificate in certificate chain</b>',
      why: t(
        'Внутренние сайты подписаны сертификатом компании. Корпоративный прокси может подписывать своим сертификатом и внешние сайты, например <code>registry.npmjs.org</code>. Safari ищет такой сертификат в связке ключей, а у Node.js список доверия свой.',
        'Internal sites are signed with a company certificate. A corporate proxy may sign outside sites with its own one too, such as <code>registry.npmjs.org</code>. Safari looks for that certificate in the keychain, but Node.js keeps its own trust list.',
      ),
      steps:
        step(
          t('Укажите файл для Node.js', 'Point Node.js at the file'),
          t('Откройте после этого новое окно терминала.', 'Then open a new terminal window.'),
          `printf '\\nexport NODE_EXTRA_CA_CERTS="$HOME/certs/company-root.pem"\\n' >> ~/.zshenv`,
        ) +
        step(
          t('Проверьте', 'Check that it works'),
          t('Рабочее подключение отвечает <code>PONG</code>.', 'A working connection answers <code>PONG</code>.'),
          'npm ping',
        ),
      still: [
        t(
          '<strong>Ignoring extra certs.</strong> Node.js не нашёл файл. Проверьте путь в <code>~/.zshenv</code>.',
          '<strong>Ignoring extra certs.</strong> Node.js could not find the file. Check the path in <code>~/.zshenv</code>.',
        ),
        t(
          '<strong>Та же ошибка.</strong> Возможно, файл остался двоичным: Node.js молча его пропускает. Переведите его в PEM, как в шаге 1.',
          '<strong>The same error.</strong> The file may still be binary: Node.js skips it without a word. Convert it to PEM as in step 1.',
        ),
        t(
          '<strong>unable to get local issuer certificate</strong> или <strong>unable to verify the first certificate.</strong> В файле не тот корневой сертификат, или сайт не присылает промежуточный. Второе исправит владелец сайта.',
          '<strong>unable to get local issuer certificate</strong> or <strong>unable to verify the first certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.',
        ),
      ],
      never: t(
        '<code>strict-ssl=false</code> и <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> убирают ошибку вместе с защитой: пакеты сможет подменить любой, кто стоит между вами и сервером.',
        '<code>strict-ssl=false</code> and <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> remove the error and the protection with it: anyone between you and the server can swap your packages.',
      ),
    }),
  },
  {
    tool: 'Java',
    path: 'java-pkix-path-building-failed/',
    link: 'Java: PKIX path building failed',
    ru: [
      'Java: PKIX path building failed на Mac, как исправить',
      'Maven и Gradle не знают корневой сертификат вашей компании. Как добавить его в cacerts нужной Java через keytool и что делать после обновления.',
    ],
    en: [
      'Fix Java “PKIX path building failed” on macOS',
      'Maven and Gradle do not know your company root certificate. Add it to the cacerts of the right Java with keytool, and see why updates reset it.',
    ],
    body: (t) => ({
      h1: t('Java: ошибка PKIX path building failed на\u00a0Mac', 'Java: PKIX path building failed on\u00a0a\u00a0Mac'),
      lead: t(
        'Java не знает корневой сертификат вашей компании. Добавьте его в файл <code>cacerts</code> той Java, которой собираете проект.',
        'Java does not know your company’s root certificate. Add it to the <code>cacerts</code> file of the Java that builds your project.',
      ),
      run: 'mvn package',
      error:
        '[ERROR] Could not transfer artifact from/to corp (https://maven.meridian.example): <b>PKIX path building failed</b>: <b>unable to find valid certification path to requested target</b>',
      why: t(
        'У каждой Java свой список доверия, файл <code>cacerts</code>. В связку ключей macOS она по умолчанию не смотрит, поэтому сайт открывается в Safari, а Maven падает. Когда Java обновляется, новый файл приходит без вашего сертификата, и ошибка возвращается.',
        'Every Java has its own trust list, the <code>cacerts</code> file. By default it ignores the macOS keychain, so the site opens in Safari while Maven fails. When Java updates, the new file comes without your certificate and the error returns.',
      ),
      steps:
        step(
          t('Найдите нужную Java', 'Find the right Java'),
          t(
            'Maven и Gradle могут работать не на той Java, что в терминале. Команда запомнит папку той, на которой работает Maven. Для Gradle подставьте папку из <code>gradle -v</code>.',
            'Maven and Gradle may use a different Java from your terminal. This command stores the folder of the one Maven runs on. For Gradle, put in the folder that <code>gradle -v</code> shows.',
          ),
          `JAVA_DIR="$(mvn -v | sed -n 's/.*runtime: //p')"`,
        ) +
        step(
          t('Добавьте сертификат', 'Add the certificate'),
          t(
            'Команда покажет сертификат и спросит, доверять ли ему. Для Java 9 и новее. Если файл принадлежит администратору, поставьте в начале <code>sudo</code>.',
            'The command shows the certificate and asks whether to trust it. For Java 9 and later. If an administrator owns the file, put <code>sudo</code> in front.',
          ),
          '"$JAVA_DIR/bin/keytool" -importcert -cacerts -storepass changeit -alias company-root -file ~/certs/company-root.pem',
        ) +
        step(
          t('Проверьте', 'Check that it works'),
          t(
            'Maven запоминает неудачную загрузку, поэтому нужен <code>-U</code>. Для Gradle сначала выполните <code>gradle --stop</code>.',
            'Maven remembers a failed download, hence <code>-U</code>. For Gradle, run <code>gradle --stop</code> first.',
          ),
          'mvn -U package',
        ),
      still: [
        t(
          '<strong>Та же ошибка.</strong> Сборка идёт на другой Java, например на той, что выбрана в IDE. Запишите её папку в <code>JAVA_DIR</code> и повторите шаг 4.',
          '<strong>The same error.</strong> The build runs on another Java, such as the one chosen in your IDE. Put its folder in <code>JAVA_DIR</code> and repeat step 4.',
        ),
        t(
          '<strong>Ошибка вернулась после обновления.</strong> Файл <code>cacerts</code> заменили новым. Повторите шаги 3 и 4.',
          '<strong>The error is back after an update.</strong> The <code>cacerts</code> file was replaced. Repeat steps 3 and 4.',
        ),
        t(
          '<strong>Учтите:</strong> сертификату из <code>cacerts</code> Java поверит и при проверке подписи кода. Ограничить доверие только сайтами там нельзя.',
          '<strong>Keep in mind:</strong> Java will also trust a certificate in <code>cacerts</code> for code signing. It cannot be limited to websites there.',
        ),
      ],
      never: t(
        'Настройка <code>maven.wagon.http.ssl.insecure=true</code> и код, который принимает любой сертификат, убирают ошибку вместе с защитой: библиотеки сможет подменить любой, кто стоит между вами и сервером.',
        '<code>maven.wagon.http.ssl.insecure=true</code> and code that accepts any certificate remove the error and the protection with it: anyone between you and the server can swap your libraries.',
      ),
    }),
  },
  {
    tool: 'Python',
    path: 'python-certificate-verify-failed/',
    link: 'Python: CERTIFICATE_VERIFY_FAILED',
    ru: [
      'Python: CERTIFICATE_VERIFY_FAILED на Mac, как исправить',
      'requests не знает корневой сертификат вашей компании или прокси. Как собрать общий файл с certifi, указать его в REQUESTS_CA_BUNDLE и не выключать проверку.',
    ],
    en: [
      'Fix Python CERTIFICATE_VERIFY_FAILED on macOS',
      'requests does not know the root certificate of your company or corporate proxy. Build one bundle with certifi, set REQUESTS_CA_BUNDLE, keep checks on.',
    ],
    body: (t) => ({
      h1: t(
        'Python: ошибка CERTIFICATE_<wbr>VERIFY_<wbr>FAILED на\u00a0Mac',
        'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED on\u00a0a\u00a0Mac',
      ),
      lead: t(
        'Библиотека <code>requests</code> не знает корневой сертификат вашей компании. Соберите файл, где есть и он, и обычные корневые сертификаты, и укажите его в <code>REQUESTS_CA_BUNDLE</code>.',
        'The <code>requests</code> library does not know your company’s root certificate. Build a file with that certificate and the usual ones, and set it in <code>REQUESTS_CA_BUNDLE</code>.',
      ),
      run: 'python3 report.py',
      error:
        'requests.exceptions.SSLError: [SSL: <b>CERTIFICATE_VERIFY_FAILED</b>] certificate verify failed: <b>self-signed certificate in certificate chain</b>',
      why: t(
        'Внутренние сайты подписаны сертификатом компании, а корпоративный прокси может подписывать своим и внешние. <code>requests</code> берёт список доверия из пакета <code>certifi</code> и не смотрит в связку ключей macOS. Поэтому сайт открывается в Safari, а скрипт падает.',
        'Internal sites are signed with a company certificate, and a corporate proxy may sign outside sites with its own. <code>requests</code> takes its trust list from the <code>certifi</code> package and ignores the macOS keychain. So the site opens in Safari while the script fails.',
      ),
      steps:
        step(
          t('Соберите общий файл', 'Build the bundle'),
          t(
            'Выполните команду там, где стоит <code>requests</code>, например в виртуальном окружении. Одного сертификата компании мало: <code>requests</code> перестанет открывать обычные сайты. После обновления <code>certifi</code> повторите команду.',
            'Run this where <code>requests</code> is installed, such as your virtual environment. The company certificate alone is not enough: <code>requests</code> would stop opening public sites. Repeat the command after you update <code>certifi</code>.',
          ),
          'cat "$(python3 -m certifi)" ~/certs/company-root.pem > ~/certs/python-bundle.pem',
        ) +
        step(
          t('Укажите файл для Python', 'Point Python at the file'),
          t(
            'Вторая строка нужна <code>urllib</code>, <code>httpx</code> и <code>aiohttp</code>. В Python из состава macOS <code>urllib</code> её не читает. Откройте после этого новое окно терминала.',
            'The second line is for <code>urllib</code>, <code>httpx</code> and <code>aiohttp</code>. In the Python that ships with macOS, <code>urllib</code> ignores it. Then open a new terminal window.',
          ),
          `printf '\\nexport REQUESTS_CA_BUNDLE="$HOME/certs/python-bundle.pem"\\n' >> ~/.zshenv\nprintf 'export SSL_CERT_FILE="$HOME/certs/python-bundle.pem"\\n' >> ~/.zshenv`,
        ) +
        step(
          t('Проверьте', 'Check that it works'),
          t('Подставьте адрес своего внутреннего сайта.', 'Use the address of your own internal site.'),
          `python3 -c "import requests; print(requests.get('https://wiki.meridian.example'))"`,
        ),
      still: [
        t(
          '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> не нашёл файл. Проверьте путь в <code>~/.zshenv</code>.',
          '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> could not find the file. Check the path in <code>~/.zshenv</code>.',
        ),
        t(
          '<strong>unable to get local issuer certificate.</strong> В файле не тот корневой сертификат, или сайт не присылает промежуточный. Второе исправит владелец сайта.',
          '<strong>unable to get local issuer certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.',
        ),
        t(
          '<strong>Missing Authority Key Identifier.</strong> Новые версии Python проверяют сертификаты строже. Сертификат сайта нужно выпустить заново, это сделает его владелец.',
          '<strong>Missing Authority Key Identifier.</strong> Recent Python versions check certificates more strictly. The site’s owner has to reissue its certificate.',
        ),
      ],
      never: t(
        '<code>verify=False</code> убирает ошибку вместе с защитой: ответ сервера и ваш пароль сможет прочитать и подменить любой, кто стоит между вами.',
        '<code>verify=False</code> removes the error and the protection with it: anyone between you and the server can read and change the traffic, passwords included.',
      ),
      limit: t(
        'В Python он настраивает <code>requests</code> и AWS CLI, остальным библиотекам по-прежнему нужна <code>SSL_CERT_FILE</code>.',
        'In Python it sets up <code>requests</code> and the AWS CLI. Other libraries still need <code>SSL_CERT_FILE</code>.',
      ),
    }),
  },
];

export function fix(page, lang, up) {
  const t = speak(lang);
  const checked = new Intl.DateTimeFormat(lang.tag, {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(CHECKED));
  const x = page.body(t);
  const home = up + lang.dir;
  const more = FIXES.filter((f) => f !== page).map((f) => `<li><a href="../${f.path}">${f.link}</a></li>`);
  return `<article class="doc">
<h1>${x.h1}</h1>
<p class="lead">${x.lead}</p>
<div class="demo term"><div><p class="cmd">${x.run}</p><pre class="bad">${x.error}</pre></div></div>
<h2>${t('Почему так', 'Why it happens')}</h2>
<p>${x.why}</p>
<h2>${t('Как исправить вручную', 'Fix it by hand')}</h2>
<ol class="steps">${save(t)}${x.steps}</ol>
<h2>${t('Если не помогло', 'If it still fails')}</h2>
<ul class="plain">${x.still.map((s) => `<li>${s}</li>`).join('')}</ul>
<h2>${t('Не отключайте проверку', 'Do not turn the checks off')}</h2>
<p>${x.never}</p>
<aside class="offer">${markSmall}<div><h2>${released(t('Или поручите это Yakor', 'Or let Yakor do it'), t('Скоро это сделает Yakor', 'Soon Yakor will do it for you'))}</h2><p>${t('Он добавит сертификат компании в Node.js, Java, Python и Homebrew сразу и заметит, если обновление его сбросит. Приложение для Mac, бесплатное, с открытым кодом.', 'It adds your company certificate to Node.js, Java, Python and Homebrew at once and notices if an update resets it. A free, open source Mac app.')}${x.limit ? ` ${x.limit}` : ''}</p><div class="cta"><a class="btn" href="${home}">${t('Посмотреть Yakor', 'See how Yakor works')}</a></div></div></aside>
<h2>${t('Та же ошибка в других инструментах', 'The same problem in other tools')}</h2>
<ul class="more">${more.join('')}</ul>
<p class="fine">${t('Команды проверены: {date}', 'Commands checked: {date}').replace('{date}', checked)}</p>
</article>`;
}
