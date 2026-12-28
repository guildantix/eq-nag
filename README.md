# Nag

Nag (EQ Nag) is a trigger, timer and overlay app for EverQuest. It reads your
EverQuest log file and shows alerts, timers and combat information on screen.

## Download

Download Nag only from the
[Releases page](https://github.com/guildantix/eq-nag/releases). After you
install it, Nag updates itself.

## Is this download safe?

Every installer is built automatically by GitHub Actions from the public
source code in this repository; nobody builds releases on their own computer.

- **Build attestation:** each release comes with a GitHub-signed record
  proving the file was built by this repository's release workflow. To check
  a download with the [GitHub CLI](https://cli.github.com/):

  ```
  gh attestation verify EQ-Nag-Setup-<version>.exe --repo guildantix/eq-nag
  ```

- **Checksum:** the Releases page shows each file's SHA-256. To compare it
  with your download, run this in PowerShell:

  ```
  Get-FileHash EQ-Nag-Setup-<version>.exe
  ```

- **Unsigned installer:** the installer isn't code-signed, so Windows
  SmartScreen may say it's from an unknown publisher the first time you run
  it. Click "More info", then "Run anyway".

- **Updates:** Nag only downloads updates from this repository's releases and
  checks each file's SHA-512 before installing it.

## Make your own version

You can use the code: see the [license](LICENSE). If you publish your own
version, give it its own name, icon and app ID, so players can tell it from
this one:

- **Name and icon:** `productName` in `package.json`, and the icon files. Do
  not use "Nag" or "EQ Nag" alone as the name.
- **App ID:** `appId` in `package.json`. With the same ID, your installer can
  replace the player's copy of Nag.
- **Settings folder:** `name` in `package.json`. With the same name, both
  versions write to the same settings files.
- **Updates:** `publish` in `package.json`. Point it to your own repository.
- **Version number:** do not use a higher number than ours unless your version
  has real changes. Players read a higher number as a newer Nag.

Keep the license file and its copyright text. You can say that your version is
based on EQ Nag, with a link to this page.

Maintainers: see [RELEASING.md](RELEASING.md).
