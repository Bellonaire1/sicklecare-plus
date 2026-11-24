'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import './page.css';

type ViewType = 'home' | 'testimonial' | 'contact';

export default function MarketingPage() {
  const [currentView, setCurrentView] = useState<ViewType>('home');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    // If user has an active session, redirect directly to dashboard
    let isMounted = true;
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      fetch('/api/auth/me')
        .then((res) => {
          if (res && res.ok && isMounted) {
            window.location.replace('/dashboard');
          }
        })
        .catch(() => {
          // Unauthenticated or offline; keep marketing view visible
        });
    }
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    // Reflect the conditional content in the header title
    if (currentView === 'home') {
      document.title = 'Sickle Care+ | AI-Assisted Sickle Cell Management';
    } else if (currentView === 'testimonial') {
      document.title = 'Testimonial | Sickle Care+';
    } else if (currentView === 'contact') {
      document.title = 'Contact | Sickle Care+';
    }
  }, [currentView]);

  const handleNavClick = (view: ViewType) => {
    setCurrentView(view);
    setMenuOpen(false);
  };

  return (
    <div className="marketing-page">
      <header className="header">
        <a href="#home" onClick={(e) => { e.preventDefault(); setCurrentView('home'); }} className="logo-link">
          <div className="logo-container">
            <Image src="/icon.svg" alt="Sickle Care+ Logo" width={40} height={40} className="logo-icon" />
            <h1 className="logo-text">Sickle Care+</h1>
          </div>
        </a>

        {/* Hamburger — visible only on mobile */}
        <button
          id="hamburger-btn"
          className="hamburger-btn"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <span className={`hamburger-bar ${menuOpen ? 'open' : ''}`} />
          <span className={`hamburger-bar ${menuOpen ? 'open' : ''}`} />
          <span className={`hamburger-bar ${menuOpen ? 'open' : ''}`} />
        </button>

        {/* Desktop nav — always visible above breakpoint */}
        <nav className="main-nav" aria-label="Primary navigation">
          <a href="#testimonial" onClick={(e) => { e.preventDefault(); handleNavClick('testimonial'); }} className="nav-link">
            Testimonial
          </a>
          <a href="#contact" onClick={(e) => { e.preventDefault(); handleNavClick('contact'); }} className="nav-link">
            Contact
          </a>
        </nav>

        <div className="auth-links">
          <Link href="/auth?mode=register" className="btn-primary">Get Started</Link>
        </div>
      </header>

      {/* Mobile Full Screen Drawer Menu */}
      <div
        id="mobile-menu"
        className={`mobile-menu ${menuOpen ? 'mobile-menu--open' : ''}`}
        aria-hidden={!menuOpen}
      >
        <div className="mobile-menu-header">
          <div className="logo-container">
            <Image src="/icon.svg" alt="Sickle Care+ Logo" width={32} height={32} className="logo-icon" />
            <span className="logo-text" style={{ fontSize: '1.25rem' }}>Sickle Care+</span>
          </div>
          <button
            className="mobile-menu-close-btn"
            aria-label="Close navigation menu"
            onClick={() => setMenuOpen(false)}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <nav className="mobile-nav" aria-label="Mobile navigation">
          <a href="#testimonial" onClick={(e) => { e.preventDefault(); handleNavClick('testimonial'); }} className="mobile-nav-link">
            Testimonial
          </a>
          <a href="#contact" onClick={(e) => { e.preventDefault(); handleNavClick('contact'); }} className="mobile-nav-link">
            Contact
          </a>
          <Link href="/auth?mode=register" className="btn-primary mobile-cta" onClick={() => setMenuOpen(false)}>
            Get Started
          </Link>
        </nav>
      </div>

      {currentView === 'home' && (
        <main className="content">
          <section className="hero-main" style={{ textAlign: 'center', padding: 'var(--spacing-collection-very-large-spacing) 0' }}>
            <h1 className="hero-title">Empowering Your Sickle Cell Journey</h1>
            <p className="body-text" style={{ maxWidth: '600px', width: '100%', margin: 'var(--spacing-collection-small-spacing) auto', fontSize: 'var(--typography-title-medium-fontsize)', lineHeight: 'var(--typography-title-medium-lineheight)' }}>
              Take control of your health with daily symptom, pain, and hydration tracking, medication reminders, health education, and emergency medical identification.
            </p>
            <div className="hero-actions">
               <Link href="/auth?mode=register" className="btn-primary">Get Started</Link>
            </div>
          </section>

          <section className="hero">
            <h2 className="title">Vision</h2>
            <p className="body-text">
              To become the world&apos;s leading digital ecosystem dedicated to sickle cell disease management — improving quality of life through technology, education, preventive care, responsible AI, and collaboration between warriors, caregivers, and clinicians.
            </p>
          </section>

          <section className="mission">
            <h2 className="title">Mission</h2>
            <p className="body-text">
              To give every sickle cell warrior the tools to understand their body, track symptoms and triggers, and stay connected to the people and professionals who support their care — regardless of geography or access to specialist infrastructure.
            </p>
          </section>

          <section className="problem">
            <h2 className="title">The Challenge</h2>
            <p className="body-text">
              Sickle cell disease management is highly self-directed between clinical visits. Warriors and caregivers are often responsible for recognizing early crisis signs, maintaining complex medication schedules, and tracking triggers — frequently without structured tools. In many of the regions with the highest sickle cell prevalence (including Nigeria, where this product originates), connectivity is inconsistent, specialist access is limited, and paper-based tracking is still common. This results in delayed crisis intervention, inconsistent adherence, and fragmented data that isn&apos;t available to clinicians when it matters most.
            </p>
          </section>
        </main>
      )}

      {currentView === 'testimonial' && (
        <main className="content">
          <section className="hero">
            <h2 className="title">Warrior Stories</h2>
            <p className="body-text" style={{ fontStyle: 'italic', marginBottom: '1.5rem' }}>
              &quot;Sickle Care+ has completely transformed how I manage my health. For the first time, my care team has real-time insights into my daily struggles.&quot;
            </p>
            <p className="body-text" style={{ textAlign: 'right', fontWeight: 'bold' }}>
              - Adeola, Sickle Cell Warrior
            </p>
          </section>
        </main>
      )}

      {currentView === 'contact' && (
        <main className="content">
          <section className="hero" style={{ maxWidth: '500px', width: '100%', textAlign: 'left' }}>
            <h2 className="title" style={{ textAlign: 'center' }}>Get in Touch</h2>
            <form style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '2rem' }}>
              <input 
                type="text" 
                placeholder="Your Name" 
                style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--color-roles-outline)', fontSize: '1rem', backgroundColor: 'var(--color-roles-surface)', color: 'var(--color-roles-on-surface)' }} 
              />
              <input 
                type="email" 
                placeholder="Your Email" 
                style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--color-roles-outline)', fontSize: '1rem', backgroundColor: 'var(--color-roles-surface)', color: 'var(--color-roles-on-surface)' }} 
              />
              <textarea 
                placeholder="Your Message" 
                rows={4} 
                style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--color-roles-outline)', fontSize: '1rem', resize: 'vertical', backgroundColor: 'var(--color-roles-surface)', color: 'var(--color-roles-on-surface)' }} 
              />
              <button 
                type="button" 
                className="btn-primary" 
                style={{ alignSelf: 'stretch', border: 'none', cursor: 'pointer', textAlign: 'center', marginTop: '1rem' }}>
                Send Message
              </button>
            </form>
          </section>
        </main>
      )}
    </div>
  );
}
