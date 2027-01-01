// Ключ — английская фраза из кода страниц. Разметка в переводе та же, длина может отличаться.
export default {
  'Yakor: company certificates for npm, Java and Python': 'Yakor: Firmenzertifikate für npm, Java und Python',
  'npm fails with SELF_SIGNED_CERT_IN_CHAIN while Safari works? Yakor adds your company root certificates to Node.js, Java, Python and Homebrew on macOS.':
    'npm meldet SELF_SIGNED_CERT_IN_CHAIN, aber Safari funktioniert? Yakor trägt die Stammzertifikate Ihrer Firma in Node.js, Java, Python und Homebrew ein.',
  'Yakor window: Java 21 does not trust the company certificates, with a Fix button':
    'Yakor-Fenster: Java 21 vertraut den Firmenzertifikaten nicht, daneben eine Taste zum Beheben',
  Keychain: 'Schlüsselbund',
  'npm, npx, bundlers': 'npm, npx, Bundler',
  Tool: 'Tool',
  'Yakor added the company certificate': 'Yakor hat das Firmenzertifikat hinzugefügt',
  'Connect the repository': 'Repository verbinden',
  'GitHub, Bitbucket or your own server. Yakor reads it with your Git and asks for no passwords.':
    'GitHub, Bitbucket oder Ihr eigener Server. Yakor liest es mit Ihrem Git und fragt nicht nach Passwörtern.',
  'Check the fingerprint': 'Fingerabdruck prüfen',
  'Paste it from your security portal: if the certificate was swapped, Yakor will notice. If macOS already trusts it, just press Install.':
    'Fügen Sie ihn aus dem Sicherheitsportal ein: Wurde das Zertifikat ausgetauscht, merkt Yakor das. Vertraut macOS ihm bereits, klicken Sie einfach auf „Installieren“.',
  'Get back to work': 'Weiterarbeiten',
  'Yakor adds the certificate to every tool and checks every hour that it is still there.':
    'Yakor trägt das Zertifikat in jedes Tool ein und prüft stündlich, ob es noch da ist.',
  'Trust for websites only': 'Vertrauen nur für Websites',
  'Its own file and <code>NODE_EXTRA_CA_CERTS</code>': 'Eigene Datei und <code>NODE_EXTRA_CA_CERTS</code>',
  'An entry in the <code>cacerts</code> of each Java it can change without a password':
    'Eintrag in <code>cacerts</code> jeder Java-Version, die sich ohne Passwort ändern lässt',
  'One bundle: macOS and company roots': 'Eine gemeinsame Datei: Stammzertifikate von macOS und Firma',
  'Turns on the keychain': 'Aktiviert die Nutzung des Schlüsselbunds',
  'Extends <code>cert.pem</code>': 'Ergänzt <code>cert.pem</code>',
  'What starts working': 'Was danach funktioniert',
  'What Yakor does': 'Was Yakor tut',
  'Open source': 'Offener Quellcode',
  'Read for yourself exactly what Yakor changes on your Mac.': 'Lesen Sie selbst nach, was Yakor auf Ihrem Mac ändert.',
  'Everything can be undone': 'Alles lässt sich rückgängig machen',
  'Every certificate change can be undone. One button in Settings removes everything Yakor added.':
    'Jede Änderung an Zertifikaten lässt sich zurücknehmen. Eine Taste in den Einstellungen entfernt alles, was Yakor hinzugefügt hat.',
  'Leaves the rest alone': 'Lässt alles andere in Ruhe',
  'Certificates from your IT department and your own settings stay in place.':
    'Zertifikate Ihrer IT-Abteilung und Ihre eigenen Einstellungen bleiben unverändert.',
  'Collects no analytics': 'Sammelt keine Nutzungsdaten',
  'It contacts your repositories, the sites you enter, and GitHub for updates. It downloads a root certificate only after showing you the address.':
    'Yakor verbindet sich mit Ihren Repositorys, den von Ihnen angegebenen Websites und für Updates mit GitHub. Ein Root-Zertifikat lädt Yakor erst, nachdem es Ihnen die Adresse gezeigt hat.',
  'Find the certificate and check it': 'Zertifikat finden und prüfen',
  'Add it to the keychain': 'Zum Schlüsselbund hinzufügen',
  'Append it to the Node.js file': 'An die Datei für Node.js anhängen',
  'Import it into each Java with <code>keytool</code>': 'Mit <code>keytool</code> in jede Java-Version importieren',
  'Rebuild the bundle for Python': 'Die gemeinsame Datei für Python neu erstellen',
  'Append it to Homebrew’s <code>cert.pem</code>': 'An <code>cert.pem</code> von Homebrew anhängen',
  'Today everyone does it all': 'Heute macht jeder alles selbst',
  'manual steps for the team': 'Handgriffe für das ganze Team',
  'With Yakor you only check the fingerprint': 'Mit Yakor prüfen Sie nur den Fingerabdruck',
  'Put the certificate in the repository': 'Zertifikat ins Repository legen',
  'Check the fingerprint and press Install': 'Fingerabdruck prüfen und auf „Installieren“ klicken',
  'Yakor does it': 'Das macht Yakor',
  'steps for the same team': 'Schritte für dasselbe Team',
  'Do you look after the certificates at your company?': 'Sind Sie in Ihrer Firma für die Zertifikate zuständig?',
  'How to set up the repository': 'So richten Sie das Repository ein',
  'What if my company has no such repository?': 'Und wenn meine Firma kein solches Repository hat?',
  'Start with a file: Yakor can install a certificate from one. The repository is plain Git with certificates in it and needs no special setup.':
    'Beginnen Sie mit einer Datei: Yakor kann ein Zertifikat auch daraus installieren. Das Repository ist ein gewöhnliches Git-Repository mit Zertifikaten und muss nicht besonders eingerichtet werden.',
  'Why does Safari open the site when npm fails?': 'Warum öffnet Safari die Website, während npm scheitert?',
  'Safari uses the macOS keychain. Node.js, Java and Python keep their own trust lists, and your company root certificate is not on them.':
    'Safari nutzt den Schlüsselbund von macOS. Node.js, Java und Python führen eigene Vertrauenslisten, und dort fehlt das Stammzertifikat Ihrer Firma.',
  'What if a corporate proxy replaces the certificates?': 'Was, wenn ein Firmen-Proxy die Zertifikate ersetzt?',
  'You get the same errors: the proxy signs sites with its own root certificate. Put that one in the repository and the tools will trust it.':
    'Dann sehen Sie dieselben Fehler: Der Proxy signiert Websites mit seinem eigenen Stammzertifikat. Legen Sie dieses ins Repository, dann vertrauen ihm die Tools.',
  'Can I just turn certificate checks off?': 'Kann ich die Zertifikatsprüfung nicht einfach abschalten?',
  'Then the tool will accept any site as genuine, even a fake one. Yakor keeps the checks on and adds your company certificate to them.':
    'Dann hält das Tool jede Website für echt, auch eine gefälschte. Yakor lässt die Prüfung an und ergänzt sie um das Zertifikat Ihrer Firma.',
  'Do I need administrator rights?': 'Brauche ich Administratorrechte?',
  'Usually not: macOS only asks you to confirm the keychain change. If an administrator installed your Java, Yakor gives you the command to run.':
    'Meist nicht: macOS bittet Sie nur, die Änderung am Schlüsselbund zu bestätigen. Hat ein Administrator Ihr Java installiert, zeigt Yakor Ihnen den Befehl, den Sie ausführen müssen.',
  'Where do I get the fingerprint?': 'Woher bekomme ich den Fingerabdruck?',
  'On your security portal, in the company wiki or from IT support. The one in the repository will not do: whoever swaps the certificate can swap that too. If there is none, a certificate from your company’s repository or a file can be installed after a warning.':
    'Im Sicherheitsportal, im Firmen-Wiki oder beim IT-Support. Der aus dem Repository taugt nicht: Wer das Zertifikat austauscht, kann auch ihn austauschen. Gibt es keinen, lässt sich ein Zertifikat aus dem Firmen-Repository oder einer Datei nach einer Warnung installieren.',
  'How do I know the download is genuine?': 'Woran erkenne ich, dass der Download echt ist?',
  'macOS checks the developer signature and Apple’s notarization on first launch. To check yourself, run <code>spctl -a -vv /Applications/Yakor.app</code> and look for <code>Notarized Developer ID</code>.':
    'macOS prüft beim ersten Start die Signatur des Entwicklers und die Beglaubigung durch Apple. Selbst prüfen Sie das mit <code>spctl -a -vv /Applications/Yakor.app</code>: In der Ausgabe muss <code>Notarized Developer ID</code> stehen.',
  'What is different about Java?': 'Was ist bei Java anders?',
  'Keychain trust is limited to websites. Java cannot do that: it will also trust the certificate for code signing.':
    'Im Schlüsselbund gilt das Vertrauen nur für Websites. Java kann das nicht einschränken: Es vertraut dem Zertifikat auch bei signiertem Code.',
  'How do I remove Yakor?': 'Wie entferne ich Yakor?',
  'In Settings, choose “Remove everything Yakor has done”, then drag the app to the Trash.':
    'Wählen Sie in den Einstellungen „Alles entfernen, was Yakor gemacht hat“ und ziehen Sie die App dann in den Papierkorb.',
  Example: 'Beispiel',
  'Genuine certificate': 'Echtes Zertifikat',
  'Swapped one': 'Gefälschtes',
  'Fingerprint in the repository': 'Fingerabdruck im Repository',
  'Fingerprint on the security portal': 'Fingerabdruck im Sicherheitsportal',
  'Fingerprints match': 'Fingerabdrücke stimmen überein',
  'They differ. Cannot be installed': 'Fingerabdrücke weichen ab. Installation nicht möglich',
  Install: 'Installieren',
  'Install Yakor on your Mac': 'Yakor auf Ihrem Mac installieren',
  'Connect the repository and check the fingerprint. Yakor sets up the tools.':
    'Verbinden Sie das Repository und prüfen Sie den Fingerabdruck. Yakor richtet die Tools ein.',
  'Download for Mac': 'Für Mac laden',
  'Link copied': 'Link kopiert',
  'Send to my Mac': 'An meinen Mac senden',
  'Signed with Developer ID, notarized by Apple': 'Mit Developer ID signiert, von Apple beglaubigt',
  'Free and open source. For\u00a0Macs with\u00a0Apple\u00a0silicon or\u00a0Intel':
    'Kostenlos und quelloffen. Für Macs mit\u00a0Apple\u00a0Chip oder\u00a0Intel',
  'Make your browser, npm, Java and\u00a0Python trust company certificates':
    'Damit Browser, npm, Java und Python Ihren Firmenzertifikaten vertrauen',
  'An internal site won’t open, and <code>npm install</code> fails with a certificate error? Yakor takes the certificates from your company repository, adds them to the tools on your Mac and notices if they get reset.':
    'Eine interne Website öffnet sich nicht, und <code>npm install</code> bricht mit einem Zertifikatsfehler ab? Yakor holt die Zertifikate aus dem Repository Ihrer Firma, trägt sie in die Tools auf Ihrem Mac ein und merkt, wenn sie verloren gehen.',
  'Code on GitHub': 'Code auf GitHub',
  'One person adds\u00a0it, everyone gets\u00a0it': 'Einer fügt es hinzu, alle bekommen es',
  'Your company issues a new certificate. The team has five developers, each with all of these tools.':
    'Ihre Firma stellt ein neues Zertifikat aus. Im Team sind fünf Entwickler, jeder mit all diesen Tools.',
  'Installs only what you have checked': 'Installiert nur, was Sie geprüft haben',
  'Java updated and the certificates are gone?': 'Java aktualisiert, Zertifikate weg?',
  'Yakor notices, tells you what broke and fixes it with one button.':
    'Yakor merkt es, sagt Ihnen, was nicht mehr geht, und behebt es mit einer Taste.',
  'Supported tools': 'Unterstützte Tools',
  'Fix it by hand:': 'Von Hand beheben:',
  'Why you can trust it': 'Warum Sie Yakor vertrauen können',
  Questions: 'Fragen',
  Language: 'Sprache',
  'For repository owners': 'Für Repository-Verantwortliche',
  'Apache 2.0 license': 'Apache-2.0-Lizenz',
  Security: 'Sicherheit',
  'Report a problem': 'Problem melden',
  'How to uninstall': 'Deinstallieren',
  'Fix npm SELF_SIGNED_CERT_IN_CHAIN on macOS': 'npm-Fehler SELF_SIGNED_CERT_IN_CHAIN am Mac beheben',
  'npm does not know the root certificate of your company or corporate proxy. Add it with NODE_EXTRA_CA_CERTS and keep certificate checks on.':
    'npm kennt das Stammzertifikat Ihrer Firma oder des Proxys nicht. Tragen Sie es mit NODE_EXTRA_CA_CERTS ein und lassen Sie die Prüfung an.',
  'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN on\u00a0a\u00a0Mac':
    'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN auf dem Mac',
  'npm does not know your company’s root certificate. Save it to a file and point <code>NODE_EXTRA_CA_CERTS</code> at that file.':
    'npm kennt das Stammzertifikat Ihrer Firma nicht. Speichern Sie es in einer Datei und geben Sie diese in <code>NODE_EXTRA_CA_CERTS</code> an.',
  'Internal sites are signed with a company certificate. A corporate proxy may sign outside sites with its own one too, such as <code>registry.npmjs.org</code>. Safari looks for that certificate in the keychain, but Node.js keeps its own trust list.':
    'Interne Websites sind mit einem Firmenzertifikat signiert. Ein Firmen-Proxy signiert manchmal auch externe Websites wie <code>registry.npmjs.org</code> mit seinem eigenen. Safari sucht dieses Zertifikat im Schlüsselbund, Node.js führt dagegen eine eigene Vertrauensliste.',
  'Point Node.js at the file': 'Datei für Node.js angeben',
  'Then open a new terminal window.': 'Öffnen Sie danach ein neues Terminalfenster.',
  'Check that it works': 'Prüfen, ob es funktioniert',
  'A working connection answers <code>PONG</code>.': 'Klappt die Verbindung, lautet die Antwort <code>PONG</code>.',
  '<strong>Ignoring extra certs.</strong> Node.js could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Ignoring extra certs.</strong> Node.js hat die Datei nicht gefunden. Prüfen Sie den Pfad in <code>~/.zshenv</code>.',
  '<strong>The same error.</strong> The file may still be binary: Node.js skips it without a word. Convert it to PEM as in step 1.':
    '<strong>Derselbe Fehler.</strong> Vielleicht ist die Datei noch binär: Node.js überspringt sie dann ohne Meldung. Wandeln Sie sie wie in Schritt 1 in PEM um.',
  '<strong>unable to get local issuer certificate</strong> or <strong>unable to verify the first certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate</strong> oder <strong>unable to verify the first certificate.</strong> Die Datei enthält ein anderes Stammzertifikat, oder die Website sendet ihr Zwischenzertifikat nicht mit. Letzteres muss ihr Betreiber beheben.',
  '<code>strict-ssl=false</code> and <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> remove the error and the protection with it: anyone between you and the server can swap your packages.':
    '<code>strict-ssl=false</code> und <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> beseitigen den Fehler und mit ihm den Schutz: Jeder zwischen Ihnen und dem Server kann Ihre Pakete austauschen.',
  'Why it happens': 'Warum das passiert',
  'Fix it by hand': 'Von Hand beheben',
  'Save the root certificate': 'Stammzertifikat speichern',
  'Get it from your security portal or IT department. The next steps need it in PEM, the text format. This command takes both a text and a binary <code>.cer</code> file:':
    'Sie bekommen es im Sicherheitsportal oder von der IT-Abteilung. Die nächsten Schritte brauchen es als PEM, also im Textformat. Dieser Befehl nimmt sowohl eine Textdatei als auch eine binäre <code>.cer</code>-Datei:',
  'It must match the one your company published. With the wrong root certificate, someone else can pose as any site.':
    'Er muss mit dem übereinstimmen, den Ihre Firma veröffentlicht hat. Mit einem falschen Stammzertifikat kann sich jemand als beliebige Website ausgeben.',
  'If it still fails': 'Falls es weiterhin nicht klappt',
  'Do not turn the checks off': 'Schalten Sie die Prüfung nicht ab',
  'Or let Yakor do it': 'Oder überlassen Sie es Yakor',
  'It adds your company certificate to Node.js, Java, Python and Homebrew at once and notices if an update resets it. A free, open source Mac app.':
    'Yakor trägt das Firmenzertifikat auf einmal in Node.js, Java, Python und Homebrew ein und merkt, wenn ein Update es entfernt. Eine kostenlose, quelloffene App für den Mac.',
  'See how Yakor works': 'So funktioniert Yakor',
  'The same problem in other tools': 'Dasselbe Problem in anderen Tools',
  'Commands checked: {date}': 'Befehle geprüft am {date}',
  'Fix Java “PKIX path building failed” on macOS': 'Java-Fehler „PKIX path building failed“ am Mac beheben',
  'Maven and Gradle do not know your company root certificate. Add it to the cacerts of the right Java with keytool, and see why updates reset it.':
    'Maven und Gradle kennen das Stammzertifikat Ihrer Firma nicht. So tragen Sie es mit keytool in die cacerts der richtigen Java-Version ein.',
  'Java: PKIX path building failed on\u00a0a\u00a0Mac': 'Java: PKIX path building failed auf dem Mac',
  'Java does not know your company’s root certificate. Add it to the <code>cacerts</code> file of the Java that builds your project.':
    'Java kennt das Stammzertifikat Ihrer Firma nicht. Tragen Sie es in die Datei <code>cacerts</code> der Java-Version ein, die Ihr Projekt baut.',
  'Every Java has its own trust list, the <code>cacerts</code> file. By default it ignores the macOS keychain, so the site opens in Safari while Maven fails. When Java updates, the new file comes without your certificate and the error returns.':
    'Jede Java-Version hat ihre eigene Vertrauensliste, die Datei <code>cacerts</code>. Den Schlüsselbund von macOS beachtet Java standardmäßig nicht, deshalb öffnet Safari die Website, während Maven scheitert. Bei einem Java-Update kommt die neue Datei ohne Ihr Zertifikat, und der Fehler ist wieder da.',
  'Find the right Java': 'Die richtige Java-Version finden',
  'Maven and Gradle may use a different Java from your terminal. This command stores the folder of the one Maven runs on. For Gradle, put in the folder that <code>gradle -v</code> shows.':
    'Maven und Gradle nutzen womöglich eine andere Java-Version als Ihr Terminal. Dieser Befehl merkt sich den Ordner der Version, mit der Maven läuft. Für Gradle setzen Sie den Ordner aus <code>gradle -v</code> ein.',
  'Add the certificate': 'Zertifikat hinzufügen',
  'The command shows the certificate and asks whether to trust it. For Java 9 and later. If an administrator owns the file, put <code>sudo</code> in front.':
    'Der Befehl zeigt das Zertifikat und fragt, ob Sie ihm vertrauen. Für Java 9 und neuer. Gehört die Datei einem Administrator, stellen Sie dem Befehl <code>sudo</code> voran.',
  'Maven remembers a failed download, hence <code>-U</code>. For Gradle, run <code>gradle --stop</code> first.':
    'Maven merkt sich einen fehlgeschlagenen Download, daher <code>-U</code>. Bei Gradle führen Sie zuerst <code>gradle --stop</code> aus.',
  '<strong>The same error.</strong> The build runs on another Java, such as the one chosen in your IDE. Put its folder in <code>JAVA_DIR</code> and repeat step 4.':
    '<strong>Derselbe Fehler.</strong> Der Build läuft mit einer anderen Java-Version, zum Beispiel der in Ihrer IDE gewählten. Setzen Sie deren Ordner in <code>JAVA_DIR</code> und wiederholen Sie Schritt 4.',
  '<strong>The error is back after an update.</strong> The <code>cacerts</code> file was replaced. Repeat steps 3 and 4.':
    '<strong>Nach einem Update ist der Fehler wieder da.</strong> Die Datei <code>cacerts</code> wurde ersetzt. Wiederholen Sie die Schritte 3 und 4.',
  '<strong>Keep in mind:</strong> Java will also trust a certificate in <code>cacerts</code> for code signing. It cannot be limited to websites there.':
    '<strong>Beachten Sie:</strong> Einem Zertifikat in <code>cacerts</code> vertraut Java auch bei signiertem Code. Auf Websites beschränken lässt es sich dort nicht.',
  '<code>maven.wagon.http.ssl.insecure=true</code> and code that accepts any certificate remove the error and the protection with it: anyone between you and the server can swap your libraries.':
    '<code>maven.wagon.http.ssl.insecure=true</code> und Code, der jedes Zertifikat annimmt, beseitigen den Fehler und mit ihm den Schutz: Jeder zwischen Ihnen und dem Server kann Ihre Bibliotheken austauschen.',
  'Fix Python CERTIFICATE_VERIFY_FAILED on macOS': 'Python-Fehler CERTIFICATE_VERIFY_FAILED am Mac beheben',
  'requests does not know the root certificate of your company or corporate proxy. Build one bundle with certifi, set REQUESTS_CA_BUNDLE, keep checks on.':
    'requests kennt das Stammzertifikat Ihrer Firma oder des Proxys nicht. Erstellen Sie mit certifi eine Datei für REQUESTS_CA_BUNDLE, die Prüfung bleibt an.',
  'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED on\u00a0a\u00a0Mac':
    'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED auf dem Mac',
  'The <code>requests</code> library does not know your company’s root certificate. Build a file with that certificate and the usual ones, and set it in <code>REQUESTS_CA_BUNDLE</code>.':
    'Die Bibliothek <code>requests</code> kennt das Stammzertifikat Ihrer Firma nicht. Erstellen Sie eine Datei mit diesem und den üblichen Zertifikaten und geben Sie sie in <code>REQUESTS_CA_BUNDLE</code> an.',
  'Internal sites are signed with a company certificate, and a corporate proxy may sign outside sites with its own. <code>requests</code> takes its trust list from the <code>certifi</code> package and ignores the macOS keychain. So the site opens in Safari while the script fails.':
    'Interne Websites sind mit einem Firmenzertifikat signiert, und ein Firmen-Proxy signiert manchmal auch externe Websites mit seinem eigenen. <code>requests</code> nimmt die Vertrauensliste aus dem Paket <code>certifi</code> und beachtet den Schlüsselbund von macOS nicht. Deshalb öffnet Safari die Website, während das Skript scheitert.',
  'Build the bundle': 'Die gemeinsame Datei erstellen',
  'Run this where <code>requests</code> is installed, such as your virtual environment. The company certificate alone is not enough: <code>requests</code> would stop opening public sites. Repeat the command after you update <code>certifi</code>.':
    'Führen Sie das dort aus, wo <code>requests</code> installiert ist, etwa in Ihrer virtuellen Umgebung. Das Firmenzertifikat allein genügt nicht: <code>requests</code> würde öffentliche Websites nicht mehr öffnen. Wiederholen Sie den Befehl, wenn Sie <code>certifi</code> aktualisiert haben.',
  'Point Python at the file': 'Datei für Python angeben',
  'The second line is for <code>urllib</code>, <code>httpx</code> and <code>aiohttp</code>. In the Python that ships with macOS, <code>urllib</code> ignores it. Then open a new terminal window.':
    'Die zweite Zeile ist für <code>urllib</code>, <code>httpx</code> und <code>aiohttp</code>. In der mit macOS gelieferten Python-Version ignoriert <code>urllib</code> diese Zeile. Öffnen Sie danach ein neues Terminalfenster.',
  'Use the address of your own internal site.': 'Setzen Sie die Adresse Ihrer eigenen internen Website ein.',
  '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> hat die Datei nicht gefunden. Prüfen Sie den Pfad in <code>~/.zshenv</code>.',
  '<strong>unable to get local issuer certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate.</strong> Die Datei enthält ein anderes Stammzertifikat, oder die Website sendet ihr Zwischenzertifikat nicht mit. Letzteres muss ihr Betreiber beheben.',
  '<strong>Missing Authority Key Identifier.</strong> Recent Python versions check certificates more strictly. The site’s owner has to reissue its certificate.':
    '<strong>Missing Authority Key Identifier.</strong> Neuere Python-Versionen prüfen Zertifikate strenger. Der Betreiber der Website muss ihr Zertifikat neu ausstellen.',
  '<code>verify=False</code> removes the error and the protection with it: anyone between you and the server can read and change the traffic, passwords included.':
    '<code>verify=False</code> beseitigt den Fehler und mit ihm den Schutz: Jeder zwischen Ihnen und dem Server kann den Datenverkehr lesen und ändern, auch Passwörter.',
  'In Python it sets up <code>requests</code> and the AWS CLI. Other libraries still need <code>SSL_CERT_FILE</code>.':
    'Für Python richtet Yakor <code>requests</code> und die AWS CLI ein. Andere Bibliotheken brauchen weiterhin <code>SSL_CERT_FILE</code>.',
  // До первого выпуска, см. RELEASED в site/parts.mjs
  'Coming soon. Follow on GitHub': 'Bald da. Auf GitHub folgen',
  'The first release is on its way': 'Die erste Version ist in Arbeit',
  'When can I download Yakor?': 'Wann kann ich Yakor herunterladen?',
  'The first release is on its way. It will appear on GitHub, signed with Developer ID and notarized by Apple. To hear about it, open the repository and choose Watch, Custom, Releases.':
    'Die erste Version ist in Arbeit. Sie erscheint auf GitHub, mit Developer ID signiert und von Apple beglaubigt. Um davon zu erfahren, öffnen Sie das Repository und wählen Sie Watch, Custom, Releases.',
  'Yakor is coming soon': 'Yakor kommt bald',
  'The first release will appear on GitHub. You can already read the code there.':
    'Die erste Version erscheint auf GitHub. Den Code können Sie dort schon jetzt lesen.',
  'Soon Yakor will do it for you': 'Bald übernimmt das Yakor',
};
