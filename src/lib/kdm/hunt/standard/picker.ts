export function getDigit(card: number, place: number) {
  return place === 10 ? Math.floor(card / 10) : card % 10;
}

export function selectDigit(card: number, place: number, digit: number) {
  return place === 10 ? digit * 10 + getDigit(card, 1) : getDigit(card, 10) * 10 + digit;
}
