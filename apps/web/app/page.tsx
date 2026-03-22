import { FloatingNav } from '@/shared/ui/FloatingNav';
import { HeroReveal } from '@/landing/HeroReveal';
import { HeroSection } from '@/landing/HeroSection';
import { GamesSection } from '@/landing/GamesSection';
import { HowItWorksSection } from '@/landing/HowItWorksSection';
import { StatsSection } from '@/landing/StatsSection';
import { CTASection } from '@/landing/CTASection';
import { Footer } from '@/landing/Footer';
import { ScrollReveal } from '@/landing/ScrollReveal';

export default function HomePage() {
  return (
    <>
      <FloatingNav variant="public" />
      <main>
        <HeroReveal><HeroSection /></HeroReveal>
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
