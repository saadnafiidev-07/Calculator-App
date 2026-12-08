"use strict";

/* =========================================================
   CALCULATOR — main.js
   Contents:
   1. Constants and state
   2. Calculation engine (tokenizer -> parser -> evaluator)
   3. Number formatting
   4. Actions (input, AC, DEL, =, memory...)
   5. History
   6. Display (render)
   7. Events (clicks + keyboard)
   8. Initialization
   ========================================================= */


/* =========================================================
   1. CONSTANTS AND STATE
   ========================================================= */

const MAX_EXPRESSION_LENGTH = 100;   // max length of the typed expression
const MAX_HISTORY_ITEMS = 50;        // max number of history entries
const STORAGE_KEYS = { history: "calc.history", angle: "calc.angle" };

// An operand can be followed by ! or % (or ^2 ...) if the expression ends with:
// a digit, ")", π, e, ! or %
const ENDS_WITH_OPERAND = /[\d)πe!%]$/;

// HTML elements used by the script
const els = {
    calculator:    document.querySelector(".calculator"),
    expression:    document.getElementById("expression"),
    result:        document.getElementById("result"),
    memoryBadge:   document.getElementById("memory-badge"),
    angleToggle:   document.getElementById("angle-toggle"),
    sciToggle:     document.getElementById("sci-toggle"),
    sciPad:        document.getElementById("sci-pad"),
    historyToggle: document.getElementById("history-toggle"),
    historyPanel:  document.getElementById("history-panel"),
    historyList:   document.getElementById("history-list"),
    historyClear:  document.getElementById("history-clear"),
    historyClose:  document.getElementById("history-close"),
};

// Calculator state (single source of truth)
const state = {
    expression: "",        // what the user typed (e.g. "2+3×4")
    label: "",             // top text after "=" (e.g. "2+3×4 =")
    result: "0",           // text shown in large
    error: "",             // error message, if any
    justEvaluated: false,  // true right after pressing "="
    angleMode: "DEG",      // "DEG" or "RAD"
    memory: 0,             // value stored in memory (M+, M−)
    history: [],           // [{ expr, result }]
};


/* =========================================================
   2. CALCULATION ENGINE
   We do NOT use eval() (unsafe). Instead the expression is analyzed:
   text -> tokens -> tree (AST) -> value.
   ========================================================= */

class CalcError extends Error {}

/* ----- 2.1 Tokenizer: splits the text into pieces ----- */

const TOKEN_PATTERN =
    /(\d+\.?\d*|\.\d+)|(sin|cos|tan|log|ln|abs|√)|(π|e)|([+\-−×÷*\/^!%])|(\()|(\))/y;

function normalizeOperator(op) {
    if (op === "-") return "−";
    if (op === "*") return "×";
    if (op === "/") return "÷";
    return op;
}

function tokenize(source) {
    const tokens = [];
    TOKEN_PATTERN.lastIndex = 0;

    while (TOKEN_PATTERN.lastIndex < source.length) {
        const m = TOKEN_PATTERN.exec(source);
        if (!m) throw new CalcError("Invalid expression");

        if (m[1] !== undefined)  tokens.push({ type: "num",   value: parseFloat(m[1]) });
        else if (m[2])           tokens.push({ type: "fn",    value: m[2] });
        else if (m[3])           tokens.push({ type: "const", value: m[3] });
        else if (m[4])           tokens.push({ type: "op",    value: normalizeOperator(m[4]) });
        else if (m[5])           tokens.push({ type: "lp" });
        else                     tokens.push({ type: "rp" });
    }
    return tokens;
}

/* ----- 2.2 Parser: builds the tree while respecting operator precedence -----
   Precedence (lowest to highest):
   + −   <   × ÷ (and implicit multiplication)   <   unary −   <   ^   <   ! %
*/

function parse(tokens) {
    let pos = 0;

    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const isOp = (...ops) => peek() && peek().type === "op" && ops.includes(peek().value);

    // A new "chunk" can start here (used for implicit multiplication: 2(3+4), 2π)
    const startsOperand = (t) =>
        t && (t.type === "num" || t.type === "fn" || t.type === "const" || t.type === "lp");

    // expression := term (("+" | "−") term)*
    function parseExpression() {
        let left = parseTerm();
        while (isOp("+", "−")) {
            const op = next().value;
            left = { type: "bin", op, left, right: parseTerm() };
        }
        return left;
    }

    // term := unary (("×" | "÷") unary | implicit-operand)*
    function parseTerm() {
        let left = parseUnary();
        while (true) {
            if (isOp("×", "÷")) {
                const op = next().value;
                left = { type: "bin", op, left, right: parseUnary() };
            } else if (startsOperand(peek())) {
                left = { type: "bin", op: "×", left, right: parsePower() };
            } else {
                return left;
            }
        }
    }

    // unary := ("−" | "+") unary | power
    function parseUnary() {
        if (isOp("−")) { next(); return { type: "neg", operand: parseUnary() }; }
        if (isOp("+")) { next(); return parseUnary(); }
        return parsePower();
    }

    // power := postfix ("^" unary)?     (right-associative: 2^3^2 = 2^9)
    function parsePower() {
        const base = parsePostfix();
        if (isOp("^")) {
            next();
            return { type: "pow", base, exponent: parseUnary() };
        }
        return base;
    }

    // postfix := primary ("!" | "%")*
    function parsePostfix() {
        let node = parsePrimary();
        while (isOp("!", "%")) {
            node = { type: next().value === "!" ? "fact" : "pct", operand: node };
        }
        return node;
    }

    // primary := number | constant | function(...) | (expression)
    function parsePrimary() {
        const token = next();
        if (!token) throw new CalcError("Incomplete expression");

        switch (token.type) {
            case "num":
                return { type: "num", value: token.value };

            case "const":
                return { type: "num", value: token.value === "π" ? Math.PI : Math.E };

            case "lp": {
                const inner = parseExpression();
                if (!peek() || peek().type !== "rp") throw new CalcError("Missing )");
                next();
                return inner;
            }

            case "fn": {
                let argument;
                if (peek() && peek().type === "lp") {       // sin(30)
                    next();
                    argument = parseExpression();
                    if (!peek() || peek().type !== "rp") throw new CalcError("Missing )");
                    next();
                } else {                                    // sin 30
                    argument = parsePower();
                }
                return { type: "fn", name: token.value, operand: argument };
            }

            default:
                throw new CalcError("Invalid expression");
        }
    }

    const tree = parseExpression();
    if (pos < tokens.length) throw new CalcError("Invalid expression");
    return tree;
}

/* ----- 2.3 Evaluator: computes the value of the tree ----- */

// Removes rounding errors from trigonometric functions (cos 90° = 0)
const cleanFloat = (x) => Math.round(x * 1e12) / 1e12;

function factorial(n) {
    if (!Number.isInteger(n) || n < 0 || n > 170) throw new CalcError("Invalid input");
    let result = 1;
    for (let i = 2; i <= n; i++) result *= i;
    return result;
}

function applyFunction(name, x) {
    const toRadians = (v) => (state.angleMode === "DEG" ? (v * Math.PI) / 180 : v);

    switch (name) {
        case "sin": return cleanFloat(Math.sin(toRadians(x)));
        case "cos": return cleanFloat(Math.cos(toRadians(x)));
        case "tan":
            // tan(90°) is undefined
            if (state.angleMode === "DEG" && Math.abs(x % 180) === 90) throw new CalcError("Undefined");
            return cleanFloat(Math.tan(toRadians(x)));
        case "log":
            if (x <= 0) throw new CalcError("Invalid input");
            return Math.log10(x);
        case "ln":
            if (x <= 0) throw new CalcError("Invalid input");
            return Math.log(x);
        case "√":
            if (x < 0) throw new CalcError("Invalid input");
            return Math.sqrt(x);
        case "abs": return Math.abs(x);
        default:    throw new CalcError("Invalid expression");
    }
}

function evaluate(node) {
    switch (node.type) {
        case "num":  return node.value;
        case "neg":  return -evaluate(node.operand);
        case "pct":  return evaluate(node.operand) / 100;
        case "fact": return factorial(evaluate(node.operand));
        case "pow":  return Math.pow(evaluate(node.base), evaluate(node.exponent));
        case "fn":   return applyFunction(node.name, evaluate(node.operand));

        case "bin": {
            const left = evaluate(node.left);

            // "50 + 10%" = 55 (the % applies to the number on the left), like a real calculator
            if ((node.op === "+" || node.op === "−") && node.right.type === "pct") {
                const rate = evaluate(node.right.operand) / 100;
                return node.op === "+" ? left * (1 + rate) : left * (1 - rate);
            }

            const right = evaluate(node.right);
            switch (node.op) {
                case "+": return left + right;
                case "−": return left - right;
                case "×": return left * right;
                case "÷":
                    if (right === 0) throw new CalcError("Can't divide by zero");
                    return left / right;
            }
        }
    }
    throw new CalcError("Invalid expression");
}

/* ----- 2.4 Main function: text -> number ----- */

function countOpenParens(text) {
    return (text.match(/\(/g) || []).length - (text.match(/\)/g) || []).length;
}

// Automatically closes forgotten parentheses: "2×(3+4" becomes "2×(3+4)"
function closeParens(text) {
    return text + ")".repeat(Math.max(0, countOpenParens(text)));
}

function calculate(expression) {
    const tokens = tokenize(closeParens(expression));
    if (tokens.length === 0) throw new CalcError("Empty expression");

    const value = evaluate(parse(tokens));
    if (!Number.isFinite(value)) throw new CalcError("Invalid result");
    return value;
}


/* =========================================================
   3. NUMBER FORMATTING
   ========================================================= */

// Number -> "plain" text (no commas), reusable inside an expression.
// E.g. 0.1+0.2 -> "0.3" ; 1e21 -> "1×10^21"
function toPlain(n) {
    if (n === 0) return "0";                      // avoids "-0"
    const abs = Math.abs(n);

    if (abs >= 1e15 || abs < 1e-6) {              // very large / very small: scientific notation
        const [mantissa, exponent] = n.toExponential(9).split("e");
        return `${parseFloat(mantissa)}×10^${Number(exponent)}`;
    }
    return String(Number(n.toPrecision(12)));     // 12 significant digits
}

// Adds thousands separators: "1234567.5" -> "1,234,567.5"
function groupDigits(text) {
    return text.replace(/^(-?)(\d+)/, (_, sign, integer) =>
        sign + integer.replace(/\B(?=(\d{3})+(?!\d))/g, ","));
}

// "Pretty" text for display (true minus sign)
const prettify = (text) => text.replace(/-/g, "−");


/* =========================================================
   4. ACTIONS
   ========================================================= */

function clearError() {
    state.error = "";
    state.label = "";
}

function commit(text) {
    if (state.expression.length + text.length > MAX_EXPRESSION_LENGTH) return;
    state.expression += text;
}

// Adds a key press to the expression. `kind` describes the type of key:
// digit, dot, op, postfix, func, const, lparen, rparen
function handleInsert(value, kind) {
    clearError();

    // After "=": a digit/function/constant starts a NEW calculation,
    // an operator continues with the displayed result.
    if (state.justEvaluated) {
        if (["digit", "dot", "func", "const", "lparen"].includes(kind)) state.expression = "";
        state.justEvaluated = false;
    }

    const expr = state.expression;

    switch (kind) {
        case "digit": {
            const segment = expr.match(/[\d.]*$/)[0];     // number currently being typed
            if (value === "00") {
                if (segment === "0") break;               // no 000...
                if (segment === "") value = "0";
            } else if (segment === "0") {
                state.expression = expr.slice(0, -1);     // 05 -> 5
            }
            commit(value);
            break;
        }

        case "dot": {
            const segment = expr.match(/[\d.]*$/)[0];
            if (segment.includes(".")) break;             // only one dot per number
            commit(segment === "" ? "0." : ".");
            break;
        }

        case "op": {
            // Remove operators already at the end (5+ then × -> 5×)
            const base = expr.replace(/[+−×÷^]+$/, "");
            // At the start or after "(", only the − sign is allowed (negative number)
            if (base === "" || base.endsWith("(")) {
                if (value === "−") state.expression = base + value;
                break;
            }
            // 5×− : keep the × and add the − (negative number)
            if (value === "−" && /[×÷^]$/.test(expr)) { commit(value); break; }
            state.expression = base;
            commit(value);
            break;
        }

        case "postfix":                                    // ! % ^2 ^(−1)
            if (ENDS_WITH_OPERAND.test(expr)) commit(value);
            break;

        case "rparen":
            if (countOpenParens(expr) > 0 && ENDS_WITH_OPERAND.test(expr)) commit(value);
            break;

        default:                                           // func, const, lparen
            commit(value);
    }
    render();
}

// AC: resets everything (memory and history are kept)
function clearAll() {
    state.expression = "";
    state.result = "0";
    state.justEvaluated = false;
    clearError();
    render();
}

// DEL: deletes the last character (or the whole function: "sin(")
function deleteLast() {
    clearError();
    state.justEvaluated = false;
    state.expression = state.expression.replace(/(?:sin|cos|tan|log|ln|abs|√)\($|[\s\S]$/, "");
    render();
}

// ±: changes the sign of the last number
function toggleSign() {
    clearError();
    state.justEvaluated = false;

    const negated  = /\(−(\d+\.?\d*)\)$/;     // "(−5)" -> "5"
    const trailing = /(\d+\.?\d*|\.\d+)$/;    // "5"    -> "(−5)"

    if (negated.test(state.expression)) {
        state.expression = state.expression.replace(negated, "$1");
    } else if (trailing.test(state.expression)) {
        state.expression = state.expression.replace(trailing, "(−$1)");
    }
    render();
}

// = : calculates, shows the result and adds it to the history
function evaluateExpression() {
    if (state.expression === "" || state.justEvaluated) return;

    try {
        const closed = closeParens(state.expression);
        const plain = toPlain(calculate(state.expression));

        addToHistory(closed, plain);
        state.label = `${prettify(closed)} =`;
        state.expression = plain;             // the result can be used as a starting point
        state.result = groupDigits(prettify(plain));
        state.error = "";
        state.justEvaluated = true;
    } catch (err) {
        if (!(err instanceof CalcError)) throw err;
        state.error = err.message;
    }
    render();
}

/* ----- Memory ----- */

function memoryAction(action) {
    clearError();

    if (action === "memory-clear") {
        state.memory = 0;
    } else if (action === "memory-recall") {
        const plain = toPlain(state.memory);
        handleInsert(state.memory < 0 ? `(${plain})` : plain, "const");
        return;
    } else if (state.expression !== "") {      // memory-add / memory-subtract
        try {
            const value = calculate(state.expression);
            const sign = action === "memory-add" ? 1 : -1;
            state.memory = Number((state.memory + sign * value).toPrecision(12));
        } catch (err) {
            if (!(err instanceof CalcError)) throw err;
        }
    }
    render();
}

/* ----- Angle unit (DEG / RAD) ----- */

function toggleAngleMode() {
    state.angleMode = state.angleMode === "DEG" ? "RAD" : "DEG";
    saveToStorage(STORAGE_KEYS.angle, state.angleMode);
    render();
}


/* =========================================================
   5. HISTORY
   ========================================================= */

function loadFromStorage(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
    } catch {
        return fallback;                      // storage unavailable: ignore
    }
}

function saveToStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* storage unavailable: nothing to do */
    }
}

function addToHistory(expr, result) {
    state.history.unshift({ expr, result });
    state.history = state.history.slice(0, MAX_HISTORY_ITEMS);
    saveToStorage(STORAGE_KEYS.history, state.history);
}

function openHistory() {
    renderHistory();
    els.historyPanel.hidden = false;
    els.historyToggle.setAttribute("aria-expanded", "true");
    els.historyClose.focus();
}

function closeHistory() {
    els.historyPanel.hidden = true;
    els.historyToggle.setAttribute("aria-expanded", "false");
    els.historyToggle.focus();
}

function clearHistory() {
    state.history = [];
    saveToStorage(STORAGE_KEYS.history, state.history);
    renderHistory();
}

// Click on an entry: reuse its result
function useHistoryItem(item) {
    state.expression = item.result;
    state.label = `${prettify(item.expr)} =`;
    state.result = groupDigits(prettify(item.result));
    state.error = "";
    state.justEvaluated = true;
    closeHistory();
    render();
}

function renderHistory() {
    els.historyList.replaceChildren();

    if (state.history.length === 0) {
        const empty = document.createElement("li");
        empty.className = "history__empty";
        empty.textContent = "No calculations yet. Your results will appear here.";
        els.historyList.append(empty);
        return;
    }

    for (const item of state.history) {
        const li = document.createElement("li");
        const button = document.createElement("button");
        const expr = document.createElement("span");
        const value = document.createElement("span");

        button.type = "button";
        button.className = "history__item";
        expr.className = "history__expr";
        value.className = "history__value";
        expr.textContent = prettify(item.expr);
        value.textContent = groupDigits(prettify(item.result));

        button.append(expr, value);
        button.addEventListener("click", () => useHistoryItem(item));
        li.append(button);
        els.historyList.append(li);
    }
}


/* =========================================================
   6. DISPLAY
   ========================================================= */

const isPlainNumber = (text) => /^[\d.]*$/.test(text);

// Computes the result "live" while typing
function updateLivePreview() {
    if (state.expression === "") {
        state.result = "0";
    } else if (isPlainNumber(state.expression)) {
        state.result = groupDigits(state.expression);          // keeps "12." as is
    } else {
        try {
            state.result = groupDigits(prettify(toPlain(calculate(state.expression))));
        } catch (err) {
            if (!(err instanceof CalcError)) throw err;
            // incomplete expression (e.g. "5+"): keep the previous preview
        }
    }
}

function render() {
    if (!state.justEvaluated && !state.error) updateLivePreview();

    // Top line: expression (hidden if it is just a number)
    const top = state.label || (isPlainNumber(state.expression) ? "" : prettify(state.expression));
    els.expression.textContent = top;
    els.expression.scrollLeft = els.expression.scrollWidth;

    // Bottom line: result or error message
    const text = state.error || state.result;
    els.result.textContent = text;
    els.result.classList.toggle("is-error", Boolean(state.error));
    els.result.dataset.size = text.length > 16 ? "xs" : text.length > 11 ? "sm" : "md";

    // "M" badge if memory holds a value
    els.memoryBadge.hidden = state.memory === 0;

    // DEG / RAD button
    els.angleToggle.textContent = state.angleMode;
    els.angleToggle.setAttribute(
        "aria-label",
        `Angle unit: ${state.angleMode === "DEG" ? "degrees" : "radians"}. Click to switch.`
    );
}


/* =========================================================
   7. EVENTS
   ========================================================= */

// Actions available via data-action="..." in the HTML
const ACTIONS = {
    clear:             clearAll,
    delete:            deleteLast,
    equals:            evaluateExpression,
    sign:              toggleSign,
    "memory-clear":    () => memoryAction("memory-clear"),
    "memory-recall":   () => memoryAction("memory-recall"),
    "memory-add":      () => memoryAction("memory-add"),
    "memory-subtract": () => memoryAction("memory-subtract"),
};

// A single listener for all keys (event delegation)
els.calculator.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.dataset.insert !== undefined) {
        handleInsert(button.dataset.insert, button.dataset.kind);
    } else if (button.dataset.action in ACTIONS) {
        ACTIONS[button.dataset.action]();
    }
});

// Toolbar
els.angleToggle.addEventListener("click", toggleAngleMode);

els.sciToggle.addEventListener("click", () => {
    const show = els.sciPad.hidden;                  // future state
    els.sciPad.hidden = !show;
    els.sciToggle.setAttribute("aria-pressed", String(show));
});

els.historyToggle.addEventListener("click", openHistory);
els.historyClose.addEventListener("click", closeHistory);
els.historyClear.addEventListener("click", clearHistory);

// Keyboard: each key in the HTML declares its shortcuts in data-keys
document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;   // let Ctrl+C etc. through

    if (!els.historyPanel.hidden) {                               // history open
        if (event.key === "Escape") closeHistory();
        return;
    }

    const button = els.calculator.querySelector(`[data-keys~="${CSS.escape(event.key)}"]`);
    if (!button) return;

    event.preventDefault();               // also prevents double-firing with Enter
    button.click();
    button.classList.add("is-pressed");   // small visual effect
    setTimeout(() => button.classList.remove("is-pressed"), 120);
});


/* =========================================================
   8. INITIALIZATION
   ========================================================= */

function init() {
    const savedHistory = loadFromStorage(STORAGE_KEYS.history, []);
    state.history = Array.isArray(savedHistory)
        ? savedHistory.filter((i) => i && typeof i.expr === "string" && typeof i.result === "string")
        : [];

    const savedAngle = loadFromStorage(STORAGE_KEYS.angle, "DEG");
    state.angleMode = savedAngle === "RAD" ? "RAD" : "DEG";

    render();
}

init();