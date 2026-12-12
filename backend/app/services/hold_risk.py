"""Experimental synthetic Hold-Risk predictor using XGBoost + SHAP."""

from typing import Any, Dict, List

import numpy as np
import shap
from xgboost import XGBClassifier

FEATURE_NAMES = [
    "qty_mismatch_ratio",
    "weight_mismatch_ratio",
    "missing_origin_decl",
    "missing_cif_insurance",
]


def _train_synthetic_model() -> XGBClassifier:
    rng = np.random.default_rng(42)
    n_samples = 120
    X = np.column_stack([
        rng.uniform(0.0, 0.2, n_samples),
        rng.uniform(0.0, 0.2, n_samples),
        rng.integers(0, 2, n_samples),
        rng.integers(0, 2, n_samples),
    ])
    y = ((X[:, 0] > 0.02) | (X[:, 1] > 0.02) | (X[:, 2] == 1)).astype(int)

    model = XGBClassifier(
        n_estimators=20,
        max_depth=3,
        learning_rate=0.2,
        random_state=42,
        eval_metric="logloss",
    )
    model.fit(X, y)
    return model


_SYNTHETIC_MODEL = _train_synthetic_model()
_EXPLAINER = shap.TreeExplainer(_SYNTHETIC_MODEL)


def predict_hold_risk(
    qty_mismatch_ratio: float = 0.0,
    weight_mismatch_ratio: float = 0.0,
    missing_origin_decl: int = 0,
    missing_cif_insurance: int = 0,
    findings: Any = None,
) -> Dict[str, Any]:
    """Predict advisory discrepancy/review-risk indicator with SHAP feature attributions."""
    x_row = np.array([[
        qty_mismatch_ratio,
        weight_mismatch_ratio,
        missing_origin_decl,
        missing_cif_insurance,
    ]])
    prob = float(_SYNTHETIC_MODEL.predict_proba(x_row)[0][1])
    shap_vals = _EXPLAINER.shap_values(x_row)[0]

    drivers: List[Dict[str, Any]] = [
        {"feature": FEATURE_NAMES[i], "shap_value": round(float(shap_vals[i]), 4)}
        for i in range(len(FEATURE_NAMES))
    ]
    drivers.sort(key=lambda d: abs(d["shap_value"]), reverse=True)

    # Categorize genuine Document DNA findings when available (no blind assumption that matching HS = full compliance)
    categories = {
        "discrepancy_count": 0,
        "missing_mandatory_count": 0,
        "ocr_uncertainty_count": 0,
        "regulatory_concern_count": 0,
        "optional_omission_count": 0,
    }
    if isinstance(findings, list):
        for f in findings:
            st = str(f.get("status") or "")
            chk = str(f.get("check") or "")
            sev = str(f.get("rule_severity") or f.get("severity") or "")
            if st in {"MISMATCH", "SANITY_FAIL"}:
                categories["discrepancy_count"] += 1
            elif st == "MISSING_REQUIRED":
                categories["missing_mandatory_count"] += 1
            elif st in {"REVIEW_REQUIRED", "UNVERIFIED"} and "hs" not in chk:
                categories["ocr_uncertainty_count"] += 1
            elif st == "NOT_APPLICABLE" or sev == "INFORMATIONAL":
                categories["optional_omission_count"] += 1
            if "hs" in chk and st in {"MISMATCH", "REVIEW_REQUIRED", "MISSING_REQUIRED"}:
                categories["regulatory_concern_count"] += 1

    extra_boost = min(
        0.45,
        categories["discrepancy_count"] * 0.08
        + categories["regulatory_concern_count"] * 0.12
        + categories["ocr_uncertainty_count"] * 0.06
        + categories["missing_mandatory_count"] * 0.05,
    )
    adjusted_prob = round(min(0.99, max(prob, prob * 0.65 + extra_boost)), 4) if findings else round(prob, 4)

    return {
        "experimental_synthetic": True,
        "indicator_type": "Advisory Document Discrepancy & Review-Risk Indicator",
        "disclaimer": (
            "Advisory heuristic & synthetic perturbation indicator for document review prioritization; "
            "not trained on live ICEGATE port-clearance history."
        ),
        "hold_probability": adjusted_prob,
        "shap_drivers": drivers,
        "risk_breakdown": categories,
    }


def assess_document_risk(doc_result: Dict[str, Any]) -> Dict[str, Any]:
    """Compute advisory discrepancy risk indicator directly from Document DNA analysis output."""
    inv = doc_result.get("invoice_extracted") or {}
    pkl = doc_result.get("packing_list_extracted") or {}
    inv_q = max(1.0, float(inv.get("quantity") or 0.0))
    pkl_q = float(pkl.get("quantity") or 0.0)
    qty_ratio = abs(inv_q - pkl_q) / inv_q if (inv.get("quantity") and pkl.get("quantity")) else (1.0 if inv.get("quantity") != pkl.get("quantity") else 0.0)

    inv_wt = max(1.0, float(inv.get("net_weight_kg") or 0.0))
    pkl_wt = float(pkl.get("net_weight_kg") or 0.0)
    wt_ratio = abs(inv_wt - pkl_wt) / inv_wt if (inv.get("net_weight_kg") and pkl.get("net_weight_kg")) else 0.0

    missing_orig = 0 if (inv.get("country_of_origin") or inv.get("origin_declaration")) else 1
    missing_cif = 1 if (str(inv.get("incoterm") or "").upper() in {"CIF", "CIP"} and not inv.get("insurance_ref") and not inv.get("insurance_charges")) else 0

    return predict_hold_risk(
        qty_mismatch_ratio=round(qty_ratio, 4),
        weight_mismatch_ratio=round(wt_ratio, 4),
        missing_origin_decl=missing_orig,
        missing_cif_insurance=missing_cif,
        findings=doc_result.get("rules") or doc_result.get("findings"),
    )
