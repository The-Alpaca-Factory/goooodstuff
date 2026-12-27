// Text that more than one screen area shows.
const common = {
  openMenu: 'Open menu',
  myProfile: 'My Profile',
  signIn: 'Sign In',
  signInOrCreate: 'Sign In / Create Account',
  signedOut: 'Signed out',
  retry: 'Retry',
  syncFailed: 'Could not sync profile changes — please retry',
  savedGone: 'This activity is no longer available.',
  savedSyncFailed: 'Could not update your saved activities — please retry',
  savedNotStored:
    'Could not update your saved activities. The browser storage is full or blocked.',
  savedUnconfirmed:
    'Your sign-in is not confirmed yet. Check your connection and try again.',
  category: {
    Craft: 'Craft',
    Food: 'Food',
    Culture: 'Culture',
    Wellness: 'Wellness',
    Outdoor: 'Outdoor',
    Social: 'Social',
    Kids: 'Kids',
    Other: 'Other',
  },
  // Keys are the stored neighborhood values.
  neighborhood: {
    Ari: 'Ari',
    'Phrom Phong': 'Phrom Phong',
    Thonglor: 'Thonglor',
    Sathorn: 'Sathorn',
    'Talad Noi': 'Talad Noi',
    'Bang Krachao': 'Bang Krachao',
    'Saphan Khwai': 'Saphan Khwai',
    'Phra Nakhon': 'Phra Nakhon',
  },
  loading: 'Loading...',
  notFoundPage: {
    title: 'Page not found',
    body: 'There is no page at this address.',
    back: 'Back to Discover',
  },
  justAMoment: 'Just a moment…',
  errors: {
    network: 'Check your connection and try again.',
    generic: 'Something went wrong. Please try again.',
  },
  cancellationPolicy: {
    free_24h: 'Free cancellation up to 24 hours before session start.',
    reschedule_48h:
      'No refund · Message your host at least 48 hours before the session to reschedule',
    non_refundable:
      'Non-refundable · contact your host directly via social media / Host Contact to arrange any cancellation or reschedule',
  },
  skillLevel: {
    'Beginner friendly': 'Beginner friendly',
    'All levels': 'All levels',
    Intermediate: 'Intermediate',
  },
  timeOfDay: {
    Morning: 'Morning',
    Afternoon: 'Afternoon',
    Evening: 'Evening',
  },
  offline: {
    title: "You're offline",
    load: {
      page: 'Connect to the internet to load this page.',
      listings: 'Connect to the internet to load listings.',
      listing: 'Connect to the internet to load this listing.',
      profile: 'Connect to the internet to load your profile.',
      bookings: 'Connect to the internet to load your bookings.',
      ticket: 'Connect to the internet to load your Ticket.',
    },
    reconnect: {
      changeSession: "You're offline. Reconnect to change a Session.",
      signIn: "You're offline. Reconnect to sign in.",
      connect: "You're offline. Reconnect to connect a sign-in method.",
      publish: "You're offline. Reconnect to save or publish.",
      uploadSlip: "You're offline. Reconnect to upload a slip.",
      cancel: "You're offline. Reconnect to cancel.",
      decide: "You're offline. Reconnect to approve or reject.",
      checkIn: "You're offline. Reconnect to check in, approve or reject.",
      confirmBooking: "You're offline. Reconnect to confirm your booking.",
      sendSlip: "You're offline. Reconnect to send your Transfer Slip.",
    },
    paused: "You're offline. Actions that need the internet are paused.",
    backOnline: 'Back online',
  },
  connectionFailed: {
    title: "Couldn't connect",
    body: 'Check your connection and try again.',
  },
  tryAgain: 'Try again',
  close: 'Close',
  back: 'Back',
  update: {
    available: 'New version available',
    otherTab: 'The app was updated in another tab',
    update: 'Update',
    reload: 'Reload',
  },
  consent: {
    label: 'Analytics consent',
    body: 'Help us improve Goooodstuff? We count which screens are used. We never send your name, contact details or payments.',
    decline: 'Decline',
    accept: 'Accept',
  },
  pageError: {
    title: 'Something went wrong loading this page',
    discover: 'Go to Discover',
  },
  qr: {
    failed: 'Could not load the QR image',
    loading: 'Loading QR image',
  },
  notifications: 'Notifications',
  notificationsUnread: 'Notifications, {{count}} unread',
  signedOutExpired: "You've been signed out. Please sign in again.",
  storageFull: 'Storage full — try smaller or fewer photos to save changes',
  onboardingSaveFailed: 'Could not save onboarding profile to Supabase',
  welcomeName: 'Welcome to GOOOODSTUFF, {{name}}!',
  illustration: {
    catRunning: 'Adventurous cat running with a backpack and red bandana',
    catOnHill: 'Adventurous cat standing on a hill waving a flag',
  },
} as const;

export default common;
