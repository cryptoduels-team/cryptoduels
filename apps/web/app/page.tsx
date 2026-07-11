import type { Metadata } from 'next';
import { CTASection } from '@/landing/CTASection';
import { Footer } from '@/landing/Footer';
import { GamesSection } from '@/landing/GamesSection';
import { HeroSection } from '@/landing/HeroSection';
import { HowItWorksSection } from '@/landing/HowItWorksSection';
import { HeroReveal, ScrollReveal } from '@/landing/LandingAnimations';
import { LandingNav } from '@/landing/LandingNav';
import { StatsSection } from '@/landing/StatsSection';

// Landing-specific metadata. Overrides the generic default in app/layout.tsx
// with copy tuned for the home page (the most SEO-relevant route).
export const metadata: Metadata = {
  title: 'CryptoDuels — Duelos 1v1 P2P en Ronin con USDC',
  description:
    'Desafía a otros jugadores en duelos deterministas 1v1 con USDC en la blockchain Ronin. Resultados verificados on-chain por VRF. Tú contra tu oponente, sin intermediarios.',
};

export default function HomePage() {
  return (
    <>
      <LandingNav />
      <main className="mx-auto max-w-7xl">
        <HeroReveal>
          <HeroSection />
        </HeroReveal>
        <ScrollReveal staggerSelector=".game-card-item" stagger={0.2}>
          <GamesSection />
        </ScrollReveal>
        <ScrollReveal staggerSelector=".step-item" stagger={0.15}>
          <HowItWorksSection />
        </ScrollReveal>
        <StatsSection />
        <CTASection />
      </main>
      <Footer />
    </>
  );
}
