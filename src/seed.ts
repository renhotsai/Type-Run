const PARAM = "seed";
const MAX_SEED = 0xffffffff;

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/** The seed in a shared link, or null when there is none or it isn't valid. */
export function seedFromUrl(url: string): number | null {
  const text = new URL(url).searchParams.get(PARAM);
  if (!text || !/^[0-9a-z]{1,7}$/i.test(text)) return null;
  const seed = parseInt(text, 36);
  return seed <= MAX_SEED ? seed : null;
}

export function urlWithSeed(url: string, seed: number): string {
  const out = new URL(url);
  out.searchParams.set(PARAM, seed.toString(36));
  return out.href;
}

export function urlWithoutSeed(url: string): string {
  const out = new URL(url);
  out.searchParams.delete(PARAM);
  return out.href;
}
