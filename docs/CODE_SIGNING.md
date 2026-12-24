# Code signing the Windows build

The Satrine build scripts can sign the Satrine installer and `Satrine Browser.exe` with
electron-builder. electron-builder reads two values:

- `CSC_LINK` (or `WIN_CSC_LINK`): the certificate. It can be a `.pfx`/`.p12` file path, an
  `https://` URL, or the file in base64 text.
- `CSC_KEY_PASSWORD` (or `WIN_CSC_KEY_PASSWORD`): the password that protects the certificate.

electron-builder passes both to Microsoft `signtool.exe`. The signature covers the app exe, the
installer and the uninstaller. It uses SHA-256 and a public timestamp server.

## 1. Get a certificate

Since 1 June 2023, the CA/Browser Forum rules say that the private key of a public OV or EV code
signing certificate must stay in certified hardware: a USB token, a cloud HSM, or a cloud signing
service. CAs do not send a plain `.pfx` for a new public OV or EV certificate.

| Route | Price (December 2026) | Who can apply | Works with `CSC_LINK` |
| --- | --- | --- | --- |
| Azure Artifact Signing (was Trusted Signing) | Basic $9.99/month, 5,000 signatures | Organizations in the US, Canada, EU, UK and some more countries; individuals only in the US and Canada | No (own `win.sign` setting) |
| SSL.com OV / IV certificate | from $129/year, plus eSigner cloud or a YubiKey | Most people, including individuals | Only if the CA gives a PFX; else cloud signing |
| Certum cloud OV / EV | from about €209/year | Individuals and companies, worldwide | Cloud signing (SimplySign), not a PFX |
| DigiCert, Sectigo, GlobalSign OV / EV | about $530 to $1,300/year | Companies | Token or cloud HSM, not a PFX |
| Self-signed certificate | Free | Anyone | Yes, for a local test only |

What this means for Satrine:

- **If you are in the US or Canada and have a company:** Azure Artifact Signing is the cheapest
  route (about $10 a month). It needs a free `win.sign` setting in `package.json` with type
  `azure`, your account details, and the `Invoke-TrustedSigning` tool. Add that setting when you
  have the account.
- **If a CA gives you a `.pfx` or `.p12` file** (for example an SSL.com eSigner export, a cloud
  HSM export, or a self-signed test certificate): use `CSC_LINK` and `CSC_KEY_PASSWORD` as below.
- **If a CA gives you a USB token or a cloud HSM that shows up as a Windows certificate:** the
  key cannot be put in `CSC_LINK`. Use the certificate in the Windows store with `signtool`
  (`/sha1 <thumbprint>`), or use a `win.sign` setting of type `hsm`.
- Use a **self-signed certificate** only to test the signing path on this PC. Windows on other
  PCs does not trust it.

A code signing certificate does not remove all SmartScreen warnings at once. Microsoft says EV
certificates no longer skip SmartScreen. A new certificate builds a reputation over time (days to
weeks) as more people download the file. A certificate issued since March 2026 is valid for at
most 460 days, so plan a yearly renewal.

## 2. Provide the certificate on this PC

Put the values in the environment, or in a local file `.signing.env` in the project root. The
file is in `.gitignore`, so git does not commit it.

**Option A: `.signing.env` file (easy to repeat)**

```text
CSC_LINK=C:/Users/you/secure/satrine-signing.pfx
CSC_KEY_PASSWORD=the-password
```

Use forward slashes in the path, or double backslashes. Never keep the `.pfx` inside the
project folder. Keep it in a safe folder, or use a password manager for the password.

**Option B: PowerShell environment (one session only)**

```powershell
$env:CSC_LINK = "C:\Users\you\secure\satrine-signing.pfx"
$env:CSC_KEY_PASSWORD = Read-Host "Certificate password"
npm run dist:signed
```

**Option C: base64 text (no file path, good for CI secrets)**

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\Users\you\secure\satrine-signing.pfx")) |
  Set-Clipboard
```

Then set `CSC_LINK` to that text. A Windows environment variable can hold about 32,000 characters;
a small PFX in base64 fits. If yours is larger, use a file path instead.

**Option D: GitHub Actions**

Add two repository secrets, `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`, and pass them to the build
step as environment variables. Do not put the certificate or password in the workflow file.

The workflow `.github/workflows/signed-build.yml` does this for you. After you add both secrets,
open GitHub > Actions > Signed installer > Run workflow. It builds with `npm run dist:signed`
(which checks the signatures), and uploads the signed installer as a workflow artifact. Without
the secrets, the job stops with a clear message and uploads nothing.

## 3. Build and check the signature

```bash
npm run dist:signed        # builds dist/Install Satrine.exe and signs it, then checks the signatures
npm run verify:signature   # only checks the files in dist/
```

`dist:signed` runs `scripts/build-signed.mjs`. The script:

1. reads `.signing.env` (if it exists) and needs `CSC_LINK` and `CSC_KEY_PASSWORD`;
2. runs `npm run dist` (icon + electron-builder NSIS build) with those values;
3. runs PowerShell `Get-AuthenticodeSignature` on `dist/Install Satrine.exe` and
   `dist/win-unpacked/Satrine Browser.exe` and prints `PASS` for `Valid`, or `WARN` when the
   signature is there but this PC does not trust the certificate (self-signed test only).

Do not print the password or the base64 text in a terminal you share or in a log.

On the installed file, the same check from PowerShell is:

```powershell
Get-AuthenticodeSignature "dist\Install Satrine.exe" | Format-List Status, SignerCertificate
```

Windows Explorer also shows **Digital Signatures** on the file Properties window.

## 4. Two keys are different

- **Code signing certificate:** proves who built the installer (this file). Uses `CSC_LINK`.
- **Update manifest key:** `keys/satrine-update-private.pem` (not committed) signs
  `update-manifest.json` for automatic updates (`scripts/make-update-manifest.cjs`). A code
  signing certificate does not replace it.

## 5. If signing fails

- `CSC_LINK is not set` or `CSC_KEY_PASSWORD is not set`: add the value; check the exact name.
- `CSC_LINK points to a file that does not exist`: use a full path or forward slashes.
- `signtool` reports a wrong password: the PFX password is not the same as the CA account
  password.
- `signtool` reports no valid certificate: the PFX has no code signing usage, or the certificate
  has expired. Check the CA certificate page.
- Build works but status is `NotSigned`: electron-builder did not sign. Look in the build output
  for `skipped Windows code signing` or a `signtool` error above it.
