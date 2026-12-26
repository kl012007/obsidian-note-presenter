# Writing slides

A presentation is one normal note. A line with three dashes starts a new slide.

```markdown
# My talk

---
## First point

Some text

---
## Second point
```

Leave a blank line above `---`. Slides work without it, but Obsidian then shows the text above as a heading in the note.

Dashes inside code, math, comments and tables don't start a slide. Text gets smaller until it fits. If it would become too small to read, the slide scrolls.

**Insert new slide** adds the dashes for you. **Duplicate this slide** copies the slide the cursor is in, which is handy for a [morph](motion.md#morph).

## Automatic layouts

You write the content, and the plugin places it.

![A cover, a section, text next to a picture, a grid, columns and a caption](img/layouts.png)

| On the slide | Becomes |
| --- | --- |
| A `#` title, with or without a line of text | A cover |
| Only a heading | A section, in the middle |
| Text and a picture, video or diagram | Two halves, side by side |
| A heading and several pictures | A grid |
| Only a picture or video | As large as possible |

What comes first in the note goes on the left. On an upright phone, halves and columns go on top of each other.

To choose yourself, write a comment anywhere in the slide:

```markdown
%% slide layout=stack %%
```

| Layout | |
| --- | --- |
| `auto` | As in the table above |
| `stack` | Everything below each other |
| `cover` | Large title, soft text |
| `section` | In the middle, large heading |
| `center` | Text in the middle |
| `spotlight` | One large picture and a row of small ones. This is [experimental](experimental.md) |

`align=top` starts a slide at the top, and `align=center` puts it in the middle.

## Columns

Three asterisks start a column. A heading before the first one goes across all of them.

```markdown
## Before and after

***

- Slow
- Loud

***

- Fast
- Quiet
```

## Small things

| Write | Get |
| --- | --- |
| `#### Small` right before `# Big` | A small coloured line above the title |
| Text right under a picture, without a blank line | A caption |
| `![[photo.jpg\|300]]` | A picture with a fixed width |
| `[[#Second point]]` | A link to the slide with that title |

## Speaker notes

Text between double percent signs is for you. It isn't on the slide.

```markdown
%% Tell the story about the bicycle. %%
```

Press N to see your notes, or S for the [speaker window](presenting.md#speaker-window). They also go into PowerPoint and PDF handouts.

## Speech mode

With this on, you write your talk as normal text. Plain paragraphs become speaker notes. Headings, lists, pictures, tables and code are what people see.

```markdown
---
slide-speech: true
---
# Bicycles

Good morning. I want to start with a story.

	This line is on the slide, because it starts with a tab.
```

Turn it on for all notes with **Speech mode** in the settings.

## Your own CSS

`%% slide class=big %%` puts a class on a slide, for a CSS snippet in Obsidian:

```css
.np-slide.big { --np-size: 44px; }
```

These variables can be changed: `--np-size` (text size), `--np-pad` (edge), `--np-gap` (space between blocks), `--np-back`, `--np-fg`, `--np-soft`, `--np-accent`, `--np-line`, `--np-fill` (colours), `--np-font`, `--np-title` (fonts).
