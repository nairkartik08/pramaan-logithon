"""BenefitIQ deterministic OR-Tools CP-SAT incentive optimizer."""

from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

from ortools.sat.python import cp_model

from app.schemas import BenefitIQResult, RuleCitation, SchemeAllocation
from app.services.rodtep_data import normalize_exporter_category, select_schedule
from app.services.rodtep_schedule import load_consolidated_schedule, lookup_consolidated_entry
from app.services.trade_graph import filter_active_rules

STATUS_MAP = {
    cp_model.OPTIMAL: "OPTIMAL",
    cp_model.FEASIBLE: "FEASIBLE",
    cp_model.INFEASIBLE: "INFEASIBLE",
    cp_model.MODEL_INVALID: "MODEL_INVALID",
    cp_model.UNKNOWN: "UNKNOWN",
}

UQC_ALIASES = {
    "kg": "kg",
    "kgs": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "u": "u",
    "pcs": "u",
    "pc": "u",
    "nos": "u",
    "no": "u",
    "unit": "u",
    "units": "u",
    "pa": "pa",
    "pair": "pa",
    "pairs": "pa",
    "m2": "m2",
    "sqm": "m2",
    "sq.m": "m2",
}


def _normalize_uqc(raw: Optional[str]) -> Optional[str]:
    if not raw or not raw.strip():
        return None
    cleaned = raw.strip().lower()
    return UQC_ALIASES.get(cleaned, cleaned)


def _compute_capped_paise(
    fob_paise: int,
    rate_pct: float,
    quantity: float,
    cap_inr_per_unit: Optional[float],
) -> int:
    raw_paise = int(round(fob_paise * (rate_pct / 100.0)))
    if cap_inr_per_unit is not None:
        cap_paise = int(round(quantity * cap_inr_per_unit * 100))
        return min(raw_paise, cap_paise)
    return raw_paise


def _is_advance_authorisation_rule(rule: Dict[str, Any]) -> bool:
    scheme_lower = str(rule.get("scheme", "")).lower()
    return "advance authorisation" in scheme_lower or "advance authorization" in scheme_lower or rule.get("code") == "610901D"


def _derive_calculation_verification_status(
    optimal_bundle: List[SchemeAllocation],
    verification_warnings: List[str],
) -> str:
    if not optimal_bundle:
        return "demo_estimate"
    statuses = [s.verification_status for s in optimal_bundle]
    if all(st == "verified" for st in statuses) and not verification_warnings:
        return "verified"
    if any(st in ("extracted_unverified", "pending_review", "verified") for st in statuses):
        return "partial_unverified"
    return "demo_estimate"


def evaluate_benefits(
    shipment_id: str,
    confirmed_hs8: str,
    dest_country: str,
    fob_value_inr: float,
    quantity: float,
    shipment_date: date,
    forced_schemes: Optional[List[str]] = None,
    use_advance_authorisation: bool = False,
    exporter_category: Optional[str] = None,
    input_sourcing: Optional[str] = None,
    quantity_uqc: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> BenefitIQResult:
    """Solve optimal incentive bundle using a fresh OR-Tools CP-SAT model."""
    if fob_value_inr <= 0 or quantity <= 0:
        raise ValueError("FOB value and quantity must be positive numbers.")

    effective_category = (
        "AA / EOU / SEZ"
        if use_advance_authorisation
        else normalize_exporter_category(exporter_category, input_sourcing)
    )
    filtered = filter_active_rules(
        confirmed_hs8=confirmed_hs8,
        dest_country=dest_country,
        shipment_date=shipment_date,
        exporter_category=effective_category,
        db_path=db_path,
    )
    active_rules = filtered["active_rules"]

    if not active_rules:
        return BenefitIQResult(
            shipment_id=shipment_id,
            total_benefit_inr=0.0,
            optimal_bundle=[],
            excluded_schemes=[],
            solver_status="OPTIMAL",
            rule_snapshot_id=filtered["rule_snapshot_id"],
            exporter_category=effective_category,
            calculation_verification_status="demo_estimate",
            verification_warnings=["No active incentive rules matched for this HS code and shipment date."],
        )

    # Look up consolidated RoDTEP UQC for UQC validation when applicable
    rodtep_sched = select_schedule(effective_category, input_sourcing)
    sched_entry = lookup_consolidated_entry(confirmed_hs8, rodtep_sched, shipment_date, load_consolidated_schedule())
    sched_uqc = _normalize_uqc((sched_entry or {}).get("uqc"))
    norm_qty_uqc = _normalize_uqc(quantity_uqc)

    fob_paise = int(round(fob_value_inr * 100))
    model = cp_model.CpModel()
    x_vars: Dict[str, cp_model.IntVar] = {}
    payout_paise: Dict[str, int] = {}
    rule_uqc_map: Dict[str, Optional[str]] = {}
    rule_schedule_map: Dict[str, str] = {}
    uqc_mismatch_codes: Dict[str, str] = {}
    verification_warnings: List[str] = []

    for rule in active_rules:
        code = rule["code"]
        scheme_name = rule["scheme"]
        rule_schedule = (
            rodtep_sched if scheme_name.startswith("RoDTEP") else scheme_name
        )
        rule_schedule_map[code] = rule_schedule
        rule_uqc = sched_uqc if scheme_name.startswith("RoDTEP") else None
        rule_uqc_map[code] = rule_uqc

        cap_to_apply = rule.get("cap_inr_per_unit")
        if cap_to_apply is not None and norm_qty_uqc and rule_uqc and norm_qty_uqc != rule_uqc:
            uqc_mismatch_codes[code] = (
                f"UQC mismatch: shipment unit '{quantity_uqc}' != schedule UQC '{(sched_entry or {}).get('uqc')}'; per-unit cap skipped."
            )
            verification_warnings.append(uqc_mismatch_codes[code])
            cap_to_apply = None

        x_vars[code] = model.NewBoolVar(f"x_{code}")
        payout_paise[code] = _compute_capped_paise(
            fob_paise=fob_paise,
            rate_pct=float(rule.get("rate_pct", 0.0)),
            quantity=quantity,
            cap_inr_per_unit=cap_to_apply,
        )

    # Enforce mutual exclusions directly from DB policies
    added_pairs = set()
    for rule in active_rules:
        code_a = rule["code"]
        for code_b in rule.get("mutually_exclusive_with", []):
            if code_b in x_vars:
                pair = tuple(sorted((code_a, code_b)))
                if pair not in added_pairs:
                    model.Add(x_vars[code_a] + x_vars[code_b] <= 1)
                    added_pairs.add(pair)

    # Prevent duplicate RoDTEP scheme selection for the same HS code
    rodtep_codes = [r["code"] for r in active_rules if r["scheme"].startswith("RoDTEP") and r["code"] in x_vars]
    if len(rodtep_codes) > 1:
        model.Add(sum(x_vars[c] for c in rodtep_codes) <= 1)

    # Generalised Advance Authorisation gating (not hardcoded to 610901D)
    for rule in active_rules:
        code = rule["code"]
        if _is_advance_authorisation_rule(rule):
            if use_advance_authorisation:
                model.Add(x_vars[code] == 1)
            elif not forced_schemes or code not in forced_schemes:
                model.Add(x_vars[code] == 0)

    # Optional forced schemes (used by What-If or infeasibility testing)
    if forced_schemes:
        for req_code in forced_schemes:
            if req_code in x_vars:
                model.Add(x_vars[req_code] == 1)
            else:
                dummy = model.NewBoolVar(f"missing_{req_code}")
                model.Add(dummy == 1)
                model.Add(dummy == 0)

    model.Maximize(sum(payout_paise[c] * x_vars[c] for c in x_vars))

    solver = cp_model.CpSolver()
    status_code = solver.Solve(model)
    status_str = STATUS_MAP.get(status_code, "UNKNOWN")

    if status_code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return BenefitIQResult(
            shipment_id=shipment_id,
            total_benefit_inr=0.0,
            optimal_bundle=[],
            excluded_schemes=[],
            solver_status=status_str,
            rule_snapshot_id=filtered["rule_snapshot_id"],
            exporter_category=effective_category,
            calculation_verification_status="demo_estimate",
            verification_warnings=["Model infeasible under statutory mutual exclusion or forced scheme constraints."],
        )

    optimal_bundle: List[SchemeAllocation] = []
    excluded_schemes: List[SchemeAllocation] = []
    total_paise = 0

    for rule in active_rules:
        code = rule["code"]
        selected = solver.Value(x_vars[code]) == 1
        amt_inr = round(payout_paise[code] / 100.0, 2)
        cap_total_inr = (
            round(quantity * rule["cap_inr_per_unit"], 2)
            if rule.get("cap_inr_per_unit") is not None and code not in uqc_mismatch_codes
            else None
        )
        ver_status = rule.get("verification_status", "unverified")
        sched_label = rule_schedule_map.get(code, rule["scheme"])

        citation = RuleCitation(
            rule_id=rule["rule_id"],
            scheme=rule["scheme"],
            notification_no=rule["notification_no"],
            schedule=sched_label,
            rate_pct=float(rule.get("rate_pct", 0.0)),
            cap_inr_per_unit=rule.get("cap_inr_per_unit"),
            valid_from=date.fromisoformat(rule["valid_from"]),
            valid_to=date.fromisoformat(rule["valid_to"]) if rule.get("valid_to") else None,
            source_url=rule.get("source_url"),
            verification_status=ver_status,
        )
        reason = "Selected by CP-SAT optimizer" if selected else "Excluded by mutual exclusion or lower yield"
        if code in uqc_mismatch_codes:
            reason = f"{reason} ({uqc_mismatch_codes[code]})"

        alloc = SchemeAllocation(
            scheme=rule["scheme"],
            code=code,
            schedule=sched_label,
            eligible=selected,
            amount_inr=amt_inr if selected else 0.0,
            rate_pct=float(rule.get("rate_pct", 0.0)),
            cap_inr=cap_total_inr,
            uqc=rule_uqc_map.get(code),
            verification_status=ver_status,
            reason=reason,
            citation=citation,
        )
        if selected:
            optimal_bundle.append(alloc)
            total_paise += payout_paise[code]
        else:
            excluded_schemes.append(alloc)

    calc_ver_status = _derive_calculation_verification_status(optimal_bundle, verification_warnings)
    if calc_ver_status != "verified":
        verification_warnings.append(
            f"Calculation status is '{calc_ver_status}'; one or more rates are pilot/unverified or extracted without independent legal verification."
        )

    return BenefitIQResult(
        shipment_id=shipment_id,
        total_benefit_inr=round(total_paise / 100.0, 2),
        optimal_bundle=optimal_bundle,
        excluded_schemes=excluded_schemes,
        solver_status=status_str,
        rule_snapshot_id=filtered["rule_snapshot_id"],
        exporter_category=effective_category,
        calculation_verification_status=calc_ver_status,
        verification_warnings=verification_warnings,
    )


def run_what_if(
    shipment_id: str,
    hs_code: str,
    dest_country: str,
    fob_value_inr: float,
    quantity: float,
    shipment_date: date,
    use_advance_authorisation: bool = False,
    forced_schemes: Optional[List[str]] = None,
    exporter_category: Optional[str] = None,
    input_sourcing: Optional[str] = None,
    quantity_uqc: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> BenefitIQResult:
    """Run an isolated What-If simulation with a fresh CP-SAT model."""
    return evaluate_benefits(
        shipment_id=shipment_id,
        confirmed_hs8=hs_code,
        dest_country=dest_country,
        fob_value_inr=fob_value_inr,
        quantity=quantity,
        shipment_date=shipment_date,
        forced_schemes=forced_schemes,
        use_advance_authorisation=use_advance_authorisation,
        exporter_category=exporter_category,
        input_sourcing=input_sourcing,
        quantity_uqc=quantity_uqc,
        db_path=db_path,
    )
