# Research Shortlist

Right-click a role you selected or a public Instagram or LinkedIn job search link. Choose the Research Shortlist menu entry, then open the toolbar popup. You can also enter a role, location or Instagram handle directly. Save up to 100 entries and export CSV without a website account.

## Install

Get the [release archives](https://github.com/tensorust-ai/tensorust-extensions/releases/tag/research-shortlist-v1.0.0). For Chrome or Edge, extract the corresponding ZIP into a folder you will keep. Open chrome://extensions or edge://extensions, enable Developer mode, choose Load unpacked and select the extracted folder containing manifest.json. Managed browsers may restrict this option.

The Firefox ZIP is an unsigned build for review. It cannot be installed permanently in a standard Firefox profile without Mozilla signing.

## Open a preview

Choose **Review & open** and check the fields. Confirm to open [Jobs](https://tools.tensorust.com/linkedin-jobs) or [Instagram Posts](https://tools.tensorust.com/instagram-posts) with those fields filled in. Start the search on the site. Public access and results vary. Both sites have free previews and optional paid features.

## Privacy and controls

The context menu receives only the selection or link you ask it to save for processing. The extension retains the normalized role and location or public Instagram target in local extension storage. It strips unrelated link parameters and does not read account cookies, request host permissions, run content scripts, record browsing history or send telemetry. Keep sensitive information out of your shortlist.

**Remove** deletes one saved entry. **Clear list** deletes the shortlist. CSV files already downloaded remain on your device. The extension opens an external tool only after confirmation. The selected fields travel in a URL fragment accessible to that website and may be retained in browser history. No other saved entry is included.

## Build

Run python scripts/build_browser.py research-shortlist from the repository root with Python and Pillow installed. The archives contain readable JavaScript, CSS, HTML, generated icons and the target-specific Manifest V3 file. No code is downloaded at runtime.
