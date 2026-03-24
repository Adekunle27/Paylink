const jwt = require('jsonwebtoken');
const supabase = require('../services/supabase');

/**
 * Middleware: verify JWT token from Authorization header.
 * Attaches req.user = { id, phone, role, name }
 */
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authorization header missing' });
    }

    const token = header.split(' ')[1];
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    // Fetch fresh user from DB
    const { data: user, error } = await supabase
      .from('users')
      .select('id, name, phone, role, reputation_score')
      .eq('id', payload.userId)
      .single();

    if (error || !user) {
      return res.status(401).json({ error: 'User not found' });
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired, please login again' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

/**
 * Middleware: require trader role
 */
function requireTrader(req, res, next) {
  if (req.user?.role !== 'trader') {
    return res.status(403).json({ error: 'Trader account required' });
  }
  next();
}

module.exports = { requireAuth, requireTrader };
