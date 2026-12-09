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
) -> Dict[str, Any]:
    """Predict experimental synthetic hold probability with SHAP feature attributions."""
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

    return {
        "experimental_synthetic": True,
        "disclaimer": "Experimental synthetic perturbation model; not historical customs port-clearance data.",
        "hold_probability": round(prob, 4),
        "shap_drivers": drivers,
    }
