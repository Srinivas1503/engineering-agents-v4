# Form Helper

Form Helper is a read-only Chrome extension for working with webpages and online forms. Calculator collects numbers from supported selections and manual entry. References keeps named profiles with custom fields. Verification compares highlighted values against the active profile. Form Differences compares form values with temporary snapshots and checkpoints. Scroll Map helps navigate long pages.

## Version 1.1.0

The enhancement release is approved after successful manual Chrome acceptance.

- Modern side panel with a compact connection indicator, readable results, and independently scrollable feature content.
- Light, Dark, and System themes, with the selected theme remembered on the device.
- Compact, keyboard-accessible feature navigation that stays visible while content scrolls.
- Collapsible Privacy settings, closed by default.
- Native side panel closing through the header where Chrome supports it, with reopening from the toolbar. Chrome’s own close control is available on older versions.
- Restoration of the last feature and calculator operation within the browser session. Existing feature data keeps its original session, tab, and document boundaries.

## Install in Chrome

1. Open `chrome://extensions` in Chrome 116 or newer.
2. Turn on **Developer mode**, click **Load unpacked**, and select this project folder.
3. Open Form Helper from the Chrome extensions menu or pin it and open it from the toolbar.

On each page you want to inspect, click the pinned icon and choose **Connect to page**. Use the three right-click actions to send a selection to Calculator, References, or Verification. Use Form Differences to select a form and capture a baseline before comparing. Open Scroll Map and click **Show map** to start tracking that document.

## Panel appearance and privacy

Use the theme menu in the panel header to choose **System**, **Light**, or **Dark**. System follows your device’s appearance, including changes while the panel is open. Form Helper remembers your choice on this device.

The header and five feature buttons stay visible while you scroll the content. Open **Privacy settings** below the active feature to manage field exclusions or clear stored data. Clearing stored data also returns the theme to System and clears the remembered feature and calculator operation.

## Close and reopen Form Helper

Use **Close Form Helper panel** in the header when Chrome supports programmatic closing. Form Helper uses Chrome’s window-wide side panel, so this closes the panel in the current browser window. On versions without that API, use Chrome’s native close button. Click the Form Helper toolbar icon to reopen the panel.

Form Helper restores the last feature and calculator operation for the current browser session. That remembered choice is shared across windows, and choosing a different feature or operation in one open panel leaves other open panels where they are. Calculator values, working profiles, verification results, snapshots and checkpoints keep their usual session lifetimes and tab and document boundaries. The theme persists across browser restarts.

If you reopen Scroll Map, select **Show map** to resume tracking. The connected document retains its viewed areas while the geometry still matches. Closing or reopening the panel can resize the page and reset those areas.

## Use the calculator

Open Form Helper from the toolbar on the target tab and choose **Connect to page**. Highlight one number on the page or in a supported text field, right-click, and select **Add to Calculator**. Connect each tab you want to capture from. The list is shared across tabs and also accepts typed numbers.

Choose an operation to see the result. Sum, average and multiplication use the whole list. Difference and division use number 1 followed by number 2. Percentage calculates number 1 as a percentage of number 2. Unit price divides the total price in number 1 by the quantity in number 2. These four operations require exactly two numbers. **Copy result** copies the displayed result, including the percent sign for a percentage.

Enter one number at a time. Examples include `-$1,245.50`, `€1.245,50`, `₹12,34,567.89`, and `(£18.75)` for a negative amount. A single period is a decimal point. Commas alone are accepted as grouping separators in valid groups, so `1,234` is 1234 and `12,50` is rejected. Amounts are treated as numbers without currency conversion. The list holds up to 100 entries. Integer inputs beyond JavaScript’s safe integer range are rejected to avoid silently rounding them. Calculations use floating-point arithmetic, and non-integer results are generally displayed to 15 significant digits.

## Run the local test

1. At `chrome://extensions`, open **Details** for Form Helper and turn on **Allow access to file URLs**. In Chrome, press **Ctrl+O** and open `test-page.html` from this project. Check that the address starts with `file:///`. With that tab active, click Form Helper's pinned toolbar icon and select **Connect to page**. If the panel was already open through Chrome's side panel menu, close it before clicking the toolbar icon.
2. Switch among the five sections and confirm each shows its controls.
3. Highlight a number in an ordinary paragraph and choose **Add to Calculator** from the context menu. Try selected text inside the Customer name input with **Save as Reference Value** to check the supported field-selection path.
4. Try the one-time code, card number, security code, sign-in name, and masked fixtures. When the menu is available and its source can be verified, expect **Excluded field** with no value added. Chrome may hide the menu or provide an unverifiable source for controls such as password and file inputs.
5. Open **Privacy settings**. Check selected text in Internal note, then add `internal-note` or `internal_note` in **Additional field exclusions**. Changing the list should clear the previous eligibility result. Repeat the check and expect **Excluded field** when the source is verified. Reopen the panel to check that the setting persists. With panels open in two Chrome windows, edit the exclusions in one and save a change from the other. The first panel should keep its unsaved edit.
6. Stop the extension worker in Chrome's service worker tooling or let it become idle with its DevTools closed. Return to the panel and run a check in the same connected document. The previous connection should still work when Chrome wakes the worker. Open the fixture in a second tab and confirm it needs its own connection. Reload a connected tab and confirm it needs to reconnect. After restarting Chrome, check that saved exclusions remain and page connections need to be reestablished.
7. Click **Clear stored data**. Confirm the exclusions are empty and the connected page requires a new connection. Try connecting on `chrome://extensions` and confirm the panel explains that Chrome blocks access to the page.
8. Submit the fictional order. It should reload the local fixture with the form query parameters, just as it does with Form Helper disabled.

If the local file cannot connect, check that Chrome opened the actual `file:///` address and granted file access to the loaded extension, then retry from the toolbar on that tab. If an existing local HTTP server is available, the same fixture can be served from a loopback address. Chrome’s internal pages and extension previews are blocked targets.

### Calculator checks

1. Use **Add to Calculator** to select `$1,245.50` from the price paragraph and `$36.00` from the Unit total text field. Connect a second fixture tab and add `€18.75`. Check that the same three values appear in order across both tabs. Exercise worker suspension and confirm the list survives until Chrome is restarted.
2. Clear the list, enter `36` and `12` manually, and check all operations. Expect sum **48**, average **24**, difference **24**, multiplication **432**, division **3**, percentage **300%**, and unit price **3**. Copy the percentage and paste it into an empty fixture text box to check the clipboard.
3. Edit number 2 to `0`. Check that division, percentage and unit price give a clear error. Remove an entry and check the two-number error. Clear the list to check the empty state.
4. Try a blank entry, `12,50`, and highlighting `12 and 18`. Confirm the calculator refuses them. Try the one-time code, security code, and CSS-masked fixture values, then exclude `unit_total` in the privacy settings and retry that field. The calculator should stay unchanged in each exclusion case.
5. Type a draft number without adding it and choose **Clear stored data**. The draft, saved numbers, and result should clear.

### Reference profile checks

1. Open **References**. Create two fictional profiles, switch between them using **Active profile**, and rename one. On each profile, add a field and try editing and removing it. Enter `0042` as a manual value and confirm that it keeps the leading zeros.
2. Connect to the local fixture. Highlight `Avery Example` from **Customer details**, choose **Save as Reference Value** from the context menu, and open **References**. Choose **Use in field**, enter a field name, and add it. Repeat with a different selection and switch tabs while editing the captured value. The editor should reset and the original field should stay unchanged. Return to the source tab and discard the unassigned capture. Reloading the source page also discards it.
3. Try selecting a fictional security code or an excluded field. No new highlighted text should appear in References.
4. Click **Save on this device** for one profile. Then edit it again and leave that change unsaved. Close all Chrome windows and restart Chrome. Confirm that the saved copy returns and the temporary profile and unsaved edit are gone. Delete the saved profile and restart Chrome again to confirm it stays deleted.
5. Reopen the calculator and check that capturing and calculating still work. Both menus use the same page connection and exclusions. If the local fixture cannot connect, check the file URL settings in step 1 of **Run the local test**.

Profiles and field names must be unique within their lists, ignoring case. References supports up to 30 profiles and 40 fields per profile. Names can contain up to 100 characters and values up to 1,500. A highlighted value stays pending until you put it in a field. **Save on this device** saves the active profile as it stands. Later edits stay temporary until you save again.

### Verification checks

1. With no active profile, highlight `Example Bay` in **Customer details** and choose **Verify Against Reference**. Open **Verification** and confirm it shows the actual text and **Not verified** with a missing-profile explanation.
2. Create and activate a profile with `City = Example Bay`, `Reference = 0042`, and `Phone Number = 202-555-0143`. Verify `Example Bay` from the City paragraph. Expect **Matched** with both values. Verify `202-555-0148` from the Contact number input. Expect **Mismatched** and a character position. Verify `42` from the Reference input by choosing the field manually if prompted. Expect **Mismatched** when the reference is `0042`.
3. Add a separate `Contact Number = 202-555-0148` field. Verify the Contact number input again. Its label and input name now identify two different fields. Expect **Not verified** until you choose a field and click **Compare**. Change a comparison option after choosing the field and confirm the choice stays selected. Highlight unlabeled text to check the manual picker there too.
4. Enable **Ignore case** and **Normalize whitespace** and verify the City input. Expect the value ` example  bay ` to match while both original values stay visible. Values such as `0042` and `42` still differ. The options apply to new comparisons.
5. Verify City on a second connected tab. Edit the City reference in **References**. Completed City results on both tabs should change to **Not verified**, and unrelated results should keep their status. Switch profiles and then switch back. Previously invalidated results should stay invalidated. Edit the source webpage input after verifying it and check that the recorded actual value stays the same.
6. Remove one item, check that the counts update, then clear the checklist. Try verifying a fictional security code or a user-excluded field and confirm it adds no item. Reload the source page and confirm the previous checklist is gone.

Each tab and document keeps its own temporary checklist and comparison options. Field matching uses simple labels and names. When those hints exceed the automatic matching limits, choose the field manually. Values are compared as strings, with case and whitespace options off by default. Verification records the selection at the time it was checked.

### Form Differences checks

1. Connect to `test-page.html` and open **Form Differences**. Choose **Order form** and click **Capture initial snapshot**. Enter a name and choose **Create checkpoint**. Confirm the checkpoint name and timestamp appear in **Compare against**.
2. Add text to **Notes**, change **Quantity**, clear **Customer name**, and change the gift checkbox, delivery dropdown, order tags and receipt radio group. Select **Initial snapshot** and click **Compare current form**. Check the previous and current values, state labels, and total. Confirm a radio group counts as one field. Click **Go to field** and confirm Chrome scrolls without changing the value. Compare again with **No delivery charge** selected and expect **Modified**. Choose **Choose a method** and expect **Cleared**. Select a valid delivery method before the submission check.
3. Create a second checkpoint, make another edit, and compare against the new checkpoint. Only edits since that checkpoint should appear. Delete it, then try **Reset form session**. Both actions should remove the corresponding comparison data.
4. Take a snapshot, click **Replace first Reference field** in the fixture’s **Layout change** section, and compare. The old and new controls should appear as unpaired. Then click **Replace order form** at the same URL. The old form snapshot should become unavailable.
5. Select **Secondary form**, capture it, edit its fictional note and the simulated sensitive fields, and compare. Only the eligible note should appear. Repeat on the Order form after adding `internal_note` in **Additional field exclusions**. Changing the membership of the exclusion list clears existing form sessions. Saving an unchanged list keeps them.
6. Open the fixture in two tabs and capture each tab separately. Reload or navigate one tab and confirm only that tab loses its session. Submit the fictional order locally with Form Helper enabled and disabled and confirm the same form behavior.

Form Differences checks standard HTML forms in the connected main document. When several forms are present, select the target explicitly. Each tab retains one form session, and taking an initial snapshot of another form replaces it. Comparisons run on demand. Replaced, removed or newly added controls without the same identity appear separately from the changed-field count. Unreadable or oversized values are skipped. Hidden fields may be unavailable for navigation. Each session supports up to ten checkpoints.

### Scroll Map checks

1. Connect to the local fixture, open **Scroll Map**, and click **Show map**. Check that headings, paragraphs, and eligible form controls appear in separate lanes. The viewport outline should move as you scroll, and progress should reach **100%** at the bottom.
2. Click near the top, middle, and bottom of the map. The main page should move to each location. With the map focused, try **Home**, **End**, and the arrow keys. A jump should leave the intervening area unviewed.
3. Expand **Layout change** near the bottom of the fixture and resize the window. Check that the schematic updates. If the height or mapped positions change, viewed shading should start over with the current viewport. In DevTools, set a short height and `overflow: hidden` on an ordinary section and check that vertically clipped portions disappear from the map.
4. Click **Connect to page** again in the same tab. The visible map and its viewed shading should stay in place. Hide the map and scroll to a different part of the page. Show it again. Previously viewed areas should remain shaded if the layout stayed the same, and the new viewport should be added. Switch to a second connected tab and confirm that its viewed shading is independent. Reload either page and check that its coverage starts fresh.
5. Add `unit_total` to your excluded fields and check that its marker disappears. Confirm the simulated password, one-time code, payment credentials, and file controls have no markers. To check a short page, temporarily remove all but one short section from the fixture in Chrome DevTools. The meter should say the page fits in the viewport.

The map works in the connected main document. It omits nested scroll containers, fixed or sticky elements, and vertically clipped portions. Viewed shading records sampled viewport areas while the map is visible. Geometry and coverage stay in the page session, and hiding the map, hiding the side panel, or leaving its section stops tracking.

### Phase 8 panel and theme checks

1. Follow [Run the local test](#run-the-local-test). Use the theme menu to switch between **Light**, **Dark**, and **System**. In System, change the device appearance while the panel stays open. Then select an explicit theme and confirm it stays selected when device appearance changes.
2. Pick a theme, close the panel using Chrome’s native control, and open Form Helper again from the toolbar. Restart Chrome and confirm the theme returns. With panels open in two Chrome windows, change the theme in one and check the other.
3. Use **Tab**, **Shift+Tab**, and **Enter** or **Space** to navigate all five features and expand **Privacy settings**. Check visible focus, tooltips, active selection, the compact connection indicator and its detailed status. Check both the connected fixture and a restricted Chrome page.
4. Resize the Chrome side panel to narrow and wide widths using its native divider. With a long verification or comparison result and the Scroll Map, confirm the header and navigation stay visible, only the content scrolls, and long values and controls remain usable in both themes.
5. Open **Privacy settings**, save a fictional exclusion, and confirm it remains in effect after changing themes. With only fictional test data in the extension, click **Clear stored data** and confirm the theme returns to System and the existing clear-data behavior still works. Run the feature checks above to verify capture, comparison, clipboard, scrolling and fixture submission in Chrome.

### Phase 9 close and reopen checks

1. Load the extension and [connect to the local test page](#run-the-local-test). Create fictional calculator entries and choose an operation. Create and activate a temporary reference profile, verify a value, capture a form snapshot, and create a named checkpoint. Choose a theme and leave Form Differences selected.
2. Use **Close Form Helper panel**, if present. Verify that Chrome releases the panel’s space and that the toolbar icon reopens it. Confirm the last feature, calculator values and operation, active profile, verification result, snapshot, checkpoint and theme. Repeat using Chrome’s native close button. On a Chrome version that lacks programmatic closing, verify the header button is absent and native close and toolbar reopen still work.
3. Open the panel in two Chrome windows, then close it from one. Verify the other stays open. Switch to a second tab and confirm it cannot see the first tab’s verification or form session. Return to the first tab to confirm its state remains. Reload or navigate that tab and verify the page-specific data clears while the shared session choices remain. Check that the toolbar connection flow and all three context-menu actions still work.
4. Show the Scroll Map and view separated portions of the same page. Close and reopen the panel and choose **Show map**. Check that viewed areas return when the page geometry matches, and that a layout change resets coverage. Repeat the cycle and verify progress and keyboard navigation still work.
5. With only fictional test data, restart Chrome and check that the saved theme and explicitly saved reference profiles return. Verify the temporary data and the remembered feature and operation reset. Set the choices again, use **Clear stored data**, and verify that reopening defaults to Calculator, Sum and System.

## Final manual acceptance checklist

The required manual Chrome acceptance checks passed for 1.1.0, as reported by the release approver. Use this checklist for future regression runs. Record the Chrome version, target URL scheme and result for each check, and use fictional data. See the [release record](PROGRESS.md#version-110-release).

- Load the extension unpacked, open all five sections, and confirm that the three context-menu actions appear for eligible selections. Check a restricted Chrome page and the local fixture.
- Run the [Phase 8 panel and theme checks](#phase-8-panel-and-theme-checks), including keyboard focus, narrow and wide widths, independent content scrolling, opening Privacy settings, and changing the OS theme while the panel is open.
- Run the [Phase 9 close and reopen checks](#phase-9-close-and-reopen-checks), including release of panel space, toolbar reopening, two windows, restoration of the last feature and calculator operation, and state after a full Chrome restart.
- Run the [Calculator checks](#calculator-checks), including a number from each of two tabs, all operations, and a real clipboard paste.
- Run the [Reference profile checks](#reference-profile-checks), including explicit persistence, deletion, and a real browser restart.
- Run the [Verification checks](#verification-checks), including ambiguous labels, manual choice, and invalidation across two tabs.
- Run the [Form Differences checks](#form-differences-checks), including checkpoints, replacement at the same URL, and identical fictional form submission with the extension enabled and disabled.
- Run the [Scroll Map checks](#scroll-map-checks), including resize, layout expansion, tab isolation, and hiding the map or panel.
- Try all three capture actions on fictional sensitive and user-excluded controls when Chrome offers the actions. Confirm no value is added. Compare a form snapshot and inspect its map to check the same exclusions.
- Stop or let the worker become idle, then use the connected page again. Confirm temporary data survives worker suspension, clears after a full Chrome restart, and stays isolated across tabs and reloads. Confirm **Clear stored data** also removes explicitly saved profiles and exclusions.
- If a connected tab stops responding, retry its page action after it recovers. Confirm the calculator still works in another tab and the original checkpoint is available after the tab responds again.

## Permissions and privacy

| Permission | Purpose |
| --- | --- |
| `sidePanel` | Display Form Helper in Chrome's side panel. |
| `activeTab`, `scripting` | Connect an explicitly authorized tab by injecting the content script on demand. |
| `contextMenus` | Offer Add to Calculator, Save as Reference Value and Verify Against Reference. |
| `storage` | Keep calculator entries, connections, working references, checklists and form snapshots for the session. Store explicitly saved profiles and custom exclusions locally. |

The extension works locally. It uses `chrome.storage.session` for working profiles, pending captures, calculator numbers and the selected operation, the selected feature, verification checklists, form snapshots, checkpoints, and connection metadata. It keeps explicitly saved profiles, custom exclusions and the selected theme in `chrome.storage.local`, restricted to trusted extension contexts. Exclusions apply across pages and match exact, case-sensitive field names or IDs. Scroll Map sends positions and viewport boundaries to the panel without reading form values. **Clear stored data** removes the stored records and clears the live page connection and map. Form values, file contents and form submission are left alone.

## Known limitations

- Capture needs a connected main document and a selection Chrome and the page can both verify. Browser-internal pages and selections spanning several DOM text nodes are unsupported. Some controls, including native number inputs, may not expose selection positions. Use manual entry when a selection is unavailable.
- Sensitive-field detection is best-effort and uses field types, identifiers, labels, autocomplete hints, and CSS text masking. A site can render sensitive data as ordinary text or use a custom control the extension cannot identify.
- Page capture and form comparison are scoped to the connected main document. Chrome restricts access to internal pages and local files without file URL permission. The Scroll Map covers the main document’s scroll container, and its viewed areas can reset when opening or closing the panel changes the page geometry.
- On Chrome versions without the programmatic close API, the header close button is unavailable. Use Chrome’s native close control, then reopen Form Helper from its toolbar icon.
- See the [release record](PROGRESS.md#version-110-release) for acceptance status and the [review results](PROGRESS.md#final-release-readiness-review) for automated evidence.

## Project files

| File | Role |
| --- | --- |
| `manifest.json`, `background.js` | Manifest, worker, menu registration and message routing. |
| `content.js`, `storage.js` | Document connection, source eligibility and reusable field exclusions, plus validated storage. |
| `sidepanel.html`, `sidepanel.css`, `sidepanel.js` | Panel navigation, connection status and privacy controls. |
| `features/calculator.js` | Number parsing, arithmetic, calculator controls and result copying. |
| `features/references.js` | Profile and field management, capture assignment and explicit saves. |
| `features/verification.js` | Field identification, value comparison and checklist controls. |
| `features/form-differences.js` | Snapshot and checkpoint management, comparison, and form differences controls. |
| `features/scroll-map.js` | SVG schematic, viewport and coverage display, and navigation controls. |
| `test-page.html` | Local fixture with fictional values, form controls and a layout change. |
