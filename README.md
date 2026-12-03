# VS-Code-Brand-Asset-Generator

Generate image assets for VS Code blogs, YouTube thumbnails, newsletters, etc.


## Prompt

Open this repository in your editor and paste this prompt:

```text
Help me run the VS Code Asset Generator from this repository on my computer.
 
It's a static web tool: index.html plus settings files in the system folder. It has
to be served from a local web server. It doesn't work when index.html is opened
directly as a file (a file:// address), because it loads its settings files.
 
1. In a terminal, go to the repository's root folder, the one that contains index.html.
2. Start a local web server there. If Python is installed, run:
   python -m http.server 8000
   If not, and Node.js is installed, run:
   npx serve .
   If port 8000 is already in use, choose another port.
3. Tell me the exact address to open (for example http://localhost:8000) and
   remind me to open it in Microsoft Edge or Google Chrome.
4. Keep the server running while I use the tool, and tell me how to stop it
   when I'm done.
 
Don't change, move, rename or reformat any files in the repository, and don't
install anything other than what's needed to run the local server.
```

## How it's organized

| Path | What it holds |
| --- | --- |
| `system/values.json` | Fonts, colors, backgrounds, textures and their settings, image dark mode, and the code style. |
| `system/formats/blog.json` | The Blog thumbnail format: canvas size, grid, type sizes, line-break rules and the two layouts. |
| `system/textures.js` | The four textures, rebuilt from their original  web sketches. |
| `system/code.js` | Draws code read from screenshots in the brand's code style. |
| `system/ocr.js` | Reads the code in a screenshot, on the person's own computer, including its highlights. It skips what isn't code, such as color swatches, the Tab badge and side panels in a whole-window screenshot. |
| `system/ocr/eng-traineddata.json` | The English text model the code reader uses (from Tesseract), packed as text so it can be served. |
| `assets/backgrounds/` | The background images and their swatch thumbnails. |
| `assets/fonts/` | The Codicons icon font used by the Codicons texture. |
| `licenses/` | License texts for the third-party fonts and model included here. |



## Code screenshots

The code reader runs entirely in the browser. Screenshots are never uploaded, and no AI service is involved, so anyone on the team can use it with any assistant they prefer.

It reads crops of the VS Code editor best: line numbers plus code, in a dark or light theme. It recognizes:

- removed and added lines and text
- crossed-out text
- Copilot ghost text
- the text cursor
- suggestion boxes and the Tab arrow

It can't read text hidden under a suggestion box in the screenshot. Whole-window screenshots work too, but cropping to the code gives better results. Anything misread can be fixed by clicking into the redrawn code and typing.

## Privacy and network use

Everything happens in the browser. Images and screenshots stay on the person's computer. The tool makes two kinds of outside requests:

- Google Fonts, for Inter and JetBrains Mono in the interface and the code style.
- jsDelivr, for the tesseract.js library the code reader runs on. This is only loaded the first time someone uses **Redraw as code**.

## Credits

The textures are designed from the team's web sketches. VS Code icons / codicons and libraries are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE)
