/** Paden in de privé bucket `media`: altijd onder de map van de gebruiker. */
export const MEDIA_BUCKET = 'media';
export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function mediaPath(userId: string, folder: 'journal' | 'board', type: string): string {
  const id = globalThis.crypto.randomUUID();
  return `${userId}/${folder}/${id}.${EXT[type] ?? 'jpg'}`;
}

/** Hoort dit pad bij deze gebruiker? Zo wis of toon je nooit iemand anders zijn foto. */
export function ownsMediaPath(userId: string, path: string | null | undefined): path is string {
  return typeof path === 'string' && path.startsWith(`${userId}/`) && !path.includes('..') && path.length <= 300;
}
