// Format North American numbers without discarding international,
// extension-bearing or otherwise unrecognized legacy values.
function digitsForNorthAmericanPhone(value: string): string | null {
  const clean = value.trim();
  if (!/^\+?[0-9\s().-]+$/.test(clean)) return null;
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 11 && digits.charAt(0) === '1') return digits.slice(1);
  return digits.length === 10 && clean.charAt(0) !== '+' ? digits : null;
}
export function formatMainPhone(value: string) {
  const digits = digitsForNorthAmericanPhone(value);
  return digits ? '('+digits.slice(0,3)+') '+digits.slice(3,6)+'-'+digits.slice(6) : value;
}
export function formatMainPhoneInput(value: string) {
  const complete = digitsForNorthAmericanPhone(value);
  if (complete) return formatMainPhone(complete);
  if (!value) return '';
  // Don't truncate or mangle pasted nonstandard numbers; the backend
  // validates new/changed numbers and preserves existing legacy values.
  if (!/^[0-9\s().-]*$/.test(value)) return value;
  const digits=value.replace(/\D/g,'');
  if (digits.length > 10) return value;
  if (digits.length<=3) return digits;
  if (digits.length<=6) return '('+digits.slice(0,3)+') '+digits.slice(3);
  return '('+digits.slice(0,3)+') '+digits.slice(3,6)+'-'+digits.slice(6);
}
