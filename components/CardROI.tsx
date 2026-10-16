import React, { useCallback } from "react";
import {
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";

import CornerHandle from "./CornerHandle";
import { Colors } from "@/constants/colors";

export interface Point {
  x: number;
  y: number;
}

export interface CardCorners {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

interface CardROIProps {
  /*
   * Corner coordinates are normalized to the
   * unzoomed image:
   *
   * 0.0 → left/top
   * 1.0 → right/bottom
   */
  corners: CardCorners;

  /*
   * Size of the imageArea / viewport.
   */
  containerWidth: number;
  containerHeight: number;

  /*
   * Unzoomed displayed image dimensions.
   */
  imageWidth: number;
  imageHeight: number;

  /*
   * Position of the unzoomed image inside
   * imageArea.
   */
  imageOffsetX: number;
  imageOffsetY: number;

  /*
   * Current viewport transformation.
   */
  scale: SharedValue<number>;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;

  onCornersChange: (
    corners: CardCorners
  ) => void;
}

/* ---------------------------------------------------- */
/* Geometry helpers                                     */
/* ---------------------------------------------------- */

function cross(
  a: Point,
  b: Point,
  c: Point
): number {
  return (
    (b.x - a.x) * (c.y - a.y) -
    (b.y - a.y) * (c.x - a.x)
  );
}

function polygonArea(
  corners: CardCorners
): number {
  const points = [
    corners.topLeft,
    corners.topRight,
    corners.bottomRight,
    corners.bottomLeft,
  ];

  let area = 0;

  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next =
      points[(i + 1) % points.length];

    area +=
      current.x * next.y -
      next.x * current.y;
  }

  return Math.abs(area) / 2;
}

function isConvexQuadrilateral(
  corners: CardCorners
): boolean {
  const points = [
    corners.topLeft,
    corners.topRight,
    corners.bottomRight,
    corners.bottomLeft,
  ];

  const crosses: number[] = [];

  for (let i = 0; i < 4; i++) {
    const a = points[i];
    const b = points[(i + 1) % 4];
    const c = points[(i + 2) % 4];

    crosses.push(
      cross(a, b, c)
    );
  }

  const epsilon = 0.0001;

  if (
    crosses.some(
      (value) =>
        Math.abs(value) < epsilon
    )
  ) {
    return false;
  }

  const allPositive =
    crosses.every(
      (value) => value > 0
    );

  const allNegative =
    crosses.every(
      (value) => value < 0
    );

  return (
    allPositive ||
    allNegative
  );
}

function segmentsIntersect(
  a: Point,
  b: Point,
  c: Point,
  d: Point
): boolean {
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);

  return (
    abC * abD < 0 &&
    cdA * cdB < 0
  );
}

function isValidQuadrilateral(
  corners: CardCorners
): boolean {
  if (
    segmentsIntersect(
      corners.topLeft,
      corners.topRight,
      corners.bottomLeft,
      corners.bottomRight
    ) ||
    segmentsIntersect(
      corners.topLeft,
      corners.bottomLeft,
      corners.topRight,
      corners.bottomRight
    )
  ) {
    return false;
  }

  if (
    !isConvexQuadrilateral(corners)
  ) {
    return false;
  }

  if (
    polygonArea(corners) <= 0.01
  ) {
    return false;
  }

  return true;
}

/* ---------------------------------------------------- */
/* Edge                                                  */
/* ---------------------------------------------------- */

interface EdgeProps {
  start: Point;
  end: Point;

  imageWidth: number;
  imageHeight: number;

  imageOffsetX: number;
  imageOffsetY: number;

  scale: SharedValue<number>;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
}

function Edge({
  start,
  end,

  imageWidth,
  imageHeight,

  imageOffsetX,
  imageOffsetY,

  scale,
  translateX,
  translateY,
}: EdgeProps) {
  /*
   * Coordinates in the UNZOOMED image.
   */
  const startX =
    start.x * imageWidth;

  const startY =
    start.y * imageHeight;

  const endX =
    end.x * imageWidth;

  const endY =
    end.y * imageHeight;

  const dx =
    endX - startX;

  const dy =
    endY - startY;

  const baseLength = Math.sqrt(
    dx * dx + dy * dy
  );

  const angle = Math.atan2(
    dy,
    dx
  );

  const animatedStyle =
    useAnimatedStyle(() => {
      const currentScale =
        Math.max(
          1,
          scale.value
        );

      /*
       * React Native scales about the CENTER
       * of the imageTransformContainer.
       */
      const centerX =
        imageWidth / 2;

      const centerY =
        imageHeight / 2;

      const transformedX =
        imageOffsetX +
        centerX +
        (startX - centerX) *
          currentScale +
        translateX.value;

      const transformedY =
        imageOffsetY +
        centerY +
        (startY - centerY) *
          currentScale +
        translateY.value;

      return {
        left: transformedX,
        top: transformedY,

        /*
         * Length follows the image zoom.
         */
        width:
          baseLength *
          currentScale,

        /*
         * Thickness DOES NOT zoom.
         */
        height: 3,
      };
    });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.edge,
        {
          transform: [
            {
              rotate:
                `${angle}rad`,
            },
          ],
        },
        animatedStyle,
      ]}
    />
  );
}

/* ---------------------------------------------------- */
/* Card ROI                                              */
/* ---------------------------------------------------- */

export default function CardROI({
  corners,

  containerWidth,
  containerHeight,

  imageWidth,
  imageHeight,

  imageOffsetX,
  imageOffsetY,

  scale,
  translateX,
  translateY,

  onCornersChange,
}: CardROIProps) {
  const updateCorner = useCallback(
    (
      corner: keyof CardCorners,
      point: Point
    ) => {
      const proposedCorners = {
        ...corners,
        [corner]: point,
      };

      if (
        isValidQuadrilateral(
          proposedCorners
        )
      ) {
        onCornersChange(
          proposedCorners
        );
      }
    },
    [
      corners,
      onCornersChange,
    ]
  );

  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    imageWidth <= 0 ||
    imageHeight <= 0
  ) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.container,
        {
          width: containerWidth,
          height: containerHeight,
        },
      ]}
    >

      {/* ---------------------------- */}
      {/* Top edge                      */}
      {/* ---------------------------- */}

      <Edge
        start={corners.topLeft}
        end={corners.topRight}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
      />

      {/* ---------------------------- */}
      {/* Right edge                    */}
      {/* ---------------------------- */}

      <Edge
        start={corners.topRight}
        end={corners.bottomRight}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
      />

      {/* ---------------------------- */}
      {/* Bottom edge                   */}
      {/* ---------------------------- */}

      <Edge
        start={corners.bottomRight}
        end={corners.bottomLeft}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
      />

      {/* ---------------------------- */}
      {/* Left edge                     */}
      {/* ---------------------------- */}

      <Edge
        start={corners.bottomLeft}
        end={corners.topLeft}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
      />

      {/* ---------------------------- */}
      {/* Top-left handle              */}
      {/* ---------------------------- */}

      <CornerHandle
        x={corners.topLeft.x}
        y={corners.topLeft.y}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
        onMove={(x, y) =>
          updateCorner(
            "topLeft",
            { x, y }
          )
        }
      />

      {/* ---------------------------- */}
      {/* Top-right handle             */}
      {/* ---------------------------- */}

      <CornerHandle
        x={corners.topRight.x}
        y={corners.topRight.y}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
        onMove={(x, y) =>
          updateCorner(
            "topRight",
            { x, y }
          )
        }
      />

      {/* ---------------------------- */}
      {/* Bottom-right handle          */}
      {/* ---------------------------- */}

      <CornerHandle
        x={corners.bottomRight.x}
        y={corners.bottomRight.y}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
        onMove={(x, y) =>
          updateCorner(
            "bottomRight",
            { x, y }
          )
        }
      />

      {/* ---------------------------- */}
      {/* Bottom-left handle            */}
      {/* ---------------------------- */}

      <CornerHandle
        x={corners.bottomLeft.x}
        y={corners.bottomLeft.y}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        imageOffsetX={imageOffsetX}
        imageOffsetY={imageOffsetY}
        scale={scale}
        translateX={translateX}
        translateY={translateY}
        onMove={(x, y) =>
          updateCorner(
            "bottomLeft",
            { x, y }
          )
        }
      />

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",

    left: 0,
    top: 0,

    zIndex: 10,
  },

  edge: {
    position: "absolute",

    backgroundColor:
      Colors.accentLight,

    transformOrigin:
      "left center",

    zIndex: 10,
  },
});