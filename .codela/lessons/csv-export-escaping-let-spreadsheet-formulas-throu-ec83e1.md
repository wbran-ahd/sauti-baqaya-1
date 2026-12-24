<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# CSV export escaping let spreadsheet formulas through and corrupted quoted values [medium]

CSV export must double embedded quotes and neutralize cells starting with =, +, -, @, tab or carriage return, or user text runs as spreadsheet formulas.

## What went wrong
The ledger CSV export built each cell with a helper that quoted values containing commas, newlines or quotes. It replaced a double quote with a backslash sequence instead of doubling it, which is not valid CSV quoting. It did not neutralize cells beginning with =, +, - or @, nor tab or carriage return, which Excel and Sheets treat as formula prefixes. Cells holding user-entered titles, member names or notes could therefore run as formulas when the file was opened. The export also had the wrong columns. The header had a garbled first label, and the 'Category' column was filled with the same value as the first column instead of the entry title. The note was escaped twice. The fix doubles quotes, prefixes formula-starting values with an apostrophe and quotes them, also quotes values with a carriage return, and corrects the header and columns.

## Why it matters
Family members open the exported ledger in Excel or Sheets. A note or title starting with '=' could execute as a formula in their spreadsheet. Quoted text with embedded quotes came out broken, and a column showed the wrong data, so the export was untrustworthy.

## Evidence
- Old escape replaced double quotes with a backslash string instead of doubling them
- Old escape checked only for comma, newline and quote; no handling of leading =, +, -, @, tab or carriage return
- Old header had a garbled first label and a 'Category' column that was filled with the same value as the first column
- Fix adds formula-prefix neutralization, doubled-quote escaping and carriage-return quoting, and writes entry.title to the title column

## Applies when
- Writing or changing code that builds CSV or other spreadsheet-bound files from user-entered text
- Adding or changing columns in the ledger export

## Does not apply when
- Exports that are JSON backups meant only for re-import by the app
- Text that never contains user input and is shown only inside the app

## Ways to fix
- Escape every cell through one helper that doubles embedded double quotes and quotes values containing commas, newlines or carriage returns.
- Neutralize any cell that starts with =, +, -, @, tab or carriage return, for example by prefixing an apostrophe, before quoting.
- Apply the escape helper exactly once per cell and keep header labels and column values in the same order, with each column drawing from the field it names.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does the CSV cell escaper double embedded quotes and neutralize values starting with =, +, -, @, tab or CR?
