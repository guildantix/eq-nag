---
title: Supported servers
parent: Reference
grand_parent: Documentation
nav_order: 2
applies_to: "0.3.2"
last_verified: 2026-12-28
---

# Supported servers

Nag reads the log file of your character. It works with Daybreak (live) servers, Project 1999 (P1999) and TAKP. Project Quarm uses the TAKP settings. This page shows how Nag knows which one you use, and what differs.

## Log file names

EverQuest writes one log file for each character, in the `Logs` folder of the game. The name is `eqlog_Character_Server.txt`, for example `eqlog_Soandso_testserver.txt`.

When you add a character, Nag reads the file name to find the **Service**:

| File name looks like | Service | Server shown |
|---|---|---|
| `eqlog_Soandso_testserver.txt` | Daybreak | `testserver` |
| `eqlog_Soandso_P1999Green.txt` | P1999 | The letters after `P1999` |
| `eqlog_Soandso_project1999.txt` | P1999 | `project1999` |
| `eqlog_Soandso_pq.proj.txt` | TAKP | `quarm` |

{: .note }
The character list in the **New Character** window shows only files that have letters alone after the last underscore, such as `testserver`. A P1999, `project1999` or Quarm file name has digits or a dot, so it is not in that list. For these, click **Select Log File** and pick the file yourself.

If Nag does not know the file name, it asks you for **Character name**, **Service** and **Server**. The **Service** choices are **P1999**, **Daybreak**, **TAKP** and **Other**. See [Add your first character]({{ '/get-started/first-character' | relative_url }}).

The **Characters** tab shows a **P1999** or **TAKP** label next to a character on these services.

## What differs

| Item | Daybreak (live) and P1999 | TAKP and Project Quarm |
|---|---|---|
| DPS meter and Death Recap | Standard combat parser | TAKP combat parser |
| Spell damage lines | Reads "hit X for N points of Y damage by Spell" | Reads "X was hit by non-melee for N points of damage" and "A hit X for N points of non-melee damage" |
| Damage over time | Reads your DoTs and the DoTs of others | Reads only your DoTs |
| Thorns damage | Counted | Not counted |
| Healing | Counted | Not counted |
| `/who` lines | Same reading | Same reading |

Nag reads P1999 logs the same way as Daybreak logs.

The TAKP parser leaves out healing because TAKP writes a heal message only for the player who gets the heal. It leaves out thorns because TAKP does not tell thorns damage from other spell damage.

The **Other** choice sets no service. Nag then uses the standard combat parser.

## Spell icons

Nag makes its spell icons from the files `spells01.tga` and following, in the `uifiles\default` folder of your EverQuest folder. If one of these files is missing, Nag stops there and uses the icons it has read so far. This can happen on TAKP.

## Triggers

Triggers work the same way on every service. Nag matches the text of each log line, whatever the server. Keep in mind that the log text can differ between servers. If a trigger does not fire on one server, check the exact line in your log. See [Why didn't my trigger fire?]({{ '/triggers/why-didnt-it-fire' | relative_url }}).
