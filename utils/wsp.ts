export interface WspProcessingSettings {
  /**
   * Darkness threshold, 0-255.
   *
   * 0   = very light pixels
   * 255 = very dark pixels
   */
  threshold: number;

  /**
   * Smallest accepted stain area in pixels.
   */
  minStainAreaPx: number;
}

export interface StainObject {
  id: number;

  areaPx: number;

  minX: number;
  minY: number;
  maxX: number;
  maxY: number;

  centroidX: number;
  centroidY: number;
}

export interface WspAnalysisResult {
  width: number;
  height: number;

  threshold: number;

  totalPixels: number;
  stainPixels: number;

  coveragePercent: number;

  stains: StainObject[];
}

/**
 * Convert an RGBA pixel into grayscale luminance.
 *
 * We then invert luminance so that:
 *
 *   0   = white
 *   255 = black/dark
 *
 * This matches the terminology used by the AccuPatt
 * WSP thresholding description.
 */
export function rgbaToDarkness(
  r: number,
  g: number,
  b: number
): number {
  const luminance =
    0.299 * r +
    0.587 * g +
    0.114 * b;

  return 255 - luminance;
}

/**
 * Generate a binary stain mask.
 *
 * true  = stain pixel
 * false = background pixel
 */
export function createWspMask(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  threshold: number
): Uint8Array {
  if (
    pixels.length <
    width * height * 4
  ) {
    throw new Error(
      "Pixel buffer is smaller than expected."
    );
  }

  const mask =
    new Uint8Array(
      width * height
    );

  const clampedThreshold =
    Math.max(
      0,
      Math.min(255, threshold)
    );

  for (
    let i = 0;
    i < width * height;
    i++
  ) {
    const pixelIndex = i * 4;

    const r =
      pixels[pixelIndex];

    const g =
      pixels[pixelIndex + 1];

    const b =
      pixels[pixelIndex + 2];

    const darkness =
      rgbaToDarkness(
        r,
        g,
        b
      );

    mask[i] =
      darkness >=
      clampedThreshold
        ? 1
        : 0;
  }

  return mask;
}

/**
 * Connected-component labeling using 8-connectivity.
 *
 * This means diagonal stain pixels are considered part
 * of the same stain.
 */
export function findConnectedComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minStainAreaPx: number
): StainObject[] {
  if (
    mask.length !==
    width * height
  ) {
    throw new Error(
      "Mask dimensions do not match."
    );
  }

  const visited =
    new Uint8Array(
      mask.length
    );

  const stains: StainObject[] = [];

  let nextId = 1;

  /*
   * Reusable stack for flood fill.
   *
   * We use typed arrays rather than creating
   * thousands of {x, y} objects.
   */
  const stackX =
    new Int32Array(
      mask.length
    );

  const stackY =
    new Int32Array(
      mask.length
    );

  for (
    let startY = 0;
    startY < height;
    startY++
  ) {
    for (
      let startX = 0;
      startX < width;
      startX++
    ) {
      const startIndex =
        startY * width +
        startX;

      if (
        mask[startIndex] === 0 ||
        visited[startIndex] !== 0
      ) {
        continue;
      }

      let stackSize = 0;

      stackX[stackSize] =
        startX;

      stackY[stackSize] =
        startY;

      stackSize++;

      visited[startIndex] = 1;

      let area = 0;

      let minX = startX;
      let maxX = startX;

      let minY = startY;
      let maxY = startY;

      let sumX = 0;
      let sumY = 0;

      while (
        stackSize > 0
      ) {
        stackSize--;

        const x =
          stackX[stackSize];

        const y =
          stackY[stackSize];

        area++;

        sumX += x;
        sumY += y;

        if (x < minX) {
          minX = x;
        }

        if (x > maxX) {
          maxX = x;
        }

        if (y < minY) {
          minY = y;
        }

        if (y > maxY) {
          maxY = y;
        }

        /*
         * 8-connected neighborhood.
         */
        for (
          let dy = -1;
          dy <= 1;
          dy++
        ) {
          for (
            let dx = -1;
            dx <= 1;
            dx++
          ) {
            if (
              dx === 0 &&
              dy === 0
            ) {
              continue;
            }

            const nx =
              x + dx;

            const ny =
              y + dy;

            if (
              nx < 0 ||
              nx >= width ||
              ny < 0 ||
              ny >= height
            ) {
              continue;
            }

            const neighborIndex =
              ny * width +
              nx;

            if (
              mask[neighborIndex] === 0 ||
              visited[neighborIndex] !== 0
            ) {
              continue;
            }

            visited[neighborIndex] = 1;

            stackX[stackSize] =
              nx;

            stackY[stackSize] =
              ny;

            stackSize++;
          }
        }
      }

      /*
       * Ignore tiny objects.
       */
      if (
        area <
        minStainAreaPx
      ) {
        continue;
      }

      stains.push({
        id: nextId++,

        areaPx: area,

        minX,
        minY,
        maxX,
        maxY,

        centroidX:
          sumX / area,

        centroidY:
          sumY / area,
      });
    }
  }

  return stains;
}

/**
 * Run the initial WSP analysis.
 */
export function analyzeWsp(
  pixels:
    | Uint8Array
    | Uint8ClampedArray,
  width: number,
  height: number,
  settings: WspProcessingSettings
): WspAnalysisResult {
  const mask =
    createWspMask(
      pixels,
      width,
      height,
      settings.threshold
    );

  let stainPixels = 0;

  for (
    let i = 0;
    i < mask.length;
    i++
  ) {
    stainPixels +=
      mask[i];
  }

  const stains =
    findConnectedComponents(
      mask,
      width,
      height,
      settings.minStainAreaPx
    );

  const totalPixels =
    width * height;

  const coveragePercent =
    totalPixels > 0
      ? (stainPixels /
          totalPixels) *
        100
      : 0;

  return {
    width,
    height,

    threshold:
      settings.threshold,

    totalPixels,
    stainPixels,

    coveragePercent,

    stains,
  };
}