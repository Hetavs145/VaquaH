import React from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ServiceListing from '@/components/ServiceListing';
import PageHeader from '@/components/PageHeader';

const AppointmentNew = () => {
  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Navbar />

      {/* Hero Section */}
      <PageHeader title="Schedule a Service">
        Pick a service, choose a slot and pay the visiting charge online to confirm. Questions? Email <a href="mailto:contact@vaquah.in" className="text-ink underline underline-offset-4">contact@vaquah.in</a>.
      </PageHeader>

      <div className="container-custom py-12 flex-1">
        <ServiceListing />
      </div>

      <Footer />
    </div>
  );
};



export default AppointmentNew;