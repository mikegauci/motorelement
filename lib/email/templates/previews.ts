import { siteUrl } from '../layout'
import { renderFirstOrderEmail } from '../sendFirstOrderCode'
import {
  renderCheckoutRecoveryEmail,
  renderFirstOrderReminderEmail,
  renderReviewRequestEmail,
  renderReviewRewardEmail,
  renderSavedDesignEmail,
  renderWinBackEmail,
} from './marketingEmails'
import { renderReferralInviteEmail, renderReferralOfferEmail, renderReferralRewardEmail } from './referralEmails'
import { renderGiftReminder, renderReminderConfirmation } from './giftReminderEmails'
import { addDays, utcDay } from '@/lib/giftReminders/dates'
import { REFERRAL_CODE_DAYS, REFERRAL_CREDIT_CENTS } from '@/lib/referrals/terms'
import { FIRST_ORDER_CODE_DAYS, FIRST_ORDER_PERCENT_OFF } from '@/lib/conversion/offer'
import { RECOVERY_PERCENT_OFF } from '@/lib/stripe/recoveryCode'
import { REVIEW_REWARD_PERCENT_OFF } from '@/lib/stripe/reviewRewardCode'
import { WIN_BACK_PERCENT_OFF } from '@/lib/stripe/winBackCode'

const DAY_MS = 24 * 60 * 60 * 1000

interface RenderedEmail {
  subject: string
  html: string
  text: string
}

interface EmailPreview {
  key: string
  label: string
  trigger: string
  render: () => RenderedEmail
}

function sample() {
  const site = siteUrl()
  const inDays = (days: number) => new Date(Date.now() + days * DAY_MS)
  return {
    site,
    inDays,
    unsubscribeUrl: `${site}/unsubscribe`,
    thumbnailUrl: `${site}/brand-tee/original-center-white.png`,
    code: (percentOff: number, days: number) => ({ code: 'SAMPLE-CODE', percentOff, expiresAt: inDays(days) }),
  }
}

function checkoutRecovery(step: 1 | 2) {
  const s = sample()
  return renderCheckoutRecoveryEmail({
    step,
    items: [{ name: 'Custom car tee', size: 'L', color: 'Black', quantity: 1, thumbnailUrl: s.thumbnailUrl }],
    recoveryUrl: `${s.site}/cart`,
    code: step === 2 ? s.code(RECOVERY_PERCENT_OFF, 7) : null,
    unsubscribeUrl: s.unsubscribeUrl,
  })
}

function savedDesign(step: 1 | 2) {
  const s = sample()
  return renderSavedDesignEmail({
    step,
    productName: 'Custom car tee',
    mockupUrl: s.thumbnailUrl,
    designUrl: `${s.site}/shop`,
    linkExpiresAt: s.inDays(30),
    code: step === 2 ? s.code(RECOVERY_PERCENT_OFF, 7) : null,
    unsubscribeUrl: s.unsubscribeUrl,
  })
}

function firstOrderReminder(step: 1 | 2) {
  const s = sample()
  return renderFirstOrderReminderEmail({
    step,
    code: 'SAMPLE-CODE',
    expiresAt: s.inDays(step === 1 ? FIRST_ORDER_CODE_DAYS - 3 : 3),
    unsubscribeUrl: s.unsubscribeUrl,
  })
}

function giftReminder(daysLeft: 21 | 10) {
  return renderGiftReminder({
    date: { occasion: 'birthday', label: "Dad's birthday" },
    occursOn: addDays(utcDay(Date.now()), daysLeft),
    daysLeft,
    early: daysLeft === 21,
    giftCards: true,
    manageUrl: `${siteUrl()}/gifts/reminders`,
  })
}

export const EMAIL_PREVIEWS: EmailPreview[] = [
  {
    key: 'popup_code',
    label: `${FIRST_ORDER_PERCENT_OFF}% popup code`,
    trigger: 'Sent straight away when someone signs up through the first-order popup.',
    render: () => renderFirstOrderEmail({ to: 'preview@example.com', code: 'SAMPLE-CODE', expiresAt: sample().inDays(FIRST_ORDER_CODE_DAYS) }),
  },
  {
    key: 'first_order_reminder-1',
    label: 'Popup code reminder 1',
    trigger: 'Three days after a popup signup, if the code has not been used.',
    render: () => firstOrderReminder(1),
  },
  {
    key: 'first_order_reminder-2',
    label: 'Popup code reminder 2',
    trigger: 'Three days before the popup code expires, if it has not been used.',
    render: () => firstOrderReminder(2),
  },
  {
    key: 'checkout_recovery-1',
    label: 'Abandoned checkout 1',
    trigger: 'One hour after a checkout is started but not paid.',
    render: () => checkoutRecovery(1),
  },
  {
    key: 'checkout_recovery-2',
    label: 'Abandoned checkout 2',
    trigger: `24 hours after an unpaid checkout, with a ${RECOVERY_PERCENT_OFF}% code.`,
    render: () => checkoutRecovery(2),
  },
  {
    key: 'saved_design-1',
    label: 'Saved design',
    trigger: 'When a customer saves a design to come back to.',
    render: () => savedDesign(1),
  },
  {
    key: 'saved_design-2',
    label: 'Saved design reminder',
    trigger: `24 hours after saving a design that has not been ordered, with a ${RECOVERY_PERCENT_OFF}% code.`,
    render: () => savedDesign(2),
  },
  {
    key: 'review_request',
    label: 'Review request',
    trigger: `Three days after delivery (or ten after shipping). Offers ${REVIEW_REWARD_PERCENT_OFF}% off for a review.`,
    render: () => {
      const s = sample()
      return renderReviewRequestEmail({
        firstName: 'Alex',
        productName: 'Custom car tee',
        thumbnailUrl: s.thumbnailUrl,
        reviewUrl: `${s.site}/review`,
        shareUrl: `${s.site}/share`,
        rewardPercentOff: REVIEW_REWARD_PERCENT_OFF,
        unsubscribeUrl: s.unsubscribeUrl,
      })
    },
  },
  {
    key: 'review_reward',
    label: 'Review reward',
    trigger: 'Right after a customer leaves a review.',
    render: () => {
      const s = sample()
      return renderReviewRewardEmail({
        firstName: 'Alex',
        code: s.code(REVIEW_REWARD_PERCENT_OFF, 60),
        unsubscribeUrl: s.unsubscribeUrl,
      })
    },
  },
  {
    key: 'win_back',
    label: 'Win-back',
    trigger: `75 days after a customer's last paid order, with a ${WIN_BACK_PERCENT_OFF}% code.`,
    render: () => {
      const s = sample()
      return renderWinBackEmail({
        firstName: 'Alex',
        productName: 'Custom car tee',
        thumbnailUrl: s.thumbnailUrl,
        code: s.code(WIN_BACK_PERCENT_OFF, 14),
        unsubscribeUrl: s.unsubscribeUrl,
      })
    },
  },
  {
    key: 'referral_offer',
    label: 'Referral code for a friend',
    trigger: 'When a friend enters their email on a referral link page.',
    render: () => {
      const s = sample()
      return renderReferralOfferEmail({
        code: 'SAMPLE-CODE',
        expiresAt: s.inDays(REFERRAL_CODE_DAYS),
        unsubscribeUrl: s.unsubscribeUrl,
      })
    },
  },
  {
    key: 'referral_reward',
    label: 'Referral credit',
    trigger: "When a referred friend's first order is delivered.",
    render: () => {
      const s = sample()
      return renderReferralRewardEmail({
        code: 'SAMP-LECO-DEXX-XXXX',
        amount: REFERRAL_CREDIT_CENTS,
        expiresAt: s.inDays(365),
        unsubscribeUrl: s.unsubscribeUrl,
      })
    },
  },
  {
    key: 'referral_invite',
    label: 'Refer a friend invite',
    trigger: 'Seven days after delivery, once per customer, while Refer a friend is on.',
    render: () => {
      const s = sample()
      return renderReferralInviteEmail({
        firstName: 'Alex',
        url: `${s.site}/r/ABCDEFGH`,
        unsubscribeUrl: s.unsubscribeUrl,
      })
    },
  },
  {
    key: 'gift_reminder_confirmation',
    label: 'Gift reminder confirmation',
    trigger: 'Sent when someone signs up for gift reminders. No reminder goes out until they confirm.',
    render: () => renderReminderConfirmation({ url: `${siteUrl()}/gifts/reminders`, pending: true }),
  },
  {
    key: 'gift_reminder_early',
    label: 'Gift reminder, 21 days before',
    trigger: 'Sent 21 days before each confirmed date, every year.',
    render: () => giftReminder(21),
  },
  {
    key: 'gift_reminder_late',
    label: 'Gift reminder, 10 days before',
    trigger: 'Sent 10 days before each confirmed date, every year.',
    render: () => giftReminder(10),
  },
]

export function findEmailPreview(key: string) {
  return EMAIL_PREVIEWS.find((preview) => preview.key === key) ?? null
}
