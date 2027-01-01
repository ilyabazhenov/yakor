# A repository with company certificates

English · [Русский](repository.ru.md)

Yakor reads a plain Git repository. There is nothing to install in it.

## What to put there

- **Root certificates only**: PEM or DER, with the extensions `.pem`, `.crt`, `.cer` or `.der`. One file may hold several.
- Intermediate certificates are not needed: the site sends them itself.
- It is handy to keep certificates in their own folder, such as `certs/`.

## What must not be there

**Private keys.** The certificate itself is no secret, but the private key of a root lets anyone fake any internal site. Yakor skips `.p12`, `.pfx`, `.jks` and `.key` files and warns about them. If a key has already reached the repository, deleting the file is not enough: it stays in the history. Tell your security team.

## Which certificates work

- A root: issued to itself, with a valid signature and the right to sign other certificates.
- An RSA key of 2048 bits or more, P-256, P-384 or P-521. Yakor doesn’t support post-quantum keys (ML-DSA) yet.
- Already valid and not yet expired.

For a new root, choose P-384 or RSA of 3072 bits or more. From March 15, 2027, Chrome [stops trusting](https://blog.google/security/keeping-https-connections-safe-in-chrome/) public certificate authorities with P-256 keys. Company roots are not affected, but P-256 is no longer a good choice for a new one.

## Where people get the fingerprint

Publish the SHA-256 fingerprint **outside this repository**, on your security portal or wiki, where other people control the changes. It shows people that the certificate was not swapped. Without a fingerprint Yakor installs it only after a warning.

```bash
openssl x509 -in root.pem -noout -fingerprint -sha256
```

## Replacing a root

1. Add the new certificate next to the old one a few months before the old one expires. Yakor offers it to everyone.
2. When the sites have moved to the new one, remove the old one from the repository. Yakor asks each person whether to remove it from their Mac. It never deletes it on its own.

## Permissions

Whoever can change the repository can offer people a certificate. Require reviews and protect the main branch.
