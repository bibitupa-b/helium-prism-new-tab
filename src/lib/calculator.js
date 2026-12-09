// Safe recursive-descent arithmetic evaluator (zero eval / Function — strict MV3 CSP compliant).

const CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
};

const FUNCTIONS = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  log: Math.log10,
  ln: Math.log,
};

const MAX_EXPRESSION_LENGTH = 160;
const OPERATOR_OR_FUNC_RE = /[+\-*/%^()]|\b(?:sqrt|abs|round|floor|ceil|sin|cos|tan|log|ln|pi)\b/i;
const IP_OR_DATE_RE = /^\d+(?:\.\d+){2,}$|^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/;

function tokenize(source) {
  const tokens = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === "*" && source[i + 1] === "*") {
      tokens.push({ type: "op", value: "^" });
      i += 2;
      continue;
    }

    if ("+-*/%^()".includes(ch)) {
      tokens.push({ type: ch === "(" || ch === ")" ? "paren" : "op", value: ch });
      i++;
      continue;
    }

    if (/\d/.test(ch) || (ch === "." && /\d/.test(source[i + 1] || ""))) {
      let numStr = "";
      let dots = 0;

      while (i < source.length && (/\d/.test(source[i]) || source[i] === ".")) {
        if (source[i] === ".") {
          dots++;

          if (dots > 1) {
            return null;
          }
        }
        numStr += source[i++];
      }

      const value = Number(numStr);

      if (!Number.isFinite(value)) {
        return null;
      }

      // Support trailing % as divide by 100 (e.g. 200 * 15%)
      if (source[i] === "%" && (i + 1 === source.length || /[\s+\-*/^)]/.test(source[i + 1]))) {
        i++;
        tokens.push({ type: "num", value: value / 100 });
      } else {
        tokens.push({ type: "num", value });
      }
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let ident = "";
      while (i < source.length && /[a-zA-Z]/.test(source[i])) {
        ident += source[i++];
      }
      tokens.push({ type: "ident", value: ident.toLowerCase() });
      continue;
    }

    return null;
  }

  return tokens;
}

function parseTokens(tokens) {
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression() {
    let left = parseTerm();

    if (left === null) {
      return null;
    }

    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();

      if (right === null) {
        return null;
      }

      left = op === "+" ? left + right : left - right;
    }

    return left;
  }

  function parseTerm() {
    let left = parsePower();

    if (left === null) {
      return null;
    }

    while (
      peek()?.type === "op" &&
      (peek().value === "*" || peek().value === "/" || peek().value === "%")
    ) {
      const op = consume().value;
      const right = parsePower();

      if (right === null) {
        return null;
      }

      if ((op === "/" || op === "%") && right === 0) {
        return null;
      }

      if (op === "*") {
        left *= right;
      } else if (op === "/") {
        left /= right;
      } else {
        left %= right;
      }
    }

    return left;
  }

  function parsePower() {
    const base = parseUnary();

    if (base === null) {
      return null;
    }

    if (peek()?.type === "op" && peek().value === "^") {
      consume();
      const exponent = parsePower();

      if (exponent === null) {
        return null;
      }

      return base ** exponent;
    }

    return base;
  }

  function parseUnary() {
    if (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const operand = parseUnary();

      if (operand === null) {
        return null;
      }

      return op === "-" ? -operand : operand;
    }

    return parsePrimary();
  }

  function parsePrimary() {
    const token = peek();

    if (!token) {
      return null;
    }

    if (token.type === "num") {
      consume();

      return token.value;
    }

    if (token.type === "paren" && token.value === "(") {
      consume();
      const inner = parseExpression();

      if (inner === null) {
        return null;
      }

      if (peek()?.type !== "paren" || peek().value !== ")") {
        return null;
      }

      consume();

      return inner;
    }

    if (token.type === "ident") {
      consume();

      if (Object.hasOwn(CONSTANTS, token.value)) {
        return CONSTANTS[token.value];
      }

      if (Object.hasOwn(FUNCTIONS, token.value)) {
        if (peek()?.type !== "paren" || peek().value !== "(") {
          return null;
        }

        consume();
        const arg = parseExpression();

        if (arg === null) {
          return null;
        }

        if (peek()?.type !== "paren" || peek().value !== ")") {
          return null;
        }

        consume();

        return FUNCTIONS[token.value](arg);
      }

      return null;
    }

    return null;
  }

  const value = parseExpression();
  if (value === null || pos !== tokens.length || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

export function formatCalculation(value) {
  if (!Number.isFinite(value)) {
    return "";
  }

  if (Object.is(value, -0) || Math.abs(value) < 1e-12) {
    return "0";
  }

  // Clean IEEE-754 noise (e.g. 0.1 + 0.2 -> 0.3)
  const rounded = Number(value.toPrecision(12));
  const abs = Math.abs(rounded);

  if (abs >= 1e12 || (abs > 0 && abs < 1e-6)) {
    return rounded.toExponential(6).replace(/\.?0+e/, "e");
  }

  return String(rounded);
}

export function evaluateExpression(rawInput) {
  if (typeof rawInput !== "string") {
    return null;
  }

  const trimmed = rawInput.trim();

  if (!trimmed || trimmed.length > MAX_EXPRESSION_LENGTH) {
    return null;
  }

  const explicit = trimmed.startsWith("=");
  const expr = (explicit ? trimmed.slice(1) : trimmed).trim();

  if (!expr) {
    return null;
  }

  // Avoid triggering on plain dates, IP addresses, or single bare numbers unless prefixed with "="
  if (!explicit && (IP_OR_DATE_RE.test(expr) || !OPERATOR_OR_FUNC_RE.test(expr))) {
    return null;
  }

  // Normalize "20% of 450" -> "(20 / 100) * 450"
  const normalized = expr.replace(
    /^(\d+(?:\.\d+)?)%\s+of\s+(.+)$/i,
    "($1 / 100) * ($2)",
  );

  const tokens = tokenize(normalized);

  if (!tokens || tokens.length === 0) {
    return null;
  }

  // Require at least one operator/function/constant so bare "-5" or "42" isn't noisy without "="
  if (!explicit && tokens.length < 2) {
    return null;
  }

  const value = parseTokens(tokens);

  if (value === null) {
    return null;
  }

  const raw = formatCalculation(value);

  if (!raw) {
    return null;
  }

  // Skip echoing identical bare numbers when not explicit
  if (!explicit && raw === expr) {
    return null;
  }

  return {
    expression: expr,
    value,
    raw,
  };
}
