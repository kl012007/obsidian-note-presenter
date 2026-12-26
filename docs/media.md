# Video, Manim and diagrams

## Video

| Write | Get |
| --- | --- |
| `![[clip.mp4]]` | A video from your vault |
| `![](https://…/clip.mp4)` | A video file from the web |
| `![](https://www.youtube.com/watch?v=…)` | YouTube |
| `![](https://vimeo.com/…)` | Vimeo |
| `%% slide bg=[[clip.mp4]] %%` | A silent video behind the slide |

Tap a video or press P to play it. It stops when you go to another slide.

**Play videos when their slide opens** (`slide-autoplay: true`, or `%% slide autoplay %%` for one slide) starts video files by themselves. It doesn't start YouTube or Vimeo. Phones may keep a video silent until you tap it.

MP4 works on every device and in PowerPoint.

## Manim

Write a scene in a `manim` code block. It needs the [Manim Live](https://github.com/kl012007/obsidian-manim-live) plugin.

Tap the scene or press P to play it.

**Play Manim scenes when their slide opens** is only in the settings, and a note can't turn it on. It runs the Python code in the note with access to your vault, so leave it off for notes from other people.

## TikZ, Mermaid and other plugins

Obsidian draws the slides, so code blocks from other plugins generally work. TikZ needs a plugin such as TikZJax. The slides next to the current one are drawn ahead of time, so you don't wait for diagrams while you talk.

Diagrams are made as large as fits.
