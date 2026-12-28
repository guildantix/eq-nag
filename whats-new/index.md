---
title: "What's new"
nav_order: 6
hide_meta: true
---

# What's new

What changed in each Nag release. To see these notes in Nag, open the **Update notes** window. Click **Notes** at the top of the **Settings** tab.

The latest release is 0.3.2. It contains all changes from the 0.2.29 to 0.3.1 pre-releases. Pages marked with an older version were last checked with that version.

## v0.3.2

The first full release since 0.2.28. If you update from 0.2.28, read the notes for 0.2.29, 0.2.30 and 0.2.31 below too. This list has the changes after 0.2.31.

**If one of your triggers uses `{L}`, check it.** `{L}` now gives the whole log line, not only the part that the phrase matched. See [{L}]({{ '/triggers/snippets#snip-l' | relative_url }}).

### New

- **Hide overlays when EverQuest is not in front.** The overlays come back when you go back to EverQuest or Nag. You can add other programs that keep them on screen. Off by default. See [Overlay visibility]({{ '/reference/settings#overlay-visibility' | relative_url }}).
- **Text formats.** `{N1.number}` shows `1,234,567`. `{S1.upper}`, `{S1.lower}` and `{S1.capitalize}` change capital letters. See [Text formats]({{ '/triggers/snippets#snip-format' | relative_url }}).
- **`{LOGTIME}`** shows the time of the log line, for example `13:14:15`. See [{LOGTIME}]({{ '/triggers/snippets#snip-logtime' | relative_url }}).
- **Features action.** Death Recap and Push Recap are now in one action. Your triggers change automatically. See the [Actions reference]({{ '/triggers/actions' | relative_url }}).
- **Store Variable** can save your own text, and it can keep only the newest value. See [Store Variable]({{ '/triggers/actions#store-variable' | relative_url }}).
- **New actions start with an overlay** and 6 seconds already set.
- **Resize overlays on the map.** You can do this on the **Overlays** tab.
- **Import report.** After an import, you can see which triggers Nag installed, changed or skipped.
- **Quick Share codes stay in the Console.** Click a code to copy it again.
- **Simulate Log** can clear cooldowns, or everything, before each test. See [Test it with Simulate Log]({{ '/triggers/why-didnt-it-fire#test-it-with-simulate-log' | relative_url }}).
- **Anonymous players from `/who`** go into the player list of Combat Statistics. You set their class and level.

### Fixes

- **Stored variables follow Ignore Case again.** A phrase with `${Target}` now matches when EverQuest changes the capital letters of a name.
- **More text formatting works again** in trigger text, with larger size limits.
- **Timer previews** follow your settings more closely, and sliders show the change while you drag.
- **Floating combat text overlays:** Nag warns you before you delete one that is in use.
- **Trigger Library:** the controls stay at the top of an open set, and you can see that an install is running.
- **Shares with an empty folder** no longer skip other folders.
- **Timer from spell** no longer waits forever when the server does not answer. It stops after 30 seconds.
- **Class icons** are sharper on scaled screens.

## v0.2.31 (pre-release)

Like 0.2.30, this version is a pre-release. To get it, tick **Get pre-release updates** under **Settings** › **Advanced** › **Updates**.

**If one of your triggers uses links, SVG or page-layout styles in its text**, it now shows as plain text. See Security.

### New

- **Overlays tab map.** A map of your monitors shows all your overlays. You can drag an overlay to a new position, or move it with the arrow keys. **Send test** shows a sample on it. See [Arrange your overlays]({{ '/guides/arrange-overlays' | relative_url }}).
- **Snap.** When **Snap** is on, an overlay that you drag aligns with the other overlays and with monitor edges and centers. Guide lines show the alignment. Hold Alt to place an overlay without snap.
- **Overlay editors** have live previews, a **Center on monitor** button and a prompt for unsaved changes. If you close an editor with Alt+F4, the overlay goes back to how it was.
- **Exact position and size.** Type an overlay's X, Y, width and height in its editor.
- **Live timer preview.** The Timer overlay editor shows moving sample bars that look like the real ones.
- **Docked console.** The Console (F12) is now a panel under the tabs, so it does not cover them. You can resize it or hide it. Nag keeps its size. See [The Console]({{ '/help/console' | relative_url }}).
- **Resizable trigger divider.** On the Triggers tab, you can drag the line between the folders and the triggers. A double-click puts it back. Nag keeps its position.
- **Startup splash.** A small start window (splash window) shows while Nag starts. It does not show when **Open minimized to tray** is on. See [Install Nag]({{ '/get-started/install' | relative_url }}#what-you-see-when-nag-starts).
- **Plain-English labels.** "Show text" and "Play sound" instead of "Display Text" and "Play Audio", plus "Timer from spell" in the menus. Your triggers do not change. See the [Actions reference]({{ '/triggers/actions' | relative_url }}).

### Fixes

- **Faster startup with large logs.** To restore stored variables, Nag now reads a maximum of about 64 MB of a log, not up to 384 MB.
- **Nag remembers its window position** on every monitor, including monitors left of or above the main one, and when maximized.
- **Stored variables in trigger phrases match.** Phrases such as `${Target} hits you` often did not match, even when the variable had the correct value. Regex phrases that started or ended with a stored variable captured the wrong text. See [Capture phrases]({{ '/triggers/capture-phrases' | relative_url }}).
- **Less CPU use in raids.** Nag skips more of the triggers that cannot match a log line.
- **Faster Trigger Library.** Install downloads the package only one time. While the window is open, Nag keeps the packages that you opened. **Back to List** does not load the list again.
- **"Press Start 2P" works everywhere.** The font had no effect in editor previews, List overlays and floating combat text.
- **Installing a package asks about a missing overlay once**, not again for each package that you opened before.
- **Combat statistics ignore chat.** Chat and emotes that quote combat text no longer count as damage or healing.
- **"Soandso was slain by ..."** Nag now reads this line for other players and NPCs. Nag also reads raid `/who` lines.
- **Imported timers keep their "ending soon" and "ended" text** on the overlay that you mapped, not on your default text overlay.
- **Overlays on a missing monitor** now go to an available monitor, so you can see them.
- **Share links you send** no longer open your own import window. See [Quick Share]({{ '/guides/quick-share' | relative_url }}).
- **Same scrollbars** on every tab and dialog, and dialogs fit the window.
- **Conditions picker** lists each name once, grouped into Variables and Counters.
- **GINA import** tells you the problem with a missing or broken GINA configuration. Before, it did not stop loading.
- **Update checks stop once an update has downloaded.** Nag no longer downloads the installer again every 10 minutes.
- **Portable builds** cannot install updates, so they no longer check for them.
- **"You cannot save your ... equipment set"** Nag now recognizes this message, not only the load message.
- Smaller fixes to folder paths, the folder picker and the new-character dialog. Also fixes to empty tabs, Console Clear, Trigger Library sorting, Find Missing Overlays and floating combat text labels.

### Security

- **Safer trigger text.** Trigger text, overlay names and log text keep only simple formatting. Nag removes links, SVG, positioning and all items that load a file or a web address. Overlay windows no longer load images, sounds or fonts from the internet. See [Show text]({{ '/triggers/actions' | relative_url }}#text-formatting).
- **Shared sounds are checked.** Sounds in packages and quick shares must be real audio. Each sound can be up to 5 MB, and one share up to 25 MB. They can never replace one of your own sounds. Sounds that you add yourself or import from GINA have no limits. See [Quick Share]({{ '/guides/quick-share' | relative_url }}#sounds-in-shares).
- **Safer trigger replacement in quick shares.** If the author is not verified and not on your whitelist, triggers that would replace yours start unticked.
- **Dependency security updates.** Nag uses new versions of its libraries, including the zip library for .nag files. Nag also checks share files more strictly when it unzips them.

### Heads-up

- After a restart, a stored variable now starts empty if its last matching line is more than about 50 MB back in your log.
- At this time, Nag does not show SVG in trigger text. We plan to bring it back, in a safe form, in a later version.
- The zone capture removes instance numbers from zone names. If the real name of a zone ends in a number, `${CurrentZone}` does not include that number.

## v0.2.30 (pre-release)

Pre-release builds are offered only if you turn them on. On 0.2.28 and 0.2.29, tick **Allow Pre-release.** under **Update Settings** in **Settings**. From 0.2.30, tick **Get pre-release updates** under **Settings** › **Advanced** › **Updates**. See [Install Nag]({{ '/get-started/install' | relative_url }}).

### New

- **Push Recap.** After a kill, a hotkey shows each player's push spells and procs. It is built in, like Clear All. See [Push Recap]({{ '/guides/push-recap' | relative_url }}).
- **Push tab.** Keeps every recap and can scan a whole log, including old backed-up logs, for boss kills. See [Push Recap]({{ '/guides/push-recap' | relative_url }}).
- **Possible procs.** Spells that share a landing message with a push proc no longer take credit for pushes they did not do. Unsure ones are listed separately.
- **Features tab.** Rolls and Push share one tab, so the tab bar fits on a normal window.
- **.nag files.** Save a trigger share to a file and send it any way you like. Open it by dragging it onto Nag or with **Import from File...**. See [Quick Share]({{ '/guides/quick-share' | relative_url }}).
- **Settings redesign.** Sections on the left, everyday options first, extras under **Advanced**, and a **Status** card that shows which logs Nag is reading. See the [Settings reference]({{ '/reference/settings' | relative_url }}).
- **Your class updates by itself** from persona swaps and your own `/who`.
- **Death Recap Off option.** It is the default for new profiles. Picking a mode recreates a deleted Death Recap trigger, and the window says "No death found" when there is none.

### Fixes

- **Less CPU use in raids.** Nag only tries the triggers that could match a log line. Matches are unchanged.
- **Trigger Library packages install into the right folders.** If a package left triggers in loose top-level folders, reinstall it. Nag moves them back and removes the empty folders.
- **One broken trigger pattern** no longer slows down every log line. Nag skips it and reports it once in the Console.
- **Floating combat text:** Crippling Blow, Twincast and Slay Undead hits show in their own modifier group, and riposte hits show again. Wild Rampage is no longer counted as Rampage. See [Floating Combat Text]({{ '/guides/floating-combat-text' | relative_url }}).
- **Hidden pop-ups** are listed under **Advanced** in **Settings**, each with **Show again**.
- **Conditions** with spaces around `|` work, and two conditions on the same variable keep their own values.
- **Renamed or archived log copies** no longer show up as extra characters.
- Your EverQuest folder is kept when its drive is offline at start-up.
- Smaller fixes: quitting, start-up without a saved window size, the Console scrolling sideways, and a few buttons in the trigger editor.

### Security

- **Shared triggers are checked field by field** before they are installed. Damaged or tampered triggers are skipped and listed by name.
- **Timer icons in shares must be embedded images** (PNG, JPEG, GIF, WebP or SVG), up to 256 KB through the share server or 10 MB in a .nag file.

### Heads-up

- On first start, floating combat text groups that show Normal hits also get Slay Undead.

## v0.2.29 (pre-release)

### New

- **Roll Tracker.** Nag follows `/random` rolls, ranks them, handles ties and can copy or speak the result. See [Roll Tracker]({{ '/guides/roll-tracker' | relative_url }}).
- **Help & guides link** at the top of **Settings**. It opens this site.
- **Hotkeys moved** to the bottom of the trigger editor.
- **Your zone from `/who`.** The built-in Capture Zone trigger also sets `CurrentZone` from your own `/who` line. See [Conditions and variables]({{ '/triggers/conditions' | relative_url }}#zone-conditions).
- **DoT timers start at once.** They count down from the cast, and restart from the first damage line if you chose one.
- **Millions show as "1.5M"** in the DPS meter and floating combat text.

### Fixes

- **Less CPU use**, especially with overlays and many timers on screen.
- **No more white "Nag Renderer" bar** stuck at the top of the screen.
- **Timers that never appeared** on the overlay now show.
- **Imported spells lasting 10 or more ticks** get the right duration. Re-import affected timers.
- **Pet ownership** is detected on live servers again.
- **TAKP:** your spell damage is credited to you in the DPS meter.
- **Settings are saved safely.** A crash or power loss can no longer cut a settings file short. If Nag cannot read a file it shows "Nag could not read its data" and closes, so nothing is overwritten. See the [FAQ]({{ '/help/faq' | relative_url }}#could-not-read).
- **Plain timers leave the overlay as soon as they reach zero**, instead of showing "0s" for a second.
- Death Recap, Sequential triggers, the Console search box and character list, and the sound buttons in the DoT Timer editor work again.

## v0.2.28 (latest) and v0.2.27

0.2.28 is the stable release of 0.2.27, with the same changes.

### Fixes

- **The Setup window no longer gets stuck.** On a new install, or after Nag's settings files were lost or damaged, the buttons could stop working and the window covered the app. This affected every version since 0.2.23. Anyone already stuck is fixed automatically after updating.
- **Clear All works again on live servers.** EverQuest's October 2026 patch puts `~ ` in front of the player's name on `/emote` messages. That stopped the built-in Clear All trigger. It now accepts both the new and the old format, so it also keeps working on emulator servers.
- **The Death Recap hotkey works again on live servers.** It had the same problem. Existing Death Recap triggers are updated automatically, unless you edited the phrase yourself.
- **Your own emote triggers.** Make the new `~ ` optional so they work on live and emulator servers. See the [FAQ]({{ '/help/faq' | relative_url }}#emote-prefix).
- **The Heroes Journey.** Character and server detection when adding characters is fixed, and so is direct-damage spell parsing.
- **Timer durations (`{TS}`) are read correctly.** "10 minutes" used to become a 10-second timer and "90:00" became 9 hours. `{TS}` now understands "5m", "10 min", "2.5 hours", "1h30m", "1 hour 30 minutes", "28 minute(s) 1 seconds", "1:30" and "1:02:03".
- **`{N}` captures the whole number**, not just its first digits.
- **"Your resolution has changed!"** no longer appears on a new profile. If your monitors turn off and come back, the message now closes by itself once the screens are back to normal.
- **Timers end when an NPC or pet dies on live servers.** Live now says "was slain by" instead of "has been slain by". New triggers handle both, and existing ones are updated automatically. Emulator servers are not affected.
- **SVG timer icons now show** in the Timer, DoT Timer and Stopwatch editors.

### Security

- **Safer shared triggers.** HTML in trigger text, overlay names and log text is cleaned before it is shown. Formatting and styles still work, but nothing in it can run. Overlays no longer load images, sounds or fonts from other websites. Sound files from shared packages and Quick Shares are checked before they are saved.

### New

- **Pets in Combat Statistics.** You can add pets and assign them to their owner. Nag also finds pet owners from the log, so pet damage goes to the right player.
- **Better player identification** in the combat parser, including class abbreviations.
- **More sound formats:** `.ogg`, `.m4a`, `.opus`, `.webm` and `.aac`, as well as `.mp3`.
- **Easier to read and use:** a three-column action type picker with icons, phrase boxes that grow as you type, End Early phrases you can reorder, a **Regex Visualizer** for capture phrases, a better color picker, sorted variable and sound lists, shorter console timestamps, and title bar text that brightens on hover.

### Other changes

- **Nag is now open source** at [github.com/guildantix/eq-nag](https://github.com/guildantix/eq-nag).
- **The installer is no longer code-signed.** Windows SmartScreen may show an "unknown publisher" warning the first time you install. Click **More info**, then **Run anyway**. Updates install as usual. See [Install Nag]({{ '/get-started/install' | relative_url }}#windows-warning).
- The Patreon banner was removed from the Update Notes window.
- **The Allakhazam trigger generators are removed.** Allakhazam does not allow automated access, so the Allakhazam DoT, Buff and Raid Ability generators are gone. The EQ Spell Resources generators are unchanged, and triggers made earlier keep working. To refresh an old DoT or Buff timer, see [Re-import a timer from EQ Spell Resources]({{ '/guides/reimport-allakhazam' | relative_url }}).

## Older versions and plans

See the [releases on GitHub](https://github.com/guildantix/eq-nag/releases) for older versions, and the [road map]({{ '/road-map' | relative_url }}) for what is planned.
