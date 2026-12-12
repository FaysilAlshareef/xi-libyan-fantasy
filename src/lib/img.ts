/** Badges and shirts from FPL's and Wikipedia's servers go through ours, so a part of a page can be saved as a picture. */
export const proxied = (url: string | null | undefined) =>
  url && /^https:\/\/(resources\.premierleague\.com|fantasy\.premierleague\.com|upload\.wikimedia\.org)\//.test(url) ? `/api/img?u=${encodeURIComponent(url)}` : url ?? null;
