// Ключ — английская фраза из кода страниц. Разметка в переводе та же, длина может отличаться.
export default {
  'Yakor: company certificates for npm, Java and Python': 'Yakor: certificados de empresa para npm, Java y Python',
  'npm fails with SELF_SIGNED_CERT_IN_CHAIN while Safari works? Yakor adds your company root certificates to Node.js, Java, Python and Homebrew on macOS.':
    '¿npm falla con SELF_SIGNED_CERT_IN_CHAIN y Safari funciona? Yakor añade los certificados raíz de tu empresa a Node.js, Java, Python y Homebrew en macOS.',
  'Yakor window: Java 21 does not trust the company certificates, with a Fix button':
    'Ventana de Yakor: Java 21 no confía en los certificados de la empresa, con un botón para corregirlo',
  Keychain: 'Llavero',
  'npm, npx, bundlers': 'npm, npx, bundlers',
  Tool: 'Herramienta',
  'Yakor added the company certificate': 'Yakor añadió el certificado de la empresa',
  'Connect the repository': 'Conecta el repositorio',
  'GitHub, Bitbucket or your own server. Yakor reads it with your Git and asks for no passwords.':
    'GitHub, Bitbucket o tu propio servidor. Yakor lo lee con tu Git y no pide contraseñas.',
  'Check the fingerprint': 'Comprueba la huella',
  'Paste it from your security portal: if the certificate was swapped, Yakor will notice. If macOS already trusts it, just press Install.':
    'Pégala desde el portal de seguridad: si cambiaron el certificado, Yakor lo notará. Si macOS ya confía en él, solo pulsa «Instalar».',
  'Get back to work': 'Sigue trabajando',
  'Yakor adds the certificate to every tool and checks every hour that it is still there.':
    'Yakor añade el certificado a cada herramienta y comprueba cada hora que siga ahí.',
  'Trust for websites only': 'Confianza solo para sitios web',
  'Its own file and <code>NODE_EXTRA_CA_CERTS</code>': 'Su propio archivo y <code>NODE_EXTRA_CA_CERTS</code>',
  'An entry in the <code>cacerts</code> of each Java it can change without a password':
    'Una entrada en el <code>cacerts</code> de cada Java que se pueda cambiar sin contraseña',
  'One bundle: macOS and company roots': 'Un archivo común: raíces de macOS y de la empresa',
  'Turns on the keychain': 'Activa el uso del llavero',
  'Extends <code>cert.pem</code>': 'Amplía <code>cert.pem</code>',
  'What starts working': 'Qué empieza a funcionar',
  'What Yakor does': 'Qué hace Yakor',
  'Open source': 'Código abierto',
  'Read for yourself exactly what Yakor changes on your Mac.': 'Lee tú mismo qué cambia exactamente Yakor en tu Mac.',
  'Everything can be undone': 'Todo se puede deshacer',
  'Every certificate change can be undone. One button in Settings removes everything Yakor added.':
    'Cada cambio de certificados se puede deshacer. Un botón en Ajustes elimina todo lo que añadió Yakor.',
  'Leaves the rest alone': 'No toca lo demás',
  'Certificates from your IT department and your own settings stay in place.':
    'Los certificados de tu departamento de TI y tus propios ajustes se quedan como están.',
  'Collects no analytics': 'No recopila datos de uso',
  'It contacts your repositories, the sites you enter, and GitHub for updates. It downloads a root certificate only after showing you the address.':
    'Se conecta a tus repositorios, a los sitios que indicas y a GitHub para buscar actualizaciones. Solo descarga un certificado raíz después de mostrarte la dirección.',
  'Find the certificate and check it': 'Buscar el certificado y comprobarlo',
  'Add it to the keychain': 'Añadirlo al llavero',
  'Append it to the Node.js file': 'Añadirlo al archivo de Node.js',
  'Import it into each Java with <code>keytool</code>': 'Importarlo en cada Java con <code>keytool</code>',
  'Rebuild the bundle for Python': 'Rehacer el archivo común para Python',
  'Append it to Homebrew’s <code>cert.pem</code>': 'Añadirlo al <code>cert.pem</code> de Homebrew',
  'Today everyone does it all': 'Hoy cada persona lo hace todo',
  'manual steps for the team': 'pasos manuales para el equipo',
  'With Yakor you only check the fingerprint': 'Con Yakor solo compruebas la huella',
  'Put the certificate in the repository': 'Poner el certificado en el repositorio',
  'Check the fingerprint and press Install': 'Comprobar la huella y pulsar Instalar',
  'Yakor does it': 'Lo hace Yakor',
  'steps for the same team': 'pasos para el mismo equipo',
  'Do you look after the certificates at your company?': '¿Te encargas de los certificados en tu empresa?',
  'How to set up the repository': 'Cómo preparar el repositorio',
  'What if my company has no such repository?': '¿Y si mi empresa no tiene un repositorio así?',
  'Start with a file: Yakor can install a certificate from one. The repository is plain Git with certificates in it and needs no special setup.':
    'Empieza con un archivo: Yakor también puede instalar un certificado desde él. El repositorio es un Git normal con certificados y no necesita ninguna configuración especial.',
  'Why does Safari open the site when npm fails?': '¿Por qué Safari abre el sitio y npm falla?',
  'Safari uses the macOS keychain. Node.js, Java and Python keep their own trust lists, and your company root certificate is not on them.':
    'Safari usa el llavero de macOS. Node.js, Java y Python tienen sus propias listas de confianza, y el certificado raíz de tu empresa no está en ellas.',
  'What if a corporate proxy replaces the certificates?': '¿Y si un proxy corporativo sustituye los certificados?',
  'You get the same errors: the proxy signs sites with its own root certificate. Put that one in the repository and the tools will trust it.':
    'Verás los mismos errores: el proxy firma los sitios con su propio certificado raíz. Pon ese en el repositorio y las herramientas confiarán en él.',
  'Can I just turn certificate checks off?': '¿No puedo desactivar la comprobación de certificados y ya está?',
  'Then the tool will accept any site as genuine, even a fake one. Yakor keeps the checks on and adds your company certificate to them.':
    'Entonces la herramienta dará por auténtico cualquier sitio, incluso uno falso. Yakor mantiene la comprobación y le añade el certificado de tu empresa.',
  'Do I need administrator rights?': '¿Necesito permisos de administrador?',
  'Usually not: macOS only asks you to confirm the keychain change. If an administrator installed your Java, Yakor gives you the command to run.':
    'Normalmente no: macOS solo te pide confirmar el cambio en el llavero. Si un administrador instaló tu Java, Yakor te da el comando que hay que ejecutar.',
  'Where do I get the fingerprint?': '¿De dónde saco la huella?',
  'On your security portal, in the company wiki or from IT support. The one in the repository will not do: whoever swaps the certificate can swap that too. If there is none, a certificate from your company’s repository or a file can be installed after a warning.':
    'En el portal de seguridad, en la wiki de la empresa o en el soporte informático. La del repositorio no sirve: quien cambie el certificado puede cambiarla también. Si no hay ninguna, un certificado del repositorio de la empresa o de un archivo se puede instalar tras una advertencia.',
  'How do I know the download is genuine?': '¿Cómo sé que la descarga es auténtica?',
  'macOS checks the developer signature and Apple’s notarization on first launch. To check yourself, run <code>spctl -a -vv /Applications/Yakor.app</code> and look for <code>Notarized Developer ID</code>.':
    'macOS comprueba la firma del desarrollador y la notarización de Apple la primera vez que abres la app. Para comprobarlo tú, ejecuta <code>spctl -a -vv /Applications/Yakor.app</code> y busca <code>Notarized Developer ID</code>.',
  'What is different about Java?': '¿Qué tiene Java de distinto?',
  'Keychain trust is limited to websites. Java cannot do that: it will also trust the certificate for code signing.':
    'En el llavero, la confianza se limita a los sitios web. Java no puede hacerlo: también confiará en el certificado para la firma de código.',
  'How do I remove Yakor?': '¿Cómo elimino Yakor?',
  'In Settings, choose “Remove everything Yakor has done”, then drag the app to the Trash.':
    'En Ajustes, elige «Eliminar todo lo que hizo Yakor» y después arrastra la app a la Papelera.',
  Example: 'Ejemplo',
  'Genuine certificate': 'Certificado auténtico',
  'Swapped one': 'Sustituido',
  'Fingerprint in the repository': 'Huella en el repositorio',
  'Fingerprint on the security portal': 'Huella en el portal de seguridad',
  'Fingerprints match': 'Las huellas coinciden',
  'They differ. Cannot be installed': 'No coinciden. No se puede instalar',
  Install: 'Instalar',
  'Install Yakor on your Mac': 'Instala Yakor en tu Mac',
  'Connect the repository and check the fingerprint. Yakor sets up the tools.':
    'Conecta el repositorio y comprueba la huella. Yakor configura las herramientas.',
  'Download for Mac': 'Descargar para Mac',
  'Link copied': 'Enlace copiado',
  'Send to my Mac': 'Enviar a mi Mac',
  'Signed with Developer ID, notarized by Apple': 'Firmada con Developer ID y notarizada por Apple',
  'Free and open source. For\u00a0Macs with\u00a0Apple\u00a0silicon or\u00a0Intel':
    'Gratis y de código abierto. Para Mac con chip de Apple o\u00a0Intel',
  'Make your browser, npm, Java and\u00a0Python trust company certificates':
    'Haz que el navegador, npm, Java y Python confíen en los certificados de tu empresa',
  'An internal site won’t open, and <code>npm install</code> fails with a certificate error? Yakor takes the certificates from your company repository, adds them to the tools on your Mac and notices if they get reset.':
    '¿Un sitio interno no se abre y <code>npm install</code> falla con un error de certificado? Yakor toma los certificados del repositorio de tu empresa, los añade a las herramientas de tu Mac y se da cuenta si se pierden.',
  'Code on GitHub': 'Código en GitHub',
  'One person adds\u00a0it, everyone gets\u00a0it': 'Una persona lo añade, todo el equipo lo recibe',
  'Your company issues a new certificate. The team has five developers, each with all of these tools.':
    'Tu empresa emite un certificado nuevo. En el equipo hay cinco desarrolladores, cada uno con todas estas herramientas.',
  'Installs only what you have checked': 'Solo instala lo que has comprobado',
  'Java updated and the certificates are gone?': '¿Se actualizó Java y ya no están los certificados?',
  'Yakor notices, tells you what broke and fixes it with one button.':
    'Yakor se da cuenta, te dice qué dejó de funcionar y lo corrige con un botón.',
  'Supported tools': 'Herramientas compatibles',
  'Fix it by hand:': 'Corregirlo a mano:',
  'Why you can trust it': 'Por qué puedes confiar en Yakor',
  Questions: 'Preguntas',
  Language: 'Idioma',
  'For repository owners': 'Para responsables del repositorio',
  'Apache 2.0 license': 'Licencia Apache 2.0',
  Security: 'Seguridad',
  'Report a problem': 'Informar de un problema',
  'How to uninstall': 'Cómo desinstalar',
  'Fix npm SELF_SIGNED_CERT_IN_CHAIN on macOS': 'Corregir SELF_SIGNED_CERT_IN_CHAIN de npm en macOS',
  'npm does not know the root certificate of your company or corporate proxy. Add it with NODE_EXTRA_CA_CERTS and keep certificate checks on.':
    'npm no conoce el certificado raíz de tu empresa o del proxy corporativo. Añádelo con NODE_EXTRA_CA_CERTS sin desactivar la comprobación.',
  'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN on\u00a0a\u00a0Mac':
    'npm: SELF_SIGNED_<wbr>CERT_<wbr>IN_<wbr>CHAIN en un Mac',
  'npm does not know your company’s root certificate. Save it to a file and point <code>NODE_EXTRA_CA_CERTS</code> at that file.':
    'npm no conoce el certificado raíz de tu empresa. Guárdalo en un archivo e indica ese archivo en <code>NODE_EXTRA_CA_CERTS</code>.',
  'Internal sites are signed with a company certificate. A corporate proxy may sign outside sites with its own one too, such as <code>registry.npmjs.org</code>. Safari looks for that certificate in the keychain, but Node.js keeps its own trust list.':
    'Los sitios internos están firmados con un certificado de la empresa. Un proxy corporativo también puede firmar con el suyo sitios externos, como <code>registry.npmjs.org</code>. Safari busca ese certificado en el llavero, pero Node.js tiene su propia lista de confianza.',
  'Point Node.js at the file': 'Indica el archivo a Node.js',
  'Then open a new terminal window.': 'Después abre una ventana nueva de la terminal.',
  'Check that it works': 'Comprueba que funciona',
  'A working connection answers <code>PONG</code>.': 'Si la conexión funciona, la respuesta es <code>PONG</code>.',
  '<strong>Ignoring extra certs.</strong> Node.js could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Ignoring extra certs.</strong> Node.js no encontró el archivo. Revisa la ruta en <code>~/.zshenv</code>.',
  '<strong>The same error.</strong> The file may still be binary: Node.js skips it without a word. Convert it to PEM as in step 1.':
    '<strong>El mismo error.</strong> Puede que el archivo siga en binario: Node.js lo omite sin avisar. Conviértelo a PEM como en el paso 1.',
  '<strong>unable to get local issuer certificate</strong> or <strong>unable to verify the first certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate</strong> o <strong>unable to verify the first certificate.</strong> El archivo contiene otra raíz, o el sitio no envía su certificado intermedio. Esto último debe corregirlo el responsable del sitio.',
  '<code>strict-ssl=false</code> and <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> remove the error and the protection with it: anyone between you and the server can swap your packages.':
    '<code>strict-ssl=false</code> y <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> quitan el error y, con él, la protección: cualquiera que esté entre tú y el servidor puede sustituir tus paquetes.',
  'Why it happens': 'Por qué ocurre',
  'Fix it by hand': 'Corregirlo a mano',
  'Save the root certificate': 'Guarda el certificado raíz',
  'Get it from your security portal or IT department. The next steps need it in PEM, the text format. This command takes both a text and a binary <code>.cer</code> file:':
    'Consíguelo en el portal de seguridad o pídelo al departamento de TI. Los pasos siguientes lo necesitan en PEM, el formato de texto. Este comando acepta un archivo <code>.cer</code> tanto de texto como binario:',
  'It must match the one your company published. With the wrong root certificate, someone else can pose as any site.':
    'Debe coincidir con la que publicó tu empresa. Con un certificado raíz equivocado, otra persona puede hacerse pasar por cualquier sitio.',
  'If it still fails': 'Si sigue fallando',
  'Do not turn the checks off': 'No desactives la comprobación',
  'Or let Yakor do it': 'O deja que lo haga Yakor',
  'It adds your company certificate to Node.js, Java, Python and Homebrew at once and notices if an update resets it. A free, open source Mac app.':
    'Añade el certificado de tu empresa a Node.js, Java, Python y Homebrew de una vez y se da cuenta si una actualización lo quita. Una app para Mac gratis y de código abierto.',
  'See how Yakor works': 'Ver cómo funciona Yakor',
  'The same problem in other tools': 'El mismo problema en otras herramientas',
  'Commands checked: {date}': 'Comandos comprobados: {date}',
  'Fix Java “PKIX path building failed” on macOS': 'Corregir “PKIX path building failed” de Java en macOS',
  'Maven and Gradle do not know your company root certificate. Add it to the cacerts of the right Java with keytool, and see why updates reset it.':
    'Maven y Gradle no conocen el certificado raíz de tu empresa. Añádelo con keytool al cacerts del Java correcto y descubre por qué se pierde al actualizar.',
  'Java: PKIX path building failed on\u00a0a\u00a0Mac': 'Java: PKIX path building failed en un Mac',
  'Java does not know your company’s root certificate. Add it to the <code>cacerts</code> file of the Java that builds your project.':
    'Java no conoce el certificado raíz de tu empresa. Añádelo al archivo <code>cacerts</code> del Java que compila tu proyecto.',
  'Every Java has its own trust list, the <code>cacerts</code> file. By default it ignores the macOS keychain, so the site opens in Safari while Maven fails. When Java updates, the new file comes without your certificate and the error returns.':
    'Cada Java tiene su propia lista de confianza, el archivo <code>cacerts</code>. Por defecto no tiene en cuenta el llavero de macOS, así que el sitio se abre en Safari mientras Maven falla. Cuando Java se actualiza, el archivo nuevo llega sin tu certificado y el error vuelve.',
  'Find the right Java': 'Encuentra el Java correcto',
  'Maven and Gradle may use a different Java from your terminal. This command stores the folder of the one Maven runs on. For Gradle, put in the folder that <code>gradle -v</code> shows.':
    'Maven y Gradle pueden usar un Java distinto del de tu terminal. Este comando guarda la carpeta del que usa Maven. Para Gradle, pon la carpeta que muestra <code>gradle -v</code>.',
  'Add the certificate': 'Añade el certificado',
  'The command shows the certificate and asks whether to trust it. For Java 9 and later. If an administrator owns the file, put <code>sudo</code> in front.':
    'El comando muestra el certificado y pregunta si confías en él. Para Java 9 y posteriores. Si el archivo es de un administrador, pon <code>sudo</code> delante.',
  'Maven remembers a failed download, hence <code>-U</code>. For Gradle, run <code>gradle --stop</code> first.':
    'Maven recuerda una descarga fallida, de ahí el <code>-U</code>. Con Gradle, ejecuta antes <code>gradle --stop</code>.',
  '<strong>The same error.</strong> The build runs on another Java, such as the one chosen in your IDE. Put its folder in <code>JAVA_DIR</code> and repeat step 4.':
    '<strong>El mismo error.</strong> La compilación usa otro Java, por ejemplo el elegido en tu IDE. Pon su carpeta en <code>JAVA_DIR</code> y repite el paso 4.',
  '<strong>The error is back after an update.</strong> The <code>cacerts</code> file was replaced. Repeat steps 3 and 4.':
    '<strong>El error volvió tras una actualización.</strong> El archivo <code>cacerts</code> se sustituyó. Repite los pasos 3 y 4.',
  '<strong>Keep in mind:</strong> Java will also trust a certificate in <code>cacerts</code> for code signing. It cannot be limited to websites there.':
    '<strong>Ten en cuenta:</strong> Java también confiará en un certificado de <code>cacerts</code> para la firma de código. Ahí no se puede limitar a sitios web.',
  '<code>maven.wagon.http.ssl.insecure=true</code> and code that accepts any certificate remove the error and the protection with it: anyone between you and the server can swap your libraries.':
    '<code>maven.wagon.http.ssl.insecure=true</code> y el código que acepta cualquier certificado quitan el error y, con él, la protección: cualquiera que esté entre tú y el servidor puede sustituir tus bibliotecas.',
  'Fix Python CERTIFICATE_VERIFY_FAILED on macOS': 'Corregir CERTIFICATE_VERIFY_FAILED de Python en macOS',
  'requests does not know the root certificate of your company or corporate proxy. Build one bundle with certifi, set REQUESTS_CA_BUNDLE, keep checks on.':
    'requests no conoce el certificado raíz de tu empresa o del proxy. Crea un archivo con certifi, indícalo en REQUESTS_CA_BUNDLE y no desactives la comprobación.',
  'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED on\u00a0a\u00a0Mac':
    'Python: CERTIFICATE_<wbr>VERIFY_<wbr>FAILED en un Mac',
  'The <code>requests</code> library does not know your company’s root certificate. Build a file with that certificate and the usual ones, and set it in <code>REQUESTS_CA_BUNDLE</code>.':
    'La biblioteca <code>requests</code> no conoce el certificado raíz de tu empresa. Crea un archivo con ese certificado y los habituales, e indícalo en <code>REQUESTS_CA_BUNDLE</code>.',
  'Internal sites are signed with a company certificate, and a corporate proxy may sign outside sites with its own. <code>requests</code> takes its trust list from the <code>certifi</code> package and ignores the macOS keychain. So the site opens in Safari while the script fails.':
    'Los sitios internos están firmados con un certificado de la empresa, y un proxy corporativo puede firmar sitios externos con el suyo. <code>requests</code> toma su lista de confianza del paquete <code>certifi</code> y no tiene en cuenta el llavero de macOS. Por eso el sitio se abre en Safari mientras el script falla.',
  'Build the bundle': 'Crea el archivo común',
  'Run this where <code>requests</code> is installed, such as your virtual environment. The company certificate alone is not enough: <code>requests</code> would stop opening public sites. Repeat the command after you update <code>certifi</code>.':
    'Ejecútalo donde esté instalado <code>requests</code>, por ejemplo, en tu entorno virtual. El certificado de la empresa por sí solo no basta: <code>requests</code> dejaría de abrir los sitios públicos. Repite el comando cuando actualices <code>certifi</code>.',
  'Point Python at the file': 'Indica el archivo a Python',
  'The second line is for <code>urllib</code>, <code>httpx</code> and <code>aiohttp</code>. In the Python that ships with macOS, <code>urllib</code> ignores it. Then open a new terminal window.':
    'La segunda línea es para <code>urllib</code>, <code>httpx</code> y <code>aiohttp</code>. En el Python que trae macOS, <code>urllib</code> no la tiene en cuenta. Después abre una ventana nueva de la terminal.',
  'Use the address of your own internal site.': 'Usa la dirección de tu propio sitio interno.',
  '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> could not find the file. Check the path in <code>~/.zshenv</code>.':
    '<strong>Could not find a suitable TLS CA certificate bundle.</strong> <code>requests</code> no encontró el archivo. Revisa la ruta en <code>~/.zshenv</code>.',
  '<strong>unable to get local issuer certificate.</strong> The file holds a different root, or the site does not send its intermediate certificate. The site’s owner has to fix the latter.':
    '<strong>unable to get local issuer certificate.</strong> El archivo contiene otra raíz, o el sitio no envía su certificado intermedio. Esto último debe corregirlo el responsable del sitio.',
  '<strong>Missing Authority Key Identifier.</strong> Recent Python versions check certificates more strictly. The site’s owner has to reissue its certificate.':
    '<strong>Missing Authority Key Identifier.</strong> Las versiones recientes de Python comprueban los certificados con más rigor. El responsable del sitio debe volver a emitir su certificado.',
  '<code>verify=False</code> removes the error and the protection with it: anyone between you and the server can read and change the traffic, passwords included.':
    '<code>verify=False</code> quita el error y, con él, la protección: cualquiera que esté entre tú y el servidor puede leer y cambiar el tráfico, contraseñas incluidas.',
  'In Python it sets up <code>requests</code> and the AWS CLI. Other libraries still need <code>SSL_CERT_FILE</code>.':
    'En Python configura <code>requests</code> y la AWS CLI. Las demás bibliotecas siguen necesitando <code>SSL_CERT_FILE</code>.',
  // До первого выпуска, см. RELEASED в site/parts.mjs
  'Coming soon. Follow on GitHub': 'Muy pronto. Seguir en GitHub',
  'The first release is on its way': 'La primera versión está en camino',
  'When can I download Yakor?': '¿Cuándo podré descargar Yakor?',
  'The first release is on its way. It will appear on GitHub, signed with Developer ID and notarized by Apple. To hear about it, open the repository and choose Watch, Custom, Releases.':
    'La primera versión está en camino. Aparecerá en GitHub, firmada con Developer ID y notarizada por Apple. Para enterarte, abre el repositorio y elige Watch, Custom, Releases.',
  'Yakor is coming soon': 'Yakor llega pronto',
  'The first release will appear on GitHub. You can already read the code there.':
    'La primera versión aparecerá en GitHub. El código ya se puede leer allí.',
  'Soon Yakor will do it for you': 'Pronto lo hará Yakor por ti',
};
