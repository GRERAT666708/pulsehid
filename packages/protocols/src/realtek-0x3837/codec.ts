/**
 * Clean-room codec for RealTek 0x3837 / 0x5253 HID Feature Report framing.
 *
 * Verified empirically against MCHOSE A7 V2 Pro (VID 0x3837, PID 0x100A, fw 5.42.2.4)
 * HID Report Descriptor on UsagePage 0xFF01 / Usage 0x0001:
 * - Feature Report 0x11: 20 payload bytes (21 bytes on wire including Report ID)
 * - Feature Report 0x12: 64 payload bytes (65 bytes on wire including Report ID)
 * - Every payload byte (command + args + zero padding) is bitwise inverted (^ 0xFF).
 * - Multi-byte integers are little-endian.
 */

export const REPORT_ID_SHORT = 0x11;
export const REPORT_ID_LONG = 0x12;

export const SHORT_PAYLOAD_LENGTH = 20;
export const LONG_PAYLOAD_LENGTH = 64;

/** 8K-capable RealTek 0x3837 rate index mapping (0..5). */
export const POLLING_RATE_LIST_8K = [125, 500, 1000, 2000, 4000, 8000] as const;

export const LOD_OPTIONS_2STEP_MM = [1, 2] as const;

export function encodeInvertedPayload(
  command: number,
  args: Uint8Array | number[] = [],
  payloadLength = SHORT_PAYLOAD_LENGTH,
): Uint8Array {
  const plain = new Uint8Array(payloadLength);
  plain[0] = command & 0xff;
  const maxArgs = Math.min(args.length, payloadLength - 1);
  for (let i = 0; i < maxArgs; i++) {
    plain[i + 1] = args[i] & 0xff;
  }
  const encoded = new Uint8Array(payloadLength);
  for (let i = 0; i < payloadLength; i++) {
    encoded[i] = plain[i] ^ 0xff;
  }
  return encoded;
}

export function decodeInvertedPayload(encoded: Uint8Array): Uint8Array {
  const decoded = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    decoded[i] = encoded[i] ^ 0xff;
  }
  return decoded;
}

export function encodeU16LE(value: number): [number, number] {
  const clamped = value & 0xffff;
  return [clamped & 0xff, (clamped >> 8) & 0xff];
}

export function decodeU16LE(bytes: Uint8Array, offset: number): number {
  const lo = bytes[offset] ?? 0;
  const hi = bytes[offset + 1] ?? 0;
  return lo | (hi << 8);
}

export function pollingRateToIndex(hz: number): number | undefined {
  const idx = (POLLING_RATE_LIST_8K as readonly number[]).indexOf(hz);
  return idx >= 0 ? idx : undefined;
}

export function indexToPollingRate(index: number): number {
  return POLLING_RATE_LIST_8K[index] ?? 1000;
}

export function lodMmToIndex(lodMm: number): number | undefined {
  const idx = (LOD_OPTIONS_2STEP_MM as readonly number[]).indexOf(lodMm);
  return idx >= 0 ? idx : undefined;
}

export function decodeSensorFlags(sensorByte: number): {
  rippleControl: boolean;
  angleSnapping: boolean;
  motionSync: boolean;
} {
  return {
    rippleControl: (sensorByte & (1 << 2)) !== 0,
    angleSnapping: (sensorByte & (1 << 3)) !== 0,
    motionSync: (sensorByte & (1 << 4)) !== 0,
  };
}
