import { useState } from 'react';
import { useRouter } from 'next/router';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [step, setStep] = useState('phone'); // phone | otp
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('trader');
  const [otp, setOtp] = useState('');
  const [demoOtp, setDemoOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleRequestOTP(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.requestOTP(phone, name, role);
      if (res.demoOtp) setDemoOtp(res.demoOtp);
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOTP(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.verifyOTP(phone, otp);
      login(res.user, res.token);
      router.push(res.user.role === 'trader' ? '/dashboard' : '/');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      background: 'var(--bg)',
    }}>
      <div style={{ width: '100%', maxWidth: 400 }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <h1 style={{ fontFamily: 'var(--font-mono)', fontSize: 28, color: 'var(--text)' }}>
            Pay<span style={{ color: 'var(--green)' }}>Link</span> Lite
          </h1>
          <p style={{ color: 'var(--text-muted)', marginTop: 8, fontSize: 14 }}>
            Instant payment verification for traders
          </p>
        </div>

        <div style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius)',
          padding: 28,
        }}>
          {step === 'phone' ? (
            <form onSubmit={handleRequestOTP}>
              <h2 style={{ fontSize: 18, marginBottom: 24, fontFamily: 'var(--font-mono)' }}>
                Get started
              </h2>

              <label style={labelStyle}>Full name</label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Mama Tunde"
                required
                style={inputStyle}
              />

              <label style={labelStyle}>Phone number</label>
              <input
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="08012345678"
                type="tel"
                required
                style={inputStyle}
              />

              <label style={labelStyle}>I am a...</label>
              <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
                {['trader', 'customer'].map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 'var(--radius-sm)',
                      border: `2px solid ${role === r ? 'var(--green)' : 'var(--border)'}`,
                      background: role === r ? '#00C89615' : 'transparent',
                      color: role === r ? 'var(--green)' : 'var(--text-muted)',
                      fontWeight: 600,
                      fontSize: 14,
                      textTransform: 'capitalize',
                    }}
                  >
                    {r === 'trader' ? '🛒 Trader' : '💳 Customer'}
                  </button>
                ))}
              </div>

              {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 16 }}>{error}</p>}

              <button type="submit" disabled={loading} style={btnStyle}>
                {loading ? 'Sending...' : 'Send OTP →'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOTP}>
              <h2 style={{ fontSize: 18, marginBottom: 8, fontFamily: 'var(--font-mono)' }}>
                Enter OTP
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 20 }}>
                Sent to {phone}
                {demoOtp && (
                  <span style={{ display: 'block', marginTop: 6, color: 'var(--amber)', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                    [DEMO] Your OTP: {demoOtp}
                  </span>
                )}
              </p>

              <input
                value={otp}
                onChange={e => setOtp(e.target.value)}
                placeholder="000000"
                maxLength={6}
                style={{ ...inputStyle, textAlign: 'center', fontSize: 24, letterSpacing: 8, fontFamily: 'var(--font-mono)' }}
                autoFocus
              />

              {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 16 }}>{error}</p>}

              <button type="submit" disabled={loading} style={btnStyle}>
                {loading ? 'Verifying...' : 'Confirm OTP →'}
              </button>
              <button
                type="button"
                onClick={() => { setStep('phone'); setError(''); }}
                style={{ ...btnStyle, background: 'transparent', color: 'var(--text-muted)', border: '1px solid var(--border)', marginTop: 10 }}
              >
                ← Back
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

const labelStyle = {
  display: 'block',
  fontSize: 12,
  color: 'var(--text-muted)',
  fontWeight: 600,
  marginBottom: 6,
  letterSpacing: 1,
  textTransform: 'uppercase',
};

const inputStyle = {
  width: '100%',
  background: 'var(--bg)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-sm)',
  padding: '12px 14px',
  color: 'var(--text)',
  fontSize: 16,
  marginBottom: 18,
  outline: 'none',
};

const btnStyle = {
  width: '100%',
  background: 'var(--green)',
  color: '#000',
  border: 'none',
  borderRadius: 'var(--radius-sm)',
  padding: '14px',
  fontSize: 15,
  fontWeight: 700,
  cursor: 'pointer',
};
