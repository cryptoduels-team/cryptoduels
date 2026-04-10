import { CTASection } from '@/landing/CTASection';
import { Footer } from '@/landing/Footer';
import { GamesSection } from '@/landing/GamesSection';
import { HeroSection } from '@/landing/HeroSection';
import { HowItWorksSection } from '@/landing/HowItWorksSection';
import { HeroReveal, ScrollReveal } from '@/landing/LandingAnimations';
import { LandingNav } from '@/landing/LandingNav';
import { StatsSection } from '@/landing/StatsSection';

export default function HomePage() {
  return (
    <>
      <LandingNav />
      <main>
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
