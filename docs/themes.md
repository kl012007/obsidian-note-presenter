# Themes and backgrounds

![The seven themes](img/themes.png)

| Theme | |
| --- | --- |
| `auto` | The colours and font of your Obsidian theme |
| `light`, `dark` | Plain, with a system font |
| `paper` | Warm white with a serif font |
| `chalk` | A green board with a handwriting font |
| `aurora` | A gradient of three colours |
| `neon` | Black with a glowing grid |
| `poster` | Bright colours and very large titles |

Fonts come from your device, so they can look a little different on another one.

Choose a theme for all notes in the settings, for one note in its properties, or for one slide in a comment:

```markdown
---
slide-theme: paper
---
# My talk

---
%% slide theme=neon %%
## Only this slide
```

## Gradients

`aurora` puts its colours in a different place on every slide, in a circle of four. When the transition is `fade` or `morph`, one gradient flows into the next. With [motion](motion.md#motion) on, it also drifts slowly while a slide is shown.

`poster` works the same way with four solid colours.

For a gradient of your own, give any CSS gradient to `bg`, in quotes:

```markdown
%% slide bg="linear-gradient(120deg, #12355b, #7a2a8c)" theme=dark %%
%% slide bg="radial-gradient(circle at top left, #ffd873, #b4472e)" theme=light %%
```

The theme still decides the colour of the text, so pick a dark theme for a dark gradient.

## Backgrounds

| Write | Get |
| --- | --- |
| `bg=#12355b` or `bg=teal` | A colour |
| `bg="linear-gradient(…)"` | A gradient |
| `bg=[[photo.jpg]]` | A picture from your vault |
| `bg=[[clip.mp4]]` | A silent video that repeats |
| `bg=https://…/photo.jpg` | A picture from the web |

Text on a picture or video is always white, and the picture is darkened so that you can read it. `dim` sets how much, from `0` (not at all) to `1` (black). It is `0.45` if you leave it out.

```markdown
%% slide bg=[[photo.jpg]] dim=0.2 %%
```

## Invert

`%% slide invert %%` makes a slide dark in a light talk, or light in a dark one. Use it to make one slide stand out.

## Slide shape

| `slide-ratio` | |
| --- | --- |
| `auto` | Fills the screen, and is upright on an upright phone. Exports use 16:9 |
| `"16:9"`, `"16:10"`, `"4:3"` | Wide |
| `"1:1"` | Square |
| `"9:16"` | Upright |

Backgrounds always reach the edges of the screen.
