'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import ThemePreferences from '@/components/ThemePreferences';
import './page.css';

function FeatureIcon({ type }: { type: 'pain' | 'meds' | 'ready' }) {
  const shared = { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const };
  if (type === 'pain') return (
    <svg {...shared}><path d="M7 3.5h10M7 20.5h10M6 5v14M18 5v14M10 8h4M10 12h4M10 16h2"/><rect x="4" y="3" width="16" height="18" rx="3" /></svg>
  );
  if (type === 'meds') return (
    <svg {...shared}><path d="M20.2 12.2 11.8 20.6a5 5 0 0 1-7.1-7.1l8.4-8.4a5 5 0 0 1 7.1 7.1ZM8.8 9.8l6.9 6.9"/></svg>
  );
  return (
    <svg {...shared}><path d="M12 3 4.5 6v5.9c0 4.2 3.1 7.3 7.5 9.1 4.4-1.8 7.5-4.9 7.5-9.1V6L12 3Z"/><path d="M12 8v8M8 12h8"/></svg>
  );
}

export default function MarketingPage() {
  useEffect(() => {
    let mounted = true;
    fetch('/api/auth/me')
      .then((res) => {
        if (res.ok && mounted) window.location.replace('/dashboard');
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  return (
    <div className="sc-landing">
      <a className="sc-skip-link" href="#main-content">Skip to content</a>
      <header className="sc-landing__header">
        <div className="sc-landing__header-inner">
          <Link href="/" className="sc-landing__brand" aria-label="SickleCare+ home">
            <Image src="/icon.svg" alt="" width={44} height={44} priority />
            <span>SickleCare<span className="sc-landing__plus">+</span></span>
          </Link>
          <nav className="sc-landing__nav" aria-label="Main navigation">
            <a href="#features" className="sc-landing__nav-features">Explore features</a>
            <ThemePreferences variant="compact" />
            <Link href="/auth?mode=login" className="sc-landing__sign-in">Sign in</Link>
            <Link href="/auth?mode=register" className="sc-landing__header-cta">Get started</Link>
          </nav>
        </div>
      </header>
      <main id="main-content">
        <section className="sc-landing__hero" aria-labelledby="sc-landing-title">
          <div className="sc-landing__hero-inner">
            <div className="sc-landing__hero-copy">
              <p className="sc-landing__eyebrow"><span className="sc-landing__eyebrow-dot"/> A companion for your everyday care</p>
              <h1 id="sc-landing-title">Sickle cell care,<br/><em>kept calm and close.</em></h1>
              <p className="sc-landing__description">Log pain and symptoms, keep track of prescribed medicines, and have your emergency information close when you need it.</p>
              <div className="sc-landing__actions">
                <Link href="/auth?mode=register" className="sc-landing__button sc-landing__button--primary">Get started <span aria-hidden="true">→</span></Link>
                <Link href="/auth?mode=login" className="sc-landing__button sc-landing__button--outline">Sign in</Link>
              </div>
              <p className="sc-landing__hero-note">For people living with sickle cell disease and their caregivers. Not a substitute for medical care.</p>
            </div>
            <div className="sc-landing__preview" aria-label="SickleCare+ feature overview">
              <div className="sc-landing__preview-top"><span className="sc-landing__preview-logo"><Image src="/icon.svg" alt="" width={30} height={30}/> SickleCare+</span><span className="sc-landing__preview-pill">Care tools</span></div>
              <p className="sc-landing__preview-kicker">Built around your needs</p>
              <h2>Everything important,<br/>in one calm space.</h2>
              <div className="sc-landing__preview-rows">
                <div className="sc-landing__preview-row"><span className="sc-landing__preview-icon"><FeatureIcon type="pain"/></span><span><strong>Record how you feel</strong><small>Capture pain, symptoms and hydration</small></span><span className="sc-landing__preview-arrow" aria-hidden="true">↗</span></div>
                <div className="sc-landing__preview-row"><span className="sc-landing__preview-icon"><FeatureIcon type="meds"/></span><span><strong>Keep your care organised</strong><small>Track your prescribed medication schedule</small></span><span className="sc-landing__preview-arrow" aria-hidden="true">↗</span></div>
                <div className="sc-landing__preview-row"><span className="sc-landing__preview-icon"><FeatureIcon type="ready"/></span><span><strong>Be prepared</strong><small>Medical ID and emergency contact options</small></span><span className="sc-landing__preview-arrow" aria-hidden="true">↗</span></div>
              </div>
              <p className="sc-landing__preview-caption">Illustrative feature overview · No personal health data shown</p>
            </div>
          </div>
        </section>
        <section id="features" className="sc-landing__features" aria-labelledby="features-title">
          <div className="sc-landing__section-head">
            <p className="sc-landing__section-eyebrow">Designed for everyday life</p>
            <h2 id="features-title">Care should feel simpler.</h2>
            <p>Thoughtful tools to help you record information, stay organised and access important details.</p>
          </div>
          <div className="sc-landing__feature-grid">
            <article className="sc-landing__feature-card"><span className="sc-landing__feature-icon"><FeatureIcon type="pain"/></span><h3>Log pain &amp; symptoms</h3><p>Keep a record of what you feel, where it hurts, and your daily hydration.</p></article>
            <article className="sc-landing__feature-card"><span className="sc-landing__feature-icon"><FeatureIcon type="meds"/></span><h3>Track your medicines</h3><p>Keep your prescribed medication schedule and recorded activity in one place.</p></article>
            <article className="sc-landing__feature-card"><span className="sc-landing__feature-icon"><FeatureIcon type="ready"/></span><h3>Keep details close</h3><p>Find your Medical ID, emergency contacts and options to call for help when needed.</p></article>
          </div>
        </section>
        <section className="sc-landing__safety" aria-label="Important health and safety information">
          <span className="sc-landing__safety-icon" aria-hidden="true">i</span>
          <p><strong>Care information, not a diagnosis.</strong> The AI assistant provides education, not individual medical advice. SOS shows calling options; it does not automatically call or notify anyone. Emergency response availability varies by location.</p>
        </section>
        <section className="sc-landing__closing" aria-labelledby="closing-title">
          <div><p className="sc-landing__section-eyebrow">Care starts with understanding</p><h2 id="closing-title">A little more clarity, every day.</h2><p>SickleCare+ helps you keep useful health information together, between conversations with your care team.</p></div>
          <Link href="/auth?mode=register" className="sc-landing__button sc-landing__button--primary">Create your account <span aria-hidden="true">→</span></Link>
        </section>
      </main>
      <footer className="sc-landing__footer"><span><strong>SickleCare+</strong> · A digital care companion</span><span>Educational support only · In an emergency, seek local medical assistance</span></footer>
    </div>
  );
}
