
import { File } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import { SaveFormat } from "expo-image-manipulator";

import {
    AlphaType,
    ColorType,
    Skia,
} from "@shopify/react-native-skia";

export interface RgbaImage {
  width: number;
  height: number;
  pixels: Uint8Array;
}

/**
 * Load an image and return RGBA pixels from a smaller copy.
 *
 * originalWidth and originalHeight should describe the input image.
 * maxSide limits the longest dimension of the analysis image.
 */
export async function loadDownscaledRgba(
  imageUri: string,
  originalWidth: number,
  originalHeight: number,
  maxSide = 480
): Promise<RgbaImage> {
  if (
    !imageUri ||
    !Number.isFinite(originalWidth) ||
    !Number.isFinite(originalHeight) ||
    originalWidth <= 0 ||
    originalHeight <= 0 ||
    !Number.isFinite(maxSide) ||
    maxSide < 1
  ) {
    throw new Error("Invalid image URI or image dimensions.");
  }

  // Never enlarge an image just to meet the target size.
  const scale = Math.min(
    1,
    maxSide / Math.max(originalWidth, originalHeight)
  );

  const targetWidth = Math.max(
    1,
    Math.round(originalWidth * scale)
  );

  const targetHeight = Math.max(
    1,
    Math.round(originalHeight * scale)
  );

  let analysisUri = imageUri;
  let temporaryUri: string | null = null;

  try {
    // Resize before decoding into a JavaScript pixel array.
    // This keeps the segmentation input relatively small.
    if (
      targetWidth !== originalWidth ||
      targetHeight !== originalHeight
    ) {
      const saved = await ImageManipulator.manipulateAsync(
        imageUri,
        [
            {
            resize: {
                width: targetWidth,
                height: targetHeight,
            },
            },
        ],
        {
            format: SaveFormat.PNG,
            compress: 1,
        }
      );

      analysisUri = saved.uri;
      temporaryUri = saved.uri;
    }

    // Decode the local image using Skia.
    const data = await Skia.Data.fromURI(analysisUri);

    const image = Skia.Image.MakeImageFromEncoded(data);

    if (!image) {
      throw new Error("Skia could not decode the analysis image.");
    }

    const width = image.width();
    const height = image.height();

    // Request explicit RGBA channel order for yellowCard.ts.
    const pixels = image.readPixels(0, 0, {
      width,
      height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });

    if (!(pixels instanceof Uint8Array)) {
      throw new Error("Could not read RGBA image pixels.");
    }

    if (pixels.length < width * height * 4) {
      throw new Error("The returned pixel buffer is incomplete.");
    }

    return {
      width,
      height,
      pixels,
    };
  } finally {
    // Delete only the temporary resized copy, never the original.
    if (temporaryUri) {
      try {
        new File(temporaryUri).delete();
      } catch (error) {
        console.warn(
          "Could not remove temporary analysis image:",
          error
        );
      }
    }
  }
}