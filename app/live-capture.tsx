import { useCallback, useRef, useState } from "react";
import {
    Alert,
    Pressable,
    StyleSheet,
    Switch,
    Text,
    View,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";

import {
    Camera,
    useCameraPermission,
    useFrameOutput,
    usePhotoOutput,
    type Frame,
} from "react-native-vision-camera";

import { useLocalSearchParams, useRouter } from "expo-router";
import { useResizer } from "react-native-vision-camera-resizer";
import { scheduleOnRN } from "react-native-worklets";

import { Colors } from "@/constants/colors";
import type { CardCorners } from "@/types/card";
import { detectYellowCardFromPixels } from "@/utils/cardDetection/yellowCard";

interface LiveCandidate {
  corners: CardCorners;
  confidence: number;
}

interface ViewportSize {
  width: number;
  height: number;
}

function maxCornerMovement(
  a: CardCorners,
  b: CardCorners
): number {
  const keys = [
    "topLeft",
    "topRight",
    "bottomRight",
    "bottomLeft",
  ] as const;

  let maximum = 0;

  for (const key of keys) {
    maximum = Math.max(
      maximum,
      Math.abs(a[key].x - b[key].x),
      Math.abs(a[key].y - b[key].y)
    );
  }

  return maximum;
}

function getEdgeStyle(
  a: { x: number; y: number },
  b: { x: number; y: number },
  viewport: ViewportSize
) {
  const x1 = a.x * viewport.width;
  const y1 = a.y * viewport.height;
  const x2 = b.x * viewport.width;
  const y2 = b.y * viewport.height;

  const length = Math.hypot(x2 - x1, y2 - y1);
  const angle = Math.atan2(y2 - y1, x2 - x1);

  return {
    left: (x1 + x2) / 2 - length / 2,
    top: (y1 + y2) / 2 - 1.5,
    width: length,
    transform: [{ rotate: `${angle}rad` }],
  };
}

export default function LiveCaptureScreen() {
  const router = useRouter();

  const { hasPermission, requestPermission } =
    useCameraPermission();

  const params = useLocalSearchParams<{
    cardWidth?: string;
    cardHeight?: string;
    cardUnits?: "mm" | "in";
  }>();

  const cardWidth = Number(params.cardWidth);
  const cardHeight = Number(params.cardHeight);
  const cardUnits = params.cardUnits ?? "mm";

  const validCalibration =
    Number.isFinite(cardWidth) &&
    Number.isFinite(cardHeight) &&
    cardWidth > 0 &&
    cardHeight > 0;

  const expectedAspectRatio = validCalibration
    ? cardWidth / cardHeight
    : 3;

  const photoOutput = usePhotoOutput({
    quality: 1,
  });

  const [viewport, setViewport] = useState<ViewportSize>({
    width: 390,
    height: 780,
  });

  // Keep the detection image small, preserving the viewport aspect ratio.
  const resizeScale =
    320 / Math.max(viewport.width, viewport.height);

  const scanWidth = Math.max(
    120,
    Math.round(viewport.width * resizeScale)
  );

  const scanHeight = Math.max(
    120,
    Math.round(viewport.height * resizeScale)
  );

  const { resizer } = useResizer({
    width: scanWidth,
    height: scanHeight,
    channelOrder: "rgb",
    dataType: "uint8",
    pixelLayout: "interleaved",
    scaleMode: "cover",
  });

  const [liveDetection, setLiveDetection] =
    useState<LiveCandidate | null>(null);

  const [status, setStatus] = useState(
    "Looking for your yellow WSP card..."
  );

  const [autoCaptureEnabled, setAutoCaptureEnabled] =
    useState(false);

  const autoCaptureRef = useRef(false);
  const captureInProgressRef = useRef(false);

  const previousCornersRef =
    useRef<CardCorners | null>(null);

  const stableFramesRef = useRef(0);
  const lastUiUpdateRef = useRef(0);

  // Captures the full-resolution photo, then uses the existing
  // normalization pipeline. The live outline is not used as
  // the final analysis geometry.
  const captureCurrentPhoto = useCallback(async () => {
    if (captureInProgressRef.current) {
      return;
    }

    if (!validCalibration) {
      Alert.alert(
        "Card Dimensions Missing",
        "Enter valid card dimensions before scanning."
      );
      return;
    }

    captureInProgressRef.current = true;
    setStatus("Capturing card...");

    try {
      const photo = await photoOutput.capturePhotoToFile(
        {},
        {}
      );

      // VisionCamera returns a filesystem path, not necessarily
      // a file:// URI.
      const imageUri = photo.filePath.startsWith("file://")
        ? photo.filePath
        : `file://${photo.filePath}`;

      router.push({
        pathname: "/normalize",
        params: {
          imageUri,
          cardWidth: cardWidth.toString(),
          cardHeight: cardHeight.toString(),
          cardUnits,
        },
      });
    } catch (error) {
      console.error("Photo capture failed:", error);

      captureInProgressRef.current = false;
      stableFramesRef.current = 0;
      previousCornersRef.current = null;

      setStatus("Capture failed. Please try again.");

      Alert.alert(
        "Capture Failed",
        "The photograph could not be saved. Please try again."
      );
    }
  }, [
    photoOutput,
    router,
    cardWidth,
    cardHeight,
    cardUnits,
    validCalibration,
  ]);

  // This callback runs on the ordinary React Native JS runtime.
  // It receives only the small detection result, not the image buffer.
  const handleLiveDetection = useCallback(
    (candidate: LiveCandidate | null) => {
      if (captureInProgressRef.current) {
        return;
      }

      const now = Date.now();

      if (
        !candidate ||
        candidate.confidence < 0.45
      ) {
        stableFramesRef.current = 0;
        previousCornersRef.current = null;

        if (now - lastUiUpdateRef.current >= 180) {
          setLiveDetection(null);
          setStatus(
            "Looking for your yellow WSP card..."
          );
          lastUiUpdateRef.current = now;
        }

        return;
      }

      const previous = previousCornersRef.current;

      if (
        previous &&
        maxCornerMovement(
          previous,
          candidate.corners
        ) < 0.025
      ) {
        stableFramesRef.current += 1;
      } else {
        stableFramesRef.current = 1;
      }

      previousCornersRef.current = candidate.corners;

      // Limit React UI updates; detection still runs independently.
      if (now - lastUiUpdateRef.current >= 120) {
        setLiveDetection(candidate);

        setStatus(
          stableFramesRef.current >= 8
            ? "Card stable — keep holding still."
            : "Card detected — hold steady."
        );

        lastUiUpdateRef.current = now;
      }

      // Require repeated stable detections before auto-capture.
      if (
        autoCaptureRef.current &&
        stableFramesRef.current >= 12
      ) {
        void captureCurrentPhoto();
      }
    },
    [captureCurrentPhoto]
  );

  // This callback executes on VisionCamera's frame worklet runtime.
  const processFrame = useCallback(
    (frame: Frame) => {
      "worklet";

      try {
        if (!resizer) {
          scheduleOnRN(handleLiveDetection, null);
          return;
        }

        // Input is YUV; the resizer outputs a small RGB buffer.
        const resized = resizer.resize(frame);

        try {
          const pixels = new Uint8Array(
            resized.getPixelBuffer()
          );

          const detection = detectYellowCardFromPixels(
            pixels,
            resized.width,
            resized.height,
            expectedAspectRatio,
            {
              pixelFormat: "rgb",
              closingRadius: 1,
              centerBiasWeight: 0.20,
              guideCenterX: 0.50,
              guideCenterY: 0.50,
              minComponentAreaFraction: 0.0015,
            }
          );

          if (detection) {
            scheduleOnRN(handleLiveDetection, {
              corners: detection.corners,
              confidence: detection.confidence,
            });
          } else {
            scheduleOnRN(handleLiveDetection, null);
          }
        } finally {
          resized.dispose();
        }
      } catch {
        scheduleOnRN(handleLiveDetection, null);
      } finally {
        // Always dispose the original camera frame.
        frame.dispose();
      }
    },
    [
      resizer,
      handleLiveDetection,
      expectedAspectRatio,
    ]
  );

  const frameOutput = useFrameOutput({
    pixelFormat: "yuv",
    targetResolution: {
      width: scanWidth * 2,
      height: scanHeight * 2,
    },
    dropFramesWhileBusy: true,
    enablePhysicalBufferRotation: false,
    onFrame: processFrame,
  });

  if (!hasPermission) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <Text style={styles.title}>
          Camera Access Required
        </Text>

        <Text style={styles.status}>
          Allow AccuCard to use the camera for live card detection.
        </Text>

        <Pressable
          style={styles.primaryButton}
          onPress={() => {
            void requestPermission();
          }}
        >
          <Text style={styles.buttonText}>
            Allow Camera Access
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const detectedCorners = liveDetection?.corners;

  const edges = detectedCorners
    ? [
        [detectedCorners.topLeft, detectedCorners.topRight],
        [detectedCorners.topRight, detectedCorners.bottomRight],
        [detectedCorners.bottomRight, detectedCorners.bottomLeft],
        [detectedCorners.bottomLeft, detectedCorners.topLeft],
      ] as const
    : [];

  return (
    <SafeAreaView
      style={styles.root}
      edges={["left", "right", "bottom"]}
    >
      <Camera
        style={StyleSheet.absoluteFill}
        device="back"
        isActive={true}
        outputs={[photoOutput, frameOutput]}
      />

      <View
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;

          if (width > 0 && height > 0) {
            setViewport((previous) =>
              Math.abs(previous.width - width) > 1 ||
              Math.abs(previous.height - height) > 1
                ? { width, height }
                : previous
            );
          }
        }}
      >
        {/* Status panel */}
        <View style={styles.statusPanel}>
          <Text style={styles.statusTitle}>
            Live Card Detection
          </Text>

          <Text style={styles.status}>
            {status}
          </Text>

          {liveDetection ? (
            <Text style={styles.confidence}>
              Heuristic score:{" "}
              {Math.round(liveDetection.confidence * 100)}%
            </Text>
          ) : null}
        </View>

        {/* Live four-corner outline */}
        {detectedCorners ? (
          <View
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          >
            {edges.map(([a, b], index) => (
              <View
                key={index}
                style={[
                  styles.cardEdge,
                  getEdgeStyle(a, b, viewport),
                ]}
              />
            ))}
          </View>
        ) : null}

        {/* Controls */}
        <View style={styles.controls}>
          <View style={styles.autoCaptureRow}>
            <View style={styles.autoCaptureText}>
              <Text style={styles.controlTitle}>
                Automatic capture
              </Text>

              <Text style={styles.controlDescription}>
                Capture after stable card detection.
              </Text>
            </View>

            <Switch
              value={autoCaptureEnabled}
              onValueChange={(enabled) => {
                autoCaptureRef.current = enabled;
                setAutoCaptureEnabled(enabled);

                stableFramesRef.current = 0;
                previousCornersRef.current = null;

                setStatus(
                  enabled
                    ? "Auto-capture armed — position the card."
                    : "Automatic capture disabled."
                );
              }}
              trackColor={{
                false: Colors.surfaceLight,
                true: Colors.accent,
              }}
              thumbColor={Colors.accentLight}
            />
          </View>

          <Pressable
            style={styles.primaryButton}
            disabled={!validCalibration || captureInProgressRef.current}
            onPress={() => {
              void captureCurrentPhoto();
            }}
          >
            <Text style={styles.buttonText}>
              Capture Manually
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000",
  },

  permissionContainer: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },

  title: {
    color: Colors.text,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },

  statusPanel: {
    position: "absolute",
    top: 14,
    left: 16,
    right: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(30, 27, 28, 0.82)",
  },

  statusTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "800",
  },

  status: {
    marginTop: 4,
    color: Colors.text,
    fontSize: 14,
    lineHeight: 20,
  },

  confidence: {
    marginTop: 3,
    color: Colors.accentLight,
    fontSize: 12,
  },

  cardEdge: {
    position: "absolute",
    height: 3,
    backgroundColor: "#E0D4AE",
    borderRadius: 2,
  },

  controls: {
    position: "absolute",
    bottom: 22,
    left: 16,
    right: 16,
    gap: 12,
  },

  autoCaptureRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(30, 27, 28, 0.88)",
    gap: 12,
  },

  autoCaptureText: {
    flex: 1,
  },

  controlTitle: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "700",
  },

  controlDescription: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },

  primaryButton: {
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: Colors.accentLight,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  buttonText: {
    color: Colors.background,
    fontSize: 16,
    fontWeight: "800",
  },
});
