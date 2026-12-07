// RFC 5545 counts UTF-8 octets, including the continuation space.
const utf8 = new TextEncoder();

function fold(line: string) {
  if (/[\r\n]/.test(line)) throw new Error("Calendar content lines must not include raw line breaks");
  const parts: string[] = [];
  let part = "";
  let bytes = 0;
  for (const character of line) {
    const width = utf8.encode(character).length;
    if (bytes + width > 75) {
      parts.push(part);
      part = " ";
      bytes = 1;
    }
    part += character;
    bytes += width;
  }
  parts.push(part);
  return parts.join("\r\n");
}

export const calendarLines = (lines: readonly string[]) => lines.map(fold).join("\r\n") + "\r\n";

export function calendarFile(product: string, events: readonly string[][]) {
  return calendarLines([
    "BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//Aetherra//${product}//EN`, "CALSCALE:GREGORIAN",
    ...events.flat(), "END:VCALENDAR",
  ]);
}

export const calendarUtc = (date: Date) => date.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
export const calendarText = (value: string) => value.replace(/[\\;,]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");
