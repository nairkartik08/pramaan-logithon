"""4.2 Paper-to-Cargo Gate: ISO 6346, Weighbridge, Volume Fit & Carton Sequence."""

import re
from typing import Any, Dict, List, Optional

# ISO 6346 letter-to-number mapping (multiples of 11 skipped: 11, 22, 33)
_ISO_MAP: Dict[str, int] = {}
_val = 10
for _ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
    if _val % 11 == 0:
        _val += 1
    _ISO_MAP[_ch] = _val
    _val += 1

CONTAINER_CBM = {"20FT": 33.2, "40FT": 67.7, "40HC": 76.3}


def validate_iso6346(container_no: str) -> Dict[str, Any]:
    cleaned = re.sub(r"\s+", "", container_no.upper())
    if not re.fullmatch(r"[A-Z]{4}\d{7}", cleaned):
        return {"valid": False, "reason": "Format must be 4 letters + 7 digits (e.g. MSCU1234567)."}

    total = 0
    for idx in range(10):
        ch = cleaned[idx]
        num = _ISO_MAP[ch] if idx < 4 else int(ch)
        total += num * (2 ** idx)

    expected = (total % 11) % 10
    actual = int(cleaned[10])
    return {
        "valid": expected == actual,
        "expected_check_digit": expected,
        "actual_check_digit": actual,
        "reason": None if expected == actual else f"ISO 6346 check digit mismatch (expected {expected}, got {actual}).",
    }


def evaluate_cargo_gate(
    container_no: str,
    container_type: str,
    cargo_weight_kg: float,
    packing_weight_kg: float,
    tare_weight_kg: float,
    weighbridge_slip_kg: float,
    cargo_volume_cbm: float,
    carton_numbers: Optional[List[int]] = None,
    expected_carton_count: Optional[int] = None,
) -> Dict[str, Any]:
    reasons: List[str] = []

    iso_res = validate_iso6346(container_no)
    if not iso_res["valid"]:
        reasons.append(iso_res["reason"])

    calc_total_kg = round(cargo_weight_kg + packing_weight_kg + tare_weight_kg, 2)
    weight_diff_kg = round(abs(calc_total_kg - weighbridge_slip_kg), 2)
    if weight_diff_kg > max(50.0, 0.005 * weighbridge_slip_kg):
        reasons.append(
            f"Weight mismatch: calculated {calc_total_kg} kg vs weighbridge slip {weighbridge_slip_kg} kg."
        )

    max_cbm = CONTAINER_CBM.get(container_type.upper(), 33.2)
    if cargo_volume_cbm > max_cbm:
        reasons.append(f"Cargo volume {cargo_volume_cbm} CBM exceeds {container_type} capacity ({max_cbm} CBM).")

    if carton_numbers is not None:
        seen = set()
        dups = set()
        for n in carton_numbers:
            if n in seen:
                dups.add(n)
            seen.add(n)
        if dups:
            reasons.append(f"Duplicate carton numbers detected: {sorted(dups)}.")
        if expected_carton_count is not None:
            missing = [i for i in range(1, expected_carton_count + 1) if i not in seen]
            if missing:
                reasons.append(f"Missing carton numbers: {missing[:10]}.")

    decision = "HOLD" if reasons else "RELEASE"
    return {
        "decision": decision,
        "reasons": reasons,
        "iso_6346": iso_res,
        "calculated_total_kg": calc_total_kg,
        "weighbridge_slip_kg": weighbridge_slip_kg,
        "container_capacity_cbm": max_cbm,
        "photo_limitation_note": "Note: Photos cannot count hidden cartons inside a sealed/packed container.",
    }
