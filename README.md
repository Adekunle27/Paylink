# PayLink Lite 🟢

> Instant payment verification & fake-alert prevention for traders/Merchants

[![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-Express-green?logo=node.js)](https://nodejs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?logo=fastapi)](https://fastapi.tiangolo.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Realtime-3ECF8E?logo=supabase)](https://supabase.com/)

---

## 🚨 The Problem

Every day, merchants lose money to **"fake bank alerts"** or lose valuable time waiting for SMS confirmations due to delayed banking networks. Currently, a seller has no way of knowing if a customer _actually_ transferred the money until the SMS arrives, creating friction, awkward waiting periods, and high vulnerability to scams.

## 💡 The Solution

**PayLink Lite** is a 4-layer payment verification ecosystem that gives merchants instant certainty.

Instead of waiting for an SMS, the merchant generates a dynamic QR code. The buyer scans it, makes the transfer, and clicks "I've Paid." Our backend instantly polls the payment gateway, passes the transaction metadata through a **Python-based AI Fraud Engine**, and uses WebSockets to update the merchant's screen in real-time.

No refreshing. No waiting. Just instant, mathematically-backed certainty.

## What It Does

1. Trader generates a payment request → buyer gets a QR + reference code
2. Buyer makes actual bank transfer → clicks "I've Paid"
3. System verifies on Interswitch's API **in real-time**
4. Fraud engine scores the transaction
5. Trader sees: **VERIFIED ✅** / **RISKY ⚠️** / **NOT FOUND ❌**

No more "I sent it, check your app." No more screenshot fraud.

---

## System Architecture

Our monorepo is divided into three distinct microservices to ensure scalability and clean separation of concerns:

1. **Frontend (Next.js PWA):** Mobile-first UI for merchants to generate QR codes and for buyers to verify checkout. Built with TailwindCSS and Lucide React.
2. **Backend API (Node.js/Express):** The orchestration layer. Handles payment request generation, database interactions, and external banking API polling.
3. **Intelligence Layer (Python/FastAPI):** A high-speed microservice that calculates heuristic risk scores (Velocity, Volume, Reputation) to instantly flag scam attempts.
4. **Database (Supabase):** PostgreSQL with Row Level Security (RLS) and Realtime WebSocket subscriptions for hands-free dashboard updates.

```
Next.js PWA (port 3000)
       ↓
Node.js / Express (port 3001)
       ↓
Interswitch Sandbox API
       ↓
Python FastAPI — Fraud Service (port 8001)
       ↓
Supabase (PostgreSQL + Realtime)
```

## ✨ Core Features

- **Realtime Verification:** The merchant dashboard updates automatically via Supabase Realtime the millisecond a transaction is confirmed.
- **AI Speed Trap (Velocity Scoring):** If a scammer attempts to bypass the transfer step and clicks "I've Paid" faster than humanly possible (e.g., under 15 seconds), the FastAPI layer flags the transaction as `CRITICAL 🚨`.
- **Dynamic QR Generation:** Frictionless checkout URLs generated instantly via `nanoid`.
- **Heuristic Risk Analysis:** Every transaction receives a risk score (0-100) based on time-to-pay, amount anomalies, and daily attempt limits.

---

## Quick Start

### Prerequisites

- Node.js 20+
- Python 3.11+

### 1. Supabase Setup

1. Create a project at [supabase.com](https://supabase.com)
2. Copy your **Project URL** and **service role key**

### 2. Backend

```bash
cd backend
npm install
npm run dev
# Running on http://localhost:3001
```

### 3. Fraud Service

```bash
cd fraud-service
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt

uvicorn main:app --reload --port 8001
# Running on http://localhost:8001
# Docs at http://localhost:8001/docs
```

### 4. Frontend

```bash
cd frontend
npm install
npm run dev
# Running on http://localhost:3000
```

### Or with Docker Compose

```bash
docker-compose up --build
```

---

## Interswitch Integration

### Sandbox Setup

1. Register at [developer.interswitchgroup.com](https://developer.interswitchgroup.com)
2. Create an app → get `CLIENT_ID` and `CLIENT_SECRET`
3. Add to `backend/.env`

---

## API Reference

### Auth

```
POST /auth/request-otp    { phone, name, role }
POST /auth/verify-otp     { phone, otp }
```

### Payment Requests

```
POST /payment-request/create    { amount, description }   → { paymentRequest, qrCodeDataUrl, paymentLink }
GET  /payment-request/:ref      → { paymentRequest }
GET  /payment-request/store/all → { requests[] }
```

### Payments

```
POST /payment/verify      { reference_code, payer_phone, payer_name? }
GET  /payment/status/:ref → { status, amount }
```

### Dashboard

```
GET  /dashboard/analytics → { stats }
```

### Fraud Service

```
POST /fraud/score    { amount, time_to_pay, attempt_count, user_reputation, amount_matched, payer_phone }
GET  /health
```

---

## Fraud Scoring Logic

Five weighted factors:

| Factor              | Max Weight | Trigger                               |
| ------------------- | ---------- | ------------------------------------- |
| Amount mismatch     | 65         | Interswitch confirms different amount |
| Multiple attempts   | 30         | 5+ verify attempts                    |
| Low user reputation | 25         | Score < 20/100                        |
| Suspicious timing   | 15         | Payment in < 30 seconds               |
| Large amount        | 10         | > ₦500,000                            |

**Score ≥ 50 → RISKY**

Scores are explainable — each reason shown to trader in plain language.

---

## Demo Script (For Judges)

### Setup

The seed data creates **Mama Tunde's Provisions** with 3 transactions:

- `PLT-DEMO-001` — VERIFIED (legit payment)
- `PLT-DEMO-002` — RISKY (fraud attempt caught)
- `PLT-DEMO-003` — PENDING (awaiting verification)

### Live Demo Flow

1. Open dashboard as trader (Mama Tunde)
2. Create a ₦15,000 payment request → show QR code
3. Open buyer page on phone (scan QR or enter reference)
4. Click "I've Paid" → watch realtime update on trader screen
5. Show the RISKY scenario using `PLT-DEMO-002`
6. Show fraud reasons: "4 attempts before success", "Low trust score"

---

##👥 Meet the Team
Abdulmalik Adekunle - Frontend & Integration

Ayinde23 - Backend Architecture & ML Fraud Engine

Built with ❤️
