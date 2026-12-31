# Designing a publication

Is it worth waiting for a better answer? In
[First Isn’t Always Best](https://eberkut.github.io/dataviz/are-we-there-yet/first-back-or-first-green/),
we replay
[8,197 groups of five Terminal-Bench attempts](methodology/waiting.md#terminal-bench-cohort) as if
the five attempts in each group started together. Extend the deadline from five to thirty minutes
after the first answer. With a perfect checker, the pass rate rises from 57.13% to 60.71%. Pick a
returned answer at random and the expected pass rate falls from 46.61% to 44.48%.

The table gives the exact rates at one deadline. Draw both lines against the same clock and
you can see where they part company. Keep the first answer’s pass rate in view as a reference.
Now the reader can try a deadline of their own and see what the extra time buys.

## Developing a publication

What would someone learn here that they could easily miss in the headline figure? A useful
story might explain why an average hides a difference, help someone make a decision or give
them a way to investigate a place they know.

Design for the whole dataset. An opening example can invite people in. Set it aside and ask
what they can see across the collection of observations. Can they spot a pattern, find a case
of their own and see how it fits? An overview can show the distribution without listing every
item. Let readers move between the overview and the detail without losing their place.

1. **Establish the finding.** Recalculate the opening result from the original records,
   independently of the proposed example. Vary plausible assumptions about who counts, the
   period and the denominator. Look for counterexamples. How often does the pattern hold?
   Narrow the claim or set the story aside if the evidence cannot support it.
2. **Study the subject.** Look at the objects, places and practices behind the measurements.
   How do people who work with them spot the difference you want to show? Find an outstanding
   example of [visual journalism](#study-a-design-decision) that solves a similar problem.
   Explain which design choice makes it work and try that choice with your observations.
3. **Render competing designs.** Use the same real observations in each
   [prototype](#sketch-the-discovery). Vary what a reader sees first and what they can do
   next. Show the opening and the result of one meaningful action in a browser at desktop
   and phone widths.
4. **Choose a design.** Compare the prototypes side by side. Which makes the finding easiest
   to see? Try a case you did not use to design either prototype. Can a reader follow what
   changed and tell whether the result is typical? Which design makes exploration more
   enjoyable? What invites another look?
   Explain what the chosen design makes clearer and what readers lose by giving up the
   strongest alternative. If none improves on a small table, try the table.
5. **Build the publication.** Follow the [architecture guide](architecture.md#adding-a-publication)
   and run the [checks](../CONTRIBUTING.md#checks). Use the opening result and a contrasting
   case to check that the comparison survives changes of input, layout and output format.
6. **Seek an independent review.** Ask someone who did not design the page to
   [review the finished story](../CONTRIBUTING.md#visual-and-editorial-review). If they draw
   a stronger conclusion than the data support, find the words or marks that led them there.
   Check any revisions in the browser.

## Find the question

Picture someone arriving with a decision to make. Write down what they can change, what stays
fixed and what the records let them conclude. Try answering with a sentence and a small table.
Sketch the view that would make something else apparent. What pattern is hard to see in the
table? What could the reader investigate by changing the example?

Read the question and the control labels aloud without the surrounding text. Can someone
name the things being compared and say what each choice would do? Spell out what a category
includes before using a shorter label. Keep the same names in the result and the download.

Try a second case where the answer changes or the evidence runs out. If the proposed headline
only works for the opening example, give it a narrower scope. For a decision the reader makes
before a reveal, make the stakes and the available information clear without giving away the
outcome.

Read the opening without touching a control. What can you already tell from the marks?
Show the screen to someone without explaining your intent. Ask what they noticed, what
they would try next and where they hesitated. Record what they actually said. A simulated
review can uncover a confusing label, but only a reader can tell you how they used the page.

Double the number of items in a sketch. Does the first comparison still fit? Can a reader
find a particular item without passing everything else? Keep the opening small enough to
read as a whole and give the rest of the collection a clear way in. Check that the examples
still tell an honest story when you bring the omitted observations back.

Separate the finding you can explain from the question the reader can pursue.
[Alberto Cairo](https://www.peachpit.com/articles/article.aspx?p=1928560) describes both
roles for a graphic. For a useful test of the second, try
[Bret Victor’s *Explorable Explanations*](https://worrydream.com/ExplorableExplanations/).
Which assumption in your opening sentence could the reader change? If a static view already
answers the question, keep it and save the interaction for a comparison that needs it.

## Give the story a visual identity

Look for a visual idea in the subject itself. The tape recorder on the cover of
[Are We There Yet?](https://eberkut.github.io/dataviz/are-we-there-yet/) introduces a playhead.
In [Rewind](https://eberkut.github.io/dataviz/are-we-there-yet/rewind/), choose **Show the
finish**. The gold playhead marks the same step on the curve for all 500 runs and on the
timelines for eight handpicked examples. On narrow screens each track gets its own gold
marker. The marks stay aligned without cutting through the labels above each track.

Cover the recorder illustration. What character does the page lose? Now hide the gold
markers. How would you find the same step on the curve and on an individual run? Try this
with your own sketch to see which details give the story its character and which help
readers make a comparison. Some do both.

### Sketch the discovery

What image would you draw from memory the next day? In
[Population Mountains](https://pudding.cool/2018/12/3d-cities-story/), Matt Daniels builds a
landscape from population counts. The shape of a city changes with the distribution of its
people. Imagine redistributing the same population evenly. If the picture barely changes,
what else could the observations determine?

What would the sketch make someone believe? Try the same question with the phone layout and
the exported image. If a shorter ranking jumps from eighth to fifty-sixth, show the break and
the ranks. A reader should be able to explain why those two rows sit together.

Bring a reference to the sketch review. Pick a specific decision you admire and try it with
your own observations. Change the composition enough to test a different idea. For a story
about seasonal prices, fill one screen with the whole year and another with a single week’s
shopping. A third might pair the same weeks in two places. Use the same records in each.
Which version invites a question that the others leave hidden?

Render the strongest alternatives at reading size. Put the opening and one revealing change
side by side for each. Give a reviewer a chance to describe the pictures before explaining
the intent. Ask where they looked twice, which comparison surprised them and what they would
show someone else. If they remember the illustration but have to hunt for the difference,
try making the difference part of the drawing.

### Compose the sequence

Decide which parts of the picture stay in place as the story progresses. In
[Seven Days of Unwrapping the King](https://www.informationisbeautifulawards.com/showcase/6087-seven-days-of-unwrapping-the-king),
National Geographic follows the sequence in the excavation journals. Sketch your own sequence
as a row of stills. Where does a new observation change the reader’s interpretation of the
previous one? Keep the earlier mark visible there, or leave a reference at its old position.

Try one comparison at two distances. From across the room, look for a distinctive silhouette
and a clear direction of change. At the desk, look for a detail that rewards close reading.
[Giorgia Lupi and Stefanie Posavec’s postcards](https://giorgialupi.com/dear-data) invite
readers to decode the individual marks with a key on the reverse. On a screen, try placing
one worked example directly on the drawing. Keep the rest of the key within reach.

Use type to set the pace. Print the opening at half size. Read only the largest words and
numbers, in the order they catch your eye. A headline about a total followed by two big
numbers can imply that the two add up to the total. Show what remains before inviting
readers to move on. Reserve the smallest type for details they can safely skip.

Lay out the opening at phone and desktop sizes using real labels and values. Decide where
the eye should land first and what it should find next. Try the following edits on the sketch.

- **Cover the second graphic.** What can you no longer tell? If it explains a particular
  observation, try placing it beside that observation. If nothing is lost, leave the space open.
- **Shuffle the marks.** If the order is arbitrary, rearrange it. Do apparent clusters come
  and go? Give position a meaning or choose a form that makes the total easier to read.
- **Remove the frames.** Use alignment and space to show which control, result and graphic
  belong together. Restore a boundary where it helps distinguish separate comparisons.
- **Look at the page in greyscale.** Check which marks dominate. If the decoration or grid
  is easier to see than the data, change its weight. Preserve distinctions with labels,
  position, line styles or texture wherever colour carries meaning.
- **Change the numbers.** Set a narrow value beside a wide one, change the sign and try the
  longest label in the publication’s language. Align comparable digits. Use tabular figures
  for changing readouts and reserve room for the widest value. Inspect small type at its actual
  size. [Datawrapper’s type specimens](https://www.datawrapper.de/blog/fonts-for-data-visualization)
  show how numeral widths and weights change a table.

View the collection teaser, article and exported graphic together. Carry a recognizable detail
across them, such as a drawn shape, a type treatment or a distinctive way of marking time.
Keep navigation familiar across the collection. Choose the composition, palette, illustration
and voice for each story.

## Make the comparison visible

Use the
[Financial Times Visual Vocabulary](https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md)
to find two ways to show the same relationship. Draw both with the same observations.
Try a crowded case and a sparse one.

Ask what the eye has to judge. In a stacked bar chart, the bottom segments share a baseline.
To compare two middle segments, the reader must judge lengths with different starting
points. Try aligned dots if that is the comparison that matters.
[Cleveland and McGill](https://faculty.washington.edu/aragon/classes/hcde511/s12/readings/cleveland84.pdf)
illustrate the distinction on page 533. Check the task as well as the marks. In
[Kim and Heer’s experiment](https://idl.uw.edu/papers/task-data-effectiveness), people could
compare individual points in a coloured scatterplot but struggled to summarize groups as
the number of categories grew.

If lines overlap, try small multiples. Sketch the race in two panels, one for a perfect
checker and one for a random pick. Use identical scales and repeat the first-answer rate
in both. Can you follow the random pick more easily where it nearly touches the reference
line? Can you still judge the gap between the strategies at five minutes? Edward Tufte
discusses small multiples in
[*The Visual Display of Quantitative Information*](https://www.edwardtufte.com/book/the-visual-display-of-quantitative-information/).

| What the reader wants to do | What to try | What could mislead them |
| --- | --- | --- |
| Compare two amounts | Align dots on a common scale, or start bars at zero. | Independent scales can make unequal changes look identical. |
| See when two strategies diverge | Draw both against the same clock. Label the reference and mark the selected time. | A change of scale between selections can look like a change in the data. |
| Find a seasonal pattern | Align recurring dates and give missing observations a distinct mark. | Empty space can mean zero, missing data or a date outside the survey. |
| Find a place or compare places | Try a map for a spatial pattern and an ordered list for rank. | A large shaded area can dominate a small one with a more extreme value. |

### Show scale and precision together

Try a proportional symbol when the sheer size of a difference matters. Compare the effect
of grouping many amounts in one image, as in the
[Billion Dollar-o-Gram](https://informationisbeautiful.net/visualizations/the-billion-dollar-o-gram-2009/),
with a pair of marks on a common axis. Can someone see a hundredfold disparity? Can they
also tell which of two nearly equal values is larger?

For circles, make area proportional to the quantity. Four times the amount should double
the radius. If the smaller circle disappears at phone width, give it a pair of fine
registration lines and a direct label. A minimum radius can turn zero into a visible
quantity. Use aligned positions or a labelled close-up for the finer comparison.

Try the smallest nonzero selection. If every line nearly disappears, the chart can look
empty. Magnify all widths by the same factor and show that factor next to the chart and in
its export. Check that the labels still distinguish a small amount rounded to zero from
a missing observation.

### Choose what each mark means

Take a single mark and list what its position, size, colour and texture tell you.
[Jacques Bertin’s *Semiology of Graphics*](https://www.esri.com/en-us/esri-press/browse/semiology-of-graphics-diagrams-networks-maps)
illustrates these choices. On the first map in Still Running?, stripes identify a restart lead even
if the two hues look alike. Within each lead colour, darker shades indicate larger gaps. Check
whether a reader could mistake that darkness for greater certainty.

Use [ColorBrewer’s scheme examples](https://colorbrewer2.org/learnmore/schemes_full.html)
to distinguish unordered categories, ordered values and deviations from a meaningful
midpoint. Test the chosen colours against their actual neighbours. Check
[WCAG 2.2 non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
for the marks needed to understand the chart and identify control states. Inspect thin
lines at their rendered size as well as measuring contrast.

On a map, show a reading at its location unless the data support an estimate for a wider area.
Consult the
[ONS guide to shading areas](https://service-manual.ons.gov.uk/data-visualisation/chart-types/choropleth-maps)
before filling a region. Check the closest pair of labels on a phone. Try shortening or moving one
while keeping the full name available, as in
[Datawrapper’s mobile maps](https://www.datawrapper.de/docs/locator-maps-for-mobile-devices).

### Keep the denominator in view

In the [June example for À prix mûr](methodology/prices.md#reproduce-the-june-example), French
courgettes cost no more than imports in 16 of 17 weeks when loose and 3 of the same 17 weeks
in 1 kg nets. Aligning the weeks lets the reader compare formats. Allow each format its own
weeks and the denominators become 18 and 25. Show the change where readers see the result.
Neither comparison establishes that packaging caused the price difference.

Use a count alongside a percentage when a small sample can look decisive. Give the reader a
way to inspect the dates behind it. In the monthly bars, zero means that no comparable week
met the budget. A dash means there were no comparable weeks.

When two lines cross, check the units behind them. A month can account for a larger share
of annual consumption than of annual withdrawals even when less water was consumed than
withdrawn. Pair each share with its own numerator and denominator. If a reader can select
an exception, check whether rounding hides the difference that made it exceptional.

Find two equal totals made up of different observations. Can the reader see which ones overlap?
Keep scales fixed across views when comparing distances matters. If you rescale to show detail,
make the new range visible beside the marks.

### Check what catches the eye

Read the graphic before the surrounding text. What does each mark represent? When a label
shows a change, can you identify the starting value and the result without doing arithmetic?
Put missing context beside the mark. Try the same test on the exported image, away from the page.

Cover the caption and describe the strongest feature of the chart. Now read the caption alone. If
they tell different stories, try moving the label to the relevant mark, changing the visual emphasis
or rewriting the claim. In a [study of line charts and captions](https://arxiv.org/abs/2101.08235),
readers often reported a prominent feature even when the caption described a subtler one.

Try the annotation at the extremes of the controls. A note about five extra minutes still
needs to name that deadline when the slider moves to thirty. If the note describes the
selection, update it with the marks. Check its placement again on a phone. A leader line
that crosses another series can attach the right words to the wrong observation.
[Rahman and colleagues](https://arxiv.org/abs/2604.07691) illustrate the choices involved
in placing and styling annotations.

Compare strategies with the same choices available to each. If one strategy can use
more information or act over a wider range, vary one advantage at a time. Show how
many cases change in each direction when a small net gain hides losses.

### Show when the conclusion changes

In [Still Running?](methodology/waiting.md#which-tasks-count-most), the first map gives each ongoing
run equal weight. At 30 minutes elapsed with ten left, waiting leads by 6.50 percentage points. Give
each task equal weight and the estimate favours restarting by 5.89 points. The second map marks
opposite signs and uses stripes where the run-weighted interval includes zero. No interval was
calculated for the task-weighted estimate. Put both estimates in the result, the accessible
announcement and the export. Keep the interval beside the estimate it describes. An interval
spanning zero leaves the direction uncertain. An exact tie at zero elapsed time follows from the
pairing rule.

## Let readers explore

In
[three interactive articles studied by Conlen, Kale and Heer](https://idl.uw.edu/papers/idyll-analytics),
some readers skimmed the page before deciding where to spend time. Look at the headings, graphics
and captions in isolation. Could someone following that path mistake a handpicked example for a
typical outcome? Put the distinction where the example appears.

Use a verb that predicts the next state. **Show the finish** in Rewind keeps the selected step
visible while revealing what happened later. Of 500 mini-SWE-agent runs, 90 would pass with a
25-step limit and 162 passed at the end. Selecting [Django #11276](methodology/waiting.md#rewind)
reveals a loss at step 31. Let readers move between the pattern and the exception without
losing their place.

Decide what belongs in a shared link by asking what another person needs to see to check
the claim. In a replay, preserve the stopping point and whether the finish was visible.
In a price comparison, preserve the selected week and the rule for matching weeks. When
a selection is unavailable, explain what changed and offer a way back to a valid view.

Keep controls and feedback close. On a phone, try moving the selected value above the plot, placing
a label at the end of a line or replacing a wide legend with labelled rows. Keep the comparison
intact when reflowing the page. [Hoffswell, Li and Liu](https://idl.uw.edu/papers/responsive-vis)
illustrate how to reposition labels and change marks for a smaller display.

Follow a shortcut and stop scrolling after the last input. Can you see what changed and which
observations count? Try a selection with no answer. Keep the reason and a way to recover near
the control. Repeat with enlarged text. Opening a link at the top tests a different journey.

Try rapid changes, then reverse direction. Keep focus stable and check that the chart, link
and download all reflect the last input, even if an earlier request finishes later.
[Experiments on response time](https://idl.uw.edu/papers/latency) found that delays reduced
how much of a dataset people explored. Test repeated comparisons as well as the first load.
In
[Bartosz Ciechanowski’s Earth and Sun](https://ciechanow.ski/earth-and-sun/), manipulating a
model lets a reader inspect one relationship at a time. Try stopping your transition halfway.
Can the reader follow the same object from its old position to its new one? Preserve the same
information with reduced motion.

Delay a response until someone has started pressing a result. Does the same item
remain under their finger and keep keyboard focus as the new results arrive?
Repeat with text large enough for a status message to wrap.

Test what happens between marks. On a time series, pointing between two lines might mean
“show me the nearest series” or “compare all series on this date”. For the latter, select
by time and report all the values together. The
[Observable Plot pointer examples](https://github.com/observablehq/plot/blob/main/docs/interactions/pointer.md)
show how a nearest-point rule can leave parts of a mark unreachable.

## Support independent reading

Describe the overall pattern in words and offer a way to inspect individual values. For a dense
grid, give the reader a way to jump to a coordinate, move to a neighbour and hear the current
location and result together. Reading every cell in sequence makes it hard to find a boundary.
[Zong and colleagues](https://vis.csail.mit.edu/pubs/rich-screen-reader-vis-experiences/) explore
how screen-reader users navigate between levels of detail.

Try finding an exception without looking at the marks. Can a reader locate a missing
observation, learn why it was excluded and return to the comparison without visiting
every value?

Make the same question answerable by keyboard and touch. Provide a tap or input alternative
to dragging and make details available without hovering. Test those paths separately.
The [W3C guidance on dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
explains why arrow keys alone can leave a touchscreen user without an alternative.

## Edit the story

Read the collection card, opening paragraph, first chart and first action in order. If the
chart gives the answer at a glance, spend the sentence above it on something the chart cannot
show. A question works when readers can try an answer of their own. Sometimes the observation
itself is enough. “With a 41-step limit, 130 of 500 runs pass the tests. Allow one more step
and the total stays at 130. One run starts passing and another stops.”

Read the neighbouring cards together. Listen for repeated invitations and openings that would
fit any subject. Give each story its own voice through the details it picks out and the words
people use for them. Keep the author’s private life out of the copy.

When adding an explanation, decide what it replaces. A selected button rarely needs a sentence
confirming the choice. Keep feedback beside a control if the result can scroll out of sight.
A text alternative gives someone another way to read a chart and needs to make sense on its own.

Open a shared link for another place or year. Check that the first sentence still describes the
selection. Read the changing text aloud in the publication’s language. Try one observation,
none, a tie and a result that holds every time or never. “It cost more in all 22 weeks” is
easier to follow than “It cost the same or less in 0 of 22 weeks.”

Check what the words imply at zero, at equality and at 100%. If two volumes match after
rounding, can you really say that all the water withdrawn was consumed? Distinguish a missing
observation from a measured zero. When an observation is excluded, name the calculation or
comparison that leaves it out and check where it still appears.

Round to the precision the evidence supports. Keep enough digits to explain a close result.
If rounding hides the difference, a pair of neighbouring settings can show where the lead
changes. Leave the full calculation in the method.

## Edit the result for reuse

Read each claim without the controls. “Waiting improves the pass rate” leaves out the
selection rule. Try “Five minutes after the first answer, a perfect checker could identify
a pass in 4,683 of 8,197 qualifying groups of five Terminal-Bench attempts.” Use the same
terms in the chart, the accessible description and the download.

Finally, open the export on its own. Can someone tell what was selected, what the marks mean,
which observations count and where the numbers came from? Keep the date or edition, units,
source and any qualification that changes the conclusion legible at the intended viewing size.
Then shrink it to the width of a message on a phone. If the labels require zooming, share a
link to the interactive view alongside the full-size image.

## Study a design decision

When a sketch feels wrong, locate the problem before redrawing it. A clearer legend can
explain a colour scale. It cannot fix a comparison between different populations.
[Tamara Munzner’s nested model](https://www.cs.ubc.ca/labs/imager/tr/2009/NestedModel/)
separates the reader’s problem, the data and operations, the visual design and the
implementation. Here are four decisions worth trying against a sketch.

- **Show two measures together.**
  [Reuters](https://source.opennews.org/articles/how-we-made-feds-balancing-act/) plotted inflation
  against unemployment and connected successive observations. Compare that path with two time
  series. Which makes it easier to find a particular year?
- **Eliminate branches.**
  [The New York Times](https://source.opennews.org/articles/nyts-512-paths-white-house/) stopped
  expanding election scenarios once the winner was known. Which choices in your graphic can still
  change the answer?
- **Connect two views.**
  [Bloomberg Graphics](https://awards.journalists.org/entries/the-voters-who-gave-trump-the-white-house/)
  linked histograms to county maps. Select a range. Can the reader tell which places it includes and
  what population those places represent?
- **Make the metaphor accountable.** [The Pudding](https://pudding.cool/2024/10/abortion-mazes/)
  used state policies to set the difficulty of a maze. Can the reader distinguish what
  the designers encoded from what a person actually experienced?
