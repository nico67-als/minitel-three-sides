# Screen rules

Every screen must follow these rules. UI text is in English. Function keys keep
their French names with an English hint.

## Grid
- The Minitel screen is a text matrix of **40 columns × 25 rows** (videotex mode).
- Row 0 is the status line. Rows 1–24 hold the content.
- *Design choice*: row 0 shows the connection indicator, the page number and the score.
- Character cell: **8 × 10 px**. The reference canvas is 320 × 250 px for 40 × 25.
- Scale by whole numbers only (×2, ×3…) so pixels stay sharp.

## Font
- Use **`Minitel.ttf`** from [Zigazou/Minitel-Canvas](https://github.com/zigazou/minitel-canvas), licence **CC0-1.0** (public domain).
- Credit it in the README anyway.

## Colours
- The standard Minitel 1 was **monochrome, with 8 shades of grey** (black and white included). Colour terminals existed but were rare.
- On colour models, the 8 codes were black, red, green, yellow, blue, magenta, cyan, white.
- Ordered by grey intensity, darkest to lightest: **black, blue, red, magenta, green, cyan, yellow, white**.
- *Design choice*: greys only, white or light grey text on black, to keep the iconic look.

## Display attributes
- Videotex attributes: blinking, inverse video, double height, double width, double size, underline.
- *Design choice*:
  - Double height for titles.
  - Inverse video for the key bar and the selected item.
  - Blinking only for the "connecting" indicator.

## Mosaic graphics
- A semigraphic character set splits each cell into **6 big pixels (2 × 3)** to draw simple images, much like ASCII art.
- *Design choice*: use them for the welcome banner only.
- If the font lacks these glyphs, draw them in CSS or on a canvas.

## Function keys (the 9 keys of the keyboard)
| Key | Role in our app |
|---|---|
| ENVOI | Send / confirm (Enter) |
| RETOUR | Previous page (←) |
| SUITE | Next page (→) |
| SOMMAIRE | Back to the index (Esc) |
| GUIDE | Help (F1 or ?) |
| ANNULATION | Cancel the current input |
| CORRECTION | Delete the last character (Backspace) |
| RÉPÉTITION | Redraw the page |
| CONNEXION/FIN | Connect / hang up |

UI labels keep the French names, with an English hint: `SUITE ▸ next`.

## Speed
- V.23 modem, nicknamed "1275": **1200 bit/s to the screen, 75 bit/s from the keyboard**.
- At 10 bits per character, that is **about 120 characters per second**. A full page of 1,000 characters takes about 8 seconds.
- *Design choice*: reveal text at 120 characters per second, skippable with any key.

## Connection ritual (UI inspiration)
- The user dialled a short code (3615) on the phone, waited for the modem tone, pressed CONNEXION/FIN, then typed the service name and pressed ENVOI.
- This is widely described but was not checked against the original technical manual.
- *Design choice*: CONNEXION plays a synthesized modem tone, the status line shows the connection indicator, then the welcome page appears.
