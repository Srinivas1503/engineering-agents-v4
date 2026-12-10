# Form Helper

Form Helper is a read-only Chrome extension for working with webpages and online forms. The Calculator collects numbers from supported selections and manual entry. References, Verification, Form Differences and Scroll Map are upcoming sections.

## Install in Chrome

1. Open `chrome://extensions` in Chrome 116 or newer.
2. Turn on **Developer mode**, click **Load unpacked**, and select this project folder.
3. Open Form Helper from the Chrome extensions menu or pin it and open it from the toolbar.

## Use the calculator

Open Form Helper from the toolbar on the target tab and choose **Connect to page**. Highlight one number on the page or in a supported text field, right-click, and select **Add to Calculator**. Connect each tab you want to capture from. The list is shared across tabs and also accepts typed numbers.

Choose an operation to see the result. Sum, average and multiplication use the whole list. Difference and division use number 1 followed by number 2. Percentage calculates number 1 as a percentage of number 2. Unit price divides the total price in number 1 by the quantity in number 2. These four operations require exactly two numbers. **Copy result** copies the displayed result, including the percent sign for a percentage.

Enter one number at a time. Examples include `-$1,245.50`, `€1.245,50`, `₹12,34,567.89`, and `(£18.75)` for a negative amount. A single period is a decimal point. Commas alone are accepted as grouping separators in valid groups, so `1,234` is 1234 and `12,50` is rejected. Amounts are treated as numbers without currency conversion. The list holds up to 100 entries. Calculations use JavaScript floating-point arithmetic. Results outside the safe integer range or with a fractional part are generally displayed to 15 significant digits. Extreme intermediate products can exceed the supported range.

## Run the local test

1. At `chrome://extensions`, open **Details** for Form Helper and turn on **Allow access to file URLs**. In Chrome, press **Ctrl+O** and open `test-page.html` from this project. Check that the address starts with `file:///`. With that tab active, click Form Helper's pinned toolbar icon and select **Connect to page**. If the panel was already open through Chrome's side panel menu, close it before clicking the toolbar icon.
2. Switch among the five sections. Calculator should show its controls, and the remaining sections should show their planned phase.
3. Highlight a number in an ordinary paragraph, right-click, and choose **Check selection eligibility**. Expect **Eligible page text** if Chrome supplies a verifiable source. Try selected text inside the Customer name input. Expect **Eligible form field** when Chrome retains a verifiable selection.
4. Try the one-time code, card number and security code fixtures. When the menu is available and its source can be verified, expect **Excluded field**. A missing menu item or an unverifiable source is also possible, including for password and file controls. The check displays only an eligibility status.
5. Check selected text in Internal note, then save `internal-note` or `internal_note` in **Additional field exclusions**. Saving should clear the previous eligibility result. Repeat the check and expect **Excluded field** when the source is verified. Reopen the panel to check that the setting persists. With panels open in two Chrome windows, edit the exclusions in one window and save a change from the other. The first panel should keep its unsaved edit.
6. Stop the extension worker in Chrome's service worker tooling or let it become idle with its DevTools closed. Return to the panel and run a check in the same connected document. The previous connection should still work when Chrome wakes the worker. Open the fixture in a second tab and confirm it needs its own connection. Reload a connected tab and confirm it needs to reconnect. After restarting Chrome, check that saved exclusions remain and page connections need to be reestablished.
7. Click **Clear stored data**. Confirm the exclusions are empty and the connected page requires a new connection. Try connecting on `chrome://extensions` and confirm the panel explains that Chrome blocks access to the page.
8. Submit the fictional order. It should reload the local fixture with the form query parameters, just as it does with Form Helper disabled.

### Calculator checks

1. Use **Add to Calculator** to select `$1,245.50` from the price paragraph and `$36.00` from the Unit total text field. Connect a second fixture tab and add `€18.75`. Check that the same three values appear in order across both tabs. Exercise worker suspension and confirm the list survives until Chrome is restarted.
2. Clear the list, enter `36` and `12` manually, and check all operations. Expect sum **48**, average **24**, difference **24**, multiplication **432**, division **3**, percentage **300%**, and unit price **3**. Copy the percentage and paste it into an empty fixture text box to check the clipboard.
3. Edit number 2 to `0`. Check that division, percentage and unit price give a clear error. Remove an entry and check the two-number error. Clear the list to check the empty state.
4. Try a blank entry, `12,50`, and highlighting `12 and 18`. Confirm the calculator refuses them. Try the one-time code, security code, and CSS-masked fixture values, then exclude `unit_total` in the privacy settings and retry that field. The calculator should stay unchanged in each exclusion case.
5. Type a draft number without adding it and choose **Clear stored data**. The draft, saved numbers, and result should clear.

## Permissions and privacy

| Permission | Purpose |
| --- | --- |
| `sidePanel` | Display Form Helper in Chrome's side panel. |
| `activeTab`, `scripting` | Connect an explicitly authorized tab by injecting the content script on demand. |
| `contextMenus` | Offer Add to Calculator and the selection eligibility check. |
| `storage` | Keep calculator entries and connection status for the browser session and persist custom exclusions. |

The extension works locally. It stores calculator numbers and connection metadata in `chrome.storage.session`, and saves custom exclusions in `chrome.storage.local`. Exclusions apply across pages and match exact, case-sensitive field names or IDs. **Clear stored data** removes both. Only a verified and eligible selection can reach the calculator, and only its parsed number is saved. Form values, file contents and form submission are left alone.

## Known limitations

- Capture needs a connected main document and a selection Chrome and the page can both verify. Browser-internal pages and selections spanning several DOM text nodes are unsupported. Some controls, including native number inputs, may not expose selection positions. Use manual entry when a selection is unavailable.
- Sensitive-field detection is best-effort and uses field types, identifiers, labels, autocomplete hints, and CSS text masking. A site can render sensitive data as ordinary text or use a custom control the extension cannot identify.
- See [PROGRESS.md](PROGRESS.md) for actual test results and browser checks still pending.

## Project files

| File | Role |
| --- | --- |
| `manifest.json`, `background.js` | Manifest, worker, menu registration and message routing. |
| `content.js`, `storage.js` | Document connection, source eligibility and reusable field exclusions, plus validated storage. |
| `sidepanel.html`, `sidepanel.css`, `sidepanel.js` | Panel navigation, connection status and privacy controls. |
| `features/calculator.js` | Number parsing, arithmetic, calculator controls and result copying. |
| `test-page.html` | Local fixture with fictional values, form controls and a layout change. |
