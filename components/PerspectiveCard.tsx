import React, { useRef, useState } from "react";
import {
  Canvas,
  Fill,
  ImageShader,
  Shader,
  Skia,
  useImage,
  useCanvasRef,
} from "@shopify/react-native-skia";

import {
  File,
  Paths,
} from "expo-file-system";

interface PerspectiveCardProps {
  imageUri: string;

  // Inverse homography calculated from the original-image
  // coordinates to the corrected output coordinates.
  //
  // Stored in row-major order:
  //
  // [ h0 h1 h2
  //   h3 h4 h5
  //   h6 h7 h8 ]
  inverseHomography: number[];

  // Actual corrected-image resolution.
  // These are the dimensions used when the homography
  // was calculated.
  outputWidth: number;
  outputHeight: number;

  // Actual size of the Canvas on the phone screen.
  displayWidth: number;
  displayHeight: number;

  canvasRef?: React.RefObject<any>
}

/*
 * Perspective correction shader
 *
 * For every pixel in the displayed output:
 *
 *   display coordinate
 *          ↓
 *   convert to output coordinate
 *          ↓
 *   inverse homography
 *          ↓
 *   source coordinate in original photograph
 *          ↓
 *   sample original photograph
 *
 * We intentionally pass each homography coefficient separately
 * instead of using float3x3. This eliminates matrix-layout
 * ambiguity between JavaScript and Skia.
 */
const perspectiveShader = Skia.RuntimeEffect.Make(`
uniform shader image;

uniform float h0;
uniform float h1;
uniform float h2;
uniform float h3;
uniform float h4;
uniform float h5;
uniform float h6;
uniform float h7;
uniform float h8;

uniform float sourceWidth;
uniform float sourceHeight;

uniform float outputScaleX;
uniform float outputScaleY;

half4 main(float2 xy) {

    // ---------------------------------------------------------
    // 1. Convert screen/display coordinates into the
    //    coordinates used by the homography.
    // ---------------------------------------------------------

    float2 destination = float2(
        xy.x * outputScaleX,
        xy.y * outputScaleY
    );

    // ---------------------------------------------------------
    // 2. Apply inverse homography:
    //
    // [ sx' ]   [ h0 h1 h2 ] [ x ]
    // [ sy' ] = [ h3 h4 h5 ] [ y ]
    // [ sw' ]   [ h6 h7 h8 ] [ 1 ]
    //
    // Then:
    //
    // sx = sx' / sw'
    // sy = sy' / sw'
    // ---------------------------------------------------------

    float sourceX =
        h0 * destination.x +
        h1 * destination.y +
        h2;

    float sourceY =
        h3 * destination.x +
        h4 * destination.y +
        h5;

    float sourceW =
        h6 * destination.x +
        h7 * destination.y +
        h8;

    // Protect against division by zero.
    if (abs(sourceW) < 0.000001) {
        return half4(0.0, 0.0, 0.0, 0.0);
    }

    float2 source = float2(
        sourceX / sourceW,
        sourceY / sourceW
    );

    // ---------------------------------------------------------
    // 3. Keep the sample inside the original photograph.
    // ---------------------------------------------------------

    source.x = clamp(
        source.x,
        0.0,
        sourceWidth - 1.0
    );

    source.y = clamp(
        source.y,
        0.0,
        sourceHeight - 1.0
    );

    // ---------------------------------------------------------
    // 4. Sample the original photograph at the calculated
    //    source coordinate.
    // ---------------------------------------------------------

    return image.eval(source);
}
`);

export default function PerspectiveCard({
  imageUri,
  inverseHomography,
  outputWidth,
  outputHeight,
  displayWidth,
  displayHeight,
  canvasRef,
}: PerspectiveCardProps) {
  const image = useImage(imageUri);

  // Image is still loading.
  if (!image) {
    return null;
  }

  // Make sure the homography is valid.
  if (
    !inverseHomography ||
    inverseHomography.length !== 9 ||
    inverseHomography.some(
      (value) => !Number.isFinite(value)
    )
  ) {
    console.error(
      "PerspectiveCard received an invalid inverse homography:",
      inverseHomography
    );

    return null;
  }

  if (
    !Number.isFinite(outputWidth) ||
    !Number.isFinite(outputHeight) ||
    outputWidth <= 0 ||
    outputHeight <= 0
  ) {
    console.error("Invalid output dimensions:", {
      outputWidth,
      outputHeight,
    });

    return null;
  }

  if (
    !Number.isFinite(displayWidth) ||
    !Number.isFinite(displayHeight) ||
    displayWidth <= 0 ||
    displayHeight <= 0
  ) {
    console.error("Invalid display dimensions:", {
      displayWidth,
      displayHeight,
    });

    return null;
  }

  if (!perspectiveShader) {
    console.error(
      "Failed to compile perspective RuntimeEffect."
    );

    return null;
  }

  const [
    h0,
    h1,
    h2,
    h3,
    h4,
    h5,
    h6,
    h7,
    h8,
  ] = inverseHomography;

  /*
   * The homography was calculated for outputWidth/outputHeight.
   *
   * The Canvas on the phone is much smaller.
   *
   * Example:
   *
   *   outputWidth  = 1600
   *   displayWidth = 350
   *
   * Therefore a display coordinate of x=175 corresponds
   * to an output coordinate of x=800.
   */
  const outputScaleX =
    outputWidth / displayWidth;

  const outputScaleY =
    outputHeight / displayHeight;

  return (
    <Canvas
      ref={canvasRef}
      style={{
        width: displayWidth,
        height: displayHeight,
      }}
    >
      <Fill>
        <Shader
          source={perspectiveShader}
          uniforms={{
            h0,
            h1,
            h2,
            h3,
            h4,
            h5,
            h6,
            h7,
            h8,

            sourceWidth: image.width(),
            sourceHeight: image.height(),

            outputScaleX,
            outputScaleY,
          }}
        >
          <ImageShader
            image={image}
            fit="none"
            tx="clamp"
            ty="clamp"
          />
        </Shader>
      </Fill>
    </Canvas>
  );
}