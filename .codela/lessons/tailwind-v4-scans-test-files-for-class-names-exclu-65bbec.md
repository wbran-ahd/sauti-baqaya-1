<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Tailwind v4 scans test files for class names; exclude them with a source path relative to the CSS file [low]

Tailwind v4 scans the whole repo, including test files, so words in specs emit unused utilities in shipped CSS; `@source` not paths resolve relative to index.css.

## What went wrong
The stylesheet imported Tailwind v4, which infers its class-name sources from the whole repo minus .gitignore. Test files were therefore scanned, and words in them (a rules-test title containing 'shadow', a draft e2e spec mentioning 'container' and 'shrink') caused dead utilities to be emitted into the shipped CSS. The fix added a source exclusion for the test directory. The path in that exclusion resolves relative to the CSS file (src/index.css), so it must be ../test/**; plain test/** would mean src/test/** and silently exclude nothing.

## Why it matters
The shipped stylesheet silently changes depending on what is written in test titles, comments or specs. This adds unused rules and bytes, and can also add utilities that alter styling. Nothing warns about it, and a wrong exclusion path fails silently.

## Evidence
- Commit message: the rules-test title '9. shadow field injection' kept a dead .shadow utility in the shipped stylesheet.
- Commit message: the first draft of the e2e nav spec emitted .container and .shrink.
- After the fix: 607 -> 606 rules, CSS 47,777 -> 47,529 B (-248 B); the only removed selector was the unused .shadow.
- Commit message: plain test/** silently excludes nothing because paths resolve relative to src/index.css.

## Applies when
- Editing Tailwind v4 source configuration (`@source` directives) in the CSS entry file
- Adding test directories or other non-app folders that contain prose, comments or titles with common words
- Investigating unexpected utilities or CSS size changes in the built stylesheet

## Does not apply when
- The change is unrelated to Tailwind source detection or the built CSS
- Class names are genuinely rendered by app code that is meant to be scanned

## Ways to fix
- Exclude test and other non-rendering folders from Tailwind's source scanning with a not-source directive in the CSS entry file.
- Write the excluded path relative to the CSS file that contains the directive, not the repo root.
- After changing it, compare the built CSS before and after to confirm only the intended unused selectors disappeared and real utilities, fonts and custom classes are intact.
