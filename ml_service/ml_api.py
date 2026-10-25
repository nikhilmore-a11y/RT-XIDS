"""
RT-XIDS Machine Learning Inference API
======================================
FastAPI service that loads a persisted Random Forest classifier and exposes
a /predict endpoint for real-time network flow classification.

For attack predictions, SHAP (SHapley Additive exPlanations) values are computed
via TreeExplainer to identify the top contributing features — supporting
explainable AI requirements in the dashboard.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import shap
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator

# ---------------------------------------------------------------------------
# Logging & paths
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
)
logger = logging.getLogger("rt_xids.ml_api")

SERVICE_DIR = Path(__file__).resolve().parent
MODEL_PATH = SERVICE_DIR / "rt_xids_rf_model.joblib"
FEATURES_PATH = SERVICE_DIR / "rt_xids_features.joblib"

# Label convention from training (see notebooks/fridayddosprocessed.ipynb)
LABEL_BENIGN = 0
LABEL_ATTACK = 1

# ---------------------------------------------------------------------------
# Application state (populated on startup)
# ---------------------------------------------------------------------------
model: Any = None
feature_names: list[str] = []
shap_explainer: shap.TreeExplainer | None = None


class PredictRequest(BaseModel):
    """Arbitrary network-flow feature key/value pairs from the orchestrator."""

    flow: dict[str, Any] = Field(
        ...,
        description="One row of CICIDS-style flow features (column names must match training).",
    )

    @model_validator(mode="before")
    @classmethod
    def accept_flat_or_wrapped_body(cls, data: Any) -> Any:
        """Allow POST body as { \"flow\": {...} } or a flat feature dictionary."""
        if isinstance(data, dict) and "flow" not in data:
            return {"flow": data}
        return data


class TopFeature(BaseModel):
    feature: str
    contribution: float


class PredictResponse(BaseModel):
    status: str
    prediction: str
    top_features: list[TopFeature] | None = None


app = FastAPI(
    title="RT-XIDS ML Service",
    description="Random Forest inference with SHAP explainability for attack flows.",
    version="1.0.0",
)

# Allow local React dev server and Node orchestrator to call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5000",
        "http://127.0.0.1:5000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _load_artifacts() -> None:
    """Load model and feature list from disk; fail fast if artifacts are missing."""
    global model, feature_names

    if not MODEL_PATH.is_file():
        raise FileNotFoundError(
            f"Model file not found: {MODEL_PATH}. "
            "Place rt_xids_rf_model.joblib in the ml_service directory."
        )
    if not FEATURES_PATH.is_file():
        raise FileNotFoundError(
            f"Feature list not found: {FEATURES_PATH}. "
            "Place rt_xids_features.joblib in the ml_service directory."
        )

    model = joblib.load(MODEL_PATH)
    feature_names = list(joblib.load(FEATURES_PATH))
    logger.info("Loaded Random Forest model and %d feature columns.", len(feature_names))


def _get_shap_explainer() -> shap.TreeExplainer:
    """Lazy singleton TreeExplainer — first attack prediction initializes SHAP."""
    global shap_explainer
    if shap_explainer is None:
        logger.info("Initializing SHAP TreeExplainer for the Random Forest model...")
        shap_explainer = shap.TreeExplainer(model)
    return shap_explainer


def _flow_to_feature_matrix(flow: dict[str, Any]) -> pd.DataFrame:
    """
    Build a single-row DataFrame aligned to training columns.
    Missing keys are filled with 0; extra keys are ignored.
    """
    row: dict[str, float] = {}
    for name in feature_names:
        raw = flow.get(name, 0)
        try:
            row[name] = float(raw)
        except (TypeError, ValueError):
            row[name] = 0.0
    return pd.DataFrame([row], columns=feature_names)


def _shap_values_for_attack(matrix: pd.DataFrame) -> np.ndarray:
    """
    Return SHAP contributions for the positive (attack) class.
    Handles both older (list of arrays) and newer SHAP return shapes.
    """
    explainer = _get_shap_explainer()
    values = explainer.shap_values(matrix)

    if isinstance(values, list):
        # Binary classifier: [class_0_shap, class_1_shap]
        attack_values = values[LABEL_ATTACK]
    else:
        arr = np.asarray(values)
        if arr.ndim == 3:
            # (n_samples, n_features, n_classes)
            attack_values = arr[0, :, LABEL_ATTACK]
            return attack_values
        attack_values = arr[0] if arr.ndim > 1 else arr

    attack_values = np.asarray(attack_values).reshape(-1)
    return attack_values


def _top_attack_features(matrix: pd.DataFrame, limit: int = 3) -> list[TopFeature]:
    """Rank features by absolute SHAP magnitude for the attack class."""
    contributions = _shap_values_for_attack(matrix)
    if contributions.size != len(feature_names):
        raise RuntimeError(
            "SHAP output length does not match feature list; check model/SHAP versions."
        )

    ranked_indices = np.argsort(np.abs(contributions))[::-1][:limit]
    return [
        TopFeature(
            feature=feature_names[i],
            contribution=float(contributions[i]),
        )
        for i in ranked_indices
    ]


@app.on_event("startup")
def on_startup() -> None:
    try:
        _load_artifacts()
    except FileNotFoundError as exc:
        logger.error("%s", exc)
        raise


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "rt-xids-ml"}


@app.post("/predict", response_model=PredictResponse)
def predict(payload: PredictRequest) -> PredictResponse:
    """
    Classify one network flow and optionally return SHAP-based feature attributions.
    """
    if model is None or not feature_names:
        raise HTTPException(status_code=503, detail="Model not loaded.")

    try:
        matrix = _flow_to_feature_matrix(payload.flow)
        raw_prediction = int(model.predict(matrix)[0])
    except Exception as exc:
        logger.exception("Prediction failed")
        raise HTTPException(status_code=500, detail=f"Prediction error: {exc}") from exc

    if raw_prediction == LABEL_BENIGN:
        return PredictResponse(status="success", prediction="BENIGN")

    if raw_prediction == LABEL_ATTACK:
        try:
            top_features = _top_attack_features(matrix)
        except Exception as exc:
            logger.exception("SHAP computation failed")
            raise HTTPException(
                status_code=500,
                detail=f"SHAP explainability error: {exc}",
            ) from exc

        return PredictResponse(
            status="success",
            prediction="ATTACK",
            top_features=top_features,
        )

    raise HTTPException(
        status_code=500,
        detail=f"Unexpected model output label: {raw_prediction}",
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("ml_api:app", host="0.0.0.0", port=8000, reload=False)
