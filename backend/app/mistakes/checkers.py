"""Deterministic checks that cost nothing and are never wrong about what they check.

* Arithmetic: a line with no unknowns ("3*7 = 24") is evaluated exactly.
* Algebra: consecutive equations in one unknown must keep the same solutions ("2x+3=7" → "2x=10" is caught).
* Chemistry: atoms are counted on both sides of an equation.

Each check answers True, False, or None ("can't tell"); only True/False are acted on. Input comes from a model
that read a student's sheet, so it is untrusted: only a tight character and identifier whitelist reaches SymPy.
"""

from dataclasses import dataclass
import re

import sympy
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication,
    parse_expr,
    standard_transformations,
)

from app.mistakes.schemas import SheetReading

MAX_EXPRESSION_CHARS = 160
_TRANSFORMS = standard_transformations + (implicit_multiplication, convert_xor)
_FUNCTIONS = {"sqrt", "sin", "cos", "tan", "log", "ln", "exp", "pi", "abs"}
_ALLOWED_CHARS = re.compile(r"^[0-9A-Za-z_+\-*/^().=\s]+$")
_IDENTIFIER = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_VARIABLE = re.compile(r"^[A-Za-z](?:_?\d+)?$")
_NUMBER = re.compile(r"\d+(?:\.\d+)?")
_REPLACEMENTS = {"×": "*", "÷": "/", "−": "-", "–": "-", "·": "*", "√": "sqrt", "π": "pi", "²": "^2", "³": "^3"}
_GLOBALS: dict = {}
exec("from sympy import *", _GLOBALS)  # noqa: S102 - SymPy's own default namespace for parse_expr
_GLOBALS.update({"ln": sympy.log, "abs": sympy.Abs})


@dataclass(slots=True)
class LineCheck:
    step_id: str
    kind: str  # "calculation" | "algebra" | "chemistry"
    ok: bool
    detail: str


def _normalize(text: str) -> str:
    for old, new in _REPLACEMENTS.items():
        text = text.replace(old, new)
    # Indian/Western thousands separators ("1,00,000", "1,000") are not decimal commas.
    text = re.sub(r"(?<=\d),(?=\d{2,3}\b)", "", text)
    return text.strip()


def _parse(side: str) -> sympy.Expr | None:
    side = side.strip()
    if not side or len(side) > MAX_EXPRESSION_CHARS or not _ALLOWED_CHARS.match(side):
        return None
    if re.search(r"\.(?!\d)|__", side):
        return None
    for name in _IDENTIFIER.findall(side):
        if name not in _FUNCTIONS and not _VARIABLE.match(name):
            return None
    try:
        expr = parse_expr(side.replace("^", "**"), global_dict=_GLOBALS, transformations=_TRANSFORMS, evaluate=True)
    except Exception:
        return None
    return expr if isinstance(expr, sympy.Expr) else None


def _decimals(side: str) -> int:
    numbers = _NUMBER.findall(side)
    return max((len(number.split(".")[1]) for number in numbers if "." in number), default=0)


def _show(value: sympy.Expr) -> str:
    if value.is_Integer:
        return str(value)
    number = float(value)
    return f"{number:.6g}"


def check_arithmetic(line: str) -> tuple[bool | None, str]:
    """``a = b (= c …)`` with no unknowns. Rounded answers are accepted at the precision the student wrote."""
    sides = _normalize(line).split("=")
    if len(sides) < 2:
        return None, ""
    exprs = [_parse(side) for side in sides]
    if any(expr is None for expr in exprs):
        return None, ""
    if any(expr.free_symbols for expr in exprs):
        return None, ""
    for (left_text, left), (right_text, right) in zip(zip(sides, exprs), zip(sides[1:], exprs[1:])):
        try:
            left_value, right_value = complex(left.evalf()), complex(right.evalf())
        except (TypeError, ValueError):
            return None, ""
        if abs(left_value.imag) > 1e-9 or abs(right_value.imag) > 1e-9:
            return None, ""
        a, b = left_value.real, right_value.real
        # Tolerance: half a unit in the last decimal the student wrote, or 0.5% for rounded constants like π.
        tolerance = max(1e-9, 0.005 * abs(b), 0.5 * 10 ** -_decimals(right_text))
        if abs(a - b) > tolerance:
            shown = left_text.strip().replace("**", "^").replace("*", " × ")
            return False, f"{' '.join(shown.split())} = {_show(left if left.is_Integer else left.evalf())}, not {right_text.strip()}."
    return True, ""


def _equation(line: str) -> sympy.Expr | None:
    sides = _normalize(line).split("=")
    if len(sides) != 2:
        return None
    left, right = _parse(sides[0]), _parse(sides[1])
    if left is None or right is None:
        return None
    return sympy.expand(left - right)


def _solutions(expr: sympy.Expr, symbol: sympy.Symbol) -> set | None:
    try:
        poly = sympy.Poly(expr, symbol)
    except sympy.PolynomialError:
        return None
    if poly.degree() < 1 or poly.degree() > 2 or len(poly.free_symbols) != 1:
        return None
    try:
        return {sympy.nsimplify(root) for root in sympy.solve(expr, symbol)}
    except Exception:
        return None


def check_algebra_pair(previous: str, current: str) -> tuple[bool | None, str]:
    """Do two consecutive equations in the same single unknown have the same solutions?"""
    first, second = _equation(previous), _equation(current)
    if first is None or second is None:
        return None, ""
    symbols = first.free_symbols | second.free_symbols
    if len(symbols) != 1 or first.free_symbols != second.free_symbols:
        return None, ""
    (symbol,) = symbols
    before, after = _solutions(first, symbol), _solutions(second, symbol)
    if before is None or after is None:
        return None, ""
    if before == after:
        return True, ""
    if after and after < before:
        # Dropping a root ("x² = 9" → "x = 3") is often a legitimate domain choice (a length can't be negative).
        return None, ""
    shown = lambda roots: ", ".join(f"{symbol} = {root}" for root in sorted(roots, key=str)) or "no solution"  # noqa: E731
    return False, f"This step changes the solution: before it {shown(before)}; after it {shown(after)}."


# ---- Chemistry ----

ELEMENTS = set(
    "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr "
    "Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir "
    "Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U".split()
)
_ARROW = re.compile(r"\s*(?:->|-->|→|⟶|⇌|<->|<=>|=)\s*")
_STATE = re.compile(r"\((?:s|l|g|aq)\)|[↑↓]", re.IGNORECASE)
_TERM_SPLIT = re.compile(r"\s+\+\s+|\s*\+\s*(?=\d*[A-Z(\[])")
_SUBSCRIPTS = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")


def _formula_atoms(formula: str) -> dict[str, int] | None:
    """Atom counts of one formula such as "Ca(OH)2" or "CuSO4·5H2O"; None if it is not a valid formula."""
    total: dict[str, int] = {}
    for part in re.split(r"[·*.]", formula):
        match = re.match(r"^(\d*)(.+)$", part.strip())
        if not match:
            return None
        multiplier = int(match.group(1) or 1)
        counts = _group_atoms(match.group(2))
        if counts is None:
            return None
        for element, count in counts.items():
            total[element] = total.get(element, 0) + count * multiplier
    return total or None


def _group_atoms(text: str) -> dict[str, int] | None:
    stack: list[dict[str, int]] = [{}]
    index = 0
    while index < len(text):
        char = text[index]
        if char in "([":
            stack.append({})
            index += 1
        elif char in ")]":
            if len(stack) == 1:
                return None
            index += 1
            digits = re.match(r"\d*", text[index:]).group(0)
            index += len(digits)
            group = stack.pop()
            for element, count in group.items():
                stack[-1][element] = stack[-1].get(element, 0) + count * int(digits or 1)
        elif char.isupper():
            symbol = char + (text[index + 1] if index + 1 < len(text) and text[index + 1].islower() else "")
            if symbol not in ELEMENTS:
                return None
            index += len(symbol)
            digits = re.match(r"\d*", text[index:]).group(0)
            index += len(digits)
            stack[-1][symbol] = stack[-1].get(symbol, 0) + int(digits or 1)
        else:
            return None
    return stack[0] if len(stack) == 1 else None


def _side_atoms(side: str) -> dict[str, int] | None:
    total: dict[str, int] = {}
    for term in _TERM_SPLIT.split(side.strip()):
        term = term.strip()
        if not term:
            return None
        match = re.match(r"^(\d+)\s*(.+)$", term)
        coefficient, formula = (int(match.group(1)), match.group(2)) if match else (1, term)
        atoms = _formula_atoms(formula.replace(" ", ""))
        if atoms is None:
            return None
        for element, count in atoms.items():
            total[element] = total.get(element, 0) + count * coefficient
    return total


def check_chemical_equation(line: str) -> tuple[bool | None, str]:
    text = _STATE.sub("", line.translate(_SUBSCRIPTS))
    # Ionic equations carry charges ("Na+"), which this counter does not model.
    if re.search(r"[A-Za-z\d)][+-](?:\s|$)", text.replace(" + ", "  ")):
        return None, ""
    sides = _ARROW.split(text)
    if len(sides) != 2:
        return None, ""
    left, right = _side_atoms(sides[0]), _side_atoms(sides[1])
    if not left or not right:
        return None, ""
    if left == right:
        return True, ""
    if set(left) != set(right):
        missing = sorted(set(left) ^ set(right))
        return False, f"{', '.join(missing)} appear{'s' if len(missing) == 1 else ''} on only one side of the equation."
    differences = [f"{element}: {left[element]} on the left, {right[element]} on the right" for element in sorted(left) if left[element] != right[element]]
    return False, "The equation is not balanced — " + "; ".join(differences) + "."


def run_checks(reading: SheetReading) -> list[LineCheck]:
    """Every deterministic check that applies to the transcribed working."""
    results: list[LineCheck] = []
    for question in reading.questions:
        previous_equation: str | None = None
        for step in question.steps:
            if step.chem:
                ok, detail = check_chemical_equation(step.chem)
                if ok is not None:
                    results.append(LineCheck(step.id, "chemistry", ok, detail))
            if not step.math:
                previous_equation = None
                continue
            ok, detail = check_arithmetic(step.math)
            if ok is not None:
                results.append(LineCheck(step.id, "calculation", ok, detail))
                previous_equation = None
                continue
            if previous_equation is not None:
                ok, detail = check_algebra_pair(previous_equation, step.math)
                if ok is not None:
                    results.append(LineCheck(step.id, "algebra", ok, detail))
            previous_equation = step.math if _equation(step.math) is not None else None
    return results
