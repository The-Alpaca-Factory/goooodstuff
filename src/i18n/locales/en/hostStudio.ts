export default {
  profile: {
    title: 'Studio Profile',
    backToNotifications: 'Back to Notifications',
    loading: 'Loading your Host Studio...',
    loadFailedTitle: 'Could not load your Studio Profile',
    saveFailed: 'Could not update your Studio profile.',
    name: 'Studio name',
    namePlaceholder: 'e.g. Ari Clay Collective',
    bio: 'Studio bio',
    bioPlaceholder:
      'Share your Bangkok studio story, teaching approach, and neighborhood landmarks.',
    location: 'Default Workshop Location',
    locationHint:
      'Pre-fills new workshops so you do not have to re-enter your venue every time.',
    venue: 'Default venue / meeting point',
    venuePlaceholder: 'Ari Clay Studio, Soi Ari 4 (2 min from BTS Ari)',
    mapsLink: 'Default Google Maps link',
    mapsHint: 'Optional · Must be a valid https:// link.',
    note: 'Default arrival directions / note',
    notePlaceholder: '2nd floor above the matcha cafe, ring green gate',
    specialties: 'Custom specialties',
    specialtiesPlaceholder: 'e.g. Wheel Throwing, Glazing, Matcha',
    specialtiesHint: 'Separate multiple specialties with commas.',
    saving: 'SAVING...',
    save: 'SAVE STUDIO PROFILE',
  },
  backToStudio: 'Back to Host Studio',
  contact: {
    title: 'Booked-Guest Contact',
    badge: 'Tickets only',
    label: 'LINE OA, Instagram, or Thai phone',
    placeholder: 'e.g. @studio, instagram.com/studio, or 081-234-5678',
    hint: 'Only revealed to Guests on booked Tickets (for arrival help or ≥48h reschedule requests) — never shown on public Discover or Listing pages.',
  },
  area: {
    label: 'Primary neighborhood',
    group: 'Primary Bangkok neighborhood',
    other: 'Other',
    custom: 'Custom Bangkok neighborhood',
    customPlaceholder: 'Enter neighborhood (e.g. Ekkamai, Silom)',
  },
  categories: 'Teaching categories',
  verification: {
    sectionLabel: 'Host Verification status',
    title: 'Host Verification',
  },
  notice: {
    approved: {
      title: 'Verified Studio',
      description:
        'You can publish both free and paid workshops. Editing your Studio Profile keeps your Verified status.',
    },
    pending: {
      title: 'Verification in review',
      description:
        'Our team is reviewing your Studio. You can publish free workshops now while we check your details.',
      cta: 'View verification status',
    },
    rejected: {
      title: 'Verification needs updates',
      description:
        'Update your Studio details and submit verification again when you want to publish paid workshops.',
      cta: 'Resubmit verification',
    },
    unverified: {
      title: 'Unverified Studio',
      description:
        'You can publish free (฿0) workshops right away. Verify once when you are ready to host paid workshops.',
      cta: 'Verify Studio',
    },
  },
  verify: {
    submitFailed: 'Could not submit verification request. Please try again.',
    submitted: 'Studio submitted for Host Verification',
    loading: 'Loading your Studio...',
    signInTitle: 'Sign in to verify your Studio',
    signInBody:
      'Sign in to submit your Studio link for one-time Host Verification and unlock paid workshops.',
    loadFailedTitle: 'Could not load your Studio',
    onboardingBody:
      'Create your Studio profile before submitting a link for Host Verification.',
    reviewLabel: 'Verification review in progress',
    reviewTitle: 'Review in progress',
    reviewBody:
      'Our team is reviewing your Studio submission. You can still draft workshops and publish free (฿0) workshops while you wait.',
    submittedLink: 'Submitted Studio link',
    submittedFallback: 'Submitted',
    yourNote: 'Your note for reviewers',
    summaryLabel: 'Studio summary',
    editStudio: 'Edit Studio',
    noBio: 'No studio bio added yet.',
    formLabel: 'Studio verification form',
    needsUpdates: 'Verification needs updates',
    needsUpdatesBody:
      'Please review your Studio link and details, then submit again.',
    resubmitTitle: 'Update & resubmit for verification',
    getVerifiedTitle: 'Get verified to host paid workshops',
    intro:
      'Free (฿0) workshops are already unlocked. Share your active Studio social page, website, or Google Maps link for one-time approval to publish paid workshops.',
    contact: 'Phone number or LINE ID',
    contactPlaceholder: 'e.g. 081-234-5678 or @yourstudio',
    contactHint:
      'Optional if already on your profile. Used only if our team needs to confirm Studio details.',
    link: 'Studio link',
    linkHint:
      'Instagram, Facebook, website, or Google Maps URL starting with http:// or https://',
    note: 'Note for reviewers (optional)',
    notePlaceholder:
      'Share anything helpful, such as your teaching background, studio landmark, or website details...',
    submitting: 'SUBMITTING...',
    resubmit: 'RESUBMIT FOR VERIFICATION',
    submit: 'SUBMIT FOR VERIFICATION',
    bangkok: 'Bangkok',
  },
  verified: {
    label: 'Verified Studio status',
    badge: 'Verified Studio',
    title: 'Paid & free workshops unlocked',
    body: 'Your Studio has passed one-time Host Verification. You can publish both paid and free workshops live on Discover.',
    on: 'Verified {{date}}',
    create: 'CREATE A WORKSHOP',
  },
} as const;
