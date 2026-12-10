/** Normalizes a Brazilian WhatsApp number to digits only with the 55 country code. */
export function normalizeWhatsapp(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function isValidBrazilianWhatsapp(input: string): boolean {
  const digits = normalizeWhatsapp(input);
  // * 55 + area code (2) + number (8 or 9 digits)
  return /^55\d{2}9?\d{8}$/.test(digits);
}
