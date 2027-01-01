// Ключ — английская фраза из кода страниц. Разметка в переводе та же, длина может отличаться.
export default {
  'Yakor: company certificates for npm, Java and Python':
    'Yakor\u00a0: certificats d’entreprise pour npm, Java et Python',
  'npm fails with SELF_SIGNED_CERT_IN_CHAIN while Safari works? Yakor adds your company root certificates to Node.js, Java, Python and Homebrew on macOS.':
    'npm échoue avec SELF_SIGNED_CERT_IN_CHAIN alors que Safari fonctionne\u00a0? Yakor ajoute les certificats de votre entreprise à Node.js, Java, Python et Homebrew.',
  'Yakor window: Java 21 does not trust the company certificates, with a Fix button':
    'Fenêtre de Yakor\u00a0: Java 21 ne fait pas confiance aux certificats de l’entreprise, avec un bouton pour corriger',
  Keychain: 'Trousseau',
  'npm, npx, bundlers': 'npm, npx, bundlers',
  Tool: 'Outil',
  'Yakor added the company certificate': 'Yakor a ajouté le certificat de l’entreprise',
  'Connect the repository': 'Connectez le dépôt',
  'GitHub, Bitbucket or your own server. Yakor reads it with your Git and asks for no passwords.':
    'GitHub, Bitbucket ou votre propre serveur. Yakor le lit avec votre Git et ne demande aucun mot de passe.',
  'Check the fingerprint': 'Vérifiez l’empreinte',
  'Paste it from your security portal: if the certificate was swapped, Yakor will notice. If macOS already trusts it, just press Install.':
    'Collez-la depuis le portail de sécurité : si le certificat a été remplacé, Yakor le verra. Si macOS lui fait déjà confiance, cliquez simplement sur « Installer ».',
  'Get back to work': 'Reprenez le travail',
  'Yakor adds the certificate to every tool and checks every hour that it is still there.':
    'Yakor ajoute le certificat à chaque outil et vérifie toutes les heures qu’il est toujours là.',
  'Trust for websites only': 'Confiance limitée aux sites web',
  'Its own file and <code>NODE_EXTRA_CA_CERTS</code>': 'Son propre fichier et <code>NODE_EXTRA_CA_CERTS</code>',
  'An entry in the <code>cacerts</code> of each Java it can change without a password':
    'Une entrée dans le <code>cacerts</code> de chaque Java modifiable sans mot de passe',
  'One bundle: macOS and company roots': 'Un fichier commun\u00a0: certificats racine de macOS et de l’entreprise',
  'Turns on the keychain': 'Active l’utilisation du trousseau',
  'Extends <code>cert.pem</code>': 'Complète <code>cert.pem</code>',
  'What starts working': 'Ce qui se met à fonctionner',
  'What Yakor does': 'Ce que fait Yakor',
  'Open source': 'Code source ouvert',
  'Read for yourself exactly what Yakor changes on your Mac.':
    'Lisez vous-même ce que Yakor modifie exactement sur votre Mac.',
  'Everything can be undone': 'Tout peut être annulé',
  'Every certificate change can be undone. One button in Settings removes everything Yakor added.':
    'Chaque modification de certificat peut être annulée. Un bouton dans les réglages retire tout ce que Yakor a ajouté.',
  'Leaves the rest alone': 'Ne touche pas au reste',
  'Certificates from your IT department and your own settings stay in place.':
    'Les certificats de votre service informatique et vos propres réglages restent en place.',
  'Collects no analytics': 'Ne collecte aucune statistique',
  'It contacts your repositories, the sites you enter, and GitHub for updates. It downloads a root certificate only after showing you the address.':
    'Yakor contacte vos dépôts, les sites que vous indiquez, et GitHub pour les mises à jour. Il ne télécharge un certificat racine qu’après vous avoir montré l’adresse.',
  'Find the certificate and check it': 'Trouver le certificat et le vérifier',
  'Add it to the keychain': 'L’ajouter au trousseau',
  'Append it to the Node.js file': 'L’ajouter au fichier de Node.js',
  'Import it into each Java with <code>keytool</code>': 'L’importer dans chaque Java avec <code>keytool</code>',
  'Rebuild the bundle for Python': 'Reconstruire le fichier commun pour Python',
  'Append it to Homebrew’s <code>cert.pem</code>': 'L’ajouter au <code>cert.pem</code> de Homebrew',
  'Today everyone does it all': 'Aujourd’hui, chacun fait tout',
  'manual steps for the team': 'étapes manuelles pour l’équipe',
  'With Yakor you only check the fingerprint': 'Avec Yakor, vous vérifiez seulement l’empreinte',
  'Put the certificate in the repository': 'Mettre le certificat dans le dépôt',
  'Check the fingerprint and press Install': 'Vérifier l’empreinte et cliquer sur Installer',
  'Yakor does it': 'Yakor s’en charge',
  'steps for the same team': 'étapes pour la même équipe',
  'Do you look after the certificates at your company?': 'Vous gérez les certificats de votre entreprise\u00a0?',
  'How to set up the repository': 'Comment préparer le dépôt',
  'What if my company has no such repository?': 'Et si mon entreprise n’a pas de dépôt de ce type\u00a0?',
  'Start with a file: Yakor can install a certificate from one. The repository is plain Git with certificates in it and needs no special setup.':
    'Commencez par un fichier\u00a0: Yakor peut aussi installer un certificat de cette façon. Le dépôt est un simple dépôt Git qui contient des certificats, sans configuration particulière.',
  'Why does Safari open the site when npm fails?': 'Pourquoi Safari ouvre-t-il le site alors que npm échoue\u00a0?',
  'Safari uses the macOS keychain. Node.js, Java and Python keep their own trust lists, and your company root certificate is not on them.':
    'Safari utilise le trousseau de macOS. Node.js, Java et Python ont leurs propres listes de confiance, et le certificat racine de votre entreprise n’y figure pas.',
  'What if a corporate proxy replaces the certificates?': 'Et si un proxy d’entreprise remplace les certificats\u00a0?',
  'You get the same errors: the proxy signs sites with its own root certificate. Put that one in the repository and the tools will trust it.':
    'Vous obtenez les mêmes erreurs\u00a0: le proxy signe les sites avec son propre certificat racine. Mettez celui-ci dans le dépôt et les outils lui feront confiance.',
  'Can I just turn certificate checks off?': 'Puis-je simplement désactiver la vérification des certificats\u00a0?',
  'Then the tool will accept any site as genuine, even a fake one. Yakor keeps the checks on and adds your company certificate to them.':
    'L’outil acceptera alors n’importe quel site comme authentique, même un faux. Yakor garde la vérification active et y ajoute le certificat de votre entreprise.',
  'Do I need administrator rights?': 'Faut-il des droits d’administrateur\u00a0?',
  'Usually not: macOS only asks you to confirm the keychain change. If an administrator installed your Java, Yakor gives you the command to run.':
    'En général, non\u00a0: macOS vous demande seulement de confirmer la modification du trousseau. Si un administrateur a installé votre Java, Yakor vous donne la commande à exécuter.',
  'Where do I get the fingerprint?': 'Où trouver l’empreinte\u00a0?',
  'On your security portal, in the company wiki or from IT support. The one in the repository will not do: whoever swaps the certificate can swap that too. If there is none, a certificate from your company’s repository or a file can be installed after a warning.':
    'Sur le portail de sécurité, dans le wiki de l’entreprise ou auprès du support informatique. Celle du dépôt ne convient pas : qui remplace le certificat peut aussi la remplacer. S’il n’y en a pas, un certificat du dépôt de l’entreprise ou d’un fichier peut être installé après un avertissement.',
  'How do I know the download is genuine?': 'Comment savoir si le téléchargement est authentique\u00a0?',
  'macOS checks the developer signature and Apple’s notarization on first launch. To check yourself, run <code>spctl -a -vv /Applications/Yakor.app</code> and look for <code>Notarized Developer ID</code>.':
    'Au premier lancement, macOS vérifie la signature du développeur et l’authentification par Apple. Pour vérifier vous-même, exécutez <code>spctl -a -vv /Applications/Yakor.app</code> et cherchez <code>Notarized Developer ID</code>.',
  'What is different about Java?': 'En quoi Java est-il différent\u00a0?',
  'Keychain trust is limited to websites. Java cannot do that: it will also trust the certificate for code signing.':
    'Dans le trousseau, la confiance se limite aux sites web. Java ne sait pas le faire\u00a0: il fera aussi confiance au certificat pour la signature de code.',
  'How do I remove Yakor?': 'Comment supprimer Yakor\u00a0?',
  'In Settings, choose “Remove everything Yakor has done”, then drag the app to the Trash.':
    'Dans les réglages, choisissez «\u00a0Retirer tout ce que Yakor a fait\u00a0», puis placez l’app dans la corbeille.',
  Example: 'Exemple',
  'Genuine certificate': 'Certificat authentique',
  'Swapped one': 'Falsifié',
  'Fingerprint in the repository': 'Empreinte dans le dépôt',
  'Fingerprint on the security portal': 'Empreinte sur le portail de sécurité',
  'Fingerprints match': 'Les empreintes correspondent',
  'They differ. Cannot be installed': 'Elles diffèrent. Installation impossible',
  Install: 'Installer',
  'Install Yakor on your Mac': 'Installez Yakor sur votre Mac',
  'Connect the repository and check the fingerprint. Yakor sets up the tools.':
    'Connectez le dépôt et vérifiez l’empreinte. Yakor configure les outils.',
  'Download for Mac': 'Télécharger pour Mac',
  'Link copied': 'Lien copié',
  'Send to my Mac': 'Envoyer vers mon Mac',
  'Signed with Developer ID, notarized by Apple': 'Signée avec Developer ID, authentifiée par Apple',
  'Free and open source. For\u00a0Macs with\u00a0Apple\u00a0silicon or\u00a0Intel':
    'Gratuite et open source. Pour Mac avec puce Apple ou\u00a0Intel',
  'Make your browser, npm, Java and\u00a0Python trust company certificates':
    'Pour que le navigateur, npm, Java et Python fassent confiance aux certificats de votre entreprise',
  'An internal site won’t open, and <code>npm install</code> fails with a certificate error? Yakor takes the certificates from your company repository, adds them to the tools on your Mac and notices if they get reset.':
    'Un site interne ne s’ouvre pas et <code>npm install</code> échoue avec une erreur de certificat\u00a0? Yakor prend les certificats dans le dépôt de votre entreprise, les ajoute aux outils de votre Mac et détecte leur disparition.',
  'Code on GitHub': 'Code sur GitHub',
  'One person adds\u00a0it, everyone gets\u00a0it': 'Une personne l’ajoute, toute l’équipe le reçoit',
  'Your company issues a new certificate. The team has five developers, each with all of these tools.':
    'Votre entreprise émet un nouveau certificat. L’équipe compte cinq développeurs, chacun avec tous ces outils.',
  'Installs only what you have checked': 'N’installe que ce que vous avez vérifié',
  'Java updated and the certificates are gone?': 'Java s’est mis à jour et les certificats ont disparu\u00a0?',
  'Yakor notices, tells you what broke and fixes it with one button.':
    'Yakor s’en aperçoit, vous dit ce qui ne marche plus et le corrige d’un clic.',
  'Supported tools': 'Outils pris en charge',
  'Fix it by hand:': 'Corriger à la main\u00a0:',
  'Why you can trust it': 'Pourquoi vous pouvez lui faire confiance',
  Questions: 'Questions',
  Language: 'Langue',
  'For repository owners': 'Pour les responsables du dépôt',
  'Apache 2.0 license': 'Licence Apache 2.0',
  Security: 'Sécurité',
  'Report a problem': 'Signaler un problème',
  'How to uninstall': 'Comment désinstaller',
  'Fix npm SELF_SIGNED_CERT_IN_CHAIN on macOS': 'npm SELF_SIGNED_CERT_IN_CHAIN sur macOS\u00a0: la solution',
  'npm does not know the root certificate of your company or corporate proxy. Add it with NODE_EXTRA_CA_CERTS and keep certificate checks on.':
    'npm ne connaît pas le certificat racine de votre entreprise ou du proxy. Ajoutez-le avec NODE_EXTRA_CA_CERTS sans désactiver la vérification.',
  'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN on\u00a0a\u00a0Mac':
    'npm\u00a0: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN sur Mac',
  'npm does not know your company’s root certificate. Save it to a file and point <code>NODE_EXTRA_CA_CERTS</code> at that file.':
    'npm ne connaît pas le certificat racine de votre entreprise. Enregistrez-le dans un fichier et indiquez ce fichier dans <code>NODE_EXTRA_CA_CERTS</code>.',
  'Internal sites are signed with a company certificate. A corporate proxy may sign outside sites with its own one too, such as <code>registry.npmjs.org</code>. Safari looks for that certificate in the keychain, but Node.js keeps its own trust list.':
    'Les sites internes sont signés avec un certificat de l’entreprise. Un proxy d’entreprise peut aussi signer des sites externes, comme <code>registry.npmjs.org</code>, avec le sien. Safari cherche ce certificat dans le trousseau, mais Node.js a sa propre liste de confiance.',
  'Point Node.js at the file': 'Indiquez le fichier à Node.js',
  'Then open a new terminal window.': 'Ouvrez ensuite une nouvelle fenêtre de terminal.',
  'Check that it works': 'Vérifiez que cela fonctionne',
  'A working connection answers <code>PONG</code>.': 'Si la connexion fonctionne, la réponse est <code>PONG</code>.',
  '<strong>Ignoring extra certs.</strong> Node.js could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Ignoring extra certs.</strong> Node.js n’a pas trouvé le fichier. Vérifiez le chemin dans <code>~/.zshenv</code>.',
  '<strong>The same error.</strong> The file may still be binary: Node.js skips it without a word. Convert it to PEM as in step 1.':
    '<strong>La même erreur.</strong> Le fichier est peut-être encore binaire\u00a0: Node.js l’ignore sans rien dire. Convertissez-le en PEM comme à l’étape 1.',
  '<strong>unable to get local issuer certificate</strong> or <strong>unable to verify the first certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate</strong> ou <strong>unable to verify the first certificate.</strong> Le fichier contient un autre certificat racine, ou le site n’envoie pas son certificat intermédiaire. Dans ce second cas, c’est au responsable du site de corriger.',
  '<code>strict-ssl=false</code> and <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> remove the error and the protection with it: anyone between you and the server can swap your packages.':
    '<code>strict-ssl=false</code> et <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> suppriment l’erreur, et la protection avec elle\u00a0: toute personne située entre vous et le serveur peut remplacer vos paquets.',
  'Why it happens': 'Pourquoi cela arrive',
  'Fix it by hand': 'Corriger à la main',
  'Save the root certificate': 'Enregistrez le certificat racine',
  'Get it from your security portal or IT department. The next steps need it in PEM, the text format. This command takes both a text and a binary <code>.cer</code> file:':
    'Récupérez-le sur votre portail de sécurité ou auprès du service informatique. Les étapes suivantes le demandent au format texte PEM. Cette commande accepte un fichier <code>.cer</code> texte ou binaire\u00a0:',
  'It must match the one your company published. With the wrong root certificate, someone else can pose as any site.':
    'Elle doit correspondre à celle que votre entreprise a publiée. Avec un mauvais certificat racine, quelqu’un peut se faire passer pour n’importe quel site.',
  'If it still fails': 'Si l’erreur persiste',
  'Do not turn the checks off': 'Ne désactivez pas la vérification',
  'Or let Yakor do it': 'Ou laissez faire Yakor',
  'It adds your company certificate to Node.js, Java, Python and Homebrew at once and notices if an update resets it. A free, open source Mac app.':
    'Yakor ajoute le certificat de votre entreprise à Node.js, Java, Python et Homebrew en une fois et détecte si une mise à jour le retire. Une app Mac gratuite et open source.',
  'See how Yakor works': 'Voir comment fonctionne Yakor',
  'The same problem in other tools': 'Le même problème dans d’autres outils',
  'Commands checked: {date}': 'Commandes vérifiées le {date}',
  'Fix Java “PKIX path building failed” on macOS':
    'Java «\u00a0PKIX path building failed\u00a0» sur macOS\u00a0: la solution',
  'Maven and Gradle do not know your company root certificate. Add it to the cacerts of the right Java with keytool, and see why updates reset it.':
    'Maven et Gradle ne connaissent pas le certificat racine de votre entreprise. Ajoutez-le avec keytool au cacerts du bon Java, et à nouveau après une mise à jour.',
  'Java: PKIX path building failed on\u00a0a\u00a0Mac': 'Java\u00a0: PKIX path building failed sur Mac',
  'Java does not know your company’s root certificate. Add it to the <code>cacerts</code> file of the Java that builds your project.':
    'Java ne connaît pas le certificat racine de votre entreprise. Ajoutez-le au fichier <code>cacerts</code> du Java qui compile votre projet.',
  'Every Java has its own trust list, the <code>cacerts</code> file. By default it ignores the macOS keychain, so the site opens in Safari while Maven fails. When Java updates, the new file comes without your certificate and the error returns.':
    'Chaque Java a sa propre liste de confiance, le fichier <code>cacerts</code>. Par défaut, il ne tient pas compte du trousseau de macOS\u00a0: le site s’ouvre donc dans Safari alors que Maven échoue. Quand Java se met à jour, le nouveau fichier arrive sans votre certificat et l’erreur revient.',
  'Find the right Java': 'Trouvez le bon Java',
  'Maven and Gradle may use a different Java from your terminal. This command stores the folder of the one Maven runs on. For Gradle, put in the folder that <code>gradle -v</code> shows.':
    'Maven et Gradle utilisent parfois un autre Java que votre terminal. Cette commande mémorise le dossier de celui qu’utilise Maven. Pour Gradle, indiquez le dossier affiché par <code>gradle -v</code>.',
  'Add the certificate': 'Ajoutez le certificat',
  'The command shows the certificate and asks whether to trust it. For Java 9 and later. If an administrator owns the file, put <code>sudo</code> in front.':
    'La commande affiche le certificat et demande si vous lui faites confiance. Pour Java 9 et versions ultérieures. Si le fichier appartient à un administrateur, faites précéder la commande de <code>sudo</code>.',
  'Maven remembers a failed download, hence <code>-U</code>. For Gradle, run <code>gradle --stop</code> first.':
    'Maven garde en mémoire un téléchargement échoué, d’où <code>-U</code>. Avec Gradle, exécutez d’abord <code>gradle --stop</code>.',
  '<strong>The same error.</strong> The build runs on another Java, such as the one chosen in your IDE. Put its folder in <code>JAVA_DIR</code> and repeat step 4.':
    '<strong>La même erreur.</strong> La compilation utilise un autre Java, par exemple celui choisi dans votre IDE. Mettez son dossier dans <code>JAVA_DIR</code> et répétez l’étape 4.',
  '<strong>The error is back after an update.</strong> The <code>cacerts</code> file was replaced. Repeat steps 3 and 4.':
    '<strong>L’erreur est revenue après une mise à jour.</strong> Le fichier <code>cacerts</code> a été remplacé. Répétez les étapes 3 et 4.',
  '<strong>Keep in mind:</strong> Java will also trust a certificate in <code>cacerts</code> for code signing. It cannot be limited to websites there.':
    '<strong>À savoir\u00a0:</strong> Java fera aussi confiance à un certificat de <code>cacerts</code> pour la signature de code. Il est impossible d’y limiter cette confiance aux sites web.',
  '<code>maven.wagon.http.ssl.insecure=true</code> and code that accepts any certificate remove the error and the protection with it: anyone between you and the server can swap your libraries.':
    '<code>maven.wagon.http.ssl.insecure=true</code> et le code qui accepte n’importe quel certificat suppriment l’erreur, et la protection avec elle\u00a0: toute personne située entre vous et le serveur peut remplacer vos bibliothèques.',
  'Fix Python CERTIFICATE_VERIFY_FAILED on macOS': 'Python CERTIFICATE_VERIFY_FAILED sur macOS\u00a0: la solution',
  'requests does not know the root certificate of your company or corporate proxy. Build one bundle with certifi, set REQUESTS_CA_BUNDLE, keep checks on.':
    'requests ne connaît pas le certificat racine de votre entreprise ou du proxy. Créez un fichier commun avec certifi et indiquez-le dans REQUESTS_CA_BUNDLE.',
  'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED on\u00a0a\u00a0Mac':
    'Python\u00a0: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED sur Mac',
  'The <code>requests</code> library does not know your company’s root certificate. Build a file with that certificate and the usual ones, and set it in <code>REQUESTS_CA_BUNDLE</code>.':
    'La bibliothèque <code>requests</code> ne connaît pas le certificat racine de votre entreprise. Créez un fichier avec ce certificat et les certificats habituels, puis indiquez-le dans <code>REQUESTS_CA_BUNDLE</code>.',
  'Internal sites are signed with a company certificate, and a corporate proxy may sign outside sites with its own. <code>requests</code> takes its trust list from the <code>certifi</code> package and ignores the macOS keychain. So the site opens in Safari while the script fails.':
    'Les sites internes sont signés avec un certificat de l’entreprise, et un proxy d’entreprise peut signer des sites externes avec le sien. <code>requests</code> prend sa liste de confiance dans le paquet <code>certifi</code> et ne tient pas compte du trousseau de macOS. Le site s’ouvre donc dans Safari alors que le script échoue.',
  'Build the bundle': 'Créez le fichier commun',
  'Run this where <code>requests</code> is installed, such as your virtual environment. The company certificate alone is not enough: <code>requests</code> would stop opening public sites. Repeat the command after you update <code>certifi</code>.':
    'Exécutez ceci là où <code>requests</code> est installé, par exemple dans votre environnement virtuel. Le certificat de l’entreprise seul ne suffit pas\u00a0: <code>requests</code> n’ouvrirait plus les sites publics. Répétez la commande après une mise à jour de <code>certifi</code>.',
  'Point Python at the file': 'Indiquez le fichier à Python',
  'The second line is for <code>urllib</code>, <code>httpx</code> and <code>aiohttp</code>. In the Python that ships with macOS, <code>urllib</code> ignores it. Then open a new terminal window.':
    'La deuxième ligne sert à <code>urllib</code>, <code>httpx</code> et <code>aiohttp</code>. Dans le Python fourni avec macOS, <code>urllib</code> l’ignore. Ouvrez ensuite une nouvelle fenêtre de terminal.',
  'Use the address of your own internal site.': 'Utilisez l’adresse de votre propre site interne.',
  '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> n’a pas trouvé le fichier. Vérifiez le chemin dans <code>~/.zshenv</code>.',
  '<strong>unable to get local issuer certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate.</strong> Le fichier contient un autre certificat racine, ou le site n’envoie pas son certificat intermédiaire. Dans ce second cas, c’est au responsable du site de corriger.',
  '<strong>Missing Authority Key Identifier.</strong> Recent Python versions check certificates more strictly. The site’s owner has to reissue its certificate.':
    '<strong>Missing Authority Key Identifier.</strong> Les versions récentes de Python vérifient les certificats plus strictement. Le responsable du site doit réémettre son certificat.',
  '<code>verify=False</code> removes the error and the protection with it: anyone between you and the server can read and change the traffic, passwords included.':
    '<code>verify=False</code> supprime l’erreur, et la protection avec elle\u00a0: toute personne située entre vous et le serveur peut lire et modifier le trafic, mots de passe compris.',
  'In Python it sets up <code>requests</code> and the AWS CLI. Other libraries still need <code>SSL_CERT_FILE</code>.':
    'Pour Python, Yakor configure <code>requests</code> et l’AWS CLI. Les autres bibliothèques ont toujours besoin de <code>SSL_CERT_FILE</code>.',
  // До первого выпуска, см. RELEASED в site/parts.mjs
  'Coming soon. Follow on GitHub': 'Bientôt. Suivre sur GitHub',
  'The first release is on its way': 'La première version est en préparation',
  'When can I download Yakor?': 'Quand pourrai-je télécharger Yakor\u00a0?',
  'The first release is on its way. It will appear on GitHub, signed with Developer ID and notarized by Apple. To hear about it, open the repository and choose Watch, Custom, Releases.':
    'La première version est en préparation. Elle paraîtra sur GitHub, signée avec Developer ID et authentifiée par Apple. Pour en être informé, ouvrez le dépôt et choisissez Watch, Custom, Releases.',
  'Yakor is coming soon': 'Yakor arrive bientôt',
  'The first release will appear on GitHub. You can already read the code there.':
    'La première version paraîtra sur GitHub. Le code y est déjà consultable.',
  'Soon Yakor will do it for you': 'Bientôt, Yakor le fera pour vous',
};
