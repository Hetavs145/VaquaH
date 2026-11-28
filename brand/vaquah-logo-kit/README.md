# VaquaH logo kit v1.0

**Louvre** mark + **Vane** assistant, chosen by the owner in November 2026. Tagline: *AC sales and service, Vadodara*.
Full rules (construction, clear space, minimum sizes, colour, type, don'ts, assistant, app icon): [brand-guidelines.pdf](brand-guidelines.pdf).

## The mark
The Louvre is built on the same skeleton as the Invaq mark: three quarter-circles and one square quadrant around a round
counter, which together read as a **q**, the letter both names share. For VaquaH the square quadrant is cut short and carries
on as the louvre of an air conditioner: a slot, one slat, and a last vane tilted open in Cool. The open vane is the only colour
in the mark. It is the moment the AC is running.

Vane, the website assistant, is the louvre's slats on their own: three vanes stepping down like air leaving a split unit.
It is the logo's family, not the logo.

## Colours
| Name | Hex | RGB | Use |
|---|---|---|---|
| Ink | `#111A1F` | 17, 26, 31 | Logo, primary buttons, text, theme colour |
| Paper | `#F2F4F3` | 242, 244, 243 | Assistant disc, cards, logo on dark |
| Warm paper | `#F6F4EF` | 246, 244, 239 | Site background, social backgrounds |
| Line | `#DCD8CF` | 220, 216, 207 | Borders and dividers on warm paper |
| Mute | `#4C5960` | 76, 89, 96 | Secondary text, tagline |
| Cool | `#0A7EA8` | 10, 126, 168 | Accent: the open vane, the assistant, links |
| Cool deep | `#075E7E` | 7, 94, 126 | Accent hover and pressed |
| Cool on dark | `#6FCBEA` | 111, 203, 234 | Accent on ink |
| Cool tint | `#E8F3F7` | 232, 243, 247 | Assistant message surface (dark: `#16303A`) |

Type: **Manrope** Bold for the wordmark (outlined, never live type) and Medium for the tagline under it, **Newsreader** for
website headlines, **Inter** for UI text and the assistant.

## Files
| Folder | What |
|---|---|
| `01-logo/` | Mark: `two-tone` (default), `ink`, `cool`, `white`, `on-dark`, `small-size` (use at 32 px and below). Lockups: `horizontal`, `stacked`, `wordmark`, each `-light`/`-dark`. SVG here, PNG 512 + 2048 in `png/` |
| `02-icons/` | `favicon.ico` (16/32/48), `favicon.svg` (follows the tab's light/dark theme), `favicon-16/32/48.png`, `apple-touch-icon.png` (180), `icon-192/512.png`, `icon-maskable-512.png`, `app-icon.svg` + `app-icon-1024.png`, Android adaptive `foreground`/`background`/`monochrome` 432, `site.webmanifest` |
| `03-social/` | Avatars (Instagram, LinkedIn, X, Facebook, YouTube, WhatsApp, Google Business), Instagram post, LinkedIn/X/Facebook/YouTube banners (lockup inside each platform's safe zone), email signature, `og-image-1200x630.png` |
| `04-assistant/` | Vane avatar `vane-light/dark.svg`, `vane-small-*.svg` (32 px and below), `vane-mark.svg` (no disc), PNG 24–512 in `png/` (24 and 32 drawn on their own pixel grids), states `idle`/`listening`/`thinking`/`speaking` in `states/`, chat-bubble sample (SVG + PNG) |

The small-size mark is drawn on a 14 px grid (1 px slots, 1 px slat, 2 px vane). The favicon tiles place it at 14/16 of the
tile with a whole-pixel offset, and `favicon.svg` uses a 16-unit viewBox, so every edge lands on a real pixel at 16, 32 and 48 px.

## `<head>` snippet
Copy the web files from `02-icons/` and `03-social/og-image-1200x630.png` to the web root. Bump `?v=2` when the icons change so browsers refetch them.
```html
<link rel="icon" href="/favicon.ico?v=2" sizes="48x48">
<link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<link rel="manifest" href="/site.webmanifest?v=2">
<meta name="theme-color" content="#111A1F">
<meta property="og:image" content="https://www.vaquah.in/og-image-1200x630.png">
<meta name="twitter:card" content="summary_large_image">
```

## Rebuild
Everything is generated; edit `build.py`, not the outputs.
```sh
pip install shapely fonttools uharfbuzz pillow   # node + playwright (Chromium) must be available
python3 build.py                                 # downloads Google Fonts into fonts/ (git-ignored), renders via render.cjs
```
