<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Service worker scripts caught by the broad js/css long-cache header rule [high]

Firebase Hosting headers: later matching rules override earlier ones, so non-hashed /sw.js and /registerSW.js got a one-year immutable cache from the js/css glob.

## What went wrong
In firebase.json, a header rule matching all js and css files set Cache-Control to max-age=31536000, immutable. The non-hashed /sw.js and /registerSW.js matched that glob, so they were served with a one-year immutable cache. The commit message says later headers entries override earlier ones for the same key, so a catch-all no-store rule did not protect them. The fix appended two path-specific rules giving only these two files Cache-Control no-cache, and left hashed build assets immutable. It also added the public directive to the long-cache value.

## Why it matters
Browsers can keep an old service worker script for up to a year, so users may not receive new app versions after a deploy. They can stay stuck on stale code, with no easy way for the team to push a fix.

## Evidence
- Commit message: /sw.js and /registerSW.js matched /**/*.@(js|css) and were served with max-age=31536000, immutable despite being non-hashed.
- Commit message: later headers entries override earlier ones for the same key; /** sets no-store but the js/css rule still yields immutable.
- Fix appends /sw.js and /registerSW.js entries with Cache-Control: no-cache after the js/css rule.
- Verified after the fix: the two scripts return no-cache and /assets/*.js returns public, max-age=31536000, immutable.

## Applies when
- Editing header rules in firebase.json for Firebase Hosting
- Adding or changing a glob-based long-cache rule that can match non-hashed files
- Adding new non-hashed entry files such as service worker or registration scripts

## Does not apply when
- Content-hashed build assets that should stay immutable
- Changes unrelated to caching headers or hosting config

## Ways to fix
- Give non-hashed files that must update promptly, such as the service worker and its registration script, their own header rules placed after the broad js/css rule so they win.
- Remember that for the same header key the last matching entry wins, so order rules from general to specific.
- Keep immutable long caching only for hashed build assets.
- Check the real served headers for both the service worker scripts and a hashed asset after a build, rather than assuming from the config.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Do the service worker scripts (/sw.js, /registerSW.js) get no-cache from a rule placed after any broad js/css long-cache rule? (a later rule wins)
