'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getWelcomeTourStatus, setWelcomeTourStatus, WELCOME_TOUR_REPLAY_EVENT, type WelcomeTourStatus } from '@/lib/welcomeTour';

interface WelcomeTourProps {
  userId: string;
  enabled: boolean;
}

interface TourStep {
  eyebrow: string;
  title: string;
  description: string;
  connection: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    eyebrow: 'Your care space',
    title: 'See your health overview at a glance',
    description: 'Your dashboard is the starting point for today’s care check-in and quick access to your health tools.',
    connection: 'Dashboard home',
  },
  {
    eyebrow: 'Health logs',
    title: 'Record pain, symptoms, and crises',
    description: 'Use Health Log to add pain or crisis details, symptoms, and hydration as append-only records you can review over time.',
    connection: 'Log pain or crisis · Log symptom · Log hydration',
  },
  {
    eyebrow: 'Daily care',
    title: 'Keep medication and hydration visible',
    description: 'Medication reminders and recorded activity help you keep your routine in view. The app never changes your schedule or dose.',
    connection: 'Today’s medication · Hydration log',
  },
  {
    eyebrow: 'Emergency information',
    title: 'Keep your Medical ID ready',
    description: 'Your Emergency Medical ID and saved contacts can keep important information available when you need to share it quickly, including offline access when enabled.',
    connection: 'Emergency Medical ID · Emergency contacts',
  },
  {
    eyebrow: 'Learn safely',
    title: 'Ask the AI health assistant',
    description: 'The assistant provides general educational information and safety guidance. It does not diagnose, interpret your results, change medicines, or replace your care team.',
    connection: 'AI Assistant',
  },
  {
    eyebrow: 'Urgent moments',
    title: 'SOS is always within reach',
    description: 'Use the fixed SOS button for emergency assistance options. It does not replace emergency medical care or automatically dispatch an ambulance.',
    connection: 'Fixed SOS button · Emergency assistance',
  },
];

function persistAndClose(userId: string, status: WelcomeTourStatus, close: () => void): void {
  setWelcomeTourStatus(userId, status);
  close();
}

export default function WelcomeTour({ userId, enabled }: WelcomeTourProps): React.JSX.Element | null {
  const pathname = usePathname();
  const isDashboardHome = pathname === '/dashboard' || pathname === '/dashboard/';
  const [isOpen, setIsOpen] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!enabled || !isDashboardHome) return;
    const status = getWelcomeTourStatus(userId);
    if (!status) {
      previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      queueMicrotask(() => setIsOpen(true));
    }
  }, [enabled, isDashboardHome, userId]);

  useEffect(() => {
    if (!enabled || !isDashboardHome) return;
    const handleReplay = (event: Event) => {
      const replayEvent = event as CustomEvent<{ userId?: string }>;
      if (replayEvent.detail?.userId !== userId) return;
      setStepIndex(0);
      setHasStarted(false);
      setIsOpen(true);
    };
    window.addEventListener(WELCOME_TOUR_REPLAY_EVENT, handleReplay);
    return () => window.removeEventListener(WELCOME_TOUR_REPLAY_EVENT, handleReplay);
  }, [enabled, isDashboardHome, userId]);

  useEffect(() => {
    if (!isOpen) return;
    if (hasStarted) headingRef.current?.focus();
    else startButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        persistAndClose(userId, 'skipped', () => setIsOpen(false));
      } else if (hasStarted && event.key === 'ArrowRight' && stepIndex < TOUR_STEPS.length - 1) {
        setStepIndex((index) => index + 1);
      } else if (hasStarted && event.key === 'ArrowLeft' && stepIndex > 0) {
        setStepIndex((index) => index - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasStarted, isOpen, stepIndex, userId]);

  useEffect(() => {
    if (isOpen) return;
    previousFocusRef.current?.focus();
  }, [isOpen]);

  if (!enabled || !isDashboardHome || !isOpen) return null;

  const step = TOUR_STEPS[stepIndex];
  const isLastStep = stepIndex === TOUR_STEPS.length - 1;

  return (
    <aside
      ref={panelRef}
      className="welcome-tour"
      role="dialog"
      aria-modal="false"
      aria-labelledby="welcome-tour-title"
      aria-describedby="welcome-tour-description"
    >
      <div className="welcome-tour__header">
        <div>
          <p className="welcome-tour__eyebrow">A quick welcome</p>
          <p className="welcome-tour__progress" aria-live="polite">
            {hasStarted ? `Step ${stepIndex + 1} of ${TOUR_STEPS.length}` : 'Optional guided tour'}
          </p>
        </div>
        <button
          type="button"
          className="welcome-tour__close"
          aria-label="Close welcome tour"
          onClick={() => persistAndClose(userId, 'skipped', () => setIsOpen(false))}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      {!hasStarted ? (
        <>
          <h2 id="welcome-tour-title">Let’s get oriented</h2>
          <p id="welcome-tour-description">Take a short look around SickleCare+ before you begin. You can skip now and replay this tour from Profile any time.</p>
          <div className="welcome-tour__actions">
            <button type="button" className="sc-btn sc-btn--primary" ref={startButtonRef} onClick={() => setHasStarted(true)}>Start tour</button>
            <button type="button" className="sc-btn sc-btn--outline" onClick={() => persistAndClose(userId, 'skipped', () => setIsOpen(false))}>Skip</button>
          </div>
        </>
      ) : (
        <>
          <div className="welcome-tour__step-marker" aria-hidden="true">{String(stepIndex + 1).padStart(2, '0')}</div>
          <p className="welcome-tour__eyebrow">{step.eyebrow}</p>
          <h2 id="welcome-tour-title" ref={headingRef} tabIndex={-1}>{step.title}</h2>
          <p id="welcome-tour-description">{step.description}</p>
          <p className="welcome-tour__connection"><span aria-hidden="true">→</span> Look for: {step.connection}</p>
          <div className="welcome-tour__dots" aria-label={`Tour progress: step ${stepIndex + 1} of ${TOUR_STEPS.length}`}>
            {TOUR_STEPS.map((tourStep, index) => <span key={tourStep.title} className={index === stepIndex ? 'welcome-tour__dot welcome-tour__dot--active' : 'welcome-tour__dot'} aria-hidden="true" />)}
          </div>
          <div className="welcome-tour__actions welcome-tour__actions--navigation">
            <button type="button" className="sc-btn sc-btn--outline" onClick={() => setStepIndex((index) => Math.max(0, index - 1))} disabled={stepIndex === 0}>Back</button>
            <button type="button" className="sc-btn sc-btn--outline welcome-tour__skip" onClick={() => persistAndClose(userId, 'skipped', () => setIsOpen(false))}>Skip</button>
            <button type="button" className="sc-btn sc-btn--primary" onClick={() => isLastStep ? persistAndClose(userId, 'completed', () => setIsOpen(false)) : setStepIndex((index) => index + 1)}>{isLastStep ? 'Finish' : 'Next'}</button>
          </div>
        </>
      )}
    </aside>
  );
}
