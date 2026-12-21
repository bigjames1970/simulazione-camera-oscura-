/**
 * Encoder TIFF 6.0 puro TypeScript (non compresso, little-endian 'II').
 * Supporta RGB 16-bit e scala di grigi 16-bit per export full-res lato client
 * senza dipendenze esterne.
 */

const TIFF_HEADER_SIZE = 8;
const IFD_ENTRY_SIZE = 12;

const TYPE_ASCII = 2;
const TYPE_SHORT = 3;
const TYPE_LONG = 4;
const TYPE_RATIONAL = 5;

const DEFAULT_SOFTWARE = 'Camera Oscura Digitale\0';
const DEFAULT_DPI = 300;

interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  /** Offset nel file o valore inline (4 byte little-endian). */
  value: number;
  isInline: boolean;
}

function writeShortInline(view: DataView, offset: number, val: number): void {
  view.setUint16(offset, val & 0xffff, true);
  view.setUint16(offset + 2, 0, true);
}

function encodeTiff16(
  width: number,
  height: number,
  samplesPerPixel: 1 | 3,
  pixels: Uint16Array,
  software: string = DEFAULT_SOFTWARE,
): Uint8Array {
  const safeW = Math.floor(width);
  const safeH = Math.floor(height);
  if (safeW <= 0 || safeH <= 0) {
    throw new Error(`Dimensioni TIFF non valide: ${width}x${height}`);
  }
  const expectedSamples = safeW * safeH * samplesPerPixel;
  if (pixels.length !== expectedSamples) {
    throw new Error(
      `Lunghezza buffer TIFF non valida: attesi ${expectedSamples} campioni, ricevuti ${pixels.length}.`,
    );
  }

  const swText = software.endsWith('\0') ? software : `${software}\0`;
  const swBytes = new Uint8Array(swText.length);
  for (let i = 0; i < swText.length; i++) {
    swBytes[i] = swText.charCodeAt(i) & 0x7f;
  }

  const isRgb = samplesPerPixel === 3;
  const entryCount = isRgb ? 14 : 13;
  const ifdOffset = TIFF_HEADER_SIZE;
  const ifdSize = 2 + entryCount * IFD_ENTRY_SIZE + 4;

  // Area dati extra dopo l'IFD (allineata a 4 byte)
  let extraOffset = ifdOffset + ifdSize;
  const bitsPerSampleOffset = isRgb ? extraOffset : 0;
  if (isRgb) {
    extraOffset += 6; // 3 x uint16
  }
  // Allinea a 4 byte per i RATIONAL
  if (extraOffset % 4 !== 0) {
    extraOffset += 4 - (extraOffset % 4);
  }
  const xResOffset = extraOffset;
  extraOffset += 8;
  const yResOffset = extraOffset;
  extraOffset += 8;
  const swOffset = extraOffset;
  extraOffset += swBytes.length;
  // Allinea i pixel a 2 byte
  if (extraOffset % 2 !== 0) {
    extraOffset += 1;
  }

  const pixelByteCount = expectedSamples * 2;
  const stripOffset = extraOffset;
  const totalBytes = stripOffset + pixelByteCount;

  const buffer = new ArrayBuffer(totalBytes);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // Header TIFF little-endian: 'II', magic 42, offset primo IFD = 8
  bytes[0] = 0x49; // 'I'
  bytes[1] = 0x49; // 'I'
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  // Entry IFD in ordine strettamente crescente per tag (specifica TIFF 6.0)
  const entries: IfdEntry[] = [
    { tag: 256, type: TYPE_LONG, count: 1, value: safeW, isInline: true }, // ImageWidth
    { tag: 257, type: TYPE_LONG, count: 1, value: safeH, isInline: true }, // ImageLength
    isRgb
      ? { tag: 258, type: TYPE_SHORT, count: 3, value: bitsPerSampleOffset, isInline: false }
      : { tag: 258, type: TYPE_SHORT, count: 1, value: 16, isInline: true }, // BitsPerSample
    { tag: 259, type: TYPE_SHORT, count: 1, value: 1, isInline: true }, // Compression = none
    { tag: 262, type: TYPE_SHORT, count: 1, value: isRgb ? 2 : 1, isInline: true }, // PhotometricInterpretation
    { tag: 273, type: TYPE_LONG, count: 1, value: stripOffset, isInline: true }, // StripOffsets
    { tag: 277, type: TYPE_SHORT, count: 1, value: samplesPerPixel, isInline: true }, // SamplesPerPixel
    { tag: 278, type: TYPE_LONG, count: 1, value: safeH, isInline: true }, // RowsPerStrip
    { tag: 279, type: TYPE_LONG, count: 1, value: pixelByteCount, isInline: true }, // StripByteCounts
    { tag: 282, type: TYPE_RATIONAL, count: 1, value: xResOffset, isInline: false }, // XResolution
    { tag: 283, type: TYPE_RATIONAL, count: 1, value: yResOffset, isInline: false }, // YResolution
  ];

  if (isRgb) {
    entries.push({ tag: 284, type: TYPE_SHORT, count: 1, value: 1, isInline: true }); // PlanarConfiguration = chunky
  }

  entries.push(
    { tag: 296, type: TYPE_SHORT, count: 1, value: 2, isInline: true }, // ResolutionUnit = inch
    { tag: 305, type: TYPE_ASCII, count: swBytes.length, value: swOffset, isInline: false }, // Software
  );

  let cursor = ifdOffset;
  view.setUint16(cursor, entries.length, true);
  cursor += 2;

  for (const entry of entries) {
    view.setUint16(cursor, entry.tag, true);
    view.setUint16(cursor + 2, entry.type, true);
    view.setUint32(cursor + 4, entry.count, true);
    if (entry.isInline && entry.type === TYPE_SHORT) {
      writeShortInline(view, cursor + 8, entry.value);
    } else {
      view.setUint32(cursor + 8, entry.value, true);
    }
    cursor += IFD_ENTRY_SIZE;
  }
  // Nessun IFD successivo
  view.setUint32(cursor, 0, true);

  // Scrivi dati extra
  if (isRgb) {
    view.setUint16(bitsPerSampleOffset, 16, true);
    view.setUint16(bitsPerSampleOffset + 2, 16, true);
    view.setUint16(bitsPerSampleOffset + 4, 16, true);
  }
  view.setUint32(xResOffset, DEFAULT_DPI, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, DEFAULT_DPI, true);
  view.setUint32(yResOffset + 4, 1, true);
  bytes.set(swBytes, swOffset);

  // Scrivi campioni 16-bit in little-endian
  let pOffset = stripOffset;
  for (let i = 0; i < expectedSamples; i++) {
    view.setUint16(pOffset, pixels[i], true);
    pOffset += 2;
  }

  return bytes;
}

/** Codifica un buffer RGB interlacciato 16-bit (w*h*3) in un file TIFF 6.0 non compresso. */
export function encodeTiffRgb16(width: number, height: number, rgb16: Uint16Array): Uint8Array {
  return encodeTiff16(width, height, 3, rgb16);
}

/** Codifica un buffer in scala di grigi 16-bit (w*h) in un file TIFF 6.0 non compresso. */
export function encodeTiffGray16(width: number, height: number, gray16: Uint16Array): Uint8Array {
  return encodeTiff16(width, height, 1, gray16);
}
