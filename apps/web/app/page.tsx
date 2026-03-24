import { LandingNav } from '@/landing/LandingNav';
import { HeroReveal, ScrollReveal } from '@/landing/LandingAnimations';
import { HeroSection } from '@/landing/HeroSection';
import { GamesSection } from '@/landing/GamesSection';
import { HowItWorksSection } from '@/landing/HowItWorksSection';
import { StatsSection } from '@/landing/StatsSection';
import { CTASection } from '@/landing/CTASection';
import { Footer } from '@/landing/Footer';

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
