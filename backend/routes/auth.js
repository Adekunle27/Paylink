const express = require('express');
const jwt = require('jsonwebtoken');
const supabase = require('../services/supabase');

const router = express.Router();

// In-memory OTP store (use Redis in production)
const otpStore = new Map(); // phone → { otp, expiresAt }

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * POST /auth/request-otp
 * Body: { phone, role? }
 *
 * Creates user if first time, sends OTP.
 * In demo mode, OTP is returned in response (skip SMS).
 */
router.post('/request-otp', async (req, res, next) => {
  try {
    const { phone, name, role = 'customer' } = req.body;

    if (!phone) return res.status(400).json({ error: 'Phone number required' });

    const cleanPhone = phone.replace(/\D/g, '');

    // Upsert user
    const { data: existing } = await supabase
      .from('users')
      .select('id, name, role')
      .eq('phone', cleanPhone)
      .single();

    if (!existing) {
      if (!name) return res.status(400).json({ error: 'Name required for new accounts' });
      await supabase.from('users').insert({ name, phone: cleanPhone, role });
    }

    // Generate OTP
    const otp = generateOTP();
    otpStore.set(cleanPhone, { otp, expiresAt: Date.now() + 5 * 60 * 1000 });

    console.log(`[OTP] ${cleanPhone} → ${otp}`); // Remove in production!

    // In production: send via Termii, Africa's Talking, or Twilio
    // await sendSMS(cleanPhone, `Your PayLink OTP is ${otp}. Expires in 5 minutes.`);

    res.json({
      message: 'OTP sent',
      // DEMO ONLY — remove this line before going live!
      demoOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /auth/verify-otp
 * Body: { phone, otp }
 * Returns: { token, user }
 */
router.post('/verify-otp', async (req, res, next) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) return res.status(400).json({ error: 'Phone and OTP required' });

    const cleanPhone = phone.replace(/\D/g, '');
    const record = otpStore.get(cleanPhone);

    if (!record) return res.status(400).json({ error: 'No OTP requested for this number' });
    if (Date.now() > record.expiresAt) {
      otpStore.delete(cleanPhone);
      return res.status(400).json({ error: 'OTP expired. Request a new one.' });
    }
    if (record.otp !== otp) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    otpStore.delete(cleanPhone);

    const { data: user, error } = await supabase
      .from('users')
      .select('id, name, phone, role, reputation_score')
      .eq('phone', cleanPhone)
      .single();

    if (error || !user) return res.status(404).json({ error: 'User not found' });

    const token = jwt.sign(
      { userId: user.id, phone: user.phone, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
