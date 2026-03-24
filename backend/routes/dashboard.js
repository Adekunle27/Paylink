const express = require('express');
const supabase = require('../services/supabase');
const { requireAuth, requireTrader } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /dashboard/analytics
 * Returns aggregate stats for the trader's store.
 */
router.get('/analytics', requireAuth, requireTrader, async (req, res, next) => {
  try {
    const { data: store } = await supabase
      .from('stores')
      .select('id')
      .eq('owner_id', req.user.id)
      .single();

    if (!store) return res.status(404).json({ error: 'No store found' });

    // Fetch all payment requests with transactions
    const { data: requests } = await supabase
      .from('payment_requests')
      .select(`
        id, amount, status, created_at,
        transactions ( risk_score, risk_label, verified )
      `)
      .eq('store_id', store.id);

    const stats = {
      totalRequests: requests?.length || 0,
      totalVerified: 0,
      totalRisky: 0,
      totalPending: 0,
      totalAmountVerified: 0,
      totalAmountProtected: 0, // risky transactions caught
      recentActivity: [],
    };

    for (const r of (requests || [])) {
      if (r.status === 'paid') {
        stats.totalVerified++;
        stats.totalAmountVerified += parseFloat(r.amount);
      } else if (r.status === 'risky') {
        stats.totalRisky++;
        stats.totalAmountProtected += parseFloat(r.amount);
      } else if (r.status === 'pending' || r.status === 'not_found') {
        stats.totalPending++;
      }
    }

    res.json({ stats, storeName: store.store_name });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
