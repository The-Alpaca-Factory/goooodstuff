export default {
  card: {
    draft: 'Draft',
    published: 'Published',
    pendingSlips_one: '{{count}} pending slip',
    pendingSlips_other: '{{count}} pending slips',
    overdue: 'Overdue (>12h)',
    booked_one: '{{count}} guest booked',
    booked_other: '{{count}} guests booked',
    checkedIn: '{{count}} checked in',
    guestList: 'Guest List',
    edit: 'Edit',
    publish: 'Publish',
    publishNamed: 'Publish {{title}}',
    viewListing: 'View listing',
    duplicate: 'Duplicate',
    duplicating: 'Duplicating…',
    duplicateNamed: 'Duplicate {{title}}',
    delete: 'Delete',
    deleteNamed: 'Delete {{title}}',
    policyReschedule: 'Reschedule ≥48h',
    policyNonRefundable: 'Non-refundable',
    policyFree24: '24h free cancel',
    promptPay: 'PromptPay QR',
    shareScheduleNamed: 'Share the schedule of {{title}}',
  },
  delete: {
    dialog: 'Delete workshop confirmation',
    title: 'Delete this workshop?',
    removedStudio:
      '<b>{{title}}</b> in {{neighborhood}} ({{price}}) will be permanently removed from Host Studio.',
    removedDiscover:
      '<b>{{title}}</b> in {{neighborhood}} ({{price}}) will be permanently removed from Host Studio and Discover.',
    blockedTitle: 'You cannot delete this workshop yet',
    blockedPending_one:
      '{{count}} booking waits for verification. Approve or reject it first.',
    blockedPending_other:
      '{{count}} bookings wait for verification. Approve or reject them first.',
    blockedRefund_one:
      'You owe {{count}} refund. Send it and mark it refunded first.',
    blockedRefund_other:
      'You owe {{count}} refunds. Send them and mark them refunded first.',
    blockedUpcoming_one:
      '{{count}} confirmed booking is for a session that has not ended.',
    blockedUpcoming_other:
      '{{count}} confirmed bookings are for sessions that have not ended.',
    undoneDraft:
      'This action cannot be undone. Your draft workshop and saved details will be permanently deleted.',
    undonePublished:
      'This action cannot be undone. This published workshop and its sessions will be removed. Guests keep their past bookings and tickets.',
    confirm: 'DELETE WORKSHOP',
    keep: 'KEEP WORKSHOP',
  },
  linkCopied: 'Link copied',
  copyToShare: 'Copy this link to share:',
  completeStep: 'Complete Step {{step}}',
  publishFailed: 'Unable to publish workshop.',
  publishedToDiscover: 'Workshop published to Discover',
  duplicateFailed: 'Unable to duplicate workshop.',
  deleted: 'Workshop deleted',
  deleteFailed: 'Unable to delete workshop.',
  tabs: {
    all: 'All',
    published: 'Published',
    drafts: 'Drafts',
  },
  openMenu: 'Open menu',
  title: 'Host Studio',
  new: 'New',
  bangkok: 'Bangkok',
  studioLine: '{{neighborhood}} · Studio Profile',
  setUpStudio: 'Set up your Studio Profile',
  pushTitle: 'Know when a Guest books',
  pushText:
    'Get a message on this phone for new bookings. Turn it off any time in your Profile.',
  loading: 'Loading your Host Studio...',
  filterLabel: 'Filter host workshops by status',
  noPublished: 'No published workshops',
  noDraft: 'No draft workshops',
  noPublishedBody: 'Publish a draft or create a new workshop to go live.',
  noDraftBody: 'All your workshops are currently published on Discover.',
  showAll: 'Show all workshops',
  loadFailed: 'Could not load your workshops. Please try again.',
} as const;
