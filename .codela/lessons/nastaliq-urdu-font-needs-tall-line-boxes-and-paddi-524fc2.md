<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Nastaliq Urdu font needs tall line boxes and padding or text clips [low]

The subsetted Noto Nastaliq Urdu font has a 2.5em line box; use line-height near 1.9 and vertical padding on truncating boxes, and keep 10–11px chrome on the sans stack.

## What went wrong
The commit swapped the app's Urdu typography to a subsetted Noto Nastaliq Urdu font whose natural line box is 2.5em (ascender 1904, descender -596 on a 1000 upem). Simply changing the font-family would have clipped ascenders and descenders, so the change also raised line-height from 1.55 to 1.9 through a shared variable and added vertical padding to truncating boxes and chips. The commit says the clip on existing truncating titles grew from 4-5px to 7-8px with the taller font. Digits, Rs., % and Latin are deliberately left outside the subset so they fall back to Noto Sans Arabic and keep tabular numerals. The font rules are left unlayered so they beat Tailwind's text and leading utilities, since a utility can otherwise pull headings back to a short line box.

## Why it matters
Urdu users read amounts, titles and sync status in this app. If a taller script font is used without matching line-height and padding, glyph parts are cut off in truncating boxes and chips, and numerals can lose their aligned metrics.

## Evidence
- Commit message: the font's natural line box is 2.5em (upem 1000, ascender 1904, descender -596), so the swap needs metric work, not just a font-family change.
- Commit message: pre-existing 4-5px truncate clip grew to 7-8px with the taller font on ledger card titles and member labels.
- Commit message: measured hidden-overflow clipping went from 4 offenders to 0 at 1280x800 and 390x844, with no horizontal overflow and no console errors.
- Diff: root line-height stays 1.55 in App.tsx, while index.css sets --sb-urdu-leading to 1.9 for headings and .sb-urdu, left unlayered so Tailwind utilities do not override it.
- Diff: truncating spans and header chips get py-0.5 to py-1, and numeral boxes get leading-[2].

## Applies when
- Adding or changing Urdu text that uses the Nastaliq font stack (headings, h1-h4, or elements with the sb-urdu class)
- Putting Nastaliq text in a truncating or overflow-hidden box, a chip or a button
- Changing the line-height or font-family rules in the global stylesheet

## Does not apply when
- Text at 10–11px chrome (labels, chips, badges, numerals) that deliberately stays on the Noto Sans Arabic stack
- Latin, digit or currency text that falls through to the sans font outside the subset
- Changes that do not touch fonts, line-height or text boxes

## Ways to fix
- When a text box shows Nastaliq, give it a line-height near the shared Urdu leading value and enough vertical padding so ascenders and descenders clear a truncate or hidden-overflow edge.
- Keep the Nastaliq rules unlayered so Tailwind text and leading utilities do not pull headings back to a short line box.
- Keep digits, currency and Latin outside the font's unicode-range so they use the sans font and keep tabular metrics.
- Check for clipping after a font change at both desktop and phone widths, including horizontal overflow.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: If Nastaliq Urdu text sits in a truncating or fixed-height box, does it have the shared tall line-height and vertical padding? (truncate span with no py → add padding)
