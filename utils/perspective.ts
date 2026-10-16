import type { CardCorners } from "@/types/card";

export interface PerspectivePoint {
  x: number;
  y: number;
}

/**
 * Convert normalized corner coordinates (0–1)
 * into coordinates in the original image's pixels.
 */
export function cornersToPixels(
  corners: CardCorners,
  imageWidth: number,
  imageHeight: number
): PerspectivePoint[] {
  return [
    {
      x: corners.topLeft.x * imageWidth,
      y: corners.topLeft.y * imageHeight,
    },
    {
      x: corners.topRight.x * imageWidth,
      y: corners.topRight.y * imageHeight,
    },
    {
      x: corners.bottomRight.x * imageWidth,
      y: corners.bottomRight.y * imageHeight,
    },
    {
      x: corners.bottomLeft.x * imageWidth,
      y: corners.bottomLeft.y * imageHeight,
    },
  ];
}

/**
 * Determine the output dimensions for the
 * perspective-corrected card.
 *
 * targetWidth is the number of pixels we want
 * across the corrected image.
 */
export function getDestinationSize(
  physicalWidth: number,
  physicalHeight: number,
  targetWidth = 1600
) {
  if (
    !Number.isFinite(physicalWidth) ||
    !Number.isFinite(physicalHeight) ||
    physicalWidth <= 0 ||
    physicalHeight <= 0
  ) {
    throw new Error("Invalid physical card dimensions.");
  }

  const aspectRatio =
    physicalHeight / physicalWidth;

  return {
    width: targetWidth,
    height: Math.round(
      targetWidth * aspectRatio
    ),
  };
}

/**
 * Solve a system of linear equations using
 * Gaussian elimination.
 */
function solveLinearSystem(
  matrix: number[][],
  vector: number[]
): number[] {
  const n = vector.length;

  const augmented = matrix.map(
    (row, index) => [
      ...row,
      vector[index],
    ]
  );

  for (let column = 0; column < n; column++) {
    let pivot = column;

    for (
      let row = column + 1;
      row < n;
      row++
    ) {
      if (
        Math.abs(
          augmented[row][column]
        ) >
        Math.abs(
          augmented[pivot][column]
        )
      ) {
        pivot = row;
      }
    }

    if (
      Math.abs(
        augmented[pivot][column]
      ) < 1e-12
    ) {
      throw new Error(
        "Perspective transform is singular."
      );
    }

    [
      augmented[column],
      augmented[pivot],
    ] = [
      augmented[pivot],
      augmented[column],
    ];

    const pivotValue =
      augmented[column][column];

    for (
      let j = column;
      j <= n;
      j++
    ) {
      augmented[column][j] /=
        pivotValue;
    }

    for (
      let row = 0;
      row < n;
      row++
    ) {
      if (row === column) {
        continue;
      }

      const factor =
        augmented[row][column];

      for (
        let j = column;
        j <= n;
        j++
      ) {
        augmented[row][j] -=
          factor *
          augmented[column][j];
      }
    }
  }

  return augmented.map(
    (row) => row[n]
  );
}

/**
 * Calculate the 3x3 homography matrix
 * mapping four source points to four
 * destination points.
 */
export function computeHomography(
  source: PerspectivePoint[],
  destination: PerspectivePoint[]
): number[] {
  if (
    source.length !== 4 ||
    destination.length !== 4
  ) {
    throw new Error(
      "A perspective transform requires exactly four source and destination points."
    );
  }

  const matrix: number[][] = [];
  const vector: number[] = [];

  for (let i = 0; i < 4; i++) {
    const {
      x,
      y,
    } = source[i];

    const {
      x: u,
      y: v,
    } = destination[i];

    matrix.push([
      x,
      y,
      1,
      0,
      0,
      0,
      -u * x,
      -u * y,
    ]);

    vector.push(u);

    matrix.push([
      0,
      0,
      0,
      x,
      y,
      1,
      -v * x,
      -v * y,
    ]);

    vector.push(v);
  }

  const h =
    solveLinearSystem(
      matrix,
      vector
    );

  return [
    h[0],
    h[1],
    h[2],
    h[3],
    h[4],
    h[5],
    h[6],
    h[7],
    1,
  ];
}

export function invertHomography(h: number[]): number[] {
  if (h.length !== 9) {
    throw new Error("Homography must contain 9 values.");
  }

  const [
    a, b, c,
    d, e, f,
    g, h2, i,
  ] = h;

  const A = e * i - f * h2;
  const B = f * g - d * i;
  const C = d * h2 - e * g;

  const D = c * h2 - b * i;
  const E = a * i - c * g;
  const F = b * g - a * h2;

  const G = b * f - c * e;
  const H = c * d - a * f;
  const I = a * e - b * d;

  const determinant = a * A + b * B + c * C;

  if (Math.abs(determinant) < 1e-12) {
    throw new Error("Homography cannot be inverted.");
  }

  return [
    A / determinant,
    D / determinant,
    G / determinant,

    B / determinant,
    E / determinant,
    H / determinant,

    C / determinant,
    F / determinant,
    I / determinant,
  ];
}