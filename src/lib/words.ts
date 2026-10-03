const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES = ["", "Thousand", "Million", "Billion", "Trillion"];

function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
    if (n) parts.push("And");
  }
  if (n >= 20) parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
  else if (n > 0) parts.push(ONES[n]);
  return parts.join(" ");
}

export function integerToWords(n: number): string {
  if (n === 0) return "Zero";
  const groups: string[] = [];
  let i = 0;
  while (n > 0) {
    const g = n % 1000;
    if (g) groups.unshift(`${below1000(g)}${SCALES[i] ? " " + SCALES[i] : ""}`);
    n = Math.floor(n / 1000);
    i++;
  }
  return groups.join(" ");
}

/** "Ringgit Malaysia One Thousand Two Hundred and Fifty Cents Fifty Only" */
export function ringgitToWords(amount: number): string {
  const cents = Math.round(Math.abs(amount) * 100);
  const rm = Math.floor(cents / 100);
  const sen = cents % 100;
  const parts = ["Ringgit Malaysia"];
  if (rm > 0 || sen === 0) parts.push(integerToWords(rm));
  if (sen > 0) parts.push(`${rm > 0 ? "And " : ""}Cents ${integerToWords(sen)}`);
  parts.push("Only");
  return parts.join(" ");
}
