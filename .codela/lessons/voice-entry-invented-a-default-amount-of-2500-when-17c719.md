<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Voice entry invented a default amount of 2500 when none was heard [high]

Voice parsing defaulted a missing spoken amount to 2500 rupees, creating fabricated ledger entries; a missing amount must stay 0/unknown and block saving.

## What went wrong
The voice command parser called its safe-amount extractor with a fallback of 2500, so any utterance without a recognizable amount produced a parsed entry worth 2500 rupees. The confirmation modal showed that number as if it had been heard, and the entry-saving hook did not check the amount, so a made-up figure could be saved. The intent router also passed through a zero amount from the entry parse as if it were verified. The fix changed the fallback to 0, showed a 'amount not clearly heard' message in the modal instead of a currency figure, refused to save and showed a toast asking the user to speak again when the amount was missing, non-finite or not positive, and made the router fall back to its own extraction when the verified amount was zero.

## Why it matters
This is a money ledger. Users dictating entries could silently record an invented 2500 rupee income or expense, corrupting balances and records that people rely on.

## Evidence
- PR title: fix removing the fictitious 2500 rupees in voice entry
- parseVoiceCommand changed from extractSafeAmount(cleanText, 2500) to extractSafeAmount(cleanText, 0), with a comment that no invented amount should be created
- Entry-saving hook now rejects a parsed amount that is not finite or is <= 0 with a toast asking the user to repeat with an amount
- Voice modal now shows 'amount not clearly heard' when extractedAmount is not > 0
- Intent router treats a zero entry-parse amount as 'not heard' and uses extraction from the utterance instead

## Applies when
- Code parses speech or free text into money amounts or other ledger fields
- A parser or extractor takes a default or fallback value for missing input
- A parsed result is shown for confirmation or saved as an entry

## Does not apply when
- The default is a harmless UI preset the user must explicitly confirm and is clearly shown as a suggestion
- The field is not financial or is not saved without user entry

## Ways to fix
- Use an explicit 'unknown' value (such as 0 or null) for a missing amount instead of a plausible-looking default.
- Validate the amount at the point of saving and refuse to create an entry unless it is a finite positive number, telling the user to repeat or enter it.
- Show missing values in the confirmation UI as 'not heard' rather than formatting them as a real amount.
- Where several layers pass the amount along, make each treat zero as 'not verified' so none silently trusts it.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: If no amount is spoken, does the parser return no amount and does saving refuse the entry rather than defaulting to a number? (utterance without amount → no entry)
