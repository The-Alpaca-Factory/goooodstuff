// Text that more than one screen area shows.
const common = {
  openMenu: 'Open menu',
  myProfile: 'My Profile',
  signIn: 'Sign In',
  signInOrCreate: 'Sign In / Create Account',
  signedOut: 'Signed out',
  retry: 'Retry',
  syncFailed: 'Could not sync profile changes — please retry',
  category: {
    Craft: 'Craft',
    Food: 'Food',
    Culture: 'Culture',
    Wellness: 'Wellness',
    Outdoor: 'Outdoor',
    Social: 'Social',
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
  welcome: {
    start: 'GET THE GOOOODSTUFF',
    logIn: 'LOG IN',
    continueAsGuest: 'Continue as guest',
  },
  loading: 'Loading...',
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
} as const;

export default common;
