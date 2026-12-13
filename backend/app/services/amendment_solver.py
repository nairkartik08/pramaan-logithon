"""4.3 Amendment Ripple, 4.4 Minimum-Repair CP-SAT Solver, and 4.5 Incentive Money Gate."""

import math
from datetime import date
from typing import Any, Dict, List, Optional

from ortools.sat.python import cp_model

from app.services.trade_graph import filter_active_rules


def compute_amendment_ripple(
    old_qty: float,
    new_qty: float,
    units_per_carton: float,
    unit_price_inr: float,
    unit_weight_kg: float,
    sent_documents: Optional[List[str]] = None,
    approve: bool = False,
) -> Dict[str, Any]:
    """4.3 Amendment Ripple: compute carton, weight, value, and document impact."""
    sent = set(sent_documents or [])
    old_cartons = math.ceil(old_qty / max(1.0, units_per_carton))
    new_cartons = math.ceil(new_qty / max(1.0, units_per_carton))

    old_weight = round(old_qty * unit_weight_kg, 2)
    new_weight = round(new_qty * unit_weight_kg, 2)

    old_fob = round(old_qty * unit_price_inr, 2)
    new_fob = round(new_qty * unit_price_inr, 2)

    all_docs = ["Commercial Invoice", "Packing List", "Shipping Bill", "Certificate of Origin"]
    docs_to_update = [d for d in all_docs if d not in sent]
    already_sent = [d for d in all_docs if d in sent]

    result: Dict[str, Any] = {
        "old_qty": old_qty,
        "new_qty": new_qty,
        "old_cartons": old_cartons,
        "new_cartons": new_cartons,
        "old_weight_kg": old_weight,
        "new_weight_kg": new_weight,
        "old_fob_inr": old_fob,
        "new_fob_inr": new_fob,
        "documents_to_update": docs_to_update,
        "already_sent_documents": already_sent,
        "deadline_note": "Must be amended before Customs LEO / Container Gate-In.",
        "drafts_generated": approve,
    }
    if approve:
        result["new_drafts"] = {
            "quantity": new_qty,
            "cartons": new_cartons,
            "net_weight_kg": new_weight,
            "fob_value_inr": new_fob,
        }
    return result


def solve_minimum_repair(
    invoice_fields: Dict[str, float],
    packing_fields: Dict[str, float],
) -> Dict[str, Any]:
    """4.4 Minimum-Repair Solver: CP-SAT finds minimum edits to reconcile mismatched fields."""
    fields = sorted(set(invoice_fields.keys()) & set(packing_fields.keys()))
    mismatched = [f for f in fields if invoice_fields[f] != packing_fields[f]]

    if not mismatched:
        return {"min_edits": 0, "repairs": [], "ambiguous_tie": False}

    # For each mismatched field, either edit invoice (x_inv=1) or edit packing (x_pkl=1)
    model = cp_model.CpModel()
    inv_edits = {f: model.NewBoolVar(f"edit_inv_{f}") for f in mismatched}
    pkl_edits = {f: model.NewBoolVar(f"edit_pkl_{f}") for f in mismatched}

    for f in mismatched:
        model.Add(inv_edits[f] + pkl_edits[f] == 1)

    model.Minimize(sum(inv_edits[f] + pkl_edits[f] for f in mismatched))
    solver = cp_model.CpSolver()
    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {"min_edits": len(mismatched), "repairs": [], "ambiguous_tie": True}

    repairs = []
    for f in mismatched:
        if solver.Value(inv_edits[f]) == 1:
            repairs.append({"field": f, "edit_target": "invoice", "new_value": packing_fields[f]})
        else:
            repairs.append({"field": f, "edit_target": "packing_list", "new_value": invoice_fields[f]})

    return {
        "min_edits": len(mismatched),
        "repairs": repairs,
        "ambiguous_tie": len(mismatched) > 0,
        "tie_prompt": "Both Invoice and Packing List edits have equal cost; please confirm which source to trust.",
    }


def solve_minimum_repair_v2(
    claims: List[Dict[str, Any]],
    units_per_carton: int = 24,
    approved_facts: Optional[Dict[str, int]] = None,
) -> Dict[str, Any]:
    """Phase 2 CP-SAT Minimum-Repair Solver with integer variables, hard constraints & tie check."""
    approved = approved_facts or {}
    model = cp_model.CpModel()

    # Collect integer candidates per field
    candidates: Dict[str, List[int]] = {
        "quantity": [],
        "cartons": [],
        "price_cents": [],
        "line_value_cents": [],
        "net_mass_g": [],
        "gross_mass_g": [],
    }
    for c in claims:
        f = c["field"]
        if f in candidates:
            val = int(c["value"])
            if val not in candidates[f]:
                candidates[f].append(val)

    # Add formula-derived candidates
    for ct in list(candidates["cartons"]):
        q = ct * units_per_carton
        if q not in candidates["quantity"]:
            candidates["quantity"].append(q)
    for q in list(candidates["quantity"]):
        if q % units_per_carton == 0:
            ct = q // units_per_carton
            if ct not in candidates["cartons"]:
                candidates["cartons"].append(ct)
        for p in list(candidates["price_cents"]):
            lv = q * p
            if lv not in candidates["line_value_cents"]:
                candidates["line_value_cents"].append(lv)

    for f, v in approved.items():
        if f in candidates and v not in candidates[f]:
            candidates[f].append(v)

    for f, vals in candidates.items():
        if not vals:
            return {"status": "INFEASIBLE", "conflicting_rules": [f"Missing candidate values for {f}."]}

    # Create integer variables constrained to candidate domain
    vars_map: Dict[str, cp_model.IntVar] = {}
    for f, vals in candidates.items():
        if f in approved:
            vars_map[f] = model.NewConstant(approved[f])
        else:
            vars_map[f] = model.NewIntVarFromDomain(cp_model.Domain.FromValues(vals), f)

    # Hard constraints
    model.AddMultiplicationEquality(vars_map["line_value_cents"], [vars_map["quantity"], vars_map["price_cents"]])
    model.Add(vars_map["cartons"] * units_per_carton == vars_map["quantity"])
    model.Add(vars_map["net_mass_g"] <= vars_map["gross_mass_g"])

    # Objective: minimize sum(authority_weight * confidence_pct) for changed claims
    change_terms = []
    claim_change_vars = []
    for idx, c in enumerate(claims):
        f = c["field"]
        if f not in vars_map:
            continue
        val = int(c["value"])
        weight = int(round(float(c.get("authority_weight", 1.0)) * float(c.get("confidence", 1.0)) * 100))
        changed = model.NewBoolVar(f"chg_{idx}_{f}")
        model.Add(vars_map[f] != val).OnlyEnforceIf(changed)
        model.Add(vars_map[f] == val).OnlyEnforceIf(changed.Not())
        change_terms.append(weight * changed)
        claim_change_vars.append((c, changed))

    model.Minimize(sum(change_terms))
    solver = cp_model.CpSolver()
    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {
            "status": "INFEASIBLE",
            "conflicting_rules": [
                "quantity * price_cents == line_value_cents",
                "cartons * units_per_carton == quantity",
                "net_mass_g <= gross_mass_g",
            ],
        }

    best_cost = int(solver.ObjectiveValue())
    sol1 = {f: int(solver.Value(v)) for f, v in vars_map.items()}
    repairs1 = [
        {"field": c["field"], "old_value": int(c["value"]), "new_value": sol1[c["field"]]}
        for c, chg in claim_change_vars
        if solver.Value(chg) == 1
    ]

    # Check for a second solution with equal cost
    diff_bools = []
    for f, v in vars_map.items():
        if f not in approved:
            b = model.NewBoolVar(f"diff_{f}")
            model.Add(v != sol1[f]).OnlyEnforceIf(b)
            model.Add(v == sol1[f]).OnlyEnforceIf(b.Not())
            diff_bools.append(b)

    has_tie = False
    repairs2 = None
    if diff_bools:
        model.Add(sum(diff_bools) >= 1)
        status2 = solver.Solve(model)
        if status2 in (cp_model.OPTIMAL, cp_model.FEASIBLE) and int(solver.ObjectiveValue()) == best_cost:
            has_tie = True
            sol2 = {f: int(solver.Value(v)) for f, v in vars_map.items()}
            repairs2 = [
                {"field": c["field"], "old_value": int(c["value"]), "new_value": sol2[c["field"]]}
                for c, chg in claim_change_vars
                if solver.Value(chg) == 1
            ]

    return {
        "status": "OPTIMAL",
        "cost": best_cost,
        "solution": sol1,
        "repairs": repairs1,
        "has_tie": has_tie,
        "alternative_repairs": repairs2,
        "applied": False,
    }


def evaluate_incentive_gate(
    confirmed_hs8: str,
    dest_country: str,
    leo_date: date,
    shipping_bill_claim_declared: bool,
) -> Dict[str, Any]:
    """4.5 Incentive Money Gate: verify scheme eligibility, Shipping Bill claim, and LEO date."""
    filtered = filter_active_rules(confirmed_hs8, dest_country, leo_date)
    active = filtered["active_rules"]
    reasons: List[str] = []

    if not active:
        reasons.append(f"No active incentive scheme for HS {confirmed_hs8} on LEO date {leo_date.isoformat()}.")
    if not shipping_bill_claim_declared:
        reasons.append("Shipping Bill incentive claim is not declared; approval blocked.")

    decision = "HOLD" if reasons else "PASS"
    return {
        "decision": decision,
        "reasons": reasons,
        "leo_date": leo_date.isoformat(),
        "shipping_bill_claim_declared": shipping_bill_claim_declared,
        "active_schemes": active,
        "expired_schemes": filtered["expired_rules"],
    }
