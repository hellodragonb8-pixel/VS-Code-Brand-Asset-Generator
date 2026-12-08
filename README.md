# VS Code Asset Generator

A browser tool for making on-brand VS Code blog thumbnails. Pick a layout, a color and a texture, write the headline right on the image, drop in a screenshot or a code snippet, and export a 1920 × 1080 PNG.

It's built for people who aren't designers: the brand decisions (type, spacing, colors, textures, line breaks) are made once, in two settings files, so every thumbnail comes out consistent.

## What it does

- **Two layouts.** Wide puts a wide image under the headline (product UI, side-by-side comparisons, code). Square puts a square or portrait image beside it (diagrams, charts). Wide can also show two images side by side.
- **Colors and textures.** Three background colors (Tide, Deep Sea and Lagoon, named for water because the VS Code icon is known as the fish) and four textures (Pixels, the default, then Binary, Quantum and Codicons). Shuffle, next to the texture menu, gives the texture a new arrangement.
- **A headline that breaks well.** Type straight onto the image. The tool chooses line breaks that avoid single-word last lines, keeps names such as "Visual Studio Code" together, and warns when a headline is too long for the layout. Each layout has a character limit (72 for Wide, 80 for Square), and typing stops there.
- **Ask Copilot.** Opens GitHub Copilot Chat in a new tab with a prompt already written: five headline ideas within the layout's character limit, with spelling and grammar fixed, based on the current draft. Pick one and paste it into the headline. Nothing AI-related runs inside the tool; it uses each person's own Copilot account.
- **Images that fit.** Images are placed in a rounded container and checked against the layout's shape rules. Light diagrams and charts can be converted to dark mode to match the container.
- **Code screenshots redrawn as code.** Click **Redraw as code** on a screenshot of VS Code and the tool reads it and redraws it in the brand's code style, including Copilot highlights (removed and added text, ghost text, suggestion boxes and the Tab arrow). Click into the code to fix anything that was misread. Text size and line height can be adjusted in the Code panel beside the image.
- **Preview.** See the thumbnail as a link post from the Visual Studio Code LinkedIn page, with the logo, follower count and link, in a light or dark feed, before posting. LinkedIn shows a 16:9 link image whole, so nothing is cropped. Download or share from there.
- **Share.** Opens the Windows share sheet with the PNG (Teams, Outlook, people and other apps). It appears where the browser can share files, such as Edge or Chrome on Windows.
- **Export.** Download a PNG or copy it to the clipboard. Export stays off until there's an image and your own headline, and the image fits the layout. The status bar says what's missing.
- **Light or dark.** The interface is dark by default. Settings (the gear in the title bar) switches it to light, or to follow the computer's own setting. The thumbnails themselves don't change.
- **Reset.** Clears the image and the headline to start a new thumbnail, after asking first. The layout, color and texture stay as they are.

The interface follows Windows 11's design (Fluent), in its dark theme by default. It uses Segoe UI Variable, which comes with Windows; on other systems it shows the system font instead.

## Run it

The tool is a set of static files: no build step and no install. It does need to be served from a web address, because it loads its settings files at start-up. Opening `index.html` by double-clicking it won't work.

From the project folder, start any local web server, for example:

```sh
python -m http.server 8000
```

or

```sh
npx serve .
```

Then open <http://localhost:8000> (or the address `serve` prints) in Microsoft Edge or Google Chrome.

To share it with your team, publish the folder on any host that serves static files, such as GitHub Pages.

## Prompt

If you work with an AI assistant (GitHub Copilot, ChatGPT, Claude or another), open this repository in your editor and paste this prompt. The assistant starts the tool for you the right way:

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
| `index.html` | The tool. It reads the files below, so you rarely need to touch it. |
| `system/values.json` | Brand values shared by every format: fonts, colors, backgrounds, textures and their settings, the wordmark, image dark mode, and the code style. |
| `system/formats/blog.json` | The Blog thumbnail format: canvas size, grid, type sizes, line-break rules and the two layouts. |
| `system/textures.js` | The four textures, rebuilt from their original Processing and web sketches. |
| `system/icons.js` | The interface icons, from Fluent UI System Icons. |
| `system/code.js` | Draws code read from screenshots in the brand's code style. |
| `system/ocr.js` | Reads the code in a screenshot, on the person's own computer, including its highlights. It skips what isn't code, such as color swatches, the Tab badge and side panels in a whole-window screenshot. |
| `system/ocr/eng-traineddata.json` | The English text model the code reader uses (from Tesseract), packed as text so it can be served. |
| `assets/backgrounds/` | The three background images (1920 × 1080). |
| `assets/brand/` | The VS Code logo shown in the Preview dialog. |
| `assets/fonts/` | Inter SemiBold (the headline), Inter Display Bold (the wordmark where SF Pro isn't installed) and the Codicons icon font used by the Codicons texture. |
| `docs/windows-design.md` | How the interface follows Microsoft's Windows app design guidance: type, color, shape, motion, icons, writing. Read it before changing the interface. |
| `licenses/` | License texts for the third-party fonts, icons and model included here. |

## Changing the brand

Most changes are a value in `system/values.json` or `system/formats/blog.json`. Every thumbnail picks them up the next time the tool loads.

- **Fonts.** The headline uses Inter SemiBold, bundled so it looks the same on every computer; its size and line height are in `formats/blog.json`. The wordmark uses SF Pro Display Bold where it's installed and the bundled Inter Display Bold everywhere else. SF Pro isn't included, because its license doesn't allow it.
- **Background colors.** Each entry in `backgrounds` has its image, swatch color and texture tint.
- **Textures.** Each entry in `textures` holds that texture's settings, such as grid spacing, square or icon sizes, opacity (all four use 70%) and blend mode (all four use Soft Light). Each entry has a `note` explaining where the texture came from and what its settings do.
- **Preview.** `preview` sets the account a link post comes from in the Preview dialog: its name, follower count, logo file and the link's domain. The official VS Code logo is at `assets/brand/vscode-logo.svg`.
- **Code style.** `code` holds the code font, the text size and line height (and their minimums), and the accent and removed-text colors people can choose from.
- **Layouts and type.** `formats/blog.json` sets the canvas, margins, grid, headline size and line height, the line-break rules, and where each layout puts the headline and image.

### Adding a texture

1. Add a function to `system/textures.js` with this shape, and register it in `window.BrandTextures` at the bottom of the file:

   ```js
   function myTexture(ctx, { width, height, tint, seed, scale, p }) { /* draw */ }
   ```

   `seed` changes when someone clicks Shuffle, `scale` is the canvas width divided by 1920, and `p` is the texture's own entry from `values.json`.

2. Add an entry with the same `id` to `textures` in `system/values.json`, with a `name` and any settings the function reads. The textures appear in the menu in the order they're listed there, and the first one is the default.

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

Everything happens in the browser. Images and screenshots stay on the person's computer. The tool makes two kinds of outside requests (and Ask Copilot, when someone clicks it, opens github.com in a new tab with the headline in the link):

- Google Fonts, for JetBrains Mono in the code style, and Inter as a fallback font.
- jsDelivr, for the tesseract.js library the code reader runs on. This is only loaded the first time someone uses **Redraw as code**.

## Credits

The textures are rebuilt from the team's original Processing and web sketches. Third-party fonts, icons and libraries are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE)

## Trademarks

The Visual Studio Code name and logo are trademarks of Microsoft. The MIT license covers this project's code, not the logo. Use the logo as the brand guidelines at <https://code.visualstudio.com/brand> describe.
