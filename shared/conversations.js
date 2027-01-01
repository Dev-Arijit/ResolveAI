// A guard against accidental disclosure, not a complete secret scanner.
export const secretWarning = 'Remove passwords, codes and keys before sending.'
export function looksSensitive(text) {
  return /\b(?:password|passcode|otp|api[_ -]?key|token|secret)\s*(?:is\b|[:=])\s*\S+|\b(?:Bearer\s+\S{10,}|AIza[\w-]{30,}|AQ\.[\w-]{25,}|sk-[\w-]{20,}|otp\s+\d{4,})/i.test(
    text,
  )
}
