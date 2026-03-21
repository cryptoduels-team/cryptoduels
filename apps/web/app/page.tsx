import { FloatingNav } from '@/shared/ui/FloatingNav';
import { HeroSection } from '@/landing/HeroSection';
import { GamesSection } from '@/landing/GamesSection';
import { HowItWorksSection } from '@/landing/HowItWorksSection';
import { StatsSection } from '@/landing/StatsSection';
import { CTASection } from '@/landing/CTASection';
import { Footer } from '@/landing/Footer';

export default function HomePage() {
  return (
    <>
      <FloatingNav variant="public" />
      <main>
        <HeroSection />
        <GamesSection />
        <HowItWorksSection />
        <StatsSection />
        <CTASection />
      </main>
      <Footer />
    </>
  );
}
