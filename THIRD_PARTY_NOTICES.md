# Third-party notices

This project includes or loads the following third-party components. Each is used under its own license, listed here.

## Included in this repository

### Codicons

- **File:** `assets/fonts/codicon.ttf` (used by the Codicons texture)
- **Source:** <https://github.com/microsoft/vscode-codicons>
- **Copyright:** Microsoft Corporation
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0), <https://creativecommons.org/licenses/by/4.0/>

### DejaVu Sans Mono

- **Used for:** the "HELLO CODE" label on the Newsletter
- **Files:** `assets/fonts/DejaVuSansMono.woff`, the Book weight (version 2.37), trimmed to Latin characters
- **Source:** <https://dejavu-fonts.github.io/>
- **Copyright:** 2003 Bitstream, Inc. (Bitstream Vera). DejaVu changes are in the public domain.
- **License:** Bitstream Vera Fonts License. The full text is in [`licenses/Bitstream-Vera.txt`](licenses/Bitstream-Vera.txt).

### Fluent UI System Icons

- **File:** `system/icons.js` (the interface icons, copied from the SVG files)
- **Source:** <https://github.com/microsoft/fluentui-system-icons>
- **Copyright:** 2020 Microsoft Corporation
- **License:** MIT. The full text is in [`licenses/MIT-fluentui-system-icons.txt`](licenses/MIT-fluentui-system-icons.txt).

### Inter

- **Files:** `assets/fonts/Inter-SemiBold.woff` (the headline font) and `assets/fonts/InterDisplay-Bold.woff` (the wordmark's fallback), both trimmed to Latin characters
- **Source:** <https://github.com/rsms/inter>
- **Copyright:** 2016 The Inter Project Authors
- **License:** SIL Open Font License 1.1. The full text is in [`licenses/OFL-1.1.txt`](licenses/OFL-1.1.txt).

### Tesseract English model

- **File:** `system/ocr/eng-traineddata.json`. This is Tesseract's `eng.traineddata`, compressed and packed as text so it can be served. The model itself is unchanged.
- **Source:** <https://github.com/tesseract-ocr/tessdata_fast>
- **Copyright:** Google and the Tesseract contributors
- **License:** Apache License 2.0. The full text is in [`licenses/Apache-2.0.txt`](licenses/Apache-2.0.txt).

## Loaded from the web, not included

### tesseract.js 5.1.1

- **Loaded from:** jsDelivr, the first time someone uses **Redraw as code**
- **Source:** <https://github.com/naptha/tesseract.js>
- **License:** Apache License 2.0

### Inter and JetBrains Mono

- **Loaded from:** Google Fonts
- **Sources:** <https://github.com/rsms/inter> and <https://github.com/JetBrains/JetBrainsMono>
- **License:** SIL Open Font License 1.1

## Not included

The headline and wordmark use SF Pro Display when it's installed on the computer. SF Pro is Apple's font and is not part of this repository.
