export const REFERRAL_PERCENT_OFF = 15;
export const REFERRAL_CODE_DAYS = 30;
export const REFERRAL_CREDIT_CENTS = 1000;
const REFERRAL_MINIMUM_CENTS = 3000;
const REFERRAL_YEARLY_LIMIT = 10;

export const REFERRAL_MINIMUM = `$${REFERRAL_MINIMUM_CENTS / 100}`;

export const REFERRAL_CREDIT = `$${REFERRAL_CREDIT_CENTS / 100}`;
export const REFERRAL_TERMS = `Your credit arrives once your friend's first order is delivered, if they spend ${REFERRAL_MINIMUM} or more on products after the discount. Refunded orders don't count. You can earn up to ${REFERRAL_YEARLY_LIMIT} credits a year, and each one lasts 12 months.`;
