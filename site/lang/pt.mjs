// Ключ — английская фраза из кода страниц. Разметка в переводе та же, длина может отличаться.
export default {
  'Yakor: company certificates for npm, Java and Python': 'Yakor: certificados da empresa para npm, Java e Python',
  'npm fails with SELF_SIGNED_CERT_IN_CHAIN while Safari works? Yakor adds your company root certificates to Node.js, Java, Python and Homebrew on macOS.':
    'O npm falha com SELF_SIGNED_CERT_IN_CHAIN e o Safari funciona? O Yakor adiciona os certificados raiz da sua empresa ao Node.js, Java, Python e Homebrew no Mac.',
  'Yakor window: Java 21 does not trust the company certificates, with a Fix button':
    'Janela do Yakor: o Java 21 não confia nos certificados da empresa, com um botão para corrigir',
  Keychain: 'Acesso às Chaves',
  'npm, npx, bundlers': 'npm, npx, bundlers',
  Tool: 'Ferramenta',
  'Yakor added the company certificate': 'O Yakor adicionou o certificado da empresa',
  'Connect the repository': 'Conecte o repositório',
  'GitHub, Bitbucket or your own server. Yakor reads it with your Git and asks for no passwords.':
    'GitHub, Bitbucket ou seu próprio servidor. O Yakor lê com o seu Git e não pede senhas.',
  'Check the fingerprint': 'Confira a impressão digital',
  'Paste it from your security portal: if the certificate was swapped, Yakor will notice. If macOS already trusts it, just press Install.':
    'Cole-a do portal de segurança: se trocaram o certificado, o Yakor vai perceber. Se o macOS já confia nele, basta clicar em “Instalar”.',
  'Get back to work': 'Volte ao trabalho',
  'Yakor adds the certificate to every tool and checks every hour that it is still there.':
    'O Yakor adiciona o certificado a cada ferramenta e verifica a cada hora se ele continua lá.',
  'Trust for websites only': 'Confiança só para sites',
  'Its own file and <code>NODE_EXTRA_CA_CERTS</code>': 'Arquivo próprio e <code>NODE_EXTRA_CA_CERTS</code>',
  'An entry in the <code>cacerts</code> of each Java it can change without a password':
    'Uma entrada no <code>cacerts</code> de cada Java que dá para alterar sem senha',
  'One bundle: macOS and company roots': 'Um arquivo único: raízes do macOS e da empresa',
  'Turns on the keychain': 'Ativa o uso do Acesso às Chaves',
  'Extends <code>cert.pem</code>': 'Complementa o <code>cert.pem</code>',
  'What starts working': 'O que passa a funcionar',
  'What Yakor does': 'O que o Yakor faz',
  'Open source': 'Código aberto',
  'Read for yourself exactly what Yakor changes on your Mac.':
    'Leia você mesmo exatamente o que o Yakor altera no seu Mac.',
  'Everything can be undone': 'Tudo pode ser desfeito',
  'Every certificate change can be undone. One button in Settings removes everything Yakor added.':
    'Cada alteração de certificados pode ser desfeita. Um botão nos Ajustes remove tudo o que o Yakor adicionou.',
  'Leaves the rest alone': 'Não mexe no resto',
  'Certificates from your IT department and your own settings stay in place.':
    'Os certificados da sua equipe de TI e os seus próprios ajustes ficam como estão.',
  'Collects no analytics': 'Não coleta dados de uso',
  'It contacts your repositories, the sites you enter, and GitHub for updates. It downloads a root certificate only after showing you the address.':
    'Ele acessa os seus repositórios, os sites que você informar e o GitHub, para atualizações. Só baixa um certificado raiz depois de mostrar o endereço.',
  'Find the certificate and check it': 'Encontrar o certificado e conferir',
  'Add it to the keychain': 'Adicionar ao Acesso às Chaves',
  'Append it to the Node.js file': 'Acrescentar ao arquivo do Node.js',
  'Import it into each Java with <code>keytool</code>': 'Importar em cada Java com o <code>keytool</code>',
  'Rebuild the bundle for Python': 'Refazer o arquivo único para o Python',
  'Append it to Homebrew’s <code>cert.pem</code>': 'Acrescentar ao <code>cert.pem</code> do Homebrew',
  'Today everyone does it all': 'Hoje cada pessoa faz tudo',
  'manual steps for the team': 'passos manuais para a equipe',
  'With Yakor you only check the fingerprint': 'Com o Yakor, você só confere a impressão digital',
  'Put the certificate in the repository': 'Colocar o certificado no repositório',
  'Check the fingerprint and press Install': 'Conferir a impressão digital e clicar em Instalar',
  'Yakor does it': 'O Yakor faz',
  'steps for the same team': 'passos para a mesma equipe',
  'Do you look after the certificates at your company?': 'Você cuida dos certificados na sua empresa?',
  'How to set up the repository': 'Como preparar o repositório',
  'What if my company has no such repository?': 'E se a minha empresa não tiver um repositório assim?',
  'Start with a file: Yakor can install a certificate from one. The repository is plain Git with certificates in it and needs no special setup.':
    'Comece com um arquivo: o Yakor também instala um certificado a partir dele. O repositório é um Git comum com certificados e não precisa de configuração especial.',
  'Why does Safari open the site when npm fails?': 'Por que o Safari abre o site e o npm falha?',
  'Safari uses the macOS keychain. Node.js, Java and Python keep their own trust lists, and your company root certificate is not on them.':
    'O Safari usa o Acesso às Chaves do macOS. O Node.js, o Java e o Python têm suas próprias listas de confiança, e o certificado raiz da sua empresa não está nelas.',
  'What if a corporate proxy replaces the certificates?': 'E se um proxy corporativo substituir os certificados?',
  'You get the same errors: the proxy signs sites with its own root certificate. Put that one in the repository and the tools will trust it.':
    'Você verá os mesmos erros: o proxy assina os sites com o próprio certificado raiz. Coloque esse certificado no repositório e as ferramentas vão confiar nele.',
  'Can I just turn certificate checks off?': 'Não posso simplesmente desativar a verificação de certificados?',
  'Then the tool will accept any site as genuine, even a fake one. Yakor keeps the checks on and adds your company certificate to them.':
    'Aí a ferramenta vai aceitar qualquer site como verdadeiro, até um falso. O Yakor mantém a verificação e acrescenta a ela o certificado da sua empresa.',
  'Do I need administrator rights?': 'Preciso de permissão de administrador?',
  'Usually not: macOS only asks you to confirm the keychain change. If an administrator installed your Java, Yakor gives you the command to run.':
    'Normalmente não: o macOS só pede que você confirme a alteração no Acesso às Chaves. Se um administrador instalou o seu Java, o Yakor mostra o comando a executar.',
  'Where do I get the fingerprint?': 'Onde encontro a impressão digital?',
  'On your security portal, in the company wiki or from IT support. The one in the repository will not do: whoever swaps the certificate can swap that too. If there is none, a certificate from your company’s repository or a file can be installed after a warning.':
    'No portal de segurança, na wiki da empresa ou com o suporte de TI. A do repositório não serve: quem troca o certificado pode trocá-la também. Se não houver nenhuma, um certificado do repositório da empresa ou de um arquivo pode ser instalado depois de um aviso.',
  'How do I know the download is genuine?': 'Como sei que o download é autêntico?',
  'macOS checks the developer signature and Apple’s notarization on first launch. To check yourself, run <code>spctl -a -vv /Applications/Yakor.app</code> and look for <code>Notarized Developer ID</code>.':
    'O macOS verifica a assinatura do desenvolvedor e a notarização da Apple na primeira abertura. Para verificar por conta própria, execute <code>spctl -a -vv /Applications/Yakor.app</code> e procure <code>Notarized Developer ID</code>.',
  'What is different about Java?': 'O que há de diferente no Java?',
  'Keychain trust is limited to websites. Java cannot do that: it will also trust the certificate for code signing.':
    'No Acesso às Chaves, a confiança se limita a sites. O Java não consegue fazer isso: ele também vai confiar no certificado para assinatura de código.',
  'How do I remove Yakor?': 'Como removo o Yakor?',
  'In Settings, choose “Remove everything Yakor has done”, then drag the app to the Trash.':
    'Nos Ajustes, escolha “Remover tudo o que o Yakor fez” e depois arraste o app para o Lixo.',
  Example: 'Exemplo',
  'Genuine certificate': 'Certificado autêntico',
  'Swapped one': 'Foi trocado',
  'Fingerprint in the repository': 'Impressão digital no repositório',
  'Fingerprint on the security portal': 'Impressão digital no portal de segurança',
  'Fingerprints match': 'As impressões digitais conferem',
  'They differ. Cannot be installed': 'São diferentes. Não dá para instalar',
  Install: 'Instalar',
  'Install Yakor on your Mac': 'Instale o Yakor no seu Mac',
  'Connect the repository and check the fingerprint. Yakor sets up the tools.':
    'Conecte o repositório e confira a impressão digital. O Yakor configura as ferramentas.',
  'Download for Mac': 'Baixar para Mac',
  'Link copied': 'Link copiado',
  'Send to my Mac': 'Enviar para o meu Mac',
  'Signed with Developer ID, notarized by Apple': 'Assinado com Developer ID, notarizado pela Apple',
  'Free and open source. For\u00a0Macs with\u00a0Apple\u00a0silicon or\u00a0Intel':
    'Gratuito e de código aberto. Para\u00a0Macs com\u00a0Apple\u00a0Silicon ou\u00a0Intel',
  'Make your browser, npm, Java and\u00a0Python trust company certificates':
    'Faça o\u00a0navegador, o\u00a0npm, o\u00a0Java e\u00a0o\u00a0Python confiarem nos certificados da sua empresa',
  'An internal site won’t open, and <code>npm install</code> fails with a certificate error? Yakor takes the certificates from your company repository, adds them to the tools on your Mac and notices if they get reset.':
    'Um site interno não abre e o <code>npm install</code> falha com um erro de certificado? O Yakor pega os certificados no repositório da empresa, adiciona às ferramentas do seu Mac e percebe se eles se perderem.',
  'Code on GitHub': 'Código no GitHub',
  'One person adds\u00a0it, everyone gets\u00a0it': 'Uma pessoa adiciona, todos recebem',
  'Your company issues a new certificate. The team has five developers, each with all of these tools.':
    'Sua empresa emite um novo certificado. A equipe tem cinco desenvolvedores, cada um com todas estas ferramentas.',
  'Installs only what you have checked': 'Só instala o que você conferiu',
  'Java updated and the certificates are gone?': 'O Java atualizou e os certificados sumiram?',
  'Yakor notices, tells you what broke and fixes it with one button.':
    'O Yakor percebe, diz o que parou de funcionar e corrige com um botão.',
  'Supported tools': 'Ferramentas compatíveis',
  'Fix it by hand:': 'Corrigir manualmente:',
  'Why you can trust it': 'Por que você pode confiar',
  Questions: 'Perguntas',
  Language: 'Idioma',
  'For repository owners': 'Para responsáveis pelo repositório',
  'Apache 2.0 license': 'Licença Apache 2.0',
  Security: 'Segurança',
  'Report a problem': 'Relatar um problema',
  'How to uninstall': 'Como desinstalar',
  'Fix npm SELF_SIGNED_CERT_IN_CHAIN on macOS': 'Corrigir SELF_SIGNED_CERT_IN_CHAIN do npm no macOS',
  'npm does not know the root certificate of your company or corporate proxy. Add it with NODE_EXTRA_CA_CERTS and keep certificate checks on.':
    'O npm não conhece o certificado raiz da sua empresa ou do proxy corporativo. Adicione com NODE_EXTRA_CA_CERTS sem desativar a verificação.',
  'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN on\u00a0a\u00a0Mac':
    'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN no Mac',
  'npm does not know your company’s root certificate. Save it to a file and point <code>NODE_EXTRA_CA_CERTS</code> at that file.':
    'O npm não conhece o certificado raiz da sua empresa. Salve-o em um arquivo e indique esse arquivo em <code>NODE_EXTRA_CA_CERTS</code>.',
  'Internal sites are signed with a company certificate. A corporate proxy may sign outside sites with its own one too, such as <code>registry.npmjs.org</code>. Safari looks for that certificate in the keychain, but Node.js keeps its own trust list.':
    'Os sites internos são assinados com um certificado da empresa. Um proxy corporativo também pode assinar com o dele sites externos, como <code>registry.npmjs.org</code>. O Safari procura esse certificado no Acesso às Chaves, mas o Node.js tem a própria lista de confiança.',
  'Point Node.js at the file': 'Indique o arquivo ao Node.js',
  'Then open a new terminal window.': 'Depois, abra uma nova janela do terminal.',
  'Check that it works': 'Verifique se funciona',
  'A working connection answers <code>PONG</code>.': 'Se a conexão funcionar, a resposta será <code>PONG</code>.',
  '<strong>Ignoring extra certs.</strong> Node.js could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Ignoring extra certs.</strong> O Node.js não encontrou o arquivo. Confira o caminho em <code>~/.zshenv</code>.',
  '<strong>The same error.</strong> The file may still be binary: Node.js skips it without a word. Convert it to PEM as in step 1.':
    '<strong>O mesmo erro.</strong> O arquivo talvez ainda esteja em binário: o Node.js o ignora sem avisar. Converta para PEM como no passo 1.',
  '<strong>unable to get local issuer certificate</strong> or <strong>unable to verify the first certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate</strong> ou <strong>unable to verify the first certificate.</strong> O arquivo contém outra raiz, ou o site não envia o certificado intermediário. Neste último caso, quem precisa corrigir é o responsável pelo site.',
  '<code>strict-ssl=false</code> and <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> remove the error and the protection with it: anyone between you and the server can swap your packages.':
    '<code>strict-ssl=false</code> e <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> eliminam o erro e, com ele, a proteção: qualquer pessoa entre você e o servidor pode trocar os seus pacotes.',
  'Why it happens': 'Por que isso acontece',
  'Fix it by hand': 'Corrigir manualmente',
  'Save the root certificate': 'Salve o certificado raiz',
  'Get it from your security portal or IT department. The next steps need it in PEM, the text format. This command takes both a text and a binary <code>.cer</code> file:':
    'Pegue-o no portal de segurança ou com a equipe de TI. Os próximos passos precisam dele em PEM, o formato de texto. Este comando aceita um arquivo <code>.cer</code> tanto de texto quanto binário:',
  'It must match the one your company published. With the wrong root certificate, someone else can pose as any site.':
    'Ela precisa ser igual à que a sua empresa publicou. Com o certificado raiz errado, alguém pode se passar por qualquer site.',
  'If it still fails': 'Se ainda falhar',
  'Do not turn the checks off': 'Não desative a verificação',
  'Or let Yakor do it': 'Ou deixe com o Yakor',
  'It adds your company certificate to Node.js, Java, Python and Homebrew at once and notices if an update resets it. A free, open source Mac app.':
    'Ele adiciona o certificado da empresa ao Node.js, Java, Python e Homebrew de uma vez e percebe se uma atualização o remover. Um app para Mac gratuito e de código aberto.',
  'See how Yakor works': 'Veja como o Yakor funciona',
  'The same problem in other tools': 'O mesmo problema em outras ferramentas',
  'Commands checked: {date}': 'Comandos verificados em {date}',
  'Fix Java “PKIX path building failed” on macOS': 'Corrigir “PKIX path building failed” do Java no macOS',
  'Maven and Gradle do not know your company root certificate. Add it to the cacerts of the right Java with keytool, and see why updates reset it.':
    'O Maven e o Gradle não conhecem o certificado raiz da sua empresa. Adicione ao cacerts do Java certo com o keytool e veja por que ele some ao atualizar.',
  'Java: PKIX path building failed on\u00a0a\u00a0Mac': 'Java: PKIX path building failed no Mac',
  'Java does not know your company’s root certificate. Add it to the <code>cacerts</code> file of the Java that builds your project.':
    'O Java não conhece o certificado raiz da sua empresa. Adicione-o ao arquivo <code>cacerts</code> do Java que compila o seu projeto.',
  'Every Java has its own trust list, the <code>cacerts</code> file. By default it ignores the macOS keychain, so the site opens in Safari while Maven fails. When Java updates, the new file comes without your certificate and the error returns.':
    'Cada Java tem a própria lista de confiança, o arquivo <code>cacerts</code>. Por padrão, ele ignora o Acesso às Chaves do macOS, por isso o site abre no Safari enquanto o Maven falha. Quando o Java é atualizado, o novo arquivo vem sem o seu certificado e o erro volta.',
  'Find the right Java': 'Encontre o Java certo',
  'Maven and Gradle may use a different Java from your terminal. This command stores the folder of the one Maven runs on. For Gradle, put in the folder that <code>gradle -v</code> shows.':
    'O Maven e o Gradle podem usar um Java diferente do que o seu terminal usa. Este comando guarda a pasta do Java usado pelo Maven. Para o Gradle, coloque a pasta que <code>gradle -v</code> mostra.',
  'Add the certificate': 'Adicione o certificado',
  'The command shows the certificate and asks whether to trust it. For Java 9 and later. If an administrator owns the file, put <code>sudo</code> in front.':
    'O comando mostra o certificado e pergunta se você confia nele. Para o Java 9 e posteriores. Se o arquivo pertencer a um administrador, coloque <code>sudo</code> na frente.',
  'Maven remembers a failed download, hence <code>-U</code>. For Gradle, run <code>gradle --stop</code> first.':
    'O Maven se lembra de um download que falhou, daí o <code>-U</code>. No Gradle, execute antes <code>gradle --stop</code>.',
  '<strong>The same error.</strong> The build runs on another Java, such as the one chosen in your IDE. Put its folder in <code>JAVA_DIR</code> and repeat step 4.':
    '<strong>O mesmo erro.</strong> A compilação usa outro Java, por exemplo o escolhido na sua IDE. Coloque a pasta dele em <code>JAVA_DIR</code> e repita o passo 4.',
  '<strong>The error is back after an update.</strong> The <code>cacerts</code> file was replaced. Repeat steps 3 and 4.':
    '<strong>O erro voltou depois de uma atualização.</strong> O arquivo <code>cacerts</code> foi substituído. Repita os passos 3 e 4.',
  '<strong>Keep in mind:</strong> Java will also trust a certificate in <code>cacerts</code> for code signing. It cannot be limited to websites there.':
    '<strong>Lembre-se:</strong> o Java também vai confiar em um certificado do <code>cacerts</code> para assinatura de código. Ali não dá para limitá-lo a sites.',
  '<code>maven.wagon.http.ssl.insecure=true</code> and code that accepts any certificate remove the error and the protection with it: anyone between you and the server can swap your libraries.':
    '<code>maven.wagon.http.ssl.insecure=true</code> e código que aceita qualquer certificado eliminam o erro e, com ele, a proteção: qualquer pessoa entre você e o servidor pode trocar as suas bibliotecas.',
  'Fix Python CERTIFICATE_VERIFY_FAILED on macOS': 'Corrigir CERTIFICATE_VERIFY_FAILED do Python no macOS',
  'requests does not know the root certificate of your company or corporate proxy. Build one bundle with certifi, set REQUESTS_CA_BUNDLE, keep checks on.':
    'O requests não conhece o certificado raiz da empresa ou do proxy. Crie um arquivo único com o certifi e use REQUESTS_CA_BUNDLE, sem desativar a verificação.',
  'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED on\u00a0a\u00a0Mac':
    'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED no Mac',
  'The <code>requests</code> library does not know your company’s root certificate. Build a file with that certificate and the usual ones, and set it in <code>REQUESTS_CA_BUNDLE</code>.':
    'A biblioteca <code>requests</code> não conhece o certificado raiz da sua empresa. Crie um arquivo com esse certificado e os habituais e indique-o em <code>REQUESTS_CA_BUNDLE</code>.',
  'Internal sites are signed with a company certificate, and a corporate proxy may sign outside sites with its own. <code>requests</code> takes its trust list from the <code>certifi</code> package and ignores the macOS keychain. So the site opens in Safari while the script fails.':
    'Os sites internos são assinados com um certificado da empresa, e um proxy corporativo pode assinar sites externos com o dele. O <code>requests</code> usa a lista de confiança do pacote <code>certifi</code> e ignora o Acesso às Chaves do macOS. Por isso o site abre no Safari enquanto o script falha.',
  'Build the bundle': 'Crie o arquivo único',
  'Run this where <code>requests</code> is installed, such as your virtual environment. The company certificate alone is not enough: <code>requests</code> would stop opening public sites. Repeat the command after you update <code>certifi</code>.':
    'Execute isto onde o <code>requests</code> está instalado, como no seu ambiente virtual. Só o certificado da empresa não basta: o <code>requests</code> deixaria de abrir sites públicos. Repita o comando depois de atualizar o <code>certifi</code>.',
  'Point Python at the file': 'Indique o arquivo ao Python',
  'The second line is for <code>urllib</code>, <code>httpx</code> and <code>aiohttp</code>. In the Python that ships with macOS, <code>urllib</code> ignores it. Then open a new terminal window.':
    'A segunda linha é para <code>urllib</code>, <code>httpx</code> e <code>aiohttp</code>. No Python que vem com o macOS, o <code>urllib</code> a ignora. Depois, abra uma nova janela do terminal.',
  'Use the address of your own internal site.': 'Use o endereço do seu próprio site interno.',
  '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Could not find a suitable TLS CA certificate bundle.</strong> O <code>requests</code> não encontrou o arquivo. Confira o caminho em <code>~/.zshenv</code>.',
  '<strong>unable to get local issuer certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate.</strong> O arquivo contém outra raiz, ou o site não envia o certificado intermediário. Neste último caso, quem precisa corrigir é o responsável pelo site.',
  '<strong>Missing Authority Key Identifier.</strong> Recent Python versions check certificates more strictly. The site’s owner has to reissue its certificate.':
    '<strong>Missing Authority Key Identifier.</strong> As versões recentes do Python verificam os certificados com mais rigor. O responsável pelo site precisa emitir o certificado de novo.',
  '<code>verify=False</code> removes the error and the protection with it: anyone between you and the server can read and change the traffic, passwords included.':
    '<code>verify=False</code> elimina o erro e, com ele, a proteção: qualquer pessoa entre você e o servidor pode ler e alterar o tráfego, inclusive senhas.',
  'In Python it sets up <code>requests</code> and the AWS CLI. Other libraries still need <code>SSL_CERT_FILE</code>.':
    'No Python, ele configura o <code>requests</code> e a AWS CLI. As outras bibliotecas continuam precisando de <code>SSL_CERT_FILE</code>.',
  // До первого выпуска, см. RELEASED в site/parts.mjs
  'Coming soon. Follow on GitHub': 'Em breve. Acompanhar no GitHub',
  'The first release is on its way': 'A primeira versão está a caminho',
  'When can I download Yakor?': 'Quando poderei baixar o Yakor?',
  'The first release is on its way. It will appear on GitHub, signed with Developer ID and notarized by Apple. To hear about it, open the repository and choose Watch, Custom, Releases.':
    'A primeira versão está a caminho. Ela sairá no GitHub, assinada com Developer ID e notarizada pela Apple. Para ficar sabendo, abra o repositório e escolha Watch, Custom, Releases.',
  'Yakor is coming soon': 'O Yakor chega em breve',
  'The first release will appear on GitHub. You can already read the code there.':
    'A primeira versão sairá no GitHub. O código já pode ser lido lá.',
  'Soon Yakor will do it for you': 'Em breve, o Yakor fará isso por você',
};
