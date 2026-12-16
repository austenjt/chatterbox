/** Files people may attach. Anything else, including HTML and SVG, is refused. */
type Check = (b: Uint8Array) => boolean;

const starts = (...sig: number[]): Check => (b) => sig.every((x, i) => b[i] === x);
const ascii = (at: number, text: string): Check => (b) => [...text].every((ch, i) => b[at + i] === ch.charCodeAt(0));

const jpeg = starts(0xff, 0xd8, 0xff);
const png = starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const gif = ascii(0, 'GIF8');
const webp: Check = (b) => ascii(0, 'RIFF')(b) && ascii(8, 'WEBP')(b);
const pdf = ascii(0, '%PDF-');
const zip = starts(0x50, 0x4b, 0x03, 0x04);
/** Older Office files (.doc, .xls, .ppt). */
const ole = starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const mp3: Check = (b) => ascii(0, 'ID3')(b) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
const m4a = ascii(4, 'ftyp');
/** Readable UTF-8 with no NUL bytes, judged on the start of the file. */
const text: Check = (b) => {
  const head = b.subarray(0, 4096);
  if (head.includes(0)) return false;
  try {
    // A multi-byte character cut at the edge is not an error.
    new TextDecoder('utf-8', { fatal: true }).decode(head.length === 4096 ? head.subarray(0, 4090) : head);
    return true;
  } catch {
    return false;
  }
};

export interface FileType {
  contentType: string;
  /** Shown in the page rather than downloaded. */
  inline: boolean;
  check: Check;
}

const image = (contentType: string, check: Check): FileType => ({ contentType, inline: true, check });
const download = (contentType: string, check: Check): FileType => ({ contentType, inline: false, check });
const office = 'application/vnd.openxmlformats-officedocument';

export const FILE_TYPES: Record<string, FileType> = {
  jpg: image('image/jpeg', jpeg),
  jpeg: image('image/jpeg', jpeg),
  png: image('image/png', png),
  gif: image('image/gif', gif),
  webp: image('image/webp', webp),
  pdf: download('application/pdf', pdf),
  txt: download('text/plain; charset=utf-8', text),
  csv: download('text/csv; charset=utf-8', text),
  doc: download('application/msword', ole),
  docx: download(`${office}.wordprocessingml.document`, zip),
  xls: download('application/vnd.ms-excel', ole),
  xlsx: download(`${office}.spreadsheetml.sheet`, zip),
  ppt: download('application/vnd.ms-powerpoint', ole),
  pptx: download(`${office}.presentationml.presentation`, zip),
  mp3: download('audio/mpeg', mp3),
  m4a: download('audio/mp4', m4a),
  zip: download('application/zip', zip),
};

/** Types a browser can show safely by itself: images and PDF. Never HTML or SVG, which could run script. */
export const opensInBrowser = (contentType: string) => /^image\/(jpeg|png|gif|webp)$/.test(contentType) || contentType === 'application/pdf';

export const extensionOf = (name: string) => /\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toLowerCase() ?? '';

/** The type a file is stored as, decided by its name and its first bytes, never by what the browser said. */
export function fileType(name: string, data: Uint8Array): FileType | undefined {
  const type = FILE_TYPES[extensionOf(name)];
  return type && type.check(data) ? type : undefined;
}

/** A header value that names the file for the browser, safe for any characters in the name. */
export function disposition(name: string, inline: boolean) {
  const plain = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
}
