import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  Menu,
  X,
  Download,
  ShieldCheck,
  RefreshCw,
  CalendarCheck,
  MessageCircle,
  Bell,
  MapPin,
} from 'lucide-react';

export function FadeIn({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function HeroMockup() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94, y: 24 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.65, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      className="relative mx-auto w-full max-w-[300px]"
    >
      <div className="absolute -inset-4 rounded-[2.75rem] bg-gradient-to-tr from-brand/25 via-emerald-200/30 to-teal-100/40 blur-2xl" />
      <div className="relative rounded-[2.5rem] border-[8px] border-slate-900 bg-white p-4 shadow-2xl">
        <div className="mx-auto mb-4 h-1.5 w-16 rounded-full bg-slate-200" />
        <div className="space-y-3">
          <div className="rounded-2xl bg-brand p-4 text-white">
            <p className="text-xs font-medium text-emerald-100">Good morning, Neighbor</p>
            <p className="mt-1 text-base font-bold">Find trusted help nearby</p>
            <div className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-xs text-white/90">
              Search plumbing, cleaning, repairs...
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {['Home Repair', 'Cleaning', 'Electrical', 'Delivery'].map((cat) => (
              <div
                key={cat}
                className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-center"
              >
                <div className="mx-auto mb-1.5 h-7 w-7 rounded-lg bg-brand/10" />
                <p className="text-xs font-semibold text-slate-700">{cat}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-900">Kuya Marco's Plumbing</p>
                <p className="text-[11px] text-slate-500">0.4 km away • 4.9 ★</p>
              </div>
              <span className="rounded-lg bg-brand-light px-2.5 py-1 text-[11px] font-semibold text-brand">
                Book
              </span>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [activeHash, setActiveHash] = useState('#about');
  const links = [
    { href: '#about', label: 'About' },
    { href: '#features', label: 'Features' },
    { href: '#pricing', label: 'Pricing' },
    { href: '#download', label: 'Download' },
    { href: '#faq', label: 'FAQ' },
    { href: '#contact', label: 'Contact' },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/70 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <a
          href="#"
          onClick={() => setActiveHash('')}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-lg font-extrabold text-white shadow-sm">
            N
          </span>
          <span className="text-lg font-extrabold tracking-tight text-slate-900">
            Neighborly
          </span>
        </a>

        <nav className="hidden items-center gap-2 md:flex">
          {links.map((l) => {
            const isActive = activeHash === l.href;
            return (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setActiveHash(l.href)}
                className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-slate-600 hover:bg-brand-light hover:text-brand'
                }`}
              >
                {l.label}
              </a>
            );
          })}
        </nav>

        <div className="hidden md:block">
          <a
            href="/downloads/neighborly-v1.0.0.apk"
            download="neighborly-v1.0.0.apk"
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark"
          >
            <Download className="h-4 w-4" />
            Download APK
          </a>
        </div>

        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label="Toggle menu"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-slate-100 bg-white md:hidden"
          >
            <div className="flex flex-col gap-1 px-4 py-3">
              {links.map((l) => {
                const isActive = activeHash === l.href;
                return (
                  <a
                    key={l.href}
                    href={l.href}
                    onClick={() => {
                      setActiveHash(l.href);
                      setOpen(false);
                    }}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'bg-brand text-white'
                        : 'text-slate-700 hover:bg-brand-light hover:text-brand'
                    }`}
                  >
                    {l.label}
                  </a>
                );
              })}
              <a
                href="/downloads/neighborly-v1.0.0.apk"
                download="neighborly-v1.0.0.apk"
                onClick={() => setOpen(false)}
                className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white"
              >
                <Download className="h-4 w-4" />
                Download APK (v1.0.0)
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

const featureItems = [
  {
    title: 'Verified Local Providers',
    desc: 'Browse trusted neighbors offering plumbing, electrical, cleaning, tutoring, and everyday home services near you.',
    Icon: ShieldCheck,
  },
  {
    title: 'Customer & Provider Modes',
    desc: 'Switch seamlessly between hiring help and offering your own skills from a single Neighborly account.',
    Icon: RefreshCw,
  },
  {
    title: 'Instant Service Booking',
    desc: 'Pick a category, check transparent rates, attach photos of the job, and book in just a few taps.',
    Icon: CalendarCheck,
  },
  {
    title: 'Real-Time In-App Chat',
    desc: 'Message providers directly to coordinate schedules, share directions, and confirm job details.',
    Icon: MessageCircle,
  },
  {
    title: 'Smart Push Notifications',
    desc: 'Stay updated with instant alerts for booking confirmations, new messages, and job status changes.',
    Icon: Bell,
  },
  {
    title: 'Built for Local Communities',
    desc: 'Designed for Philippine neighborhoods with bilingual support and fast, lightweight mobile performance.',
    Icon: MapPin,
  },
];

export function FeatureGrid() {
  return (
    <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {featureItems.map(({ title, desc, Icon }, i) => (
        <FadeIn key={title} delay={i * 0.06}>
          <div className="h-full rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:border-brand/30 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-light text-brand">
              <Icon className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-slate-900">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
          </div>
        </FadeIn>
      ))}
    </div>
  );
}

const faqs = [
  {
    q: 'Is Neighborly free to download and use?',
    a: 'Yes! Downloading the app and browsing or booking local services as a neighbor is 100% free. Service providers can unlock Neighborly Pro for just ₱99/month to list unlimited services and receive priority bookings.',
  },
  {
    q: 'Is the Android APK safe to install?',
    a: 'Yes. The APK hosted here (neighborly-v1.0.0.apk) is our official release build compiled directly from the Neighborly source code (package: ph.neighborly.app).',
  },
  {
    q: 'Why do I need to allow "Install unknown apps"?',
    a: 'Because you are downloading the APK directly from our website instead of the Google Play Store, Android asks for one-time permission for your browser or file manager to install the app.',
  },
  {
    q: 'Can I switch between Customer and Provider modes?',
    a: 'Yes! Neighborly supports both Customer and Service Provider modes in one app, so you can hire help around the house or offer your own skills to your community.',
  },
  {
    q: 'What Android version is required?',
    a: 'Neighborly requires Android 7.0 (Nougat, API 24) or higher and works on most modern Android smartphones.',
  },
];

export function FaqAccordion() {
  const [active, setActive] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {faqs.map((item, idx) => {
        const isOpen = active === idx;
        return (
          <div
            key={item.q}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-brand/40"
          >
            <button
              type="button"
              onClick={() => setActive(isOpen ? null : idx)}
              className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
            >
              <span className="text-base font-semibold text-slate-900">{item.q}</span>
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-brand' : ''
                }`}
              />
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                >
                  <p className="border-t border-slate-100 px-6 py-4 text-sm leading-relaxed text-slate-600">
                    {item.a}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
