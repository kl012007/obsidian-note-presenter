---
slide-transition: morph
slide-footer: Circles make waves
---
#### Note Presenter demo
# Circles make waves

A short talk that shows what the plugin can do

%% These are speaker notes. Only you see them: press N, or S for a separate window. The TikZ slides need TikZJax, and the Manim slides need Manim Live. %%

---
## Circles make waves

Three questions

%% This note uses "slide-transition: morph". Whatever is on both slides moves to its new place, like the title here. %%

---
## Three questions

+ What does a circle have to do with a wave?
+ How do you add waves together?
+ What can you build with that?

%% A plus sign in place of a minus makes each item wait for a tap. %%

---
%% slide invert %%
## Start with a circle

%% A heading alone becomes a section slide. "slide invert" makes this one dark, or light if your theme is dark. %%

---
## Height becomes the wave

Follow a point around the circle and write down how high it is.

```tikz
\begin{document}
\begin{tikzpicture}[scale=1.3]
\draw[gray] (-1.3,0) -- (5.6,0);
\draw[thick] (0,0) circle (1);
\draw[thick, red] (0,0) -- (50:1);
\fill[red] (50:1) circle (0.06);
\draw[dashed, gray] (50:1) -- ({1.6+50/90},{sin(50)});
\draw[thick, blue, domain=0:360, samples=80] plot ({1.6+\x/90},{sin(\x)});
\fill[red] ({1.6+50/90},{sin(50)}) circle (0.06);
\end{tikzpicture}
\end{document}
```

%% Text and a diagram on one slide go side by side. On an upright phone they stack. %%

---
## Watch it turn

```manim
from manim import *

class CircleToWave(Scene):
    def construct(self):
        t = ValueTracker(0)
        middle = LEFT * 4.5
        circle = Circle(radius=1.3, color=WHITE).move_to(middle)
        axis = Line(LEFT * 2.5, RIGHT * 5.5, color=GREY)

        def point():
            a = t.get_value()
            return middle + 1.3 * np.array([np.cos(a), np.sin(a), 0])

        def tip():
            a = t.get_value()
            return np.array([-2.5 + a * 0.6, 1.3 * np.sin(a), 0])

        arm = always_redraw(lambda: Line(middle, point(), color=RED))
        dot = always_redraw(lambda: Dot(point(), color=RED))
        link = always_redraw(lambda: Line(point(), tip(), color=GREY, stroke_width=2))
        wave = always_redraw(lambda: FunctionGraph(
            lambda x: 1.3 * np.sin((x + 2.5) / 0.6),
            x_range=[-2.5, -2.49 + t.get_value() * 0.6], color=BLUE))
        self.play(Create(circle), Create(axis))
        self.add(arm, link, wave, dot)
        self.play(t.animate.set_value(4 * PI), run_time=6, rate_func=linear)
        self.wait(0.5)
```

%% Tap the scene or press P to play it. %%

---
## The same thing in one line

$$y(t) = A \sin(2\pi f t + \varphi)$$

***

| Letter | Changes |
| --- | --- |
| $A$ | How loud |
| $f$ | How high |
| $\varphi$ | Where it starts |

%% Three asterisks start a new column. %%

---
%% slide bg=#12355b theme=dark %%
## Now add them up

$$f(x) = \sin x$$

---
%% slide bg=#12355b theme=dark %%
## Now add them up

$$f(x) = \sin x + \frac{\sin 3x}{3}$$

---
%% slide bg="linear-gradient(120deg, #12355b, #7a2a8c)" theme=dark %%
## Now add them up

$$f(x) = \frac{4}{\pi}\left(\sin x + \frac{\sin 3x}{3} + \frac{\sin 5x}{5} + \cdots\right)$$

%% Formulas morph sign by sign. bg takes a colour, a gradient, or a picture or video from your vault, such as bg=[[photo.jpg]] dim=0.4. %%

---
## Smooth waves, sharp corners

```manim
from manim import *

class SquareWave(Scene):
    def construct(self):
        axes = Axes(x_range=[0, 12, 2], y_range=[-1.5, 1.5, 1], x_length=11, y_length=5)

        def partial(n):
            return lambda x: 4 / PI * sum(np.sin(k * x) / k for k in range(1, 2 * n, 2))

        graph = axes.plot(partial(1), x_range=[0, 12, 0.03], color=BLUE)
        label = Text("1 wave").to_edge(UP)
        self.play(Create(axes))
        self.play(Create(graph), Write(label))
        for n in [2, 4, 10]:
            self.play(
                Transform(graph, axes.plot(partial(n), x_range=[0, 12, 0.03], color=BLUE)),
                Transform(label, Text(f"{n} waves").to_edge(UP)))
            self.wait(0.4)
```

---
## Try it yourself

```python
from math import sin

def wave(x):
    return sin(x)
```

---
## Try it yourself

```python
from math import pi, sin

def square(x, waves):
    odd = range(1, 2 * waves, 2)
    return 4 / pi * sum(sin(k * x) / k for k in odd)

print(square(1, 100))  # close to 1
```

---
## Where it is used

```mermaid
graph LR
  Sound --> Fourier[Split into waves]
```

---
## Where it is used

```mermaid
graph LR
  Sound --> Fourier[Split into waves]
  Picture --> Fourier
  Fourier --> MP3
  Fourier --> JPEG
  Fourier --> Tuner[Guitar tuner]
```

---
## See it drawn with circles

![](https://www.youtube.com/watch?v=r6sGWTCMz2k)

%% By 3Blue1Brown. This one needs the internet. A video in your vault works the same way: ![[clip.mp4]] %%

---
## Remember

> [!tip] One idea
> Any repeating shape is a pile of circles, each turning at its own speed.

---
%% slide theme=aurora motion transition=zoom %%
#### Gradient and motion
# Thanks!

This slide has `theme=aurora motion transition=zoom`

%% Now run "Export slides…" to get this talk as PowerPoint, PDF, a web page or images. %%
