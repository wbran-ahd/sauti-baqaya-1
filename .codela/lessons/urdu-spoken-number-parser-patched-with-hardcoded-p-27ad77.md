<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Urdu spoken-number parser patched with hardcoded phrase special cases that return fixed amounts [high]

Urdu amount parsing was once 'fixed' by matching specific phrases like '5 lakh 52 thousand' and adding fixed offsets, instead of generic lakh/thousand accumulation, so other amounts still parsed wrongly; a later commit replaced this with generic accumulation, and special-case patches must not come …

## What went wrong
The pull request tried to fix Urdu spoken-number parsing (for example '5 lakh 52 thousand' giving 501000 instead of 552000) by adding post-processing after the main parse. That post-processing tested for hardcoded phrases (a lakh pattern limited to 'پانچ لاکھ', '5 lakh', 'dus lakh', 'do lakh', and thousand patterns such as '52 haza') and then added magic offsets (+500000, +50000, +51000) depending on which numeric range the first result fell in. It also added dictionary words with doubtful values (such as a 'baech' and 'asar' spelling mapped to 52 and 80) and left an unreachable duplicate return block after an early return. The real defect, that the main loop did not correctly combine a lakh part with a following thousand part, was not fixed by that change. Correct results then depended on matching specific example phrases, and other inputs could be shifted by arbitrary constants. A later commit (1f3c00d, hardening Urdu compound parsing) moved to generic accumulation: in parseUrduSpokenNumber the lakh word adds the current group times 100000 to the total and resets the group, and the function returns Math.round(total + current) once, with no phrase checks or offsets. The mistake to avoid is going back to patching individual phrases or result ranges.

## Why it matters
The parser turns spoken Urdu into money amounts in a family ledger. A wrong amount is recorded silently, with no error, so balances and reports become wrong and users may not notice. Offsets keyed to the numeric range of a wrong intermediate result can also corrupt amounts that were already correct.

## Evidence
- Code comment in the diff: 'The main parsing may return 501000, but we need 552000 for "5 lakh 52 thousand"', showing the base parser mis-combined lakh and thousand parts.
- The fix checked only fixed phrases (پانچ لاکھ, 5 lakh, dus lakh, do lakh) and returned finalAmount + 50000 or + 51000 or 500000 + finalAmount depending on range, rather than changing how the accumulation works.
- After that change the function had `return null;` followed by a leftover second `if (matchedAny ...) return finalAmount;` block that could never run.
- The thousand handler was changed so that if the current value is already >= 1000 it adds it without multiplying, a special case for one added word.
- On main today, parseUrduSpokenNumber in src/utils/ledger.ts adds Math.round(base * 100000) to total for lakh, resets current, and ends with a single range-checked return of Math.round(total + current) followed by return null, with no phrase-specific offsets.

## Applies when
- Changing the Urdu or Roman-Urdu spoken-number parser that converts voice or text into amounts
- Fixing a single misparsed phrase in a parser that combines multiplier words such as lakh, hazaar and crore
- Adding dictionary entries for spoken number words or spellings

## Does not apply when
- Editing unrelated parts of the ledger such as report text or export formatting
- Adding a new number word whose value is certain and which needs no special-case logic

## Ways to fix
- Fix the underlying accumulation so a larger unit (lakh) is kept separate from the following smaller-unit group (thousand) and the groups are summed, rather than correcting the result afterwards.
- Do not key corrections on specific example phrases or on the numeric range of a wrong result; the fix should work for any combination of number words.
- Add test cases for a spread of compound amounts (lakh plus thousand plus hundreds, and amounts that were already correct) and confirm the old correct cases still pass.
- Verify the value of each new dictionary word or spelling before adding it, and remove dead code left behind by edits.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does my diff fix the lakh-plus-thousand accumulation generically, with no phrase-specific checks or added constant offsets?
