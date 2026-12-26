# Experimental

These have to be turned on in the settings, under **Experimental**. They may still change or go away.

## Spotlight layout

![Robots that swap places: the large one shrinks into the row, and the next one grows out of it](img/characters.gif)

Turn on **Spotlight layout** first. One picture then stands in the middle. The others wait in a row, in one colour. With every slide the row turns, the next one steps forward, and the bars slide to their new values.

Write one slide for each character:

```markdown
---
slide-layout: spotlight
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
| The first picture | The large picture. The row is made from all the others |
| Text above the picture | The left side |
| Text below the picture | The right side |
| A list of numbers, such as `80%` or `8/10` | Bars |
| No picture at all | Everybody next to each other, for a title slide |

PNG or WebP pictures without a background look best. It works for products, team members, planets or anything else.

| Property | On a slide | |
| --- | --- | --- |
| `slide-layout: spotlight` | `layout=spotlight` | Turns it on |
| `slide-bg` | `bg` | Colour behind everything |
| `slide-band` | `band` | Colour of the strip behind the character, or `none` |
| `slide-tint` | `tint` | Colour of the small pictures, or `none` for their own colours. Without it they get the colour of the strip |
| `slide-bars` | `bars` | A colour for the bars, or `false` for a normal list |
| | `group` | A name. Characters with different names get separate rows |

Set these on every slide or once in the properties. For a normal slide in between, write `%% slide layout=auto %%`.

Try [demo-characters.md](../demo-characters.md), and put in your own pictures.

When the setting is off, these slides look like normal ones.
