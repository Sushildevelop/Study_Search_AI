import pytest

from app.mistakes.checkers import check_algebra_pair, check_arithmetic, check_chemical_equation, run_checks
from app.mistakes.schemas import SheetReading


@pytest.mark.parametrize("line", ["3*7=21", "2^10 = 1024", "sqrt(16)=4", "22/7*7*7 = 154", "1,000 + 5 = 1005", "10 ÷ 4 = 2.5"])
def test_correct_arithmetic_passes(line):
    assert check_arithmetic(line) == (True, "")


def test_wrong_arithmetic_is_proved_with_the_right_value():
    ok, detail = check_arithmetic("5 × 3 = 16")
    assert ok is False and detail == "5 × 3 = 15, not 16."
    assert check_arithmetic("12.5*4 = 48")[1] == "12.5 × 4 = 50, not 48."


def test_rounding_at_the_written_precision_is_accepted():
    assert check_arithmetic("2*pi*7 = 43.98")[0] is True
    assert check_arithmetic("1/3 = 0.33")[0] is True
    assert check_arithmetic("1/3 = 0.4")[0] is False


@pytest.mark.parametrize("line", ["x+2=5", "no equals here", "__import__('os')=1", "a.b = 1", "foo(2) = 2", "2" * 200 + "=1"])
def test_unknowns_and_unsafe_input_are_not_judged(line):
    assert check_arithmetic(line)[0] is None


def test_algebra_steps_must_keep_the_solution():
    assert check_algebra_pair("2x+3=7", "2x=4") == (True, "")
    assert check_algebra_pair("x^2-5x+6=0", "(x-2)(x-3)=0")[0] is True
    ok, detail = check_algebra_pair("2x+3=7", "2x=10")
    assert ok is False and "x = 2" in detail and "x = 5" in detail


def test_dropping_a_root_is_not_flagged():
    # "x² = 9 → x = 3" is fine when x is a length.
    assert check_algebra_pair("x^2=9", "x=3")[0] is None
    assert check_algebra_pair("x^2=9", "x=4")[0] is False


@pytest.mark.parametrize("equation", [
    "2H2 + O2 -> 2H2O", "CaCO3(s) → CaO(s) + CO2(g)↑", "Ca(OH)2 + CO2 -> CaCO3 + H2O", "CuSO4·5H2O -> CuSO4 + 5H2O",
    "H₂ + Cl₂ → 2HCl", "2Mg + O2 = 2MgO",
])
def test_balanced_equations_pass(equation):
    assert check_chemical_equation(equation) == (True, "")


def test_unbalanced_equation_names_the_atoms():
    ok, detail = check_chemical_equation("Zn + HCl -> ZnCl2 + H2")
    assert ok is False and "Cl: 1 on the left, 2 on the right" in detail


@pytest.mark.parametrize("equation", ["Na+ + Cl- -> NaCl", "Xy + O2 -> XyO2", "water -> steam"])
def test_ionic_or_unknown_formulas_are_not_judged(equation):
    assert check_chemical_equation(equation)[0] is None


def test_run_checks_walks_each_question_in_order():
    reading = SheetReading.model_validate({"subject": "mathematics", "questions": [
        {"id": "q1", "steps": [
            {"id": "q1s1", "text": "2x + 3 = 7", "math": "2x+3=7"},
            {"id": "q1s2", "text": "2x = 10", "math": "2x=10"},
            {"id": "q1s3", "text": "x = 5", "math": "x=5"},
            {"id": "q1s4", "text": "check 2*5+3 = 13", "math": "2*5+3=13"},
        ]},
        {"id": "q2", "steps": [{"id": "q2s1", "text": "H2 + O2 -> H2O", "chem": "H2 + O2 -> H2O"}]},
    ]})
    results = {(check.step_id, check.kind): check.ok for check in run_checks(reading)}
    # The wrong step is caught once; the next step is consistent with it, so it is not re-flagged.
    assert results == {("q1s2", "algebra"): False, ("q1s3", "algebra"): True, ("q1s4", "calculation"): True, ("q2s1", "chemistry"): False}
