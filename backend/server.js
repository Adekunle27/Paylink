require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const storeRoutes = require('./routes/stores');
const paymentRequestRoutes = require('./routes/paymentRequests');
const paymentRoutes = require('./routes/payments');
const dashboardRoutes = require('./routes/dashboard');

const app = express();

// ── Security ─────────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// ── Rate limiting ─────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: 'Too many requests, please slow down.' },
});
app.use(limiter);

// Tighter limit on payment verify (anti-brute force)
const verifyLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  message: { error: 'Too many verification attempts. Wait 5 minutes.' },
});

// ── Body parsing ──────────────────────────────────────────
app.use(express.json());

// ── Health check ──────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'paylink-backend', ts: new Date().toISOString() });
});

// ── Routes ────────────────────────────────────────────────
app.use('/auth', authRoutes);
app.use('/stores', storeRoutes);
app.use('/payment-request', paymentRequestRoutes);
app.use('/payment', verifyLimiter, paymentRoutes);
app.use('/dashboard', dashboardRoutes);

// ── Error handler ─────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message, err.stack);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n🚀 PayLink Backend running on port ${PORT}`);
  console.log(`   ENV: ${process.env.NODE_ENV}`);
});
