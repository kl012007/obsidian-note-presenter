# Export

Run **Export slides…**, or use the note's menu. Files go into the `Exports` folder of your vault, and an earlier export is never replaced.

| | PowerPoint | PDF | Web page | Images |
| --- | --- | --- | --- | --- |
| Text you can change | Yes, if **Editable** is on | No | No | No |
| Text you can search | Yes, if **Editable** is on | Yes | Yes | No |
| Video files | Play | Picture | Play | Picture |
| YouTube, Vimeo | Picture with a link | Picture | Link, or a player when the page is on a website | Picture |
| Manim | Picture or video | Picture | Picture or video | Picture |
| Speaker notes | Yes | In a handout | No | No |
| Transitions | Yes | No | Morph and fade | No |
| One item at a time | No | No | Yes | No |

## Options

**Editable** (PowerPoint) makes text boxes, lists and tables that you can change. Formulas and diagrams are pictures. When it is off, each slide is one picture that looks exactly as it does in Obsidian.

**Handout** (PDF) makes upright pages with your notes under each slide.

**Quality** is the size of the pictures: small file, Full HD, high or 4K.

**Manim scenes** appears when the note has any. **Last picture** and **Video** play every scene once, which runs the code in the note. **Leave out** doesn't. Making a video needs a device that can encode H.264. Others use the picture.

## In the settings

| Setting | |
| --- | --- |
| Folder | Where exports go. Leave it empty to save next to the note |
| Wait for diagrams | How long to wait for TikZ and other diagrams, and for each Manim scene |

## Title and author

The `title` and `author` properties of the note are saved in the file. Without a title, the name of the note is used.

## Good to know

- Slides are 16:9 unless `slide-ratio` says otherwise.
- Lists are shown in full, except in a web page.
- With **Editable** on, fonts that PowerPoint may not have are replaced by common ones.
- PowerPoint's Morph needs PowerPoint 2019 or later. Older versions show a fade. With **Editable** off, a slide is one picture, so only the whole picture changes.
