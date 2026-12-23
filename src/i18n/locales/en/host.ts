export default {
  studioProfileSaved: 'Studio profile saved',
  status: {
    approved: 'Approved',
    rejected: 'Rejected',
    unverified: 'Unverified',
    pending: 'Pending',
  },
  signIn: 'SIGN IN',
  backToStudio: 'BACK TO HOST STUDIO',
  closeModal: 'Close modal',
  close: 'Close',
  retry: 'Retry',
  cancel: 'Cancel',
  workshopNotFound: 'Workshop not found',
  offline: {
    save: "You're offline. Reconnect to save or publish.",
    guests: "You're offline. Reconnect to check in, approve or reject.",
    session: "You're offline. Reconnect to change a Session.",
  },
  notice: {
    optional:
      'Hosting paid workshops? Verify your Studio to unlock paid listings — free (฿0) workshops can be published anytime.',
    verifyStudio: 'Verify your Studio',
    pending:
      'Host Verification pending — you can publish free (฿0) workshops now. Paid (> ฿0) workshops unlock after approval.',
    viewStatus: 'View verification status',
    needsUpdates: 'Host Verification needs updates',
    rejectedBody:
      'You can publish free (฿0) workshops now. Paid (> ฿0) workshops unlock after approval.',
    updateDetails: 'Update verification details',
    dismissError: 'Dismiss error',
  },
  prompt: {
    signInTitle: 'Sign in to manage your Studio',
    signInBody:
      'Sign in to draft workshops, manage sessions, and track guest bookings in Bangkok.',
    onboardingBadge: 'HOST ONBOARDING',
    onboardingTitle: 'Set up your Studio first',
    onboardingBody:
      'Tell us your Studio name and Bangkok neighborhood to start drafting workshops.',
    onboardingCta: 'START HOST ONBOARDING',
    firstTitle: 'Host your first workshop',
    firstBody:
      'Create a Bangkok experience and publish it live to Discover. Manage sessions and check in guests right from your phone.',
    createWorkshop: 'CREATE WORKSHOP',
    exploreDiscover: 'Explore Discover',
    crmBadge: 'HOST CRM',
  },
  duration: {
    mins: '{{count}} mins',
    hr: '1 hr',
    hrs: '{{count}} hrs',
  },
  policy: {
    nonRefundable: {
      label: 'Non-refundable',
      helper:
        'Bookings are non-refundable once confirmed. Any cancellation or reschedule is arranged directly between Host and Guest via social media or Host Contact.',
    },
    reschedule48h: {
      label: 'No refund · Reschedule ≥48h',
      helper:
        'Non-refundable. Guests can contact you at least 48 hours before session start to arrange a reschedule.',
    },
    free24h: {
      label: '24h Free Cancellation',
      helper: 'Guests can self-cancel up to 24 hours before session start.',
    },
  },
} as const;
