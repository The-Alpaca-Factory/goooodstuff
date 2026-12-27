// The Platform Admin's Host Verification screen.
const admin = {
  title: 'Host Verification',
  back: 'Back to Discover',
  refresh: 'Refresh applications',
  checkingPermissions: 'Checking admin permissions...',
  loading: 'Loading Studio applications...',
  filterLabel: 'Filter Studio applications by verification status',
  status: {
    unverified: 'Unverified',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
  },
  empty: {
    pendingTitle: 'No pending studios',
    pendingBody:
      'You are all caught up — no Studios are waiting for Host Verification.',
    approvedTitle: 'No approved studios',
    approvedBody: 'Approved Studios will appear here once verified.',
    rejectedTitle: 'No rejected studios',
    rejectedBody:
      'Rejected Studio applications with feedback notes will appear here.',
  },
  restricted: {
    badge: 'ADMIN ONLY',
    title: 'Access Restricted',
    signedOut:
      'Please sign in with a platform admin account to review pending Studio applications.',
    notAdmin:
      'Your account does not have platform admin access to review Studio applications.',
    signIn: 'Sign in with admin account',
  },
  card: {
    drafts_one: '{{count}} draft',
    drafts_other: '{{count}} drafts',
    unnamedHost: 'Unnamed Host',
    noEmail: 'No email on profile',
    noContact: 'No Thai phone or LINE ID',
    noBio: 'No studio bio provided yet.',
    invalidLink: 'Invalid or unsafe Studio link',
    hostNote: 'Host note',
    rejectionNote: 'Rejection note',
    rejectionPlaceholder:
      'Explain what the Host should update (e.g. add studio bio or Bangkok neighborhood details)...',
    verified: 'Verified {{date}}',
    approve: 'Approve',
    reject: 'Reject',
    cancel: 'Cancel',
    confirmReject: 'Confirm Reject',
    offline: "You're offline. Reconnect to approve or reject.",
  },
  toast: {
    approved: 'Approved "{{name}}"',
    rejected: 'Rejected "{{name}}" with note',
    emailFailed: 'Saved, but the email to the Host was not sent.',
  },
  error: {
    noteRequired:
      'Please enter a short note explaining what the Host should update.',
    signInRequired: 'Authentication required.',
    adminRequired: 'Forbidden: platform admin access required.',
    approveForbidden:
      'Forbidden: only platform admins can approve studios (or studio not found).',
    rejectForbidden:
      'Forbidden: only platform admins can reject studios (or studio not found).',
    statusForbidden:
      'Forbidden: only platform admins can update studio verification status',
    network: 'Could not connect. Check your connection and try again.',
    loadFailed: 'Could not load Studio applications. Please try again.',
    approveFailed: 'Could not approve Studio',
    rejectFailed: 'Could not reject Studio.',
  },
} as const;

export default admin;
