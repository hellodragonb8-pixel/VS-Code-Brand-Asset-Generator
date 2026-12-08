# Designing the interface: Windows app guidance

The tool's interface follows Microsoft's guidance for Windows apps, which is Fluent Design applied to Windows 11. These notes summarize that guidance as it applies here, so anyone changing the interface (a person, or an AI tool) works from the same rules. Sources, in order of weight:

1. [Design Windows apps](https://learn.microsoft.com/en-us/windows/apps/design/) on Microsoft Learn, the Windows design guidance. Each section below links to its page.
2. [Build apps for Windows](https://developer.microsoft.com/en-us/windows/apps/build-a-windows-app) on Microsoft Developer. It names WinUI as the framework that makes apps look and feel like part of Windows, with its controls, styles and the Mica and Acrylic materials. Its reference points are the WinUI 3 Gallery (every control and style in action) and apps built with WinUI 3: the PowerToys Settings app and Command Palette, and the apps that ship with Windows. When the guidance doesn't settle a detail, match how those apps do it. Paint and Photos are this tool's closest models.
3. [Fluent 2](https://fluent2.microsoft.design/), Microsoft's design system across platforms, for patterns the Windows pages don't cover, such as the toolbar below.

When these notes and a source disagree, the source wins, and these notes should be updated.

## Principles

Windows 11 is designed to feel effortless, calm, personal, familiar, and complete and coherent. In practice for this tool: few choices, a quiet interface that steps back so the image is the focus, and controls that behave the way they do everywhere else in Windows. ([Design principles](https://learn.microsoft.com/en-us/windows/apps/design/design-principles))

## Layout

- **Silhouette.** This tool uses the menu-bar pattern (as in Notepad and Paint): a command bar on the base layer above the content, so attention stays on the work. Microsoft gives 12 epx margins for this pattern. ([App silhouettes](https://learn.microsoft.com/en-us/windows/apps/design/basics/app-silhouette))
- **Multiples of 4.** Sizes, margins and positions of UI elements are multiples of 4 epx (text sizes are exempt), so they stay crisp at every display scaling. ([Screen sizes and breakpoints](https://learn.microsoft.com/en-us/windows/apps/design/layout/screen-sizes-and-breakpoints-for-responsive-design))
- **Breakpoints.** Small is up to 640 epx wide, medium 641 to 1007, large 1008 and up. Design in effective pixels, for the window rather than the screen.
- **Layers.** Two layers: the base layer holds menus, commands and navigation; the content layer holds the app's main experience, as one surface or as cards. ([Elevation](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/layering))

## Title bar

Standard height is 32 epx; use 48 only when the title bar holds a search box or a person picture. The 16 epx app icon sits 16 epx from the left edge, and the title sits 16 epx after it in the Caption style (it may truncate with an ellipsis). The background is Mica, blended with the window content. A web page has no caption buttons (minimize, maximize, close), so this tool leaves them out. ([Title bar](https://learn.microsoft.com/en-us/windows/apps/design/basics/titlebar-design))

## Typography

One font for the whole interface: Segoe UI Variable. Regular for most text, Semibold for titles and emphasis; no Bold or Italic. Sentence case everywhere, titles included. Left-aligned, except short text under icons. ([Typography](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography))

| Style | Weight | Size / line height |
| --- | --- | --- |
| Caption | Regular | 12 / 16 |
| Body | Regular | 14 / 20 |
| Body strong | Semibold | 14 / 20 |
| Body large | Regular | 18 / 24 |
| Subtitle | Semibold (Display) | 20 / 28 |
| Title | Semibold (Display) | 28 / 36 |
| Title large | Semibold (Display) | 40 / 52 |
| Display | Semibold (Display) | 68 / 92 |

The smallest text is 12 Regular or 14 Semibold. Keep lines to roughly 50–60 characters where text runs long. Don't change type sizes for different screens.

## Color

- Light and dark themes each have their own neutrals. Darker surfaces are less important, lighter ones more important.
- The accent color marks important elements and the state of interactive controls. Use it sparingly, and use one color to mean "interactive".
- Don't rely on red versus green alone to tell things apart.
([Color](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/color))

The exact dark-theme values come from WinUI's theme resources, [`Common_themeresources_any.xaml`](https://github.com/microsoft/microsoft-ui-xaml/blob/main/controls/dev/CommonStyles/Common_themeresources_any.xaml) in the microsoft-ui-xaml repository. The CSS variables at the top of `index.html` copy them, each with the WinUI name beside it. The main ones:

| Use | Value | WinUI name |
| --- | --- | --- |
| Window background | `#1E2023` | SolidBackgroundFillColorBase, with Mica's blue cast |
| Toolbar and panels | `#FFFFFF` at 5% over the window (`#2A2C2F`), edged in black at 10% | CardBackgroundFillColorDefault, CardStrokeColorDefault |
| Menus, tooltips | `#2C2E32`, edged in black at 20% | AcrylicInAppFillColorDefault, SurfaceStrokeColorFlyout |
| Control fill: rest, hover, pressed | `#FFFFFF` at 6%, 8%, 3% | ControlFillColorDefault, Secondary, Tertiary |
| Control border | `#FFFFFF` at 7%, the top edge at 9% | ControlStrokeColorDefault, ControlStrokeColorSecondary |
| Dividers | `#FFFFFF` at 8% | DividerStrokeColorDefault |
| Text: primary, secondary, disabled | `#FFFFFF` at 100%, 77%, 36% | TextFillColorPrimary, Secondary, Disabled |
| Accent: rest, hover, pressed | `#4CC2FF` at 100%, 90%, 80%, with black text | AccentFillColorDefault, Secondary, Tertiary |
| Links | `#99EBFF` | AccentTextFillColorPrimary |
| Success, caution, critical | `#6CCB5F`, `#FCE100`, `#FF99A4` | SystemFillColorSuccess, Caution, Critical |

The light theme (Settings → Theme) uses WinUI's light values the same way: `#F0F2F5` for the window (`#F3F3F3` with the same blue cast), white at 70% for panels, black at 90%, 62% and 36% for text, and the default blue's darker shades for the accent, `#005FB8` for fills and `#003E92` for links. In light mode a control's border is darker along the bottom; in dark mode it's lighter along the top.

Windows takes the accent from each person's settings. `#4CC2FF` is the default blue accent in dark mode, as Paint and Settings show it. (The Windows UI Kit for Figma shows `#60CDFF` as its sample accent.) Mica tints the window faintly with the desktop wallpaper. A web page can't see the wallpaper, so the tool bakes in the blue cast Mica takes from Windows' default wallpaper, measured from Paint (`#1E2023` for the window), instead of Mica's neutral fallback (`#202020`).

## Materials

- **Mica:** opaque, faintly tinted by the desktop wallpaper; the base layer of the window. This tool uses its solid fallback color, since a web page can't see the wallpaper.
- **Acrylic:** frosted glass, only for transient surfaces that close when you click away: flyouts, menus, context menus.
- **Smoke:** a translucent black that dims the window behind a dialog.
([Materials](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/materials))

## Geometry

| Radius | Used for |
| --- | --- |
| 8 epx | Windows, dialogs, flyouts, menus, teaching tips: anything that appears over other UI |
| 4 epx | Controls always on screen (buttons, check boxes, combo boxes, text boxes, lists), bars and lines (sliders, progress bars, scroll bars), and tooltips |
| 0 | Straight edges that meet other straight edges, such as the halves of a split button |

([Geometry](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/geometry))

## Elevation

Depth comes from shadow plus a 1 epx outline; higher means a larger, softer shadow. Use shadows to separate overlapping surfaces, not as decoration. ([Elevation](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/layering))

| Element | Elevation |
| --- | --- |
| Window, dialog | 128 |
| Flyout | 32 |
| Tooltip | 16 |
| Card | 8 |
| Control (rest, hover) | 2 |
| Control (pressed) | 1 |
| Layer | 1 |

## Motion

| Purpose | Easing | Duration |
| --- | --- | --- |
| Entrance (fast in) | cubic-bezier(0, 0, 0, 1) | 167, 250 or 333 ms |
| Moving existing elements | cubic-bezier(0.55, 0.55, 0, 1) | 167, 250 or 333 ms |
| Exit (fast out), always with a fade | cubic-bezier(0, 0, 0, 1) | 167 ms |
| Gentle exit | cubic-bezier(1, 0, 1, 1) | 167 ms |
| Fades | linear | 83 ms |

Keep anything that moves or resizes visibly connected between its states, and keep moments of delight brief. Prefer standard control behavior over custom animation. ([Motion](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/motion))

## Icons

Windows system icons are monoline with a 1 epx stroke, drawn on a square em: a 16 epx icon is 16 × 16. They should be minimal, geometric and use modern metaphors. Modifiers (like a small arrow) sit in a bottom corner. ([Iconography](https://learn.microsoft.com/en-us/windows/apps/design/iconography/))

Windows apps use the Segoe Fluent Icons font, which is installed with Windows. This tool uses [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) instead (in `system/icons.js`), because they're MIT-licensed and can ship in a public repository; they're drawn to the same Fluent style.

## Commands

Put a command on the canvas only if it's needed constantly, and next to what it acts on (like this tool's image actions). Everything else goes in the command bar, or in a menu to save space. Let people work on content directly where they can. Ask for confirmation only for actions that can't be undone; offer undo for the rest. ([Commanding](https://learn.microsoft.com/en-us/windows/apps/design/basics/commanding-basics))

## Toolbars (Fluent 2)

From Fluent 2's [toolbar usage guidance](https://fluent2.microsoft.design/components/web/react/core/toolbar/usage):

- A toolbar holds the frequently used actions for the current view or task.
- It grows to fit its container but never wraps to a second line. Options that don't fit move into an overflow menu at the end, and items in that menu get a text label as well as an icon.
- Group related actions with dividers and space. Keep destructive actions, and actions that change the status of the work, apart from the rest.
- Place it where it's useful, with the commands people need most. If it doesn't support the main task, give people a way to hide it.
- Icons can stand in for labels when there are many options, if they're familiar. Each icon-only button gets its text in a tooltip and an accessible name (`aria-label`).
- Labels and tooltips are short, say the outcome, use sentence case and have no end punctuation.
- When a page has more than one toolbar, label each one (`aria-label` or `aria-labelledby`).
- Keyboard behavior follows the [WAI-ARIA toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/): the toolbar is one Tab stop, and the arrow keys move between its items.

Where Windows writing guidance (full sentences in tooltips end with a period) and Fluent 2 (no end punctuation) differ, toolbar tooltips follow Fluent 2: they're short labels, not sentences.

## Writing

Friendly, helpful and concise. Lead with what matters, use the active voice and "you", and write "we" (never "I") for the app. Capitalize only the first word and proper nouns. End full sentences in tooltips and messages with a period; never end a button or label with one. Button labels are a word or two and say the action. Error messages don't blame the person, say what happened, and give a way forward. ([Writing style](https://learn.microsoft.com/en-us/windows/apps/design/style/writing-style))

## Accessibility

Everything works with the keyboard, in a sensible tab order. Every control has an accessible name. Text has enough contrast in both themes. The interface holds up with system text scaling. Colors aren't hard-coded in ways that block high-contrast themes. ([Accessibility overview](https://learn.microsoft.com/en-us/windows/apps/design/accessibility/accessibility-overview))

## Design tools

- [Windows UI Kit for Figma](https://aka.ms/WinUI/3.0-figma-toolkit): the official components, patterns, colors, type styles and spacing. Use it for mockups so they map one to one onto the controls here.
- WinUI 3 Gallery (in the Microsoft Store): every control in action, with design guidance for color, type and icons.
- [Design tools and resources](https://learn.microsoft.com/en-us/windows/apps/design/downloads/) on Microsoft Learn.

## Where the current interface differs

Checked against the guidance above, to fix in a later design pass:

- The title bar is the tall one (48 epx) because it holds the toolbar switch and the asset type; the guidance reserves the tall title bar for a search box or a person picture.
- The title is 14 epx (Body), matching the controls beside it, where the guidance gives the title bar's title the 12 epx Caption style.
- The asset's toolbar doesn't have an overflow menu yet. It has only three controls, so it fits at every window size the tool supports.
- In the toolbars on the image, Remove sits right next to Replace (and Delete next to Move on a suggestion box); destructive actions should be set apart. Those toolbars also have no accessible label.
- Some tooltips are full sentences ending in a period; toolbar tooltips should be short labels without one.
- The canvas has 24 epx of space around it; the menu-bar silhouette suggests 12 epx, but the canvas is media, closer to Photos (56 epx).
