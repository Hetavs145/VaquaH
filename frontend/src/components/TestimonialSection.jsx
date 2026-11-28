import React, { useEffect, useState } from 'react';
import { reviewService } from '@/services/firestoreService';
import ReviewCard from '@/components/ReviewCard';

// Real customer reviews from Firestore only: shown once each, never padded or invented.
// Only reviews with written text are shown; the section stays hidden until there are some.
const TestimonialSection = () => {
  const [reviews, setReviews] = useState(null);

  useEffect(() => {
    reviewService.getLatestReviews()
      .then((r) => setReviews((r || []).filter((x) => Number(x.rating) > 0 && String(x.comment || x.quote || '').trim().length >= 12).slice(0, 6)))
      .catch(() => setReviews([]));
  }, []);

  if (!reviews?.length) return null;

  return (
    <section className="bg-paper">
      <div className="container-custom py-20 sm:py-24">
        <h2 className="text-4xl text-ink sm:text-5xl">What customers say</h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.map((r) => <ReviewCard key={r.id} review={r} />)}
        </div>
      </div>
    </section>
  );
};

export default TestimonialSection;
