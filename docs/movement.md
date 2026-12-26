# Movement

A [morph](motion.md#morph) moves whatever two slides share. On this page you decide where things are, so you also decide how they move.

## Pictures

![Three photos in a row. One moves to the side, becomes the background, and turns into the next photo](img/pictures.gif)

You don't have to do anything special. With `slide-transition: morph`, every picture on a slide moves to its place on the next one:

```markdown
---
slide-transition: morph
---
## Three places

![[hills.jpg]] ![[lake.jpg]] ![[night.jpg]]

---
## The hills

- Warm in the evening

![[hills.jpg]]

---
%% slide bg=[[hills.jpg]] %%
# The hills
```

| From one slide to the next | What happens |
| --- | --- |
| The same picture in another place or size | It moves there |
| The same picture, now as the background, or the other way round | It grows to fill the screen, or shrinks out of it |
| The same picture, cut in another way | The cut changes, and nothing is stretched |
| Another picture | One moves and turns into the other. Photos turn into photos, and figures without a background into figures |
| More pictures than before | The new ones grow in |
| Fewer pictures | The ones that are left out fade away |

This works in text, columns, grids, tables and callouts, and for videos too. If the same picture is there more than once, the nearest ones belong together.

If the wrong two pictures turn into each other, give the right ones the same [name](motion.md#tie-two-things-together).

Try [demo-pictures.md](../demo-pictures.md).

## Put a picture anywhere

![A robot, a circle and a box that move, grow, turn and change colour](img/placed.gif)

Give a picture a place, and it no longer follows the text:

```markdown
---
slide-transition: morph
---
# Morning

![[robot.png|x=66 y=22 h=66]]
%% circle x=6 y=10 w=11 color=orange %%
%% box x=0 y=78 w=100 h=22 color=seagreen %%

---
![[robot.png|x=9 y=8 h=88 flip rotate=-6]]
%% circle x=62 y=8 w=30 color=tomato %%
%% box x=0 y=0 w=42 h=100 color=navy %%
```

On the next slide it can grow, turn, turn over, fade and change colour on the way. Something that is new comes in over the nearest edge.

`x`, `y`, `w` and `h` are parts of the slide in percent: `x=50` starts in the middle. Numbers below 0 or above 100 are outside the slide, so things can wait there or be cut off.

| Option | |
| --- | --- |
| `x`, `y` | The left and top edge. Without them it is in the middle |
| `w`, `h` | Width and height. One is enough for a picture or circle |
| `rotate=20` | Turned by 20 degrees |
| `opacity=0.5` | Half see-through |
| `round=24` | Round corners |
| `front` | In front of the text. Otherwise it is behind it |
| `id=name` | Pictures with the same name become each other, and so do a box and a circle |

Only for pictures:

| Option | |
| --- | --- |
| `flip` | Mirrored |
| `shadow` | With a shadow |
| `tint=navy` | In shades of one colour |
| `fit=cover` | Fills `w` and `h`, and cuts off what is left over |

Only for `box` and `circle`:

| Option | |
| --- | --- |
| `color=teal` | A colour, or a gradient in quotes |

Pictures from the web work too: `![x=10 y=10 h=50](https://…/photo.png)`. So do videos from your vault, which then play silently.

Later things are in front of earlier ones. A shape that touches the edge of the slide goes on to the edge of the screen.

**To make a movement:** run **Duplicate this slide**, then change the numbers in the copy. **Open slide preview** shows where everything is while you type.

## Bars

`%% slide bars %%` turns lists of numbers into bars on any slide, and `%% slide bars=tomato %%` gives them a colour. Every item needs a number at the end, as in `- Speed: 80%`.

## Speed

A morph takes 1.2 seconds. Change it with **Morph time** in the settings, `slide-time: 2` for a note, or `%% slide time=2 %%` for one slide.

## PowerPoint

With **Editable** on, every picture and shape is a separate object, and PowerPoint's own Morph moves them.
