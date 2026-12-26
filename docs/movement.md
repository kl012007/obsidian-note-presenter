# Movement

A [morph](motion.md#morph) moves whatever two slides share. On this page you decide where things are, so you also decide how they move.

## Character select

![Robots that swap places: the large one shrinks into the row, and the next one grows out of it](img/characters.gif)

One picture stands in the middle. The others wait in a row, in one colour. With every slide the row turns, the next one steps forward, and the bars slide to their new values.

Write one slide for each character:

```markdown
---
slide-layout: select
slide-bg: "#f5b800"
slide-band: "#0b6fc2"
slide-theme: light
---
# Choose your robot

---
#### The workshop

# Bolt

Runs on lightning.

![[bolt.png]]

**Job:** Courier

- Speed: 95%
- Strength: 40%

---
#### The workshop

# Dozer

Moves mountains.

![[dozer.png]]

**Job:** Builder

- Speed: 25%
- Strength: 100%
```

| On the slide | Becomes |
| --- | --- |
| The first picture | The large character. The row is made from all the others |
| Text above the picture | The left side |
| Text below the picture | The right side |
| A list of numbers, such as `80%` or `8/10` | Bars |
| No picture at all | Everybody next to each other, for a title slide |

PNG or WebP pictures without a background look best. It works for products, team members, planets or anything else.

| Property | On a slide | |
| --- | --- | --- |
| `slide-layout: select` | `layout=select` | Turns it on |
| `slide-bg` | `bg` | Colour behind everything |
| `slide-band` | `band` | Colour of the strip behind the character, or `none` |
| `slide-tint` | `tint` | Colour of the small pictures, or `none` for their own colours. Without it they get the colour of the strip |
| `slide-bars` | `bars` | A colour for the bars, or `false` for a normal list |
| | `group` | A name. Characters with different names get separate rows |

Set these on every slide or once in the properties. For a normal slide in between, write `%% slide layout=auto %%`.

Try [demo-characters.md](../demo-characters.md), and put in your own pictures.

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

The same picture on the next slide flies to its new place. It can grow, turn, turn over, fade and change colour on the way. Something that is new comes in over the nearest edge.

`x`, `y`, `w` and `h` are parts of the slide in percent: `x=50` starts in the middle. Numbers below 0 or above 100 are outside the slide, so things can wait there or be cut off.

| Option | |
| --- | --- |
| `x`, `y` | The left and top edge. Without them it is in the middle |
| `w`, `h` | Width and height. One is enough for a picture or circle |
| `rotate=20` | Turned by 20 degrees |
| `opacity=0.5` | Half see-through |
| `round=24` | Round corners |
| `front` | In front of the text. Otherwise it is behind it |
| `id=name` | Two pictures with the same name become each other, and so do a box and a circle |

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
