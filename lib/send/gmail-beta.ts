// Google has not verified the app's gmail.send scope yet. Until it does,
// people see Google's "Google hasn't verified this app" screen when they
// connect, and the app is capped at 100 Gmail users. Set this to false the
// day verification lands: the Beta badges and the warning line go away.
export const GMAIL_SENDING_BETA = true;

/** The one honest line shown next to every Beta badge. */
export const GMAIL_BETA_NOTE =
  "Google shows a warning screen while we finish their review.";
