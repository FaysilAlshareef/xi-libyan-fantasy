const PROXIED = /^https:\/\/(resources\.premierleague\.com|fantasy\.premierleague\.com|upload\.wikimedia\.org)\//;

/** Badges and shirts from FPL's and Wikipedia's servers through ours, so a part of a page can be saved as a picture. */
export const proxied = (url: string | null | undefined) =>
  url && PROXIED.test(url) ? `/api/img?u=${encodeURIComponent(url)}` : url ?? null;

/**
 * Image props for something that can be saved as a picture: the browser loads the image straight
 * from its source (no load on our small server), and the saver swaps in our copy (`data-shot`) only
 * while it takes the picture, since those servers don't allow other sites to read their images.
 */
export const shotImg = (url: string | null | undefined) =>
  url ? { src: url, ...(PROXIED.test(url) ? { "data-shot": proxied(url)! } : {}) } : null;
