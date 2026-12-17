import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { auth } from '../../blog/api';
import '../../scss/login.scss';

export default function BlogLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { error } = await auth.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
      else navigate('/admin/blog');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="btr-blog-login">
      <section className="blog-login-brand">
        <div>
          <a href="/" aria-label="BTR Polymers home page">
            <img className="blog-login-logo" src="/images/btr-green-arrow.gif" alt="BTR Polymers" />
          </a>
          <div className="blog-login-eyebrow">BLOG ADMINISTRATION</div>
        </div>
        <div className="blog-login-message">
          <h1>Built for the business of recycling.</h1>
          <p>Share our story, industry knowledge and the progress we're making along the way.</p>
          <div className="blog-login-green-line" />
          <h2>3 billion pounds.</h2>
          <p>Our mission by 2036.</p>
        </div>
        <div className="blog-login-footer">BTR POLYMERS · INTERNAL PLATFORM</div>
      </section>
      <section className="blog-login-content">
        <div className="blog-login-form">
          <h2>Welcome back.</h2>
          <p className="blog-login-muted">Sign in to your BTR Blog Admin account.</p>
          {error && <div className="blog-login-error" role="alert">{error}</div>}
          <form onSubmit={submit}>
            <label htmlFor="blog-login-email">Email address</label>
            <input id="blog-login-email" type="email" autoComplete="username" placeholder="you@btrpolymers.com" required value={email} onChange={e => setEmail(e.target.value)} disabled={busy} />
            <label htmlFor="blog-login-password">Password</label>
            <input id="blog-login-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
            <button type="submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in →'}</button>
          </form>
          <div className="blog-login-notice">Authorized BTR personnel only.</div>
        </div>
      </section>
    </main>
  );
}
