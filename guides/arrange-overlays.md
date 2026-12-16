---
title: Overlays
parent: How-to guides
nav_order: 5
applies_to: "0.2.31"
last_verified: 2026-12-16
---

# Overlays

An overlay is a see-through window that Nag puts on top of your game. Your timers, text alerts and combat numbers all show up in overlays. You make the overlays, place them where you want them, and tell each trigger which overlay to use.

Open the **Overlays** tab to see them all. Above the list, a map shows the position of each overlay on your monitors.

![The Overlays tab with a map of two monitors and six overlay boxes, and the overlay list below it with Edit, Send test and Center on monitor buttons]({{ '/assets/images/overlays/overlays-tab-map.png' | relative_url }})

The list has these columns:

| Column | What it shows |
|---|---|
| **Name** | The name you gave it. |
| **Type** | What the overlay can draw. A colored dot matches the colors on the map. |
| **Use Count** | How many trigger actions use the overlay. Overlays of the type **Floating combat text** show **FCT** instead of a number. |

To select an overlay, click its row or its box on the map. Nag highlights the row and the box together.

## Overlay types

When you make an overlay, you select its type. The type sets what the overlay can draw. You cannot change the type later.

| Type in the list | Used by |
|---|---|
| **Text** | The **Show text** action. |
| **Timer** | The **Timer**, **Countdown**, **DoT Timer**, **Beneficial Timer** and **Stopwatch** actions. |
| **Floating combat text** | Floating Combat Text groups. See [Floating Combat Text]({{ '/guides/floating-combat-text' | relative_url }}). |
| **Debug log** | Debug messages from Nag, such as which trigger actions ran and the log line that set them off. You do not need one for normal use. |

The type list also has **Chart**. It is gray because you cannot select it yet.

The other actions do not use an overlay. These are **Speak**, **Play sound**, **Clipboard**, **Counter**, **Store Variable**, **Clear Variable**, **Clear All**, **Screen Glow**, **Display Death Recap** and **Display Push Recap**. The **List** action has its own position. Use **Arrange Overlays** to move it.

{: .note }
When a trigger action asks for an overlay, it lists only the overlays of the correct type. For example, a **Show text** action lists only text overlays.

## Move overlays on the map

The map shows each monitor as a rectangle and each overlay as a colored box. The key under the map shows the color for each type: **Timer**, **Text**, **Floating combat text**, and **Debug log and other**. It also shows the color of the **Snap guide** line.

- **Drag a box** to move the overlay. You can drop it on a different monitor.
- **Click a box** to select it. Then press the **arrow keys** to move it in small steps. Each press moves it 10 pixels. Hold **Shift** to move it 100 pixels.
- The **Edit**, **Send test** and **Center on monitor** buttons in a row apply to the overlay in that row.

Nag saves the new position when you release the mouse button. The overlay window on your screen moves with the box.

### Snap

The **Snap** switch is under the map. It is on by default. Nag keeps your setting for the next time.

When **Snap** is on, a box that you drag aligns itself with the other overlays and with the edges and centers of the monitor. A thin line shows the alignment.

![Dragging the Buff Timers box next to Combat Text, with a snap guide line drawn along its edge]({{ '/assets/images/overlays/overlays-map-snap-guide.png' | relative_url }})

To place a box without snap, hold **Alt** while you drag it. To stop snap for all boxes, turn off **Snap**.

### Try an overlay with Send test

Click **Send test** in the row to show a sample on the overlay. Text overlays show sample text. Timer overlays show sample timers. **Send test** is gray for **Floating combat text** and **Debug log** overlays, because they have no sample.

## Make a new overlay

1. Click the **Overlays** tab.
2. Click **New Overlay**.
3. Type a **Name**.
4. Select the **Overlay type**.
5. Click **Enter a description ...** if you want to add a note. This is optional.
6. Click the monitor you want the overlay on.
7. Click **Save Changes**.

The overlay editor opens next, so you can change how it looks and place it. See the next section.

## Edit an overlay

1. Click the **Overlays** tab.
2. Click **Edit** at the start of the row.
3. To move the overlay, drag the box around the overlay on your screen.
4. To resize the overlay, drag a corner of the box.
5. To type exact values, use **Position and size**. See [Type an exact position and size](#type-an-exact-position-and-size).
6. Change the name, font, text, background and border under **Properties**.
7. Set the options for the type in **Text options** or **Timer options**.
8. Click **Send test** to see a sample in the overlay. This button shows only for **Text** and **Timer** overlays.
9. Click **Save** to keep your changes. To discard them, click **Cancel**.

![The overlay editor for a Timer overlay, with a live timer preview, the Position and size boxes, the Properties section and the Send test, Center on monitor, Cancel and Save buttons]({{ '/assets/images/overlays/overlay-editor.png' | relative_url }})

The editor shows a live preview for **Text** and **Timer** overlays. The preview changes when you change the font, the colors or other options. You do not have to save to see the result. The **Timer** preview shows moving sample bars that look like real timers.

An overlay of the type **Floating combat text** has no font options. Change its colors on the **Floating Combat Text** tab instead.

If you made changes, **Unsaved changes** shows next to the buttons. **Cancel** and the **X** at the top ask you before they discard your changes. Click **Discard** to close the editor without your changes. Click **Keep editing** to go back to the editor.

If you close the editor in a different way, for example with Alt+F4, Nag also does not save your changes. The overlay goes back to how it was before.

### Type an exact position and size

**Position and size** has four boxes: **X**, **Y**, **Width** and **Height**. The values are in pixels.

- **X** and **Y** count from the top-left corner of the overlay's own monitor, not from the corner of your whole desktop. The text under the title names the monitor and its size.
- If that monitor uses Windows scaling, the text also says so, for example "at 125% scaling".
- The values in the boxes change while you drag the overlay, so you can see its position.
- To move the overlay, type a value. Then press **Enter** or click outside the box. Nag keeps the overlay on its monitor.

## Send an overlay to the middle of a monitor

Use this when an overlay is lost, for example after you unplug a monitor.

1. Click the **Overlays** tab.
2. Click **Center on monitor** in the row. You can also click it inside the overlay editor.
3. In the **Select Monitor** window, click the monitor you want.
4. Click **OK**.

If the monitor of an overlay is not available, Nag puts the overlay on an available monitor. Thus you can always see it.

## Delete an overlay

1. Click the **Overlays** tab.
2. Click the **x** at the end of the row.
3. If triggers still use the overlay, Nag asks you to select another overlay for them first.
4. Confirm.

## Find missing overlays

A trigger can point at an overlay that no longer exists. This happens after you delete an overlay, or after you import a trigger from another player. The trigger then has nowhere to draw.

1. Click the **Overlays** tab.
2. Click the three dots at the top right.
3. Click **Find Missing Overlays**.
4. If Nag finds triggers with a missing overlay, select a new overlay for each one and confirm.

If nothing is missing, Nag says **There are no missing overlays found.**

## Arrange your overlays on screen {#arrange-your-overlays}

**Arrange Overlays** shows all your overlays on your screen together. You can then move and resize them while you see your game.

1. Click the **Overlays** tab.
2. Click the blue **Arrange Overlays** button.
3. Each overlay shows on your screen with a box around it. Drag a box to move it. Drag a corner to resize it.

   ![Three overlays on a desktop, each one with a name and ready to be moved or resized]({{ '/assets/images/overlays/arrange-mode.png' | relative_url }})

4. Click **Done** in the **Arrange overlays** window to keep your changes. To put all overlays back where they were, click **Cancel**.

The Roll Tracker panel also moves in arrange mode. See [Roll Tracker]({{ '/guides/roll-tracker' | relative_url }}).

## Related guides

- [Floating Combat Text]({{ '/guides/floating-combat-text' | relative_url }})
- [Roll Tracker]({{ '/guides/roll-tracker' | relative_url }})
