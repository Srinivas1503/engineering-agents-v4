# Form Helper

Form Helper is a read-only Chrome extension for working with webpages and online forms. Phase 1 provides the side panel, page connection, a selection eligibility check and privacy settings. The panel lists Calculator, References, Verification, Form Differences and Scroll Map as upcoming sections.

## Install in Chrome

1. Open `chrome://extensions` in Chrome 116 or newer.
2. Turn on **Developer mode**, click **Load unpacked**, and select this project folder.
3. Open Form Helper from the Chrome extensions menu or pin it and open it from the toolbar.

## Run the local test

1. In Form Helper's extension details, turn on **Allow access to file URLs**. Open `test-page.html` in Chrome. Open Form Helper from the toolbar on that tab and select **Connect to page**.
2. Switch among all five sections. Each should show its name and planned phase.
3. Highlight a number in an ordinary paragraph, right-click, and choose **Check selection eligibility**. Expect **Eligible page text** if Chrome supplies a verifiable source. Try selected text inside the Customer name input. Expect **Eligible form field** when Chrome retains a verifiable selection.
4. Try the one-time code, card number and security code fixtures. When the menu is available and its source can be verified, expect **Excluded field**. A missing menu item or an unverifiable source is also possible, including for password and file controls. The check displays only an eligibility status.
5. Check selected text in Internal note, then save `internal-note` or `internal_note` in **Additional field exclusions**. Saving should clear the previous eligibility result. Repeat the check and expect **Excluded field** when the source is verified. Reopen the panel to check that the setting persists. With panels open in two Chrome windows, edit the exclusions in one window and save a change from the other. The first panel should keep its unsaved edit.
6. Stop the extension worker in Chrome's service worker tooling or let it become idle with its DevTools closed. Return to the panel and run a check in the same connected document. The previous connection should still work when Chrome wakes the worker. Open the fixture in a second tab and confirm it needs its own connection. Reload a connected tab and confirm it needs to reconnect. After restarting Chrome, check that saved exclusions remain and page connections need to be reestablished.
7. Click **Clear stored data**. Confirm the exclusions are empty and the connected page requires a new connection. Try connecting on `chrome://extensions` and confirm the panel reports that page access is unavailable.
8. Submit the fictional order. It should reload the local fixture with the form query parameters, just as it does with Form Helper disabled.

## Permissions and privacy

| Permission | Purpose |
| --- | --- |
| `sidePanel` | Display Form Helper in Chrome's side panel. |
| `activeTab`, `scripting` | Connect an explicitly authorized tab by injecting the content script on demand. |
| `contextMenus` | Offer the Phase 1 selection eligibility check. |
| `storage` | Retain connection status for the browser session and persist custom exclusions. |

The extension works locally. It stores a tab and document identifier and an eligibility status in `chrome.storage.session`, and saves custom exclusions in `chrome.storage.local`. Exclusions apply across pages and match exact, case-sensitive field names or IDs. **Clear stored data** removes both. The diagnostic classifies the source through DOM metadata and selection positions. It leaves selected text, original form values, file contents and form submission alone.

## Known limitations

- The eligibility check needs a connected main document. Browser-internal pages and inaccessible frames are unsupported. Chrome can hide the context-menu action or provide too little evidence to verify the source, especially for some form controls. The check declines ambiguous sources and selections spanning several DOM text nodes.
- Sensitive-field detection is best-effort and relies on field types, identifiers, labels, and autocomplete hints. A site can render sensitive data as ordinary text or use a custom control the extension cannot identify.
- See [PROGRESS.md](PROGRESS.md) for actual test results and browser checks still pending.

## Project files

| File | Role |
| --- | --- |
| `manifest.json`, `background.js` | Manifest, worker, menu registration and message routing. |
| `content.js`, `storage.js` | Document connection, source eligibility and reusable field exclusions, plus validated storage. |
| `sidepanel.html`, `sidepanel.css`, `sidepanel.js` | Panel navigation, connection status and privacy controls. |
| `test-page.html` | Local fixture with fictional values, form controls and a layout change. |
