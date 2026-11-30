// Server logging. Every line goes through maskPhoneNumbers first, so a phone
// number reaches a log only as a Masked_Number: every digit but the last two
// replaced by `*` (safety.md, call-engine Req 4.10).

// A run of 8 or more digits, optionally after `+`, with spaces, dots, hyphens
// or parentheses between them.
const NUMBER_LIKE = /\+?\(?\d(?:[\s().-]*\d){7,}/g;

export function maskNumber(number: string): string {
  let digitsLeft = (number.match(/\d/g) ?? []).length;
  return number.replace(/\d/g, (digit) => (digitsLeft-- > 2 ? '*' : digit));
}

export function maskPhoneNumbers(text: string): string {
  return text.replace(NUMBER_LIKE, (match) => maskNumber(match));
}

export type LogSink = (line: string) => void;

export interface Logger {
  info(message: string, fields?: Readonly<Record<string, unknown>>): void;
  warn(message: string, fields?: Readonly<Record<string, unknown>>): void;
}

export function createLogger(sink: LogSink = (line) => console.log(line)): Logger {
  const write = (level: string, message: string, fields?: Readonly<Record<string, unknown>>): void => {
    const extra = fields === undefined ? '' : ` ${JSON.stringify(fields)}`;
    // The timestamp is added after masking: its date would look like a number.
    sink(`${new Date().toISOString()} ${level} ${maskPhoneNumbers(`${message}${extra}`)}`);
  };
  return {
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
  };
}
