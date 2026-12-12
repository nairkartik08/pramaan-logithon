"""BenefitIQ deterministic OR-Tools CP-SAT incentive optimizer."""

from datetime import date
from typing import Any, Dict, List, Optional

from ortools.sat.python import cp_model

from app.schemas import BenefitIQResult, RuleCitation, SchemeAllocation
from app.services.trade_graph import filter_active_rules, load_rules_seed

STATUS_MAP = {
    cp_model.OPTIMAL: "OPTIMAL",
    cp_model.FEASIBLE: "FEASIBLE",
    cp_model.INFEASIBLE: "INFEASIBLE",
    cp_model.MODEL_INVALID: "MODEL_INVALID",
    cp_model.UNKNOWN: "UNKNOWN",
}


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
) -> BenefitIQResult:
    """Solve optimal incentive bundle using a fresh OR-Tools CP-SAT model."""
    filtered = filter_active_rules(
        confirmed_hs8,
        dest_country,
        shipment_date,
        exporter_category=exporter_category,
    )
    active_rules = filtered["active_rules"]
    seed_rules_by_id = {r["rule_id"]: r for r in load_rules_seed().get("rules", [])}

    if not active_rules:
        return BenefitIQResult(
            shipment_id=shipment_id,
            total_benefit_inr=0.0,
            optimal_bundle=[],
            excluded_schemes=[],
            solver_status="OPTIMAL",
            rule_snapshot_id=filtered["rule_snapshot_id"],
        )

    fob_paise = int(round(fob_value_inr * 100))
    model = cp_model.CpModel()
    x_vars: Dict[str, cp_model.IntVar] = {}
    payout_paise: Dict[str, int] = {}

    for rule in active_rules:
        code = rule["code"]
        x_vars[code] = model.NewBoolVar(f"x_{code}")
        payout_paise[code] = _compute_capped_paise(
            fob_paise=fob_paise,
            rate_pct=float(rule.get("rate_pct", 0.0)),
            quantity=quantity,
            cap_inr_per_unit=rule.get("cap_inr_per_unit"),
        )

    # Enforce mutual exclusions from rules_seed.yaml
    added_pairs = set()
    for rule in active_rules:
        code_a = rule["code"]
        raw_rule = seed_rules_by_id.get(rule["rule_id"], {})
        for code_b in raw_rule.get("mutually_exclusive_with", []):
            if code_b in x_vars:
                pair = tuple(sorted((code_a, code_b)))
                if pair not in added_pairs:
                    model.Add(x_vars[code_a] + x_vars[code_b] <= 1)
                    added_pairs.add(pair)

    # Optional Advance Authorisation flag: 610901D requires AA unless explicitly forced
    if "610901D" in x_vars:
        if use_advance_authorisation:
            model.Add(x_vars["610901D"] == 1)
        elif not forced_schemes or "610901D" not in forced_schemes:
            model.Add(x_vars["610901D"] == 0)

    # Optional forced schemes (used by What-If or infeasibility testing)
    if forced_schemes:
        for req_code in forced_schemes:
            if req_code in x_vars:
                model.Add(x_vars[req_code] == 1)
            else:
                # Forcing an inactive/non-existent scheme makes the model infeasible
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
            if rule.get("cap_inr_per_unit") is not None
            else None
        )
        citation = RuleCitation(
            rule_id=rule["rule_id"],
            scheme=rule["scheme"],
            notification_no=rule["notification_no"],
            valid_from=date.fromisoformat(rule["valid_from"]),
            valid_to=date.fromisoformat(rule["valid_to"]) if rule.get("valid_to") else None,
            source_url=rule.get("source_url"),
            verification_status=rule.get("verification_status", "verified"),
        )
        alloc = SchemeAllocation(
            scheme=rule["scheme"],
            code=code,
            eligible=selected,
            amount_inr=amt_inr if selected else 0.0,
            rate_pct=float(rule.get("rate_pct", 0.0)),
            cap_inr=cap_total_inr,
            reason="Selected by CP-SAT optimizer" if selected else "Excluded by mutual exclusion or lower yield",
            citation=citation,
        )
        if selected:
            optimal_bundle.append(alloc)
            total_paise += payout_paise[code]
        else:
            excluded_schemes.append(alloc)

    return BenefitIQResult(
        shipment_id=shipment_id,
        total_benefit_inr=round(total_paise / 100.0, 2),
        optimal_bundle=optimal_bundle,
        excluded_schemes=excluded_schemes,
        solver_status=status_str,
        rule_snapshot_id=filtered["rule_snapshot_id"],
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
    )
