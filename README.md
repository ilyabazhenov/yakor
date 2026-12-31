# Yakor

English · [Русский](README.ru.md)

A macOS app that installs your company root certificates and gets your browser and developer tools to trust them.

An internal site won’t open in the browser, and `npm install`, Maven or `requests` fail with a certificate error. Adding the certificate to the keychain fixes only the browser: Node.js, Java and Python keep their own trust lists. Yakor takes the certificates from your company repository, installs them everywhere once you agree, and repairs them when an update resets something.

> This is an early version. It runs on Macs with Apple silicon or Intel, macOS 13 or later.

## What it does

| Tool                             | What Yakor does                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| Safari, Chrome, Git, `curl`, pip | Adds the certificate to your personal keychain, trusted for websites only             |
| Node.js                          | Builds `~/.yakor/node.pem` and sets it in `NODE_EXTRA_CA_CERTS`                       |
| Java                             | Adds the certificates to the `cacerts` of every Java it can change without a password |
| Python (`requests`, AWS CLI)     | Builds `~/.yakor/bundle.pem` with the macOS roots and your company certificates       |
| uv                               | Turns on the keychain                                                                 |
| Homebrew (`wget`, Ruby, PHP)     | Appends the certificates to `cert.pem`                                                |

- Certificates come from a repository on GitHub, Bitbucket or your own server. Yakor reads it with your Git and never asks for passwords. You can also add a certificate from a file.
- Every hour and after sleep it checks that the trust is still in place. It shows what broke and fixes it with one button.
- Every action on certificates and tools can be undone. Yakor removes only what it added: certificates from MDM and your own settings stay.

## Consent

A root certificate is the right to vouch for any site. So Yakor installs nothing on its own: you enter the fingerprint from your company security portal, and the Install button works only if it matches. Yakor doesn’t show the certificate’s own fingerprint before installation, and warns you when the two differ. The fingerprint in the repository itself will not do: whoever swaps the certificate can swap that too.

## Good to know

- Keychain trust is limited to websites. Java `cacerts` has no such limit: the certificate there is also trusted for code signing.
- If the certificate lists permitted domains, Java ignores that limit.
- If your terminal runs fish, Yakor shows a command to run once. In nushell and other shells you add the variables yourself.
- Yakor does not change a Java installed by an administrator. It gives you the command instead. It never touches the Java inside other apps, since that would break their signature.
- After `cacerts` changes, the signature check of the JDK itself may fail. Java still works as before.
- Docker Desktop sees the certificates after you restart it.

## What goes online

Yakor contacts only the repositories you connect, the sites you add for checking, and GitHub for updates. There are no analytics. It never sends certificates, keys or names anywhere.

## Uninstall

1. Go to Settings → Removal → “Remove everything”. macOS asks for your password because the certificates leave the keychain.
2. Drag the app to the Trash.

If you trash the app right away, the terminal keeps working, but your Mac keeps trusting the certificates. The easiest way out is to install Yakor again: it finds its own changes by the marks in your tools and removes them. A Mac without Node.js, Java, Python and Homebrew has no such marks, so delete the certificate in Keychain Access yourself. To clean up everything by hand, remove:

- the certificate in Keychain Access, in the login keychain;
- the `~/.yakor` folder and the line marked `# Yakor` in `~/.zshenv`, or for bash in `~/.bash_profile` and `~/.bashrc`;
- the `yakor-…` entries in every Java: `keytool -list -cacerts -storepass changeit` lists them, `keytool -delete` removes them;
- the blocks after the `# Yakor` lines in the Homebrew `cert.pem`.

## For repository owners

[How to set up a certificate repository](docs/repository.md)

## Development

```bash
npm ci
```

```bash
npm run setup
```

```bash
npm run dev
```

`npm run check` checks the code and runs the tests without network access. `npm run e2e` runs the scenarios in a real window with a fake Mac: the tests never touch your keychain or show a window. `npm run site` builds the website into `dist-site`; its texts are in `site/`. Report vulnerabilities as described in [SECURITY.md](SECURITY.md).

## License

[Apache 2.0](LICENSE). You may use and change the code, in closed products too. The license does not cover the Yakor name and logo: give your own version a different name.

Licenses of third-party components are inside the app, in `Yakor.app/Contents/Resources`.
