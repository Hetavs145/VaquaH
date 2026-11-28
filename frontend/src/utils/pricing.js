// Single source of truth for coupon maths (used by Cart and Checkout).
// Discounts apply to products only, follow the cart (computed from the percentage),
// and stop applying if the product subtotal drops below the offer's minimum.
export const getDiscountAmount = (discount, productSubtotal) => {
  if (!discount?.code || productSubtotal <= 0) return 0;
  const min = Number(discount.minOrderValue) || 0;
  if (productSubtotal < min) return 0;
  const amount = discount.percent
    ? (productSubtotal * Number(discount.percent)) / 100
    : Number(discount.amount) || 0;
  return Math.min(Math.max(0, amount), productSubtotal);
};

export const isDiscountActive = (discount, productSubtotal) => getDiscountAmount(discount, productSubtotal) > 0;
