# RT-XIDS


![Python: 3.10+](https://img.shields.io/badge/Python-3.10%2B-blue.svg)
![Node.js: 20+](https://img.shields.io/badge/Node.js-20%2B-green.svg)

**Real-Time Explainable Intrusion Detection System** is an academic prototype that classifies network flows and provides feature-based explanations for detected attacks.

## Overview

RT-XIDS combines:

- A scikit-learn Random Forest model for benign/attack classification
- SHAP feature contributions for attack predictions
- An optional Google Gemini explanation of attack alerts
- A FastAPI inference API and a Node.js/Socket.IO orchestration backend
- A CSV traffic simulator for local demonstrations

## Requirements

- Python 3.10 or newer
- Node.js 20 or newer
- A Gemini API key only if you want LLM-generated explanations

## Setup and run

Run each service in a separate terminal from the repository root.

### 1. Start the ML API

```powershell
cd ml_service
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python ml_api.py
```

On macOS/Linux, activate the environment with `source .venv/bin/activate` instead.   
The API starts at `http://127.0.0.1:8000`. 

### 2. Configure and start the backend


```powershell
cd backend
npm install
Copy-Item .env.example .env
```


Edit `backend/.env` and set `LLM_API_KEY` to your own Gemini API key

Start the orchestrator:

```powershell
npm start
```

It listens at `http://localhost:5000`.

### 3. Start the Frontend Dashboard

```powershell
cd frontend
npm run dev
```

The SOC dashboard opens at `http://localhost:3000`. It connects via Socket.IO to the backend, rendering real-time traffic statistics, SHAP feature attributions, and Gemini AI explanations.

### 4. Replay sample traffic

```powershell
cd backend
npm run simulate
```

The simulator reads `backend/simulator_traffic.csv` and posts flows to the orchestrator.    
Its default interval is 2 seconds. To reduce Gemini API usage, set `SIMULATOR_INTERVAL_MS=15000` or higher in `backend/.env`.

## API and events

| Service | Endpoint/event | Purpose |
|---|---|---|
| Orchestrator | `GET /health` | Check backend status |
| Orchestrator | `POST /simulate` | Submit a flow as `{ "flow": { ... } }` |
| ML API | `GET /health` | Check ML service status |
| ML API | `POST /predict` | Classify a network flow |
| Socket.IO | `traffic_update` | Emitted for benign traffic |
| Socket.IO | `alert_update` | Emitted for attack alerts with SHAP features and explanation |
