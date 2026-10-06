# RT-XIDS: Real-Time Explainable Network Intrusion Detection System

RT-XIDS is a multi-tier, AI-powered network intrusion detection system designed to detect and explain network attacks in real time.

The system uses:

* **Scikit-learn Random Forest** for network-flow classification
* **SHAP** for model explainability
* **Google Gemini** for natural-language security explanations
* **FastAPI** for the ML prediction service
* **Node.js** for backend orchestration
* **React** for the frontend

---

## ⚠️ Important Precautions

### 1. Never commit API keys

The `.gitignore` file is configured to ignore `.env` files.

**Never commit your Gemini API key to GitHub.**

Each developer should create their own local `.env` file inside the `backend` directory.

If an API key is accidentally pushed to GitHub, revoke it immediately and generate a new key.

---

### 2. Run commands from the correct directory

Make sure you are inside the correct project folder before running commands.

For example:

```bash
cd backend
npm install
```

Do not run `npm install` from an unrelated directory.

---

### 3. Gemini API usage

Gemini API usage is subject to the quota associated with the API key and model.

For this project, keep the traffic simulator at a conservative interval such as **15 seconds or higher** to reduce the possibility of hitting API rate limits.

If Gemini returns:

```text
429 RESOURCE_EXHAUSTED
```

reduce the request frequency and check the API quota for your Gemini project.

---

# 🛠️ Prerequisites

Install the following:

* **Python 3.10+**
* **Node.js 18+**
* **Git**

---

# 🚀 Setup

## 1. Clone the repository

```bash
git clone https://github.com/nikhilmore-a11y/RT-XIDS.git

cd RT-XIDS

git checkout nikhil
```

---

# 2. Setup the ML Service

The ML service is located in:

```text
RT-XIDS/ml_services
```

From the project root:

```bash
cd ml_services
```

Create a virtual environment:

```bash
python -m venv venv
```

### Windows

```bash
venv\Scripts\activate
```

### macOS/Linux

```bash
source venv/bin/activate
```

Install Python dependencies:

```bash
pip install -r requirements.txt
```

Start the ML service:

```bash
python ml_api.py
```

The FastAPI service should run on:

```text
http://127.0.0.1:8000
```

---

# 3. Setup the Backend / Orchestrator

Open a **new terminal**.

From the project root:

```bash
cd RT-XIDS\backend
```

Install Node dependencies:

```bash
npm install
```

---

## 4. Configure Gemini

Create a file named:

```text
backend/.env
```

Use:

```env
LLM_API_KEY=YOUR_GEMINI_API_KEY
LLM_PROVIDER=gemini
LLM_MODEL=gemini-flash-latest
LLM_TIMEOUT_MS=30000
```

Get your Gemini API key from:

https://aistudio.google.com/app/apikey

**Never commit `backend/.env` to GitHub.**

The `.env.example` file may be committed because it contains only placeholder configuration and no secret key.

---

# 5. Start the Orchestrator

From the `backend` directory:

```bash
node server.js
```

The orchestration server should start on:

```text
http://localhost:5000
```

You should see something similar to:

```text
RT-XIDS orchestration server listening on http://localhost:5000
ML service target: http://127.0.0.1:8000/predict
LLM provider: gemini
```

---

# 6. Start the Traffic Simulator

Open a **third terminal**.

Go to the backend:

```bash
cd RT-XIDS\backend
```

Run:

```bash
npm run simulate
```

The simulator will generate network-flow traffic for the RT-XIDS pipeline.

Keep the simulator interval at a conservative value while using the Gemini explanation layer.

---

# ▶️ Running the Complete System

Start the services in this order:

### Terminal 1 — ML Service

```bash
cd RT-XIDS\ml_services

venv\Scripts\activate

python ml_api.py
```

### Terminal 2 — Backend / Orchestrator

```bash
cd RT-XIDS\backend

node server.js
```

### Terminal 3 — Traffic Simulator

```bash
cd RT-XIDS\backend

npm run simulate
```

The overall flow is:

```text
Traffic Simulator
       ↓
Node.js Orchestrator
       ↓
FastAPI ML Service
       ↓
Random Forest
       ↓
SHAP Explanation
       ↓
Google Gemini
       ↓
Natural-Language Alert
       ↓
Frontend
```

---

## 🔐 Team Git Rules

Before pushing code:

```bash
git status
```

Make sure `.env` is **not** listed under files to be committed.

You can verify that Git is ignoring it with:

```bash
git check-ignore -v backend\.env
```

If it returns a `.gitignore` rule, the file is being ignored correctly.

**Never use:**

```bash
git add -f backend\.env
```

or otherwise force an environment file containing API keys into Git.

---

## 👥 Team Workflow

Before starting work:

```bash
git checkout nikhil
git pull origin nikhil
```

After making changes:

```bash
git add .
git commit -m "describe your changes"
git push origin nikh
```
