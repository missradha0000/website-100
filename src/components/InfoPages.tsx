import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Shield,
  Cpu,
  Lock,
  Mail,
  MessageSquare,
} from 'lucide-react';
import { SPONSOR_BANNERS } from '../config/banners';
import { BrandLogo } from './BrandLogo';
import { type LegalDocType } from './Footer';

interface AdvertisePageProps {
  onBackHome: () => void;
  initialSlot?: number;
}

export function AdvertisePage({
  onBackHome,
  initialSlot,
}: AdvertisePageProps) {
  const defaultAvailableSlot =
    initialSlot ??
    SPONSOR_BANNERS.find((b) => b.isAvailable)?.slotNumber ??
    4;

  const [selectedSlot, setSelectedSlot] = useState<number>(defaultAvailableSlot);
  const [email, setEmail] = useState('');
  const [brandName, setBrandName] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSlot) {
      setSelectedSlot(initialSlot);
    }
  }, [initialSlot]);

  const activeSlotObj =
    SPONSOR_BANNERS.find((b) => b.slotNumber === selectedSlot) ??
    SPONSOR_BANNERS[3];
  const monthlyPrice = selectedSlot <= 4 ? 2000 : 1000;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid contact email address.');
      return;
    }
    setFormError(null);
    setSubmitted(true);
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onBackHome}
        className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--ts-accent-soft)] transition-colors hover:text-[var(--ts-text-heading)]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Home</span>
      </button>

      <div className="mt-6 rounded-2xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-6 sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--ts-text-heading)]">
              Advertise on Tveezal Sutra
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ts-text-primary)]">
              Pick one of our 10 poster banner slots displayed on the Home page,
              Tools Directory, and every one of our 140+ tool pages. Leave your email
              and we will contact you directly to collect your banner poster and link.
            </p>
          </div>
        </div>

        {/* Fixed Pricing Overview */}
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--ts-text-heading)]">
                Prime Banner Slots (#1 – #4)
              </h2>
              <span className="font-mono text-xl font-bold tabular-nums text-[var(--ts-accent-soft)]">
                ₹2,000<span className="text-xs font-normal text-[var(--ts-text-muted)]">/mo</span>
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[var(--ts-text-muted)]">
              First four high-visibility desktop slots shown immediately above the fold.
              Fixed monthly pricing.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--ts-text-heading)]">
                Standard Banner Slots (#5 – #10)
              </h2>
              <span className="font-mono text-xl font-bold tabular-nums text-[var(--ts-accent-soft)]">
                ₹1,000<span className="text-xs font-normal text-[var(--ts-text-muted)]">/mo</span>
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[var(--ts-text-muted)]">
              Auto-scrolling poster banner slots rotated continuously across all pages.
              Fixed monthly pricing.
            </p>
          </div>
        </div>

        {/* Slot Picker + Simple Email Booking Form */}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Clickable 10-Slot Selector */}
          <div className="lg:col-span-7">
            <h2 className="font-display text-sm font-semibold text-[var(--ts-text-heading)]">
              1. Choose Your Banner Slot
            </h2>
            <p className="mt-1 text-xs text-[var(--ts-text-muted)]">
              Click any slot below to select it for booking.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-2">
              {SPONSOR_BANNERS.map((slot) => {
                const isSelected = slot.slotNumber === selectedSlot;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => {
                      setSelectedSlot(slot.slotNumber);
                      setSubmitted(false);
                    }}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--ts-accent)] bg-[var(--ts-accent-tint)]'
                        : 'border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] hover:bg-[var(--ts-bg-surface-hover)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-[var(--ts-text-heading)]">
                        Slot #{slot.slotNumber}
                      </p>
                      <p className="truncate text-xs text-[var(--ts-text-muted)]">
                        {slot.isAvailable ? 'Available · Your logo here' : `Active: ${slot.title}`}
                      </p>
                    </div>
                    <span className="ml-2 shrink-0 font-mono text-xs font-semibold tabular-nums text-[var(--ts-accent-soft)]">
                      ₹{slot.priceInr.toLocaleString('en-IN')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Simple Contact Email Form */}
          <div className="rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] p-6 lg:col-span-5">
            {submitted ? (
              <div className="flex h-full flex-col items-center justify-center py-6 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                <h3 className="mt-4 font-display text-lg font-bold text-[var(--ts-text-heading)]">
                  Booking Request Sent
                </h3>
                <p className="mt-2 text-sm text-[var(--ts-text-primary)]">
                  You selected <strong className="text-[var(--ts-text-heading)]">Slot #{selectedSlot}</strong>{' '}
                  at <strong className="text-[var(--ts-accent-soft)]">₹{monthlyPrice.toLocaleString('en-IN')}/month</strong>.
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ts-text-muted)]">
                  We will contact you at <span className="font-medium text-[var(--ts-text-heading)]">{email}</span> to
                  collect your poster banner artwork and destination link.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setEmail('');
                    setBrandName('');
                  }}
                  className="mt-6 cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] px-4 py-2 text-xs font-medium text-[var(--ts-text-heading)] hover:bg-[var(--ts-bg-surface-hover)]"
                >
                  Book Another Slot
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-[var(--ts-text-heading)]">
                    2. Enter Your Contact Email
                  </h2>
                  <p className="mt-1 text-xs text-[var(--ts-text-muted)]">
                    We will reach out via email for your poster image and target URL.
                  </p>
                </div>

                {/* Selected Slot Summary */}
                <div className="rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] px-4 py-3">
                  <div className="flex items-center justify-between text-xs text-[var(--ts-text-muted)]">
                    <span>Selected Placement</span>
                    <span>{activeSlotObj.tierLabel}</span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="font-display text-base font-bold text-[var(--ts-text-heading)]">
                      Banner Slot #{selectedSlot}
                    </span>
                    <span className="font-mono text-base font-bold tabular-nums text-[var(--ts-accent-soft)]">
                      ₹{monthlyPrice.toLocaleString('en-IN')}/mo
                    </span>
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--ts-text-primary)]">
                    Your Email Address *
                  </span>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ts-text-faint)]" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="h-11 w-full rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-input)] pl-10 pr-3 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] focus:border-[var(--ts-accent)] focus:outline-none"
                    />
                  </div>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--ts-text-primary)]">
                    Brand / Product Name (optional)
                  </span>
                  <input
                    type="text"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="Your Brand Name"
                    className="h-11 w-full rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-input)] px-3 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] focus:border-[var(--ts-accent)] focus:outline-none"
                  />
                </label>

                {formError && <p className="text-xs text-rose-500">{formError}</p>}

                <button
                  type="submit"
                  className="w-full cursor-pointer rounded-lg bg-[var(--ts-accent)] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--ts-accent-hover)]"
                >
                  Request Slot #{selectedSlot} (₹{monthlyPrice.toLocaleString('en-IN')}/mo)
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

interface AboutPageProps {
  onBackHome: () => void;
}

export function AboutPage({ onBackHome }: AboutPageProps) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onBackHome}
        className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--ts-accent-soft)] transition-colors hover:text-[var(--ts-text-heading)]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Home</span>
      </button>

      <div className="mt-6 rounded-2xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-6 sm:p-10">
        <BrandLogo size="lg" />

        <h1 className="mt-6 font-display text-3xl font-bold tracking-tight text-[var(--ts-text-heading)]">
          About Tveezal Sutra
        </h1>
        <p className="mt-4 text-sm leading-7 text-[var(--ts-text-primary)] sm:text-base">
          Tveezal Sutra brings 140+ everyday browser tools together under one clean,
          distraction-free roof—spanning PDF Organize, PDF Edit &amp; Security, PDF
          Converters, Image &amp; Photo, QR &amp; Barcode, and Text, Developer &amp; Daily Utilities.
        </p>
        <p className="mt-4 text-sm leading-7 text-[var(--ts-text-primary)] sm:text-base">
          Everything is architected to run directly inside your local web browser so
          sensitive documents, images, and text stay private on your own device without
          signups or cloud uploads.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            {
              icon: Shield,
              title: 'Zero File Uploads',
              desc: 'Documents and images stay strictly inside your browser memory.',
            },
            {
              icon: Cpu,
              title: '140+ Organized Tools',
              desc: 'Six color-coded categories with clear sub-categories for fast access.',
            },
            {
              icon: Lock,
              title: 'No Accounts Needed',
              desc: 'Open any tool immediately with zero signups or forced watermarks.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] p-5"
              >
                <Icon className="h-5 w-5 text-[var(--ts-accent-soft)]" aria-hidden="true" />
                <h2 className="mt-3 font-display text-sm font-semibold text-[var(--ts-text-heading)]">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ts-text-muted)]">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}

interface ContactPageProps {
  onBackHome: () => void;
}

export function ContactPage({ onBackHome }: ContactPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !message.trim()) return;
    setSent(true);
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onBackHome}
        className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--ts-accent-soft)] transition-colors hover:text-[var(--ts-text-heading)]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Home</span>
      </button>

      <div className="mt-6 rounded-2xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-6 sm:p-10">
        <div className="flex items-center gap-3">
          <MessageSquare className="h-6 w-6 text-[var(--ts-accent-soft)]" aria-hidden="true" />
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)] sm:text-3xl">
            Contact Us
          </h1>
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--ts-text-muted)]">
          Have a tool request, bug report, or partnership question? Send us a quick
          note below.
        </p>

        {sent ? (
          <div className="mt-8 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] p-8 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
            <h2 className="mt-3 font-display text-lg font-bold text-[var(--ts-text-heading)]">
              Message Received
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ts-text-muted)]">
              Thank you{name ? `, ${name}` : ''}. We will reply to{' '}
              <span className="font-medium text-[var(--ts-text-heading)]">{email}</span> soon.
            </p>
            <button
              type="button"
              onClick={() => {
                setSent(false);
                setName('');
                setEmail('');
                setMessage('');
              }}
              className="mt-5 cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] px-4 py-2 text-xs font-medium text-[var(--ts-text-heading)] hover:bg-[var(--ts-bg-surface-hover)]"
            >
              Send Another Message
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--ts-text-primary)]">Your Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Sharma"
                  className="h-11 w-full rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-input)] px-3.5 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] focus:border-[var(--ts-accent)] focus:outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--ts-text-primary)]">
                  Email Address *
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-input)] px-3.5 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] focus:border-[var(--ts-accent)] focus:outline-none"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--ts-text-primary)]">Message *</span>
              <textarea
                required
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us how we can help..."
                className="w-full rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-input)] p-3.5 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] focus:border-[var(--ts-accent)] focus:outline-none"
              />
            </label>

            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-[var(--ts-accent)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--ts-accent-hover)]"
            >
              Send Message
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

interface LegalPageProps {
  doc: LegalDocType;
  onBackHome: () => void;
}

const LEGAL_COPY: Record<
  LegalDocType,
  { title: string; subtitle: string; sections: { heading: string; body: string }[] }
> = {
  licensing: {
    title: 'Licensing',
    subtitle: 'Open client-side tooling & usage permissions for Tveezal Sutra.',
    sections: [
      {
        heading: 'Free Personal & Commercial Use',
        body: 'All 140+ browser tools provided on Tveezal Sutra may be used freely for both personal and commercial documents, images, text, QR codes, and daily calculations without attribution or watermarks.',
      },
      {
        heading: 'Open-Source Dependencies',
        body: 'Tveezal Sutra builds on trusted client-side open-source libraries including pdf-lib, pdfjs-dist, Lucide Icons, and React under their respective MIT and Apache-2.0 licenses.',
      },
    ],
  },
  terms: {
    title: 'Terms and Conditions',
    subtitle: 'Clear, plain-language terms for using Tveezal Sutra.',
    sections: [
      {
        heading: 'Local Browser Execution',
        body: 'Tveezal Sutra tools run locally inside your browser. You retain 100% ownership and responsibility for any files, documents, or data you process on your device.',
      },
      {
        heading: 'Service Availability',
        body: 'Tools are provided as-is without warranty of any kind. Always keep backup copies of critical original documents before editing or compressing files.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'Zero-upload architecture by design.',
    sections: [
      {
        heading: 'Your Files Never Leave Your Device',
        body: 'Every tool in Tveezal Sutra processes files, text, and inputs strictly inside local browser memory. We do not upload, store, inspect, or transmit your documents to external servers.',
      },
      {
        heading: 'No Accounts or Invasive Ad Trackers',
        body: 'We do not require user accounts or login cookies. Sponsored banners displayed on Tveezal Sutra are clean static placements without third-party behavioral ad-tracking scripts.',
      },
    ],
  },
};

export function LegalPage({ doc, onBackHome }: LegalPageProps) {
  const data = LEGAL_COPY[doc];
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onBackHome}
        className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--ts-accent-soft)] transition-colors hover:text-[var(--ts-text-heading)]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Home</span>
      </button>

      <div className="mt-6 rounded-2xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-6 sm:p-10">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--ts-text-heading)]">
          {data.title}
        </h1>
        <p className="mt-2 text-sm text-[var(--ts-text-muted)]">{data.subtitle}</p>

        <div className="mt-8 space-y-6">
          {data.sections.map((sec) => (
            <div
              key={sec.heading}
              className="rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] p-5"
            >
              <h2 className="font-display text-base font-semibold text-[var(--ts-text-heading)]">
                {sec.heading}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ts-text-primary)]">
                {sec.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
