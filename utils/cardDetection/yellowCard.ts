
import type { CardCorners } from "@/types/card";

type Point = {
  x: number;
  y: number;
};

export interface YellowCardDetectionResult {
  corners: CardCorners;

  /**
   * Heuristic score from 0 to 1.
   * This is NOT a calibrated probability.
   */
  confidence: number;

  /** Fraction of the input image covered by the candidate quadrilateral. */
  candidateAreaFraction: number;

  /** Ratio of the longer pair of edges to the shorter pair. */
  observedLongShortRatio: number;
}

export interface YellowCardDetectionOptions {
  hueMin?: number;
  hueMax?: number;
  minSaturation?: number;
  minValue?: number;
  closingRadius?: number;
  minCardAreaFraction?: number;
  guideCenterX?: number;
  guideCenterY?: number;
  centerBiasWeight?: number;
  minComponentAreaFraction?: number;
  pixelFormat?: "rgba" | "rgb" | "bgra" | "bgr";
}

const DEFAULTS: Required<YellowCardDetectionOptions> = {
  // Initial estimates for yellow WSP paper.
  // Tune these against real photographs.
  hueMin: 25,
  hueMax: 80,
  minSaturation: 0.17,
  minValue: 0.28,

  // Operates on the supplied pixel resolution.
  closingRadius: 2,
  minCardAreaFraction: 0.015,

  guideCenterX: 0.5,
  guideCenterY: 0.5,

  // Center location influences the score, but doesn't dominate it.
  centerBiasWeight: 0.20,

  // Ignore very small yellow specks.
  minComponentAreaFraction: 0.0015,

  pixelFormat: "rgba",
};

function clamp(value: number, min: number, max: number) {
  "worklet";
  return Math.max(min, Math.min(max, value));
}

function distance(a: Point, b: Point): number {
  "worklet";
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function polygonArea(points: Point[]): number {
  "worklet";
  let area = 0;

  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];

    area +=
      current.x * next.y -
      next.x * current.y;
  }

  return Math.abs(area) / 2;
}

/**
 * Convert RGB values (0–255) to HSV.
 * Hue is returned in degrees; saturation/value are 0–1.
 */
function rgbToHsv(
  r: number,
  g: number,
  b: number
): [number, number, number] {
  "worklet";
  r /= 255;
  g /= 255;
  b /= 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let hue = 0;

  if (delta !== 0) {
    if (max === r) {
      hue = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      hue = 60 * ((b - r) / delta + 2);
    } else {
      hue = 60 * ((r - g) / delta + 4);
    }
  }

  if (hue < 0) hue += 360;

  const saturation = max === 0 ? 0 : delta / max;
  const value = max;

  return [hue, saturation, value];
}

/**
 * Create a binary mask:
 * 1 = likely yellow card pixel
 * 0 = everything else
 *
 * rgba must be row-major RGBA data with four bytes per pixel.
 */
function createYellowMask(
  pixels: Uint8Array,
  width: number,
  height: number,
  options: Required<YellowCardDetectionOptions>
): Uint8Array {
  "worklet";

  const mask = new Uint8Array(width * height);

  const pixelStride =
    options.pixelFormat === "rgb" ||
    options.pixelFormat === "bgr"
      ? 3
      : 4;

  const blueFirst =
    options.pixelFormat === "bgr" ||
    options.pixelFormat === "bgra";

  for (let pixel = 0; pixel < width * height; pixel++) {
    const offset = pixel * pixelStride;

    const r = pixels[offset + (blueFirst ? 2 : 0)];
    const g = pixels[offset + 1];
    const b = pixels[offset + (blueFirst ? 0 : 2)];

    const [hue, saturation, value] = rgbToHsv(r, g, b);

    if (
      hue >= options.hueMin &&
      hue <= options.hueMax &&
      saturation >= options.minSaturation &&
      value >= options.minValue
    ) {
      mask[pixel] = 1;
    }
  }

  return mask;
}

/**
 * Binary morphology.
 *
 * Closing = dilation followed by erosion.
 * This helps reconnect small gaps in yellow card regions.
 */
function dilate(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  "worklet";
  const output = new Uint8Array(mask.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let found = false;

      for (let dy = -radius; dy <= radius && !found; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          const ny = y + dy;

          if (
            nx >= 0 &&
            nx < width &&
            ny >= 0 &&
            ny < height &&
            mask[ny * width + nx] === 1
          ) {
            found = true;
            break;
          }
        }
      }

      output[y * width + x] = found ? 1 : 0;
    }
  }

  return output;
}

function erode(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  "worklet";
  const output = new Uint8Array(mask.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let valid = true;

      for (let dy = -radius; dy <= radius && valid; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          const ny = y + dy;

          // Ignore positions beyond the image boundary.
          if (
            nx < 0 ||
            nx >= width ||
            ny < 0 ||
            ny >= height
          ) {
            continue;
          }

          if (mask[ny * width + nx] === 0) {
            valid = false;
            break;
          }
        }
      }

      output[y * width + x] = valid ? 1 : 0;
    }
  }

  return output;
}

function closeMask(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  "worklet";
  if (radius <= 0) return mask;

  const expanded = dilate(mask, width, height, radius);

  return erode(expanded, width, height, radius);
}


interface CardCandidateComponent {
  area: number;
  extremePoints: Point[];
}

/**
 * Return multiple yellow components rather than choosing
 * the largest component immediately.
 */
function findCandidateComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minComponentAreaFraction: number
): CardCandidateComponent[] {
  "worklet";
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  const minimumArea = Math.max(
    9,
    Math.floor(total * minComponentAreaFraction)
  );

  const candidates: CardCandidateComponent[] = [];

  for (let start = 0; start < total; start++) {
    if (mask[start] === 0 || visited[start] === 1) {
      continue;
    }

    let head = 0;
    let tail = 0;
    let area = 0;

    queue[tail++] = start;
    visited[start] = 1;

    let minSum = Infinity;
    let maxSum = -Infinity;
    let minDiff = Infinity;
    let maxDiff = -Infinity;

    let minSumPoint: Point | null = null;
    let maxSumPoint: Point | null = null;
    let minDiffPoint: Point | null = null;
    let maxDiffPoint: Point | null = null;

    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);

      area++;

      const sum = x + y;
      const diff = x - y;

      if (sum < minSum) {
        minSum = sum;
        minSumPoint = { x, y };
      }

      if (sum > maxSum) {
        maxSum = sum;
        maxSumPoint = { x, y };
      }

      if (diff < minDiff) {
        minDiff = diff;
        minDiffPoint = { x, y };
      }

      if (diff > maxDiff) {
        maxDiff = diff;
        maxDiffPoint = { x, y };
      }

      // Eight-neighbor connectivity.
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;

          const nx = x + dx;
          const ny = y + dy;

          if (
            nx < 0 ||
            nx >= width ||
            ny < 0 ||
            ny >= height
          ) {
            continue;
          }

          const neighbor = ny * width + nx;

          if (
            mask[neighbor] === 1 &&
            visited[neighbor] === 0
          ) {
            visited[neighbor] = 1;
            queue[tail++] = neighbor;
          }
        }
      }
    }

    if (area < minimumArea) continue;

    const rawPoints = [
      minSumPoint,
      maxDiffPoint,
      maxSumPoint,
      minDiffPoint,
    ];

    if (rawPoints.some((point) => point === null)) {
      continue;
    }

    const points = rawPoints as Point[];

    // Reject degenerate candidates with repeated extreme points.
    const unique = new Map<string, Point>();

    for (const point of points) {
      unique.set(`${point.x},${point.y}`, point);
    }

    if (unique.size !== 4) continue;

    candidates.push({
      area,
      extremePoints: Array.from(unique.values()),
    });
  }

  // Examine the larger candidates first, but don't assume
  // that the largest one is necessarily the card.
  return candidates
    .sort((a, b) => b.area - a.area)
    .slice(0, 30);
}

/**
 * Arrange the estimated corner points clockwise in image space.
 * Then rotate the sequence so the physical width axis is horizontal
 * in the corrected card.
 */
function orderCorners(
  points: Point[],
  expectedAspectRatio: number
): Point[] {
  "worklet";
  const center = points.reduce(
    (acc, point) => ({
      x: acc.x + point.x / points.length,
      y: acc.y + point.y / points.length,
    }),
    { x: 0, y: 0 }
  );

  const cycle = [...points].sort(
    (a, b) =>
      Math.atan2(a.y - center.y, a.x - center.x) -
      Math.atan2(b.y - center.y, b.x - center.x)
  );

  // Opposite-edge pairs are:
  // A: edges 0 and 2
  // B: edges 1 and 3
  const pairA =
    (distance(cycle[0], cycle[1]) +
      distance(cycle[2], cycle[3])) / 2;

  const pairB =
    (distance(cycle[1], cycle[2]) +
      distance(cycle[3], cycle[0])) / 2;

  const pairALonger = pairA >= pairB;
  const physicalWidthIsLonger = expectedAspectRatio >= 1;

  // Select the edge pair that corresponds to the physical card width.
  const choosePairA = pairALonger === physicalWidthIsLonger;

  const edge1 = choosePairA ? 0 : 1;
  const edge2 = (edge1 + 2) % 4;

  const midpoint = (index: number): Point => {
    const a = cycle[index];
    const b = cycle[(index + 1) % 4];

    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  };

  const m1 = midpoint(edge1);
  const m2 = midpoint(edge2);

  // Pick the more upper edge; break ties toward the left.
  const startIndex =
    m1.y < m2.y ||
    (m1.y === m2.y && m1.x <= m2.x)
      ? edge1
      : edge2;

  return [
    cycle[startIndex],
    cycle[(startIndex + 1) % 4],
    cycle[(startIndex + 2) % 4],
    cycle[(startIndex + 3) % 4],
  ];
}

function scoreCandidate(
  component: CardCandidateComponent,
  width: number,
  height: number,
  expectedAspectRatio: number,
  settings: Required<YellowCardDetectionOptions>
): YellowCardDetectionResult | null {
  "worklet";
  const corners = orderCorners(
    component.extremePoints,
    expectedAspectRatio
  );

  const quadrilateralArea = polygonArea(corners);

  const candidateAreaFraction =
    quadrilateralArea / (width * height);

  if (
    candidateAreaFraction < settings.minCardAreaFraction ||
    candidateAreaFraction > 0.95
  ) {
    return null;
  }

  const edgeA =
    (distance(corners[0], corners[1]) +
      distance(corners[2], corners[3])) / 2;

  const edgeB =
    (distance(corners[1], corners[2]) +
      distance(corners[3], corners[0])) / 2;

  if (Math.min(edgeA, edgeB) < 3) {
    return null;
  }

  const observedLongShortRatio =
    Math.max(edgeA, edgeB) / Math.min(edgeA, edgeB);

  const expectedLongShortRatio = Math.max(
    expectedAspectRatio,
    1 / expectedAspectRatio
  );

  // How closely does the observed shape agree with the
  // expected long-to-short dimension ratio?
  const ratioScore = Math.exp(
    -Math.abs(
      Math.log(
        observedLongShortRatio / expectedLongShortRatio
      )
    ) / 0.7
  );

  // How well does this component fill the estimated card area?
  const fillRatio = clamp(
    component.area / quadrilateralArea,
    0,
    1
  );

  // Give reasonably sized card candidates a size advantage,
  // without allowing size alone to determine the winner.
  const sizeScore = clamp(
    candidateAreaFraction / 0.08,
    0,
    1
  );

  // Estimate the center of this candidate using its four corners.
  const centerX =
    corners.reduce((sum, point) => sum + point.x, 0) /
    (4 * width);

  const centerY =
    corners.reduce((sum, point) => sum + point.y, 0) /
    (4 * height);

  const centerDistance = Math.hypot(
    centerX - settings.guideCenterX,
    centerY - settings.guideCenterY
  );

  // Score decreases smoothly as the candidate moves away
  // from the expected guide center.
  const centerScore = Math.exp(
    -centerDistance / 0.28
  );

  // Combine geometry and size into a baseline score.
  const geometryScore =
    0.42 * ratioScore +
    0.33 * fillRatio +
    0.25 * sizeScore;

  // Center bias is configurable and capped so it cannot
  // overwhelm the geometric evidence.
  const centerWeight = clamp(
    settings.centerBiasWeight,
    0,
    0.40
  );

  const confidence =
    (1 - centerWeight) * geometryScore +
    centerWeight * centerScore;

  // This is a heuristic cutoff, not a probability guarantee.
  if (confidence < 0.35) {
    return null;
  }

  const normalized = (point: Point): Point => ({
    x: clamp(point.x / width, 0, 1),
    y: clamp(point.y / height, 0, 1),
  });

  return {
    corners: {
      topLeft: normalized(corners[0]),
      topRight: normalized(corners[1]),
      bottomRight: normalized(corners[2]),
      bottomLeft: normalized(corners[3]),
    },
    confidence: Math.round(confidence * 100) / 100,
    candidateAreaFraction,
    observedLongShortRatio,
  };
}

/**
 * Detect a yellow card in a downscaled, full-frame RGBA image.
 *
 * IMPORTANT:
 * - rgba must contain RGBA bytes, not a URI or compressed JPG bytes.
 * - Resize the entire image to about 320–480 pixels on its longest side
 *   before calling this function.
 * - Do not crop or rotate that resized image independently of the original.
 * - Returned corners are normalized, so they can be applied to the
 *   original photograph when its full-frame aspect ratio is preserved.
 *
 * expectedAspectRatio = physical card width / physical card height.
 */
export function detectYellowCardFromPixels(
  rgba: Uint8Array,
  width: number,
  height: number,
  expectedAspectRatio: number,
  options: YellowCardDetectionOptions = {}
): YellowCardDetectionResult | null {
  "worklet";

  const settings = { ...DEFAULTS, ...options };

  const pixelStride =
    settings.pixelFormat === "rgb" ||
    settings.pixelFormat === "bgr"
      ? 3
      : 4;

  if (
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(expectedAspectRatio) ||
    expectedAspectRatio <= 0 ||
    rgba.length < width * height * pixelStride
  ) {
    return null;
  }

  const yellowMask = createYellowMask(
    rgba,
    width,
    height,
    settings
  );

  const cleanedMask = closeMask(
    yellowMask,
    width,
    height,
    settings.closingRadius
  );

  
  const candidates = findCandidateComponents(
    cleanedMask,
    width,
    height,
    settings.minComponentAreaFraction
    );

    if (candidates.length === 0) {
    return null;
    }

    let best: YellowCardDetectionResult | null = null;

    for (const candidate of candidates) {
    const scored = scoreCandidate(
        candidate,
        width,
        height,
        expectedAspectRatio,
        settings
    );

    if (
        scored &&
        (!best || scored.confidence > best.confidence)
    ) {
        best = scored;
    }
    }

    return best;
}

