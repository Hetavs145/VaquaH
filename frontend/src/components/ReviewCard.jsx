import React from 'react';
import { Star } from 'lucide-react';

// Shows exactly what the customer submitted. No placeholder quotes or "verified" labels.
const ReviewCard = ({ review, className = '' }) => {
  const name = review.name || review.userName || 'Customer';
  const rating = Math.max(0, Math.min(5, Number(review.rating) || 0));
  const content = review.quote || review.comment || '';
  const when = review.createdAt
    ? new Date(review.createdAt.seconds ? review.createdAt.seconds * 1000 : review.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
    : '';

  return (
    <figure className={`flex h-full flex-col rounded-sm border border-line bg-white p-6 ${className}`}>
      <div className="flex gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} size={16} aria-hidden="true" className={i < rating ? 'fill-ink text-ink' : 'text-line'} />
        ))}
      </div>
      {content && <blockquote className="mt-4 flex-grow font-serif text-lg leading-snug text-ink line-clamp-5">{content}</blockquote>}
      <figcaption className="mt-5 flex items-center gap-3 border-t border-line pt-4">
        {review.userImage ? (
          <img src={review.userImage} alt="" className="h-9 w-9 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid h-9 w-9 place-items-center rounded-full bg-paper-2 text-sm font-medium text-ink">{name.charAt(0).toUpperCase()}</span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink">{name}</span>
          {(review.location || when) && <span className="block truncate text-xs text-mute">{[review.location, when].filter(Boolean).join(' · ')}</span>}
        </span>
      </figcaption>
    </figure>
  );
};

export default ReviewCard;
