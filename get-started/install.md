---
title: Install Nag
parent: Get started
nav_order: 1
---

# Install Nag

Download Nag, run it and get past the Windows warning. It takes about five minutes.

## 1. Download Nag

1. Open the [latest release](https://github.com/guildantix/eq-nag/releases/latest) on GitHub.
2. Scroll down to **Assets**.
3. Click one of the two files:

| File | What it is |
|---|---|
| `EQ-Nag-Setup-<version>.exe` | The installer. Pick this one if you are not sure. |
| `eq_nag_portable.exe` | One file that runs without installing. It does not update itself. |

You will see the file in your browser's downloads.

## 2. Run the file
{: #windows-warning }

1. Open the file you downloaded.
2. Windows may show a blue box called **Windows protected your PC**. This is normal. Nag's installer is not code-signed, so Windows does not know the publisher.
3. Click **More info**.
4. Click **Run anyway**.

You will see Nag start or the installer open. You only see the warning the first time. Updates install without it.

{: .note }
The portable file is not code-signed either, so Windows may show the same box when you first open it.

## 3. Let Nag set itself up

The first time Nag opens, a window called **Setup** appears. Go on to [Add your character]({{ '/get-started/first-character' | relative_url }}).

## What you see when Nag starts

A small start window, the splash window, shows while Nag loads. It has the Nag logo and the text **Starting Nag…**. It tells you that Nag is starting. This is useful when the start is slow, for example with large logs. It stays on the screen for at least a few seconds. Then the main window opens in its place.

![The startup splash window, with the purple Nag logo, the text Starting Nag… and a progress bar]({{ '/assets/images/install/startup-splash.png' | relative_url }})

The splash window does not show if **Open minimized to tray** is on. In this case, Nag starts without a window.

## How Nag updates

**The installed version** updates itself. Nag checks GitHub for a new version when it starts, and again every 10 minutes while it runs.

When an update has been downloaded, Nag asks **Install Update?**

- Click **Yes** to close Nag and install the update.
- Click **No** to keep going. The update installs the next time Nag restarts.

**The portable version** does not update itself. To update it, download the newest `eq_nag_portable.exe` from the [releases page](https://github.com/guildantix/eq-nag/releases/latest) and replace the old file with it.

A window called **Update notes** opens the first time that you start Nag. It also opens one time after each update. To open it again, click **Notes** at the top of the **Settings** tab.

Nag only offers test versions if you turn them on.

In Nag 0.2.30 and newer:

1. Click the **Settings** tab.
2. In the list on the left, click **Advanced**.
3. Under **Updates**, tick **Get pre-release updates**.

![The Advanced page of the Settings tab, with Get pre-release updates under Updates]({{ '/assets/images/install/settings-update.png' | relative_url }})

In Nag 0.2.28 and 0.2.29:

1. Click the **Settings** tab.
2. Scroll down to **Update Settings**.
3. Tick **Allow Pre-release.**

{: .tip }
If an update does not install, download the newest installer from the [releases page](https://github.com/guildantix/eq-nag/releases/latest) and run it again.

## Next

[Add your character]({{ '/get-started/first-character' | relative_url }})
