/**
 * The clock, read apart so a page body stays free of impure calls. Call it only after the page has
 * read the request (session, search params), as Cache Components asks for time-dependent values.
 */
export const currentTime = () => Date.now();
