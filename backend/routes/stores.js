const express = require('express');
const supabase = require('../services/supabase');
const { requireAuth, requireTrader } = require('../middleware/auth');

const router = express.Router();

/**
 * POST /stores/create
 * Create a new store for the logged-in trader.
 */
router.post('/create', requireAuth, requireTrader, async (req, res, next) => {
  try {
    const { store_name, bank_account, bank_name } = req.body;

    if (!store_name || !bank_account || !bank_name) {
      return res.status(400).json({ error: 'store_name, bank_account, bank_name required' });
    }

    // Limit one store per trader in this MVP
    const { data: existing } = await supabase
      .from('stores')
      .select('id')
      .eq('owner_id', req.user.id)
      .single();

    if (existing) {
      return res.status(400).json({ error: 'You already have a store. Update it instead.' });
    }

    const { data: store, error } = await supabase
      .from('stores')
      .insert({
        owner_id: req.user.id,
        store_name,
        bank_account,
        bank_name,
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({ store });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /stores/mine
 * Get the trader's store.
 */
router.get('/mine', requireAuth, requireTrader, async (req, res, next) => {
  try {
    const { data: store, error } = await supabase
      .from('stores')
      .select('*')
      .eq('owner_id', req.user.id)
      .single();

    if (error || !store) return res.status(404).json({ error: 'No store found' });

    res.json({ store });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /stores/update
 * Update store details.
 */
router.patch('/update', requireAuth, requireTrader, async (req, res, next) => {
  try {
    const { store_name, bank_account, bank_name } = req.body;

    const { data: store, error } = await supabase
      .from('stores')
      .update({ store_name, bank_account, bank_name })
      .eq('owner_id', req.user.id)
      .select()
      .single();

    if (error) throw error;

    res.json({ store });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
