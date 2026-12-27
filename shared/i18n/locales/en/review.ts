const review = {
  title: 'Write a Review',
  subtitle: 'Share your verified experience with future guests',
  rating: {
    '1': 'Needs work',
    '2': 'Fair',
    '3': 'Good',
    '4': 'Great',
    '5': 'Loved it',
  },
  starsLabel: 'Select your star rating',
  rate: 'Rate {{count}} out of 5 stars',
  commentLabel: 'Review comment (optional)',
  commentPlaceholder:
    'What stood out about the host, vibe, or what you made? (optional)',
  submitting: 'SUBMITTING...',
  submit: 'SUBMIT REVIEW',
  thanks: 'Thank you for your review!',
  error: {
    general: 'Could not submit your review. Please try again.',
    unavailable: 'Reviews are not available right now.',
    pickRating: 'Please select a star rating from 1 to 5.',
    ratingRange: 'Please choose a rating between 1 and 5 stars.',
    ratingDb: 'Rating must be between 1 and 5 stars',
    auth: 'Authentication required to submit a review',
    tooLong: 'Review comment must be 2000 characters or fewer',
    listingMissing: 'Listing not found',
    already: 'You have already reviewed this listing',
    ownListing: 'You cannot review your own listing',
    notCheckedIn:
      'The Host has to check you in before you can review this listing',
    notEligible: 'Only guests who have checked in can review this listing',
    notCreated: 'Review could not be created.',
    sessionNotEnded: 'The review opens after the Session ends',
    sessionCancelled:
      'The Host cancelled this Session, so it cannot be reviewed',
  },
} as const;

export default review;
