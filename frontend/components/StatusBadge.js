const STATUS_CONFIG = {
  paid:      { label: 'VERIFIED',   color: 'var(--green)',  icon: '✅', bg: '#00C89615' },
  risky:     { label: 'RISKY',      color: 'var(--amber)',  icon: '⚠️', bg: '#F7A84F15' },
  pending:   { label: 'PENDING',    color: 'var(--blue)',   icon: '⏳', bg: '#4F8EF715' },
  not_found: { label: 'NOT FOUND',  color: 'var(--red)',    icon: '❌', bg: '#FF5B6B15' },
  expired:   { label: 'EXPIRED',    color: 'var(--text-muted)', icon: '🕐', bg: '#6B728015' },
};

export default function StatusBadge({ status, large = false }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.pending;

  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: large ? 10 : 6,
      background: cfg.bg,
      border: `1px solid ${cfg.color}44`,
      borderRadius: large ? 'var(--radius)' : 'var(--radius-sm)',
      padding: large ? '10px 20px' : '4px 10px',
      color: cfg.color,
      fontFamily: 'var(--font-mono)',
      fontSize: large ? 18 : 11,
      fontWeight: 700,
      letterSpacing: 1,
    }}>
      <span>{cfg.icon}</span>
      <span>{cfg.label}</span>
    </span>
  );
}
