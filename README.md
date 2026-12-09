# Calculator

A clean, dark-themed scientific calculator built with plain **HTML, CSS and JavaScript**. No frameworks, no build step, no dependencies, and no `eval()`.

## Preview

<p align="center">
  <img src="preview.png" alt="Calculator V2 preview: scientific mode (left) and basic mode (right)" width="720">
</p>

<p align="center"><em>Scientific mode (left) and basic mode (right)</em></p>

## Features

- **Basic operations:** `+`, `−`, `×`, `÷`, `%`, decimals, and a `±` sign toggle
- **Scientific functions:** `sin`, `cos`, `tan`, `log`, `ln`, `√`, `x²`, `xʸ`, `1/x`, `n!`, `π` and `e`
- **DEG / RAD** angle mode (your choice is remembered)
- **Memory keys:** `MC`, `MR`, `M+`, `M−`, with an `M` badge when memory is in use
- **History panel** with up to 50 saved calculations (stored in `localStorage`). Click an entry to reuse its result
- **Live preview:** the result updates while you type
- **Smart input handling:**
  - Missing closing parentheses are closed automatically: `2×(3+4` becomes `2×(3+4)`
  - Implicit multiplication works: `2(3+4)`, `2π`
  - Percent behaves like a real calculator: `50 + 10%` gives `55`
  - Prevents invalid input such as double decimal points or leading zeros (`05`)
- **Clear error messages** (e.g. "Can't divide by zero", "Invalid input", "Undefined")
- **Keyboard support** and basic accessibility (ARIA labels, focus styles, reduced-motion support)
- **Responsive layout** that works on desktop and mobile
- Scientific pad can be shown or hidden with the **Scientific** toggle

## Getting started

No installation is needed.

1. Clone or download this repository:
   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git
   ```
2. Open `index.html` in your browser.

That's it. (An internet connection is only needed to load the Manrope font from Google Fonts; the calculator falls back to system fonts otherwise.)

## Keyboard shortcuts

| Key                         | Action                          |
| --------------------------- | --------------------------------|
| `0`–`9`                     | Digits                          |
| `.` or `,`                  | Decimal point                   |
| `+` `-` `*` `/`             | Add, subtract, multiply, divide |
| `^`                         | Power                           |
| `!`                         | Factorial                       |
| `%`                         | Percent                         |
| `(` `)`                     | Parentheses                     |
| `p`                         | π                               |
| `e`                         | Euler's number (e)              |
| `Enter` or `=`              | Calculate                       |
| `Backspace`                 | Delete last character           |
| `Escape` or `Delete`        | Clear all (AC)                  |
| `Escape` (history open)     | Close the history panel         |

## How it works

The calculator does **not** use `eval()`. Instead, `main.js` includes a small expression engine:

1. **Tokenizer** – splits the typed text into numbers, functions, constants, operators and parentheses.
2. **Parser** – builds an abstract syntax tree (AST) while respecting operator precedence:
   `+ −` < `× ÷` (and implicit multiplication) < unary `−` < `^` < `!` `%`.
   Powers are right-associative, so `2^3^2 = 2^9`.
3. **Evaluator** – walks the tree and computes the result, throwing a `CalcError` for invalid operations.

Results are shown with up to 12 significant digits, thousands separators, and scientific notation for very large or very small numbers.

## Project structure

```
Calculator/
├── index.html   # Page structure and keys (each key declares its action and keyboard shortcut)
├── style.css    # Dark theme, layout, responsive rules
├── main.js      # Calculation engine, state, history, rendering and events
├── preview.png  # Screenshot used in this README
└── README.md
```

`main.js` is organized into numbered sections: constants and state, calculation engine, number formatting, actions, history, display, events, and initialization.

## Limitations

- Maximum expression length is 100 characters.
- Factorial only accepts whole numbers from 0 to 170.
- History and angle mode are stored in the browser's `localStorage`, so they are specific to each browser.

## License

No license has been added yet. If you want others to reuse this project, consider adding one (for example, [MIT](https://choosealicense.com/licenses/mit/)).
