/** Shows what a presentation can do. "Create sample presentation" puts it in a new note. */
export const SAMPLE = `---
slide-style: minimal
---
#### Note Presenter
# One note. Every slide.

Tap the right side to go on, or swipe.

%% Text between double percent signs is for you. Press N, or S for a window of its own. %%

---
## Three dashes start a new slide

---
## Say it one at a time

+ A plus sign in place of a minus
+ waits for your tap
+ and it still reads as a normal list

---
## Text next to a picture

Put them in one slide and they share it. On an upright phone they stack.

\`\`\`mermaid
graph LR
  Note --> Slides --> PowerPoint
  Slides --> PDF
\`\`\`

---
## Your own columns

Three asterisks start a column.

***

$$\\int_0^2 x^2\\,dx = \\frac{8}{3}$$

---
## TikZ

\`\`\`tikz
\\begin{document}
\\begin{tikzpicture}[scale=1.5]
\\draw[->] (-0.2,0) -- (3.2,0) node[right] {$x$};
\\draw[->] (0,-0.2) -- (0,2.4) node[above] {$y$};
\\draw[thick, blue, domain=0:3, samples=60] plot (\\x, {1.1 + sin(\\x*120)});
\\end{tikzpicture}
\\end{document}
\`\`\`

---
## Manim Live

\`\`\`manim
from manim import *

class SquareToCircle(Scene):
    def construct(self):
        square = Square(color=BLUE, fill_opacity=0.5)
        circle = Circle(color=PINK, fill_opacity=0.5)
        self.play(Create(square))
        self.play(Transform(square, circle))
        self.wait(0.5)
\`\`\`

%% TikZ needs the TikZJax plugin, and this needs Manim Live. Press P to play. %%

---
%% slide invert %%
## Turn a slide dark

---
%% slide theme=aurora motion transition=zoom %%
#### Or go the other way
# Maximal

Add \`slide-style: maximal\` to the properties of the note, or choose it in the settings.
`;
