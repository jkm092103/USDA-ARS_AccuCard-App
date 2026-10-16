
export interface WspIlluminationOptions {
  /** Correction strength: 0 disables correction; 1 applies full correction. */
  strength?: number;

  /** Maximum allowed brightness multiplier. */
  maxGain?: number;

  /** Minimum allowed brightness multiplier. */
  minGain?: number;

  /** Radius of the background-estimation blur, in pixels. */
  blurRadius?: number;
}

export interface WspIlluminationResult {
  /** Corrected RGBA pixels. The input buffer is never modified. */
  pixels: Uint8Array;

  /** Reference brightness of the estimated illumination field (0–255). */
  referenceBrightness: number;

  /** Blur radius used to estimate illumination. */
  blurRadius: number;

  /** Smallest and largest gain actually applied. */
  minAppliedGain: number;
  maxAppliedGain: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Convert RGB brightness to an approximate 8-bit luminance value. */
function getLuminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Efficient horizontal box blur using a moving sum.
 * Image borders use only the valid neighboring pixels.
 */
function blurHorizontal(
  input: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const output = new Float32Array(input.length);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    let count = 0;

    for (let x = 0; x <= Math.min(radius, width - 1); x++) {
      sum += input[row + x];
      count++;
    }

    for (let x = 0; x < width; x++) {
      output[row + x] = sum / count;

      const removeX = x - radius;
      const addX = x + radius + 1;

      if (removeX >= 0) {
        sum -= input[row + removeX];
        count--;
      }

      if (addX < width) {
        sum += input[row + addX];
        count++;
      }
    }
  }

  return output;
}

/**
 * Efficient vertical box blur using a moving sum.
 */
function blurVertical(
  input: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const output = new Float32Array(input.length);

  for (let x = 0; x < width; x++) {
    let sum = 0;
    let count = 0;

    for (let y = 0; y <= Math.min(radius, height - 1); y++) {
      sum += input[y * width + x];
      count++;
    }

    for (let y = 0; y < height; y++) {
      output[y * width + x] = sum / count;

      const removeY = y - radius;
      const addY = y + radius + 1;

      if (removeY >= 0) {
        sum -= input[removeY * width + x];
        count--;
      }

      if (addY < height) {
        sum += input[addY * width + x];
        count++;
      }
    }
  }

  return output;
}

/**
 * Estimate a representative background brightness by sampling
 * the illumination map and taking its median.
 *
 * Sampling limits the work required to sort the values.
 */
function estimateReferenceBrightness(
  background: Float32Array
): number {
  const sampleStep = Math.max(
    1,
    Math.floor(background.length / 40000)
  );

  const samples: number[] = [];

  for (let i = 0; i < background.length; i += sampleStep) {
    samples.push(background[i]);
  }

  if (samples.length === 0) {
    return 128;
  }

  samples.sort((a, b) => a - b);

  return samples[Math.floor((samples.length - 1) * 0.5)];
}

/**
 * Normalize uneven illumination on an already perspective-corrected
 * WSP card.
 *
 * `rgba` must contain row-major RGBA_8888 pixel data, with
 * four bytes per pixel.
 */
export function normalizeWspIllumination(
  rgba: Uint8Array,
  width: number,
  height: number,
  options: WspIlluminationOptions = {}
): WspIlluminationResult {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    throw new Error("Invalid image dimensions or RGBA pixel buffer.");
  }

  const strength = clamp(options.strength ?? 0.75, 0, 1);
  const maxGain = clamp(options.maxGain ?? 1.5, 1, 3);
  const minGain = clamp(options.minGain ?? 0.75, 0.1, 1);

  if (minGain > maxGain) {
    throw new Error("minGain cannot be greater than maxGain.");
  }

  const proposedRadius =
    options.blurRadius ??
    Math.round(Math.min(width, height) * 0.06);

  const blurRadius = Math.floor(
    clamp(proposedRadius, 2, Math.max(2, Math.floor(Math.min(width, height) / 4)))
  );

  const pixelCount = width * height;

  // Stage 1: build a grayscale brightness map.
  const luminance = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;

    luminance[i] = getLuminance(
      rgba[offset],
      rgba[offset + 1],
      rgba[offset + 2]
    );
  }

  // Stage 2: smooth the image to estimate low-frequency illumination.
  const horizontal = blurHorizontal(
    luminance,
    width,
    height,
    blurRadius
  );

  const background = blurVertical(
    horizontal,
    width,
    height,
    blurRadius
  );

  // Stage 3: choose a representative brightness level.
  const referenceBrightness = estimateReferenceBrightness(background);

  // Avoid dividing by near-black values.
  const minimumBackground = 20;

  // Stage 4: compensate for the illumination gradient.
  const corrected = new Uint8Array(rgba.length);

  let minAppliedGain = Infinity;
  let maxAppliedGain = -Infinity;

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;

    const estimatedBrightness = Math.max(
      background[i],
      minimumBackground
    );

    const desiredGain =
      referenceBrightness / estimatedBrightness;

    // Strength blends the correction toward no correction.
    const gain = clamp(
      Math.pow(Math.max(desiredGain, 0.01), strength),
      minGain,
      maxGain
    );

    minAppliedGain = Math.min(minAppliedGain, gain);
    maxAppliedGain = Math.max(maxAppliedGain, gain);

    // Multiply RGB together to preserve the original color balance
    // as much as possible. Alpha remains unchanged.
    corrected[offset] = Math.round(
      clamp(rgba[offset] * gain, 0, 255)
    );

    corrected[offset + 1] = Math.round(
      clamp(rgba[offset + 1] * gain, 0, 255)
    );

    corrected[offset + 2] = Math.round(
      clamp(rgba[offset + 2] * gain, 0, 255)
    );

    corrected[offset + 3] = rgba[offset + 3];
  }

  return {
    pixels: corrected,
    referenceBrightness,
    blurRadius,
    minAppliedGain:
      Number.isFinite(minAppliedGain) ? minAppliedGain : 1,
    maxAppliedGain:
      Number.isFinite(maxAppliedGain) ? maxAppliedGain : 1,
  };
}
