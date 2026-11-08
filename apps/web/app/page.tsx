import type { Metadata } from 'next';
import { isWebFlagEnabled } from '@/config/flags';
import { CTASection } from '@/landing/CTASection';
import { FAQSection } from '@/landing/FAQSection';
import { Footer } from '@/landing/Footer';
import { GamesSection } from '@/landing/GamesSection';
import { HeroSection } from '@/landing/HeroSection';
import { HowItWorksSection } from '@/landing/HowItWorksSection';
import { HeroReveal, LandingSmoothProvider, ScrollReveal } from '@/landing/LandingAnimations';
import { LandingNav } from '@/landing/LandingNav';
import { LiveActivityFeed } from '@/landing/LiveActivityFeed';
import { StatsSection } from '@/landing/StatsSection';
import { TrustSection } from '@/landing/TrustSection';

// Landing-specific metadata. Overrides the generic default in app/layout.tsx
// with copy tuned for the home page (the most SEO-relevant route). It carries the
// brand itself: the root `title.template` applies to child segments only, not to
// the page living in the same segment as its layout, so no suffix is appended.
export const metadata: Metadata = {
  title: 'CryptoDuels — Duelos 1v1 P2P en Ronin con USDC',
  description:
    'Desafía a otros jugadores en duelos deterministas 1v1 con USDC en la blockchain Ronin. Resultados verificados on-chain por VRF. Tú contra tu oponente, sin intermediarios.',
};

export default function HomePage() {
  return (
    <LandingSmoothProvider>
      <LandingNav />
      <main className="mx-auto max-w-7xl">
        <HeroReveal>
          <HeroSection />
        </HeroReveal>
        <GamesSection />
        <ScrollReveal staggerSelector=".step-item" stagger={0.15}>
          <HowItWorksSection />
        </ScrollReveal>
        <StatsSection />
        <TrustSection />
        {isWebFlagEnabled('activity-feed', undefined, true) && <LiveActivityFeed />}
        <FAQSection />
        <CTASection />
      </main>
      <Footer />
    </LandingSmoothProvider>
  );
}
