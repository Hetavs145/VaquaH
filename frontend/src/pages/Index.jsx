import React from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import TestimonialSection from '@/components/TestimonialSection';
import { CalmHero, HomeFacts, HomeServices, HomeProducts, HomeAssistant } from '@/components/home/CalmHome';

const Index = () => (
  <div className="min-h-screen bg-paper">
    <Navbar />
    <main>
      <CalmHero />
      <HomeFacts />
      <HomeServices />
      <HomeProducts />
      <HomeAssistant />
      <TestimonialSection />
    </main>
    <Footer />
  </div>
);

export default Index;
