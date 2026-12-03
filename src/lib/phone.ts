import { parseDigits, parsePhoneNumberFromString } from "libphonenumber-js/max";

export function parseValidatedPhone(value: unknown) {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const phone = parsePhoneNumberFromString(input, { defaultCountry: "IN", extract: false });
  if (!phone || phone.ext || phone.isNonGeographic() || !phone.isValid()) return null;

  if (phone.country === "IN") {
    const national = phone.nationalNumber;
    // Check the submitted digits too, since parsing can remove a trunk prefix.
    const expected = /^[+＋]/.test(input) ? `91${national}` : national;
    if (!/^[6-9]\d{9}$/.test(national) || parseDigits(input) !== expected) return null;
  }
  return phone;
}
