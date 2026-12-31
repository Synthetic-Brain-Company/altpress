# Concrete fonts

These files are made from the open fonts below, with the SIL Open Font License (the licence text is next to each font).

| File | Made from | What was changed |
|---|---|---|
| `archivo-black.woff2` | Archivo Black (Omnibus-Type), from the Google Fonts copy | Latin letters and common punctuation only |
| `archivo.woff2` | Archivo (Omnibus-Type), from the Google Fonts copy | Weights 400 to 700 kept, width axis fixed at 100, same letters |
| `jetbrains-mono.woff2` | JetBrains Mono (JetBrains), from the Google Fonts copy | Weights 400 to 700 kept, same letters |

Characters kept: basic Latin and Latin-1 (U+0020 to U+007E, U+00A0 to U+00FF), the dashes, curly quotes, bullet, ellipsis, the rupee sign and the arrows.
They were made with `fonttools` (`instancer` then `subset`, saved as WOFF2). The glyphs themselves are not changed.
