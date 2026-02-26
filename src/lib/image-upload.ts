const IMAGE_MIME_TO_EXTENSION = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
} as const;

export type SupportedImageMime = keyof typeof IMAGE_MIME_TO_EXTENSION;

export const supportedImageMimes = Object.keys(IMAGE_MIME_TO_EXTENSION) as SupportedImageMime[];

const startsWith = (buffer: Buffer, bytes: number[]) =>
  bytes.every((value, index) => buffer[index] === value);

export const detectImageMimeFromBuffer = (buffer: Buffer): SupportedImageMime | null => {
  if (buffer.length >= 8 && startsWith(buffer, [0x89, 0x50, 0x4e, 0x47])) {
    return 'image/png';
  }

  if (buffer.length >= 3 && startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  if (
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buffer.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return 'image/gif';
  }

  return null;
};

export const getImageExtension = (mime: SupportedImageMime) => IMAGE_MIME_TO_EXTENSION[mime];
