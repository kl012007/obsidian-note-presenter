# Motion and transitions

## Morph

![Words, a formula, code and a diagram moving from one slide to the next](img/morph.gif)

Morph looks for things that are on both slides, and moves them from the old place to the new one. Everything else fades.

```markdown
---
slide-transition: morph
---
# Circles make waves

---
## Circles make waves

- Start with a circle
- Follow one point

---
## Follow one point

![[circle.png]]
```

The title shrinks into place. Then the second list item becomes the next title.

The easiest way to make one:

1. Put the cursor in a slide.
2. Run **Duplicate this slide**.
3. Change the copy: add a line, move a picture, extend a formula.

What moves:

| | How it is matched |
| --- | --- |
| Text | Word by word, when the text is the same or mostly the same. It can change size, colour and place, and go from a list to a title |
| Formulas | Sign by sign |
| Code | Word by word, and the box grows with it |
| Pictures and videos | [Every one of them](movement.md#pictures), also when it is another picture |
| Mermaid flowcharts | Boxes with the same text |
| Other diagrams and Manim scenes | One on each slide: the old one turns into the new one |
| Shapes | The same kind, or the same `id` |
| Bars | In order |
| Backgrounds | One blends into the other |

More about pictures, and how to place them yourself: [Movement](movement.md).

### Tie two things together

When two blocks have nothing in common, give both the same name with `^`, as in Obsidian's block links:

```markdown
## Question ^top

---
## Answer ^top
```

For pictures, code and diagrams, put the name on its own line below:

```markdown
![[before.png]]

^photo
```

Going back plays the morph in reverse. If your device is set to reduce motion, slides change without it.

PowerPoint exports use PowerPoint's own Morph, which is in PowerPoint 2019, 2021 and Microsoft 365. Older versions show a fade. Web page exports morph like the plugin does.

## Transitions

![Fade, slide, zoom and flip](img/transitions.gif)

| Transition | |
| --- | --- |
| `none` | The next slide is just there |
| `fade` | It fades in |
| `slide` | It pushes the old one away |
| `zoom` | It comes from behind |
| `flip` | It turns like a card |
| `morph` | See above |

Set one for the whole note with `slide-transition: zoom`, or for one slide:

```markdown
%% slide transition=flip %%
```

A slide's transition is how it comes in.

## Motion

![A slide whose blocks come in one after another over a moving gradient](img/motion.gif)

With motion on, the blocks of a slide rise into place one after another. Two themes also move while a slide is shown: the gradient of `aurora` drifts, and the grid of `neon` runs towards you. The picture above shows the gradient eight times faster than it is.

```markdown
---
slide-motion: true
slide-theme: aurora
---
```

For one slide, write `%% slide motion %%` or `%% slide motion=false %%`. After a morph the blocks don't rise, because they are already moving.

Exports have no motion.

## One item at a time

A plus sign in place of a minus makes a list item wait for a tap:

```markdown
+ First this
+ Then this
```

`slide-steps: true` does this for every list. For one slide, use `%% slide steps %%` or `%% slide steps=false %%`.

Going back takes the items away again. Web page exports keep the steps, and the other formats show all items.
