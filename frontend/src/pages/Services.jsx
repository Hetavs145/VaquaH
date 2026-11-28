import React from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import {
  Wrench,
  Thermometer,
  Settings,
  Clipboard,
  Zap,
  RefreshCcw,
  Shield,
  Clock,
  ChevronRight
} from 'lucide-react';
import { marketingService } from '@/services/marketingService';
import ServiceListing from '@/components/ServiceListing';
import PageHeader from '@/components/PageHeader';

const Services = () => {
  const [services, setServices] = React.useState([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let isMounted = true;
    (async () => {
      const items = await marketingService.getServices();
      if (!isMounted) return;
      // Map optional icons by key if provided; else leave icon null
      const iconMap = {
        wrench: <Wrench className="h-8 w-8 text-vaquah-blue" />,
        settings: <Settings className="h-8 w-8 text-vaquah-blue" />,
        thermometer: <Thermometer className="h-8 w-8 text-vaquah-blue" />,
        clipboard: <Clipboard className="h-8 w-8 text-vaquah-blue" />,
        zap: <Zap className="h-8 w-8 text-vaquah-blue" />,
        refresh: <RefreshCcw className="h-8 w-8 text-vaquah-blue" />,
        shield: <Shield className="h-8 w-8 text-vaquah-blue" />,
        clock: <Clock className="h-8 w-8 text-vaquah-blue" />,
      };
      const normalized = (items || []).map((it, idx) => ({
        id: it.id || idx + 1,
        name: it.name || it.title || 'Service',
        description: it.description || '',
        icon: it.iconKey && iconMap[it.iconKey] ? iconMap[it.iconKey] : null,
        price: it.price || '',
        image: it.imageUrl || it.image || '',
        rating: it.rating,
        numReviews: it.numReviews
      }));
      setServices(normalized);
      setLoading(false);
    })();
    return () => { isMounted = false; };
  }, []);

  const whyChooseUs = [
    {
      title: 'Trained Technicians',
      description: 'Experienced technicians who work on all major AC brands.'
    },
    {
      title: 'Genuine Spare Parts',
      description: 'We use only genuine spare parts with proper warranty.'
    },
    {
      title: '30-Day Service Warranty',
      description: 'All our repair and installation work comes with a 30-day service warranty.'
    },
    {
      title: 'Transparent Pricing',
      description: 'No hidden charges. We provide detailed estimates before starting work.'
    },
    {
      title: 'Scheduled Appointments',
      description: 'Choose a time slot that works for you. We respect your schedule.'
    },
    {
      title: 'Safety Protocols',
      description: 'Our technicians follow strict safety and hygiene protocols.'
    }
  ];

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <Navbar />
      <main className="flex-grow">
        <PageHeader
          title="AC services in Vadodara"
          actions={<Link to="/appointments/new" className="inline-flex h-[52px] items-center rounded-full bg-ink px-7 text-base font-medium text-white hover:bg-ink/85">Book a technician</Link>}
        >
          Installation, repair, gas refilling and cleaning at a fixed price. Pay the visiting charge online to book; the service price is paid after the job.
        </PageHeader>

        {/* Services section */}
        <section className="py-8 sm:py-16 bg-white">
          <div className="container mx-auto px-4">
            <ServiceListing showTitle={true} />
          </div>
        </section>

        {/* Process section */}
        <section className="py-8 sm:py-16 bg-gray-50">
          <div className="container mx-auto px-4">
            <h2 className="text-2xl sm:text-3xl font-bold text-center mb-8 sm:mb-12">How It Works</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 max-w-4xl mx-auto">
              <div className="text-center">
                <div className="bg-ink rounded-full w-12 h-12 sm:w-16 sm:h-16 flex items-center justify-center mx-auto mb-4 text-white font-bold text-lg sm:text-xl">1</div>
                <h3 className="text-lg sm:text-xl font-bold mb-2">Book an Appointment</h3>
                <p className="text-gray-600 text-sm sm:text-base">
                  Choose a service and select your preferred date and time slot.
                </p>
              </div>

              <div className="text-center">
                <div className="bg-ink rounded-full w-12 h-12 sm:w-16 sm:h-16 flex items-center justify-center mx-auto mb-4 text-white font-bold text-lg sm:text-xl">2</div>
                <h3 className="text-lg sm:text-xl font-bold mb-2">Expert Visit</h3>
                <p className="text-gray-600 text-sm sm:text-base">
                  A VaquaH technician comes to your address at the time you booked.
                </p>
              </div>

              <div className="text-center">
                <div className="bg-ink rounded-full w-12 h-12 sm:w-16 sm:h-16 flex items-center justify-center mx-auto mb-4 text-white font-bold text-lg sm:text-xl">3</div>
                <h3 className="text-lg sm:text-xl font-bold mb-2">Service & Support</h3>
                <p className="text-gray-600 text-sm sm:text-base">
                  Get your AC serviced with a warranty and follow-up support.
                </p>
              </div>
            </div>

            <div className="text-center mt-8 sm:mt-12">
              <Link to="/appointments/new">
                <Button className="bg-ink hover:bg-ink/85">
                  Schedule Service
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Why choose us */}
        <section className="py-8 sm:py-16 bg-white">
          <div className="container mx-auto px-4">
            <h2 className="text-2xl sm:text-3xl font-bold text-center mb-8 sm:mb-12">Why Choose VaquaH Services</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
              {whyChooseUs.map((item, index) => (
                <div key={index} className="bg-gray-50 p-4 sm:p-6 rounded-lg">
                  <h3 className="text-lg sm:text-xl font-bold mb-2">{item.title}</h3>
                  <p className="text-gray-600 text-sm sm:text-base">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-ink text-white">
          <div className="container-custom flex flex-col gap-6 py-16 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-3xl sm:text-4xl">Ready when you are.</h2>
              <p className="mt-3 max-w-xl text-[17px] text-white/75">Pick a slot from Monday to Saturday, 10 AM to 7 PM. Work is covered by a 30-day service warranty.</p>
            </div>
            <Link to="/appointments/new" className="inline-flex h-[52px] shrink-0 items-center self-start rounded-full bg-white px-7 text-base font-medium text-ink hover:bg-white/90 sm:self-auto">Book a technician</Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default Services;
