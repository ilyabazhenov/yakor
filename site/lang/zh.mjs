// Ключ — английская фраза из кода страниц. Разметка в переводе та же, длина может отличаться.
export default {
  'Yakor: company certificates for npm, Java and Python': 'Yakor：让 npm、Java 和 Python 信任公司证书',
  'npm fails with SELF_SIGNED_CERT_IN_CHAIN while Safari works? Yakor adds your company root certificates to Node.js, Java, Python and Homebrew on macOS.':
    'npm 报错 SELF_SIGNED_CERT_IN_CHAIN，Safari 却能正常访问？Yakor 在 macOS 上把公司根证书添加到 Node.js、Java、Python 和 Homebrew。',
  'Yakor window: Java 21 does not trust the company certificates, with a Fix button':
    'Yakor 窗口：Java 21 不信任公司证书，旁边有修复按钮',
  Keychain: '钥匙串',
  'npm, npx, bundlers': 'npm、npx、打包工具',
  Tool: '工具',
  'Yakor added the company certificate': 'Yakor 已添加公司证书',
  'Connect the repository': '连接仓库',
  'GitHub, Bitbucket or your own server. Yakor reads it with your Git and asks for no passwords.':
    'GitHub、Bitbucket 或你自己的服务器都可以。Yakor 使用你的 Git 读取仓库，不会索要密码。',
  'Check the fingerprint': '核对指纹',
  'Paste it from your security portal: if the certificate was swapped, Yakor will notice. If macOS already trusts it, just press Install.':
    '从安全门户粘贴指纹：如果证书被调换，Yakor 会发现。如果 macOS 已经信任它，只需点按“安装”。',
  'Get back to work': '继续工作',
  'Yakor adds the certificate to every tool and checks every hour that it is still there.':
    'Yakor 会把证书添加到每个工具，并每小时检查证书是否还在。',
  'Trust for websites only': '信任仅限于网站',
  'Its own file and <code>NODE_EXTRA_CA_CERTS</code>': '单独的文件和 <code>NODE_EXTRA_CA_CERTS</code>',
  'An entry in the <code>cacerts</code> of each Java it can change without a password':
    '在每个无需密码即可更改的 Java 的 <code>cacerts</code> 中添加一条记录',
  'One bundle: macOS and company roots': '一个合并文件：macOS 和公司的根证书',
  'Turns on the keychain': '让 uv 使用钥匙串',
  'Extends <code>cert.pem</code>': '补充 <code>cert.pem</code>',
  'What starts working': '哪些会恢复正常',
  'What Yakor does': 'Yakor 做什么',
  'Open source': '开放源代码',
  'Read for yourself exactly what Yakor changes on your Mac.': '你可以亲自查看 Yakor 在你的 Mac 上到底改了什么。',
  'Everything can be undone': '一切都可以撤销',
  'Every certificate change can be undone. One button in Settings removes everything Yakor added.':
    '每次证书更改都可以撤销。在设置中点按一个按钮，即可移除 Yakor 添加的所有内容。',
  'Leaves the rest alone': '不碰其他内容',
  'Certificates from your IT department and your own settings stay in place.':
    'IT 部门安装的证书和你自己的设置都保持不变。',
  'Collects no analytics': '不收集使用数据',
  'It contacts your repositories, the sites you enter, and GitHub for updates. It downloads a root certificate only after showing you the address.':
    '它会连接你的仓库、你输入的网站，以及用于检查更新的 GitHub。下载根证书之前，会先向你显示地址。',
  'Find the certificate and check it': '找到证书并核对',
  'Add it to the keychain': '添加到钥匙串',
  'Append it to the Node.js file': '追加到 Node.js 的文件',
  'Import it into each Java with <code>keytool</code>': '用 <code>keytool</code> 导入每个 Java',
  'Rebuild the bundle for Python': '为 Python 重新生成合并文件',
  'Append it to Homebrew’s <code>cert.pem</code>': '追加到 Homebrew 的 <code>cert.pem</code>',
  'Today everyone does it all': '现在：每个人都要全部做一遍',
  'manual steps for the team': '个手动步骤，整个团队合计',
  'With Yakor you only check the fingerprint': '有了 Yakor：只需核对指纹',
  'Put the certificate in the repository': '把证书放进仓库',
  'Check the fingerprint and press Install': '核对指纹并点按“安装”',
  'Yakor does it': '由 Yakor 完成',
  'steps for the same team': '个步骤，同一个团队',
  'Do you look after the certificates at your company?': '你负责公司的证书吗？',
  'How to set up the repository': '如何准备仓库',
  'What if my company has no such repository?': '公司没有这样的仓库怎么办？',
  'Start with a file: Yakor can install a certificate from one. The repository is plain Git with certificates in it and needs no special setup.':
    '可以先从文件开始：Yakor 也能从文件安装证书。仓库就是存放证书的普通 Git 仓库，无需特别设置。',
  'Why does Safari open the site when npm fails?': '为什么 Safari 能打开网站，npm 却报错？',
  'Safari uses the macOS keychain. Node.js, Java and Python keep their own trust lists, and your company root certificate is not on them.':
    'Safari 使用 macOS 钥匙串。Node.js、Java 和 Python 各有自己的信任列表，而你公司的根证书不在其中。',
  'What if a corporate proxy replaces the certificates?': '如果公司代理会替换证书呢？',
  'You get the same errors: the proxy signs sites with its own root certificate. Put that one in the repository and the tools will trust it.':
    '你会遇到同样的错误：代理用自己的根证书为网站签名。把这个根证书放进仓库，工具就会信任它。',
  'Can I just turn certificate checks off?': '能不能直接关闭证书检查？',
  'Then the tool will accept any site as genuine, even a fake one. Yakor keeps the checks on and adds your company certificate to them.':
    '那样工具会把任何网站都当成真的，包括假冒网站。Yakor 保留检查，并把公司证书加入其中。',
  'Do I need administrator rights?': '需要管理员权限吗？',
  'Usually not: macOS only asks you to confirm the keychain change. If an administrator installed your Java, Yakor gives you the command to run.':
    '通常不需要：macOS 只会请你确认对钥匙串的更改。如果 Java 是由管理员安装的，Yakor 会给出需要运行的命令。',
  'Where do I get the fingerprint?': '从哪里获取指纹？',
  'On your security portal, in the company wiki or from IT support. The one in the repository will not do: whoever swaps the certificate can swap that too. If there is none, a certificate from your company’s repository or a file can be installed after a warning.':
    '在安全门户、公司知识库或 IT 支持那里。仓库里的指纹不行：能调换证书的人也能调换它。如果没有指纹，来自公司仓库或文件的证书可以在阅读警告后安装。',
  'How do I know the download is genuine?': '怎么知道下载的文件是真的？',
  'macOS checks the developer signature and Apple’s notarization on first launch. To check yourself, run <code>spctl -a -vv /Applications/Yakor.app</code> and look for <code>Notarized Developer ID</code>.':
    '首次启动时，macOS 会检查开发者签名和 Apple 公证。想自己检查，请运行 <code>spctl -a -vv /Applications/Yakor.app</code>，并确认输出中有 <code>Notarized Developer ID</code>。',
  'What is different about Java?': 'Java 有什么不同？',
  'Keychain trust is limited to websites. Java cannot do that: it will also trust the certificate for code signing.':
    '钥匙串中的信任仅限于网站。Java 做不到这一点：它在代码签名方面也会信任该证书。',
  'How do I remove Yakor?': '如何移除 Yakor？',
  'In Settings, choose “Remove everything Yakor has done”, then drag the app to the Trash.':
    '在设置中选择“移除 Yakor 所做的一切”，然后把应用拖到废纸篓。',
  Example: '示例',
  'Genuine certificate': '真证书',
  'Swapped one': '被调换的证书',
  'Fingerprint in the repository': '仓库中的指纹',
  'Fingerprint on the security portal': '安全门户上的指纹',
  'Fingerprints match': '指纹一致',
  'They differ. Cannot be installed': '指纹不一致，无法安装',
  Install: '安装',
  'Install Yakor on your Mac': '在你的 Mac 上安装 Yakor',
  'Connect the repository and check the fingerprint. Yakor sets up the tools.':
    '连接仓库并核对指纹，工具由 Yakor 来设置。',
  'Download for Mac': '下载 Mac 版',
  'Link copied': '链接已拷贝',
  'Send to my Mac': '发送到我的 Mac',
  'Signed with Developer ID, notarized by Apple': '使用 Developer ID 签名，经 Apple 公证',
  'Free and open source. For\u00a0Macs with\u00a0Apple\u00a0silicon or\u00a0Intel':
    '免费开源，适用于搭载 Apple 芯片或 Intel 处理器的 Mac',
  'Make your browser, npm, Java and\u00a0Python trust company certificates':
    '让浏览器、npm、Java 和 Python 信\u2060任你公司的证书',
  'An internal site won’t open, and <code>npm install</code> fails with a certificate error? Yakor takes the certificates from your company repository, adds them to the tools on your Mac and notices if they get reset.':
    '内部网站打不开，<code>npm install</code> 也报证书错误？Yakor 从公司的仓库获取证书，添加到你 Mac 上的各个工具，并在证书丢失时及时发现。',
  'Code on GitHub': 'GitHub 上的代码',
  'One person adds\u00a0it, everyone gets\u00a0it': '一个人添加，所有人都能用',
  'Your company issues a new certificate. The team has five developers, each with all of these tools.':
    '公司签发了新证书。团队有五名开发者，每个人都在用下面这些工具。',
  'Installs only what you have checked': '只安装你核对过的证书',
  'Java updated and the certificates are gone?': 'Java 更新后，证书不见了？',
  'Yakor notices, tells you what broke and fixes it with one button.':
    'Yakor 会发现问题，告诉你哪里出了错，一键即可修复。',
  'Supported tools': '支持的工具',
  'Fix it by hand:': '手动修复：',
  'Why you can trust it': '为什么可以信任它',
  Questions: '常见问题',
  Language: '语言',
  'For repository owners': '面向仓库管理者',
  'Apache 2.0 license': 'Apache 2.0 许可证',
  Security: '安全',
  'Report a problem': '报告问题',
  'How to uninstall': '如何卸载',
  'Fix npm SELF_SIGNED_CERT_IN_CHAIN on macOS': '在 macOS 上修复 npm 的 SELF_SIGNED_CERT_IN_CHAIN',
  'npm does not know the root certificate of your company or corporate proxy. Add it with NODE_EXTRA_CA_CERTS and keep certificate checks on.':
    'npm 不认识你公司或公司代理的根证书。用 NODE_EXTRA_CA_CERTS 添加它，无需关闭证书检查。',
  'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN on\u00a0a\u00a0Mac':
    'npm：Mac 上的 SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN',
  'npm does not know your company’s root certificate. Save it to a file and point <code>NODE_EXTRA_CA_CERTS</code> at that file.':
    'npm 不认识你公司的根证书。把它保存为文件，并在 <code>NODE_EXTRA_CA_CERTS</code> 中指定该文件。',
  'Internal sites are signed with a company certificate. A corporate proxy may sign outside sites with its own one too, such as <code>registry.npmjs.org</code>. Safari looks for that certificate in the keychain, but Node.js keeps its own trust list.':
    '内部网站使用公司证书签名。公司代理也可能用自己的证书为外部网站签名，例如 <code>registry.npmjs.org</code>。Safari 会在钥匙串中查找这个证书，而 Node.js 有自己的信任列表。',
  'Point Node.js at the file': '为 Node.js 指定文件',
  'Then open a new terminal window.': '然后打开一个新的终端窗口。',
  'Check that it works': '检查是否生效',
  'A working connection answers <code>PONG</code>.': '连接正常时会返回 <code>PONG</code>。',
  '<strong>Ignoring extra certs.</strong> Node.js could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Ignoring extra certs.</strong> Node.js 找不到该文件。请检查 <code>~/.zshenv</code> 中的路径。',
  '<strong>The same error.</strong> The file may still be binary: Node.js skips it without a word. Convert it to PEM as in step 1.':
    '<strong>同样的错误。</strong>文件可能仍是二进制格式：Node.js 会直接跳过它，不给任何提示。请按第 1 步转换为 PEM。',
  '<strong>unable to get local issuer certificate</strong> or <strong>unable to verify the first certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate</strong> 或 <strong>unable to verify the first certificate.</strong> 文件中是另一个根证书，或者网站没有发送中间证书。后一种情况需要网站管理者解决。',
  '<code>strict-ssl=false</code> and <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> remove the error and the protection with it: anyone between you and the server can swap your packages.':
    '<code>strict-ssl=false</code> 和 <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> 会消除错误，也会去掉保护：你与服务器之间的任何人都能调换你的软件包。',
  'Why it happens': '为什么会这样',
  'Fix it by hand': '手动修复',
  'Save the root certificate': '保存根证书',
  'Get it from your security portal or IT department. The next steps need it in PEM, the text format. This command takes both a text and a binary <code>.cer</code> file:':
    '从公司的安全门户或 IT 部门获取。后面的步骤需要 PEM，也就是文本格式。无论 <code>.cer</code> 文件是文本格式还是二进制格式，这条命令都能处理：',
  'It must match the one your company published. With the wrong root certificate, someone else can pose as any site.':
    '它必须与公司公布的指纹一致。如果根证书不对，别人就能冒充任何网站。',
  'If it still fails': '如果仍然报错',
  'Do not turn the checks off': '不要关闭证书检查',
  'Or let Yakor do it': '或者交给 Yakor',
  'It adds your company certificate to Node.js, Java, Python and Homebrew at once and notices if an update resets it. A free, open source Mac app.':
    '它一次就把公司证书添加到 Node.js、Java、Python 和 Homebrew，并在更新清掉证书时及时发现。免费开源的 Mac 应用。',
  'See how Yakor works': '了解 Yakor 如何工作',
  'The same problem in other tools': '其他工具中的同类问题',
  'Commands checked: {date}': '命令验证日期：{date}',
  'Fix Java “PKIX path building failed” on macOS': '在 macOS 上修复 Java 的 PKIX path building failed',
  'Maven and Gradle do not know your company root certificate. Add it to the cacerts of the right Java with keytool, and see why updates reset it.':
    'Maven 和 Gradle 不认识你公司的根证书。用 keytool 把它添加到正确的 Java 的 cacerts，并了解为什么更新后证书会丢失。',
  'Java: PKIX path building failed on\u00a0a\u00a0Mac': 'Java：Mac 上的 PKIX path building failed',
  'Java does not know your company’s root certificate. Add it to the <code>cacerts</code> file of the Java that builds your project.':
    'Java 不认识你公司的根证书。把它添加到构建项目所用 Java 的 <code>cacerts</code> 文件中。',
  'Every Java has its own trust list, the <code>cacerts</code> file. By default it ignores the macOS keychain, so the site opens in Safari while Maven fails. When Java updates, the new file comes without your certificate and the error returns.':
    '每个 Java 都有自己的信任列表，即 <code>cacerts</code> 文件。默认情况下它不理会 macOS 钥匙串，所以 Safari 能打开网站，Maven 却报错。Java 更新后，新文件中没有你的证书，错误又会出现。',
  'Find the right Java': '找到正确的 Java',
  'Maven and Gradle may use a different Java from your terminal. This command stores the folder of the one Maven runs on. For Gradle, put in the folder that <code>gradle -v</code> shows.':
    'Maven 和 Gradle 使用的 Java 可能与终端中的不同。这条命令会记下 Maven 所用 Java 的文件夹。如果使用 Gradle，请换成 <code>gradle -v</code> 显示的文件夹。',
  'Add the certificate': '添加证书',
  'The command shows the certificate and asks whether to trust it. For Java 9 and later. If an administrator owns the file, put <code>sudo</code> in front.':
    '该命令会显示证书，并询问是否信任。适用于 Java 9 及更高版本。如果文件归管理员所有，请在前面加上 <code>sudo</code>。',
  'Maven remembers a failed download, hence <code>-U</code>. For Gradle, run <code>gradle --stop</code> first.':
    'Maven 会记住失败的下载，因此需要 <code>-U</code>。使用 Gradle 时，请先运行 <code>gradle --stop</code>。',
  '<strong>The same error.</strong> The build runs on another Java, such as the one chosen in your IDE. Put its folder in <code>JAVA_DIR</code> and repeat step 4.':
    '<strong>同样的错误。</strong>构建用的是另一个 Java，例如 IDE 中选择的那个。把它的文件夹写入 <code>JAVA_DIR</code>，然后重复第 4 步。',
  '<strong>The error is back after an update.</strong> The <code>cacerts</code> file was replaced. Repeat steps 3 and 4.':
    '<strong>更新后错误再次出现。</strong><code>cacerts</code> 文件被替换了。请重复第 3 步和第 4 步。',
  '<strong>Keep in mind:</strong> Java will also trust a certificate in <code>cacerts</code> for code signing. It cannot be limited to websites there.':
    '<strong>请注意：</strong>对于 <code>cacerts</code> 中的证书，Java 在代码签名方面也会信任，无法限制为仅用于网站。',
  '<code>maven.wagon.http.ssl.insecure=true</code> and code that accepts any certificate remove the error and the protection with it: anyone between you and the server can swap your libraries.':
    '<code>maven.wagon.http.ssl.insecure=true</code> 以及接受任何证书的代码会消除错误，也会去掉保护：你与服务器之间的任何人都能调换你的依赖库。',
  'Fix Python CERTIFICATE_VERIFY_FAILED on macOS': '在 macOS 上修复 Python 的 CERTIFICATE_VERIFY_FAILED',
  'requests does not know the root certificate of your company or corporate proxy. Build one bundle with certifi, set REQUESTS_CA_BUNDLE, keep checks on.':
    'requests 不认识你公司或公司代理的根证书。用 certifi 生成合并文件，并设置 REQUESTS_CA_BUNDLE，无需关闭证书检查。',
  'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED on\u00a0a\u00a0Mac':
    'Python：Mac 上的 CERTIFICATE_<wbr>VERIFY_<wbr>FAILED',
  'The <code>requests</code> library does not know your company’s root certificate. Build a file with that certificate and the usual ones, and set it in <code>REQUESTS_CA_BUNDLE</code>.':
    '<code>requests</code> 库不认识你公司的根证书。生成一个包含该证书和常用证书的文件，并在 <code>REQUESTS_CA_BUNDLE</code> 中指定它。',
  'Internal sites are signed with a company certificate, and a corporate proxy may sign outside sites with its own. <code>requests</code> takes its trust list from the <code>certifi</code> package and ignores the macOS keychain. So the site opens in Safari while the script fails.':
    '内部网站使用公司证书签名，公司代理也可能用自己的证书为外部网站签名。<code>requests</code> 使用 <code>certifi</code> 包中的信任列表，不理会 macOS 钥匙串。所以 Safari 能打开网站，脚本却报错。',
  'Build the bundle': '生成合并文件',
  'Run this where <code>requests</code> is installed, such as your virtual environment. The company certificate alone is not enough: <code>requests</code> would stop opening public sites. Repeat the command after you update <code>certifi</code>.':
    '请在安装了 <code>requests</code> 的环境中运行，例如你的虚拟环境。只有公司证书是不够的：那样 <code>requests</code> 将无法打开公共网站。更新 <code>certifi</code> 后，请重新运行该命令。',
  'Point Python at the file': '为 Python 指定文件',
  'The second line is for <code>urllib</code>, <code>httpx</code> and <code>aiohttp</code>. In the Python that ships with macOS, <code>urllib</code> ignores it. Then open a new terminal window.':
    '第二行用于 <code>urllib</code>、<code>httpx</code> 和 <code>aiohttp</code>。在 macOS 自带的 Python 中，<code>urllib</code> 会忽略它。然后打开一个新的终端窗口。',
  'Use the address of your own internal site.': '请换成你自己的内部网站地址。',
  '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> 找不到该文件。请检查 <code>~/.zshenv</code> 中的路径。',
  '<strong>unable to get local issuer certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate.</strong> 文件中是另一个根证书，或者网站没有发送中间证书。后一种情况需要网站管理者解决。',
  '<strong>Missing Authority Key Identifier.</strong> Recent Python versions check certificates more strictly. The site’s owner has to reissue its certificate.':
    '<strong>Missing Authority Key Identifier.</strong> 较新的 Python 版本检查证书更严格。网站管理者需要重新签发证书。',
  '<code>verify=False</code> removes the error and the protection with it: anyone between you and the server can read and change the traffic, passwords included.':
    '<code>verify=False</code> 会消除错误，也会去掉保护：你与服务器之间的任何人都能读取和修改流量，包括密码。',
  'In Python it sets up <code>requests</code> and the AWS CLI. Other libraries still need <code>SSL_CERT_FILE</code>.':
    '在 Python 方面，它会设置 <code>requests</code> 和 AWS CLI。其他库仍然需要 <code>SSL_CERT_FILE</code>。',
  // До первого выпуска, см. RELEASED в site/parts.mjs
  'Coming soon. Follow on GitHub': '即将推出，在 GitHub 上关注',
  'The first release is on its way': '首个版本正在准备中',
  'When can I download Yakor?': '什么时候可以下载 Yakor？',
  'The first release is on its way. It will appear on GitHub, signed with Developer ID and notarized by Apple. To hear about it, open the repository and choose Watch, Custom, Releases.':
    '首个版本正在准备中，将在 GitHub 上发布，使用 Developer ID 签名并经 Apple 公证。想收到通知，请打开仓库并选择 Watch, Custom, Releases。',
  'Yakor is coming soon': 'Yakor 即将推出',
  'The first release will appear on GitHub. You can already read the code there.':
    '首个版本将在 GitHub 上发布，代码现在就可以在那里阅读。',
  'Soon Yakor will do it for you': '很快 Yakor 就能替你完成',
};
