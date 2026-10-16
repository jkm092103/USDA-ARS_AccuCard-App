

import {
  Canvas,
  Fill,
  ImageShader,
  Shader,
  Skia,
  type SkImage,
} from "@shopify/react-native-skia";

interface WspThresholdPreviewProps {
  image: SkImage | null;
  threshold: number;
  displayWidth: number;
  displayHeight: number;
}

const thresholdShader = Skia.RuntimeEffect.Make(`
uniform shader image;

uniform float threshold;
uniform float sourceWidth;
uniform float sourceHeight;
uniform float displayWidth;
uniform float displayHeight;

half4 main(float2 xy) {
  float2 sourceXY = float2(
    xy.x * sourceWidth / displayWidth,
    xy.y * sourceHeight / displayHeight
  );

  half4 color = image.eval(sourceXY);

  float luminance =
    0.299 * color.r +
    0.587 * color.g +
    0.114 * color.b;

  float darkness = 1.0 - luminance;
  float normalizedThreshold = threshold / 255.0;

  if (darkness >= normalizedThreshold) {
    return half4(0.0, 0.0, 0.0, 1.0);
  }

  return half4(1.0, 1.0, 1.0, 1.0);
}
`);

export default function WspThresholdPreview({
  image,
  threshold,
  displayWidth,
  displayHeight,
}: WspThresholdPreviewProps) {
  if (
    !image ||
    !thresholdShader ||
    displayWidth <= 0 ||
    displayHeight <= 0
  ) {
    return null;
  }

  return (
    <Canvas
      style={{
        width: displayWidth,
        height: displayHeight,
      }}
    >
      <Fill>
        <Shader
          source={thresholdShader}
          uniforms={{
            threshold,
            sourceWidth: image.width(),
            sourceHeight: image.height(),
            displayWidth,
            displayHeight,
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
