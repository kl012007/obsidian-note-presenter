# Remote

Control the presentation from another phone, tablet or computer. The two devices talk directly over Wi-Fi, so it works phone to phone and needs no internet.

![The remote](img/remote.png)

## Set up (once, on both devices)

Install these two with BRAT and turn them on:

- `kl012007/obsidian-note-presenter`
- `kl012007/obsidian-lan-link` (LAN Link, which makes the connection)

The note only has to be on the device that presents.

## Use

1. Put both devices on the same Wi-Fi, or let one use the hotspot of the other.
2. On the device in your hand, run **Open remote**, or tap the phone icon on the left, then tap **Connect** and **Show code**.
3. On the other device, open LAN Link, tap **Scan code** and scan it. It shows a code of its own. Tap **Scan reply** on the first device and scan that.
4. The remote comes back by itself. Start the presentation on the other device.

| Part | What it does |
| --- | --- |
| Trackpad | Moves a red pointer. Slow is precise, fast goes far. It fades out when you stop moving it. |
| Tap on the trackpad | Presses the link or button under the pointer, or plays the video or Manim scene there. Anywhere else it does nothing, so a slip never changes the slide. |
| Left and right buttons | Back and forward, one step at a time |
| Notes | The speaker notes of this slide and the title of the next one. They are only on the remote. |
| Picture | A small picture of what the audience sees, next to the notes. Tap it to get a new one. |

## Picture of the slide

In the settings of the device that you use as the remote, **Picture of the slide** has three choices:

| Choice | |
| --- | --- |
| A new one for every slide | Comes by itself, as soon as the slide has stopped moving. This is how it is at first. |
| Only when I tap it | Tap the camera to get one |
| None | Leaves more room for the notes |

- The picture gets darker when it shows an earlier slide or step.
- It is a still picture. To see how far a video or Manim scene is, tap it.
- When a computer presents, it is a real screenshot. Phones and tablets can't take one, so they draw the slide again. Ink of the Apple Pencil is not on it, but drawings of the pen are.
- Both devices need version 2.2.0 or later.

## Good to know

- With LAN Link 1.1.0 or newer, a device that you connect like this is only for Note Presenter, and other plugins can't use it. If the devices were connected already, **Connect** lets you allow the other one, and on the device that presents you turn on Note Presenter under the other device in LAN Link.
- Keep both screens on and Obsidian open. If the link drops, LAN Link reconnects by itself. If it doesn't, tap **Connect** and pair again.
- Any device you pair can control the show and see its notes and slides, so pair only with your own.
- Guest, school and hotel Wi-Fi often blocks devices from each other. Use a hotspot there.
