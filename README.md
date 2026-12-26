# Note Presenter

An Obsidian plugin that presents a note as slides, on mobile and desktop. Everything stays in one `.md` file, with `---` between slides. It is plain by default, and you can turn it up as far as you like.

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
| Blank screen, full screen | | B, F |
| Close | | Esc |

Turn on **Presenter tools** in the settings to get buttons for the pen, pointer, notes and timer. The speaker window needs desktop.

## Minimal or maximal

**Minimal** follows your Obsidian theme and shows only your content. **Maximal** adds animated backgrounds, bigger transitions, steps, numbers, a progress bar and presenter tools. Choose one in the settings and change any part of it.

- **Themes:** `auto`, `light`, `dark`, `paper`, `chalk`, `aurora`, `neon`, `poster`
- **Transitions:** `none`, `fade`, `slide`, `zoom`, `flip`

A note can have its own look through its properties:

```yaml
slide-style: maximal
slide-theme: chalk
slide-transition: slide
slide-ratio: "16:9"
slide-footer: Physics 101
```

`slide-align`, `slide-motion`, `slide-steps`, `slide-speech`, `slide-numbers`, `slide-progress`, `slide-tools` and `slide-autoplay` work too.

So can a single slide, with a comment anywhere in it:

```markdown
%% slide theme=neon transition=zoom %%
%% slide bg=[[photo.jpg]] dim=0.4 %%
%% slide invert %%
```

| Setting | Values |
| --- | --- |
| `theme`, `transition` | As above |
| `bg`, `dim` | A colour, picture or video, and how much to darken it, from 0 to 1 |
| `layout` | `auto`, `stack`, `cover`, `section`, `center` |
| `align` | `center`, `top` |
| `invert` | Light on dark, or the other way round |
| `motion`, `steps`, `autoplay` | On, or `=false` for off |
| `footer`, `class` | Text, and a CSS class for your own snippets |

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

- PowerPoint gets math and diagrams as pictures, and has no animations or steps.
- YouTube and Vimeo videos need the internet. Exports show them as a link or a player, not as a file.
- Manim video needs a device that can encode H.264. Others get the picture.
- Phones may keep a video silent until you tap it.

## Important Notice

Please keep in mind this is a personal endavour filled with some clanker-slop however any issue reported is always welcome

## Build

    npm install && npm run build

`npm test` runs the tests.

## Release

Bump `version` in `manifest.json` (and add it to `versions.json`), then push to `main`. A workflow builds and publishes the release.

## Credits

Automatic layouts and speech mode are inspired by [iA Presenter](https://ia.net/presenter). This plugin is not connected to it.

PptxGenJS (MIT), JSZip (MIT), Mediabunny (MPL-2.0). Full texts are in `THIRD_PARTY_LICENSES.txt`. This plugin is MIT licensed.
