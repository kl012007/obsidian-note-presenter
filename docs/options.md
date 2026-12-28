# All options

Most options can be set in three places. The last one wins.

1. **Settings:** for all notes.
2. **Properties:** for one note, with `slide-` in front, such as `slide-theme: paper`.
3. **Comment:** for one slide, such as `%% slide theme=neon transition=zoom %%`. `<!-- slide … -->` works too.

An option without a value is on: `%% slide motion %%`. Put `=false` behind it to turn it off. Use quotes around values with spaces.

## Look

| Setting | In the note | On a slide | Values | At first |
| --- | --- | --- | --- | --- |
| [Theme](themes.md) | `slide-theme` | `theme` | `auto` `light` `dark` `paper` `chalk` `aurora` `neon` `poster` | `auto` |
| [Transition](motion.md#transitions) | `slide-transition` | `transition` | `none` `fade` `slide` `zoom` `flip` `morph` | `fade` |
| [Morph time](movement.md#speed) | `slide-time` | `time` | Seconds | `1.2` |
| [Slide shape](themes.md#slide-shape) | `slide-ratio` | | `auto` `"16:9"` `"16:10"` `"4:3"` `"1:1"` `"9:16"` | `auto` |
| [Vertical position](slides.md#automatic-layouts) | `slide-align` | `align` | `center` `top` | `center` |
| [Motion](motion.md#motion) | `slide-motion` | `motion` | on, off | off |
| [Show lists one item at a time](motion.md#one-item-at-a-time) | `slide-steps` | `steps` | on, off | off |
| [Speech mode](slides.md#speech-mode) | `slide-speech` | | on, off | off |
| [Slide numbers](presenting.md#what-is-on-screen) | `slide-numbers` | `numbers` | on, off | off |
| [Progress bar](presenting.md#what-is-on-screen) | `slide-progress` | | on, off | off |
| [Presenter tools](presenting.md#what-is-on-screen) | `slide-tools` | | on, off | off |
| [Apple Pencil](presenting.md#apple-pencil) | | | Draws and fades, draws and stays until the next slide, doesn’t draw | Draws and fades |
| [Pencil fade time](presenting.md#apple-pencil) | | | 1 to 20 seconds | 4 |
| [Footer](presenting.md#what-is-on-screen) | `slide-footer` | `footer` | Text | None |

## Remote

| Setting | Values | At first |
| --- | --- | --- |
| [Picture of the slide](remote.md#picture-of-the-slide) | A new one for every slide, only when I tap it, none | A new one for every slide |

## Video and Manim

| Setting | In the note | On a slide | Values | At first |
| --- | --- | --- | --- | --- |
| [Play videos when their slide opens](media.md#video) | `slide-autoplay` | `autoplay` | on, off | off |
| [Play Manim scenes when their slide opens](media.md#manim) | | | on, off | off |

## Experimental

| Setting | Values | At first |
| --- | --- | --- |
| [Spotlight layout](experimental.md#spotlight-layout) | on, off | off |

## Slides

These have no setting. `bg`, `dim`, `layout`, `band`, `tint`, `bars` and `class` also work for a whole note, such as `slide-bg: teal`.

| Option | Values |
| --- | --- |
| [`bg`](themes.md#backgrounds) | A colour, gradient, picture or video |
| [`dim`](themes.md#backgrounds) | `0` to `1`, for a picture or video in `bg` |
| [`layout`](slides.md#automatic-layouts) | `auto` `stack` `cover` `section` `center`, and [`spotlight`](experimental.md) |
| [`band`](experimental.md#spotlight-layout) | A colour, or `none` |
| [`tint`](experimental.md#spotlight-layout) | A colour, or `none` |
| [`group`](experimental.md#spotlight-layout) | A name |
| [`bars`](movement.md#bars) | On, or a colour |
| [`invert`](themes.md#invert) | Dark in a light talk, or light in a dark one |
| [`class`](slides.md#your-own-css) | A CSS class |

## On a picture or shape

`x` `y` `w` `h` `rotate` `opacity` `round` `front` `id` `flip` `shadow` `tint` `fit` `color`, explained in [Movement](movement.md#put-a-picture-anywhere).

## Export

| Setting | Values | At first |
| --- | --- | --- |
| [Folder](export.md#in-the-settings) | A folder in your vault | `Exports` |
| [Wait for diagrams](export.md#in-the-settings) | 10 to 300 seconds | 60 |

The export window has its own [options](export.md#options), and remembers them.

## Commands

| Command | |
| --- | --- |
| Present note | Starts at the first slide |
| Present from the current slide | Starts where the cursor is |
| Open slide preview | Shows the slide you are writing |
| Insert new slide | Adds `---` below the cursor |
| Duplicate this slide | Copies the slide the cursor is in |
| Export slides… | Opens the export window |
| Open remote | Turns this device into the [remote](remote.md) for another one |
| Create sample presentation | Makes a note that shows what is possible |
