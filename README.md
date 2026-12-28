# Note Presenter

An Obsidian plugin that presents a note as slides, on mobile and desktop. Everything stays in one `.md` file, with `---` between slides. Whatever two slides have in common can morph from one to the next.

Works with math, Mermaid, TikZ, [Manim Live](https://github.com/kl012007/obsidian-manim-live), video files, YouTube and Vimeo. Exports to PowerPoint, PDF, HTML and images.

## Install with BRAT

1. Install **BRAT** from Settings → Community plugins.
2. Run the command **BRAT: Add a beta plugin for testing**.
3. Enter `kl012007/obsidian-note-presenter`, pick the latest version, and leave "Enable after installing" on.

This works the same way on mobile.

To install by hand, copy `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/kl012007/obsidian-note-presenter/releases/latest) into `<vault>/.obsidian/plugins/note-presenter/`.

## Use

```markdown
# My talk

---
## First point

![[diagram.png]]

---
## Second point

+ These appear
+ one at a time

%% Only I can see this. %%
```

Open the note and tap the presentation icon, or run **Present note**. **Create sample presentation** makes a note that shows most of what is possible.

You don't lay out slides yourself. A title alone becomes a cover, a heading alone becomes a section, and text and a picture go side by side, or on top of each other on an upright phone. Text shrinks when there is too much of it.

| Write | Get |
| --- | --- |
| `---` | A new slide |
| `***` | A new column |
| `+ item` | A list item that waits for a tap |
| `%% text %%` | Speaker notes |
| `## Title ^name` | A name that [ties two blocks together](docs/motion.md#tie-two-things-together) in a morph |
| `![[clip.mp4]]` | A video from your vault |
| `![](https://www.youtube.com/watch?v=…)` | A YouTube or Vimeo video |
| Text right under a picture | Its caption |
| `#### small` right before `# Big` | A small line above the title |

Leave a blank line above `---`. Slides work without it, but Obsidian then shows the text above as a heading in the note.

## Moving around

| | Touch | Keys |
| --- | --- | --- |
| Next | Tap, or swipe left | → Space Enter Page Down |
| Back | Tap the left edge, or swipe right | ← Backspace Page Up |
| First, last | | Home, End |
| All slides | | O |
| Play video or Manim | Tap it | P |
| Notes, speaker window | | N, S |
| Pen, erase, pointer | | D, C, L |
| [Draw for a moment](docs/presenting.md#apple-pencil) | Apple Pencil | |
| Blank screen, full screen | | B, F |
| Close | | Esc |

Turn on **Presenter tools** in the settings to get buttons for the pen, pointer, notes and timer. The speaker window needs desktop.

## Remote

Use a second phone as the remote: a trackpad, back and forward buttons, a small picture of the slide, and your notes, which the audience does not see. It works phone to phone over Wi-Fi, through [LAN Link](https://github.com/kl012007/obsidian-lan-link). See [how to connect](docs/remote.md).

## Morph

![Three photos in a row. One moves to the side, becomes the background, and turns into the next photo](docs/img/pictures.gif)

Add `slide-transition: morph` to the note. Every picture then moves from its place on one slide to its place on the next, or turns into the picture that comes after it. These are normal pictures in normal Markdown:

```markdown
---
slide-transition: morph
---
## Three places

![[hills.jpg]] ![[lake.jpg]] ![[night.jpg]]

---
## The hills

![[hills.jpg]]

---
%% slide bg=[[hills.jpg]] %%
# The hills
```

You can also [put pictures and shapes anywhere](docs/movement.md#put-a-picture-anywhere) and let them fly, turn and change colour. Text, formulas, code and flowcharts [move too](docs/motion.md#morph).

**Duplicate this slide** is the quickest way to start. There is a demo in [demo-pictures.md](demo-pictures.md).

## Look

![The seven themes](docs/img/themes.png)

- **Themes:** `auto`, `light`, `dark`, `paper`, `chalk`, `aurora`, `neon`, `poster`
- **Transitions:** `none`, `fade`, `slide`, `zoom`, `flip`, `morph`
- **Backgrounds:** a colour, gradient, picture or video
- **Motion:** content that moves in, and gradients that drift

Slides are plain at first and follow your Obsidian theme. Change that for all notes in the settings, for one note in its properties, or for one slide in a comment:

```markdown
---
slide-theme: chalk
slide-transition: slide
slide-footer: Physics 101
---
# My talk

---
%% slide theme=aurora motion %%
## Only this slide
```

Every option is explained in the [docs](docs/README.md), with [all of them in one table](docs/options.md).

### Speech mode

With `slide-speech: true` you write your talk as normal text. Plain paragraphs become speaker notes, while headings, lists and media are what people see. Indent a paragraph with a tab to show it.

## TikZ, Manim and other plugins

Slides are rendered by Obsidian, so code blocks from other plugins generally work. TikZ needs a plugin such as TikZJax, and Manim needs [Manim Live](https://github.com/kl012007/obsidian-manim-live).

Tap a Manim scene or press P to play it. Scenes can also play when their slide opens. That runs the Python code in the note with access to your vault, so it is off by default and a note can't turn it on. Only use it with notes that you trust.

## Export

Run **Export slides…**, or use the note's menu. Files are saved in the `Exports` folder of your vault.

| Format | What you get |
| --- | --- |
| PowerPoint | Text, tables, pictures, videos and speaker notes that you can edit, or one exact picture for each slide |
| PDF | One page for each slide, or a handout with your notes under each slide |
| Web page | One HTML file that presents itself in any browser, phones included |
| Images | A PNG for each slide, in a zip |

Manim scenes are exported as their last picture or, for PowerPoint and web pages, as a video. This plays every scene once.

## Limits

- PowerPoint gets math and diagrams as pictures. It keeps transitions and morph, but not steps or motion.
- YouTube and Vimeo videos need the internet. Exports show them as a link or a player, not as a file.
- Manim video needs a device that can encode H.264. Others get the picture.
- Phones may keep a video silent until you tap it.

## Important Notice

Please keep in mind this is a personal endeavour filled with some clanker-slop however any issue reported is always welcome

## Build

    npm install && npm run build

`npm test` runs the tests.

## Release

Bump `version` in `manifest.json` (and add it to `versions.json`), then push to `main`. A workflow builds and publishes the release.

## Credits

Automatic layouts and speech mode are inspired by [iA Presenter](https://ia.net/presenter). This plugin is not connected to it.

PptxGenJS (MIT), JSZip (MIT), Mediabunny (MPL-2.0). Full texts are in `THIRD_PARTY_LICENSES.txt`. This plugin is MIT licensed.
