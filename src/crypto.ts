const encoder = new TextEncoder();
export const bytes = (text: string): Uint8Array<ArrayBuffer> => encoder.encode(text);
export const hex = (value: Uint8Array): string => Array.from(value, b => b.toString(16).padStart(2, '0')).join('');
export const randomHex = (length: number): string => hex(crypto.getRandomValues(new Uint8Array(length)));
export function fromHex(value: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})+$/.test(value)) throw new Error('Invalid hexadecimal value.');
  return Uint8Array.from(value.match(/../g)!, s => parseInt(s, 16));
}
export const digest = async (value: Uint8Array): Promise<string> => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(value))));
export async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new Uint8Array(fromHex(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(value))));
}
