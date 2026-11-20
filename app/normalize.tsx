import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Alert,
  Image as RNImage,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import type {
  CardCalibration,
  CardCorners
} from "@/types/card";

import {
  Gesture,
  GestureDetector,
} from "react-native-gesture-handler";

import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";

import CardROI, {
  Point,
} from "@/components/CardROI";

import {
  computeHomography,
  cornersToPixels,
  getDestinationSize,
  invertHomography,
} from "@/utils/perspective";

import { loadDownscaledRgba } from "@/utils/cardDetection/imagePixels";

import {
  detectYellowCardFromPixels,
} from "@/utils/cardDetection/yellowCard";

import { Colors } from "@/constants/colors";

interface ImageDimensions {
  width: number;
  height: number;
}

const DEFAULT_CORNERS: CardCorners = {
  topLeft: {
    x: 0.10,
    y: 0.10,
  },

  topRight: {
    x: 0.90,
    y: 0.10,
  },

  bottomRight: {
    x: 0.90,
    y: 0.90,
  },

  bottomLeft: {
    x: 0.10,
    y: 0.90,
  },
};

function parseInitialCorners(
  value?: string
): CardCorners | null {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as CardCorners;

    const points = [
      parsed.topLeft,
      parsed.topRight,
      parsed.bottomRight,
      parsed.bottomLeft,
    ];

    const valid = points.every(
      (point) =>
        point &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        point.x >= 0 &&
        point.x <= 1 &&
        point.y >= 0 &&
        point.y <= 1
    );

    return valid ? parsed : null;

  } catch {
    return null;
  }
}

export default function NormalizeScreen() {
  const router = useRouter();

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const autoDetectedUri = useRef<string | null>(null);

  const params = useLocalSearchParams<{
    imageUri?: string;
    cardWidth?: string;
    cardHeight?: string;
    cardUnits?: "mm" | "in";
    initialCorners?: string;
    autoDetect?: string;
  }>();

  const imageUri = params.imageUri;

  const cardWidth = Number(params.cardWidth);
  const cardHeight = Number(params.cardHeight);

  const cardCalibration: CardCalibration | undefined =
    Number.isFinite(cardWidth) &&
    Number.isFinite(cardHeight) &&
    cardWidth > 0 &&
    cardHeight > 0
      ? {
          width: cardWidth,
          height: cardHeight,
          units: params.cardUnits ?? "mm",
          source: "user-entered",
        }
      : undefined;
  
  const handlePerspectiveCorrection = () => {
    if (!imageDimensions) {
      Alert.alert(
        "Image Not Ready",
        "Please wait for the image to finish loading."
      );
      return;
    }

    console.log("Normalization params:", params);
    console.log("Card calibration:", cardCalibration);

    if (!cardCalibration) {
      Alert.alert(
        "Card Dimensions Missing",
        "Please enter the physical card dimensions before continuing."
      );
      return;
    }

    try {
      const sourceCorners = cornersToPixels(
        corners,
        imageDimensions.width,
        imageDimensions.height
      );

      const destinationSize = getDestinationSize(
        cardCalibration.width,
        cardCalibration.height
      );

      const destinationCorners = [
        { x: 0, y: 0 },
        { x: destinationSize.width, y: 0 },
        {
          x: destinationSize.width,
          y: destinationSize.height,
        },
        {
          x: 0,
          y: destinationSize.height,
        },
      ];

      const homography = computeHomography(
        sourceCorners,
        destinationCorners
      );

      const inverseHomography = invertHomography(homography);

      console.log("Homography:", homography);
      console.log("Inverse homography:", inverseHomography);

      console.log("=== PERSPECTIVE CORRECTION ===");
      console.log("Source corners:", sourceCorners);
      console.log("Destination size:", destinationSize);
      console.log("Destination corners:", JSON.stringify(destinationCorners, null, 2));
      console.log("Homography:", homography);

      router.push({
        pathname: "/review",
        params: {
          imageUri,
          sourceCorners: JSON.stringify(sourceCorners),
          outputWidth: destinationSize.width.toString(),
          outputHeight: destinationSize.height.toString(),

          cardWidth: cardCalibration.width.toString(),
          cardHeight: cardCalibration.height.toString(),
          cardUnits: cardCalibration.units,

          // These can remain for later if you want:
          homography: JSON.stringify(homography),
          inverseHomography: JSON.stringify(inverseHomography),
        },
      });
      
    } catch (error) {
      console.error(error);

      Alert.alert(
        "Correction Failed",
        "The selected card geometry could not be transformed."
      );
    }
  };    
  
  const [imageDimensions, setImageDimensions] =
    useState<ImageDimensions | null>(null);

  const [corners, setCorners] =
    useState<CardCorners>(
      () =>
        parseInitialCorners(params.initialCorners) ??
        DEFAULT_CORNERS
    );

  const [containerWidth, setContainerWidth] =
    useState(0);

  const [containerHeight, setContainerHeight] =
    useState(0);

  const [imageLoading, setImageLoading] =
    useState(true);

  const [imageError, setImageError] =
    useState(false);

  const [detectingCard, setDetectingCard] = useState(false);

  const [detectionStatus, setDetectionStatus] = useState(
    "Automatic detection has not been run yet."
  );

  
  const handleAutoDetect = useCallback(async () => {
    if (!imageUri || !imageDimensions) {
      return;
    }

    if (
      !Number.isFinite(cardWidth) ||
      !Number.isFinite(cardHeight) ||
      cardWidth <= 0 ||
      cardHeight <= 0
    ) {
      setDetectionStatus("Valid card dimensions are required.");
      return;
    }

    setDetectingCard(true);
    setDetectionStatus("Analyzing photograph...");

    try {
      const analysisImage = await loadDownscaledRgba(
        imageUri,
        imageDimensions.width,
        imageDimensions.height,
        480
      );

      const detection = detectYellowCardFromPixels(
        analysisImage.pixels,
        analysisImage.width,
        analysisImage.height,
        cardWidth / cardHeight,
        {
          centerBiasWeight: 0.35,
          guideCenterX: 0.50,
          guideCenterY: 0.50,
        }
      );

      if (!detection) {
        setDetectionStatus(
          "No reliable card found. Adjust the corners manually."
        );
        return;
      }

      setCorners(detection.corners);

      setDetectionStatus(
        `Card detected (${Math.round(detection.confidence * 100)}% heuristic score). Verify the corners before continuing.`
      );

      console.log("Automatic detection:", detection);
    } catch (error) {
      console.error("Card detection failed:", error);

      setDetectionStatus(
        "Detection failed. Manual corner adjustment is available."
      );
    } finally {
      setDetectingCard(false);
    }
  }, [imageUri, imageDimensions, cardWidth, cardHeight]);

  useEffect(() => {
    if (
      params.autoDetect !== "true" ||
      !imageUri ||
      !imageDimensions ||
      autoDetectedUri.current === imageUri
    ) {
      return;
    }

    autoDetectedUri.current = imageUri;

    void handleAutoDetect();

  }, [
    params.autoDetect,
    imageUri,
    imageDimensions,
    handleAutoDetect,
  ]);

  const pinchGesture = Gesture.Pinch()
    .onUpdate((event) => {
      const nextScale =
        savedScale.value * event.scale;

      scale.value = Math.max(
        1,
        Math.min(4, nextScale)
      );
    })
    .onEnd(() => {
      savedScale.value = scale.value;
    });
  
  const panGesture = Gesture.Pan()
    .minPointers(2)
    .maxPointers(2)
    .onUpdate((event) => {
      translateX.value =
        savedTranslateX.value + event.translationX;

      translateY.value =
        savedTranslateY.value + event.translationY;
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });
  
  const viewportGesture =
    Gesture.Simultaneous(
      pinchGesture,
      panGesture
    );

  const viewportAnimatedStyle =
    useAnimatedStyle(() => {
      return {
        transform: [
          { translateX: translateX.value },
          { translateY: translateY.value },
          { scale: scale.value },
        ],
      };
    });
  /*
   * ---------------------------------------------------
   * Get the ORIGINAL image dimensions.
   *
   * This is much more reliable than depending on the
   * expo-image onLoad event for dimensions.
   * ---------------------------------------------------
   */

  useEffect(() => {
    if (!imageUri) {
      return;
    }

    setImageLoading(true);
    setImageError(false);

    RNImage.getSize(
      imageUri,
      (width, height) => {
        console.log(
          "Original image dimensions:",
          width,
          "x",
          height
        );

        setImageDimensions({
          width,
          height,
        });

        setImageLoading(false);
      },
      (error) => {
        console.error(
          "Failed to determine image dimensions:",
          error
        );

        setImageError(true);
        setImageLoading(false);
      }
    );
  }, [imageUri]);

  /*
   * ---------------------------------------------------
   * Determine the size at which the image should be
   * displayed inside imageArea.
   *
   * This uses "contain" behavior.
   * ---------------------------------------------------
   */

  const displayDimensions = useMemo(() => {
    if (
      !imageDimensions ||
      containerWidth <= 0 ||
      containerHeight <= 0
    ) {
      return {
        width: 0,
        height: 0,
      };
    }

    const imageAspect =
      imageDimensions.width /
      imageDimensions.height;

    const containerAspect =
      containerWidth /
      containerHeight;

    let width: number;
    let height: number;

    if (imageAspect > containerAspect) {
      /*
       * Image is wider than the available area.
       */
      width = containerWidth;
      height = width / imageAspect;
    } else {
      /*
       * Image is taller than the available area.
       */
      height = containerHeight;
      width = height * imageAspect;
    }

    return {
      width,
      height,
    };
  }, [
    imageDimensions,
    containerWidth,
    containerHeight,
  ]);

  /*
   * ---------------------------------------------------
   * Because the image uses "contain" behavior, it may
   * not occupy the entire imageArea.
   *
   * Calculate the offset required to center it.
   * ---------------------------------------------------
   */

  const imageOffset = useMemo(() => {
    return {
      x:
        (containerWidth -
          displayDimensions.width) /
        2,

      y:
        (containerHeight -
          displayDimensions.height) /
        2,
    };
  }, [
    containerWidth,
    containerHeight,
    displayDimensions,
  ]);

  /*
   * ---------------------------------------------------
   * Image-area layout
   * ---------------------------------------------------
   */

  const handleLayout = useCallback(
    (event: any) => {
      const {
        width,
        height,
      } = event.nativeEvent.layout;

      console.log(
        "Image area:",
        width,
        "x",
        height
      );

      setContainerWidth(width);
      setContainerHeight(height);
    },
    []
  );

  /*
   * ---------------------------------------------------
   * Reset corners
   * ---------------------------------------------------
   */

  const resetCorners = useCallback(() => {
    setCorners({
      topLeft: { ...DEFAULT_CORNERS.topLeft },
      topRight: { ...DEFAULT_CORNERS.topRight },
      bottomRight: {
        ...DEFAULT_CORNERS.bottomRight,
      },
      bottomLeft: {
        ...DEFAULT_CORNERS.bottomLeft,
      },
    });
  }, []);

  /*
   * ---------------------------------------------------
   * Convert normalized displayed coordinates into
   * ORIGINAL image pixel coordinates.
   *
   * These are the coordinates we'll eventually feed
   * into the perspective transformation.
   * ---------------------------------------------------
   */

  const getOriginalImageCoordinates =
    useCallback(() => {
      if (!imageDimensions) {
        return null;
      }

      const convertPoint = (point: Point) => {
        return {
          x:
            point.x *
            imageDimensions.width,

          y:
            point.y *
            imageDimensions.height,
        };
      };

      return {
        topLeft: convertPoint(
          corners.topLeft
        ),

        topRight: convertPoint(
          corners.topRight
        ),

        bottomRight: convertPoint(
          corners.bottomRight
        ),

        bottomLeft: convertPoint(
          corners.bottomLeft
        ),
      };
    }, [corners, imageDimensions]);

  /*
   * ---------------------------------------------------
   * Basic quadrilateral validation
   * ---------------------------------------------------
   */

  const validateCorners = useCallback(() => {
    const points = [
      corners.topLeft,
      corners.topRight,
      corners.bottomRight,
      corners.bottomLeft,
    ];

    /*
     * All points should remain inside the image.
     */
    for (const point of points) {
      if (
        point.x < 0 ||
        point.x > 1 ||
        point.y < 0 ||
        point.y > 1
      ) {
        return false;
      }
    }

    /*
     * Shoelace formula for polygon area.
     */
    let area = 0;

    for (
      let i = 0;
      i < points.length;
      i++
    ) {
      const current = points[i];
      const next =
        points[(i + 1) % points.length];

      area +=
        current.x * next.y -
        next.x * current.y;
    }

    area = Math.abs(area) / 2;

    /*
     * Reject extremely small selections.
     */
    return area > 0.01;
  }, [corners]);

  /*
   * ---------------------------------------------------
   * Continue
   * ---------------------------------------------------
   */

  const continueToNextStep =
    useCallback(() => {
      if (!validateCorners()) {
        Alert.alert(
          "Invalid Card Geometry",
          "Please make sure the four corners form a valid card shape."
        );

        return;
      }

      const originalCoordinates =
        getOriginalImageCoordinates();

      if (!originalCoordinates) {
        Alert.alert(
          "Image Error",
          "The original image dimensions could not be determined."
        );

        return;
      }

      console.log(
        "================================"
      );

      console.log(
        "NORMALIZATION GEOMETRY"
      );

      console.log(
        "Original image:",
        imageDimensions
      );

      console.log(
        "Normalized corners:",
        corners
      );

      console.log(
        "Original-image coordinates:",
        originalCoordinates
      );

      console.log(
        "================================"
      );

      Alert.alert(
        "Card Geometry Accepted",
        "The four corners have been successfully recorded."
      );
    }, [
      validateCorners,
      getOriginalImageCoordinates,
      imageDimensions,
      corners,
    ]);

  /*
   * ---------------------------------------------------
   * No image supplied
   * ---------------------------------------------------
   */

  if (!imageUri) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>
            No Image Selected
          </Text>

          <Text style={styles.errorText}>
            Return to photo selection and choose a
            spray-card image.
          </Text>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() =>
              router.replace(
                "/import-photo"
              )
            }
          >
            <Text
              style={
                styles.primaryButtonText
              }
            >
              Choose Photo
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  /*
   * ---------------------------------------------------
   * Image failed
   * ---------------------------------------------------
   */

  if (imageError) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>
            Image Error
          </Text>

          <Text style={styles.errorText}>
            AccuCard could not load this image.
            Please try selecting another photo.
          </Text>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() =>
              router.replace(
                "/import-photo"
              )
            }
          >
            <Text
              style={
                styles.primaryButtonText
              }
            >
              Choose Another
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={styles.container}
      edges={["top", "bottom"]}
    >
      {/* ------------------------------------------- */}
      {/* Header                                      */}
      {/* ------------------------------------------- */}

      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>
            Normalize Card
          </Text>

          <Text style={styles.description}>
            Adjust the four corners so they align
            with the edges of the spray card.
          </Text>
        </View>

        <View
          style={styles.headerIconContainer}
        >
          <Text style={styles.headerIcon}>
            ◇
          </Text>
        </View>
      </View>

      {/* ------------------------------------------- */}
      {/* Image                                       */}
      {/* ------------------------------------------- */}

      <GestureDetector gesture={viewportGesture}>
        <View
          style={styles.imageArea}
          onLayout={handleLayout}
        >

          {/* ------------------------------------------------ */}
          {/* ZOOMABLE/PANNABLE IMAGE                          */}
          {/* ------------------------------------------------ */}

          <Animated.View
            style={[
              styles.imageTransformContainer,
              {
                width: displayDimensions.width,
                height: displayDimensions.height,
                left: imageOffset.x,
                top: imageOffset.y,
              },
              viewportAnimatedStyle,
            ]}
          >
            <Image
              source={imageUri}
              style={{
                width: displayDimensions.width,
                height: displayDimensions.height,
              }}
              contentFit="fill"
            />
          </Animated.View>

          {/* ------------------------------------------------ */}
          {/* FIXED-SIZE ROI OVERLAY                           */}
          {/* ------------------------------------------------ */}

          <CardROI
            corners={corners}

            containerWidth={containerWidth}
            containerHeight={containerHeight}

            imageWidth={displayDimensions.width}
            imageHeight={displayDimensions.height}

            imageOffsetX={imageOffset.x}
            imageOffsetY={imageOffset.y}

            scale={scale}
            translateX={translateX}
            translateY={translateY}

            onCornersChange={setCorners}
          />

        </View>
      </GestureDetector>

      {/* ------------------------------------------- */}
      {/* Instructions                               */}
      {/* ------------------------------------------- */}

      <View
        style={
          styles.instructionContainer
        }
      >
        <Text
          style={
            styles.instructionTitle
          }
        >
          Align the corners
        </Text>

        <Text
          style={
            styles.instructionText
          }
        >
          Drag each corner onto the
          corresponding corner of the spray
          card. Perspective in the photograph
          is okay.
        </Text>

        <TouchableOpacity
          style={styles.detectButton}
          onPress={handleAutoDetect}
          disabled={detectingCard || !imageDimensions}
        >
          <Text style={styles.detectButtonText}>
            {detectingCard ? "Detecting..." : "Auto-detect corners"}
          </Text>
        </TouchableOpacity>

        <Text style={styles.detectionStatus}>
          {detectionStatus}
        </Text>
      </View>

      {/* ------------------------------------------- */}
      {/* Controls                                   */}
      {/* ------------------------------------------- */}

      <View style={styles.controls}>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={resetCorners}
        >
          <Text
            style={
              styles.secondaryButtonText
            }
          >
            Reset Corners
          </Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => {
            scale.value = 1;
            savedScale.value = 1;

            translateX.value = 0;
            savedTranslateX.value = 0;

            translateY.value = 0;
            savedTranslateY.value = 0;
          }}
        >
          <Text style={styles.secondaryButtonText}>
            Reset View
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.primaryButton}
          onPress={
            continueToNextStep
          }
        >
          <Text
            style={
              styles.primaryButtonText
            }
          >
            Continue
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
            style={styles.primaryButton}
            onPress={handlePerspectiveCorrection}
          >
            <Text style={styles.primaryButtonText}>
              Test Perspective Correction
            </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  header: {
    flexDirection: "row",

    alignItems: "flex-start",

    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },

  headerText: {
    flex: 1,
    paddingRight: 16,
  },

  title: {
    color: Colors.text,

    fontSize: 28,
    fontWeight: "800",

    marginBottom: 6,
  },

  description: {
    color: Colors.textSecondary,

    fontSize: 15,
    lineHeight: 21,
  },

  headerIconContainer: {
    width: 46,
    height: 46,

    borderRadius: 12,

    backgroundColor:
      Colors.accent,

    justifyContent: "center",
    alignItems: "center",

    marginTop: 2,
  },

  headerIcon: {
    color: Colors.accentLight,

    fontSize: 24,
    fontWeight: "700",
  },

  imageArea: {
    flex: 1,

    marginHorizontal: 12,

    backgroundColor: "#292526",

    borderRadius: 14,

    overflow: "hidden",

    position: "relative",
  },

  imageWrapper: {
    position: "absolute",
  },

  image: {
    width: "100%",
    height: "100%",
  },

  imageTransformContainer: {
    position: "absolute",
  },

  loadingContainer: {
    flex: 1,

    justifyContent: "center",
    alignItems: "center",
  },

  loadingText: {
    color: Colors.textSecondary,

    fontSize: 16,
    fontWeight: "600",
  },

  instructionContainer: {
    paddingHorizontal: 20,

    paddingTop: 14,
    paddingBottom: 10,
  },

  instructionTitle: {
    color: Colors.text,

    fontSize: 16,
    fontWeight: "700",

    marginBottom: 4,
  },

  instructionText: {
    color: Colors.textSecondary,

    fontSize: 14,
    lineHeight: 20,
  },

  controls: {
    flexDirection: "row",

    gap: 12,

    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },

  secondaryButton: {
    flex: 1,

    minHeight: 52,

    borderRadius: 12,

    borderWidth: 2,
    borderColor: Colors.border,

    backgroundColor: Colors.surface,

    justifyContent: "center",
    alignItems: "center",
  },

  primaryButton: {
    flex: 1,

    minHeight: 52,

    borderRadius: 12,

    backgroundColor:
      Colors.accentLight,

    justifyContent: "center",
    alignItems: "center",
  },

  secondaryButtonText: {
    color: Colors.text,

    fontSize: 15,
    fontWeight: "700",

    textAlign: "center",
  },

  primaryButtonText: {
    color: Colors.background,

    fontSize: 16,
    fontWeight: "800",

    textAlign: "center",
  },

  errorContainer: {
    flex: 1,

    justifyContent: "center",
    alignItems: "center",

    paddingHorizontal: 30,
  },

  errorTitle: {
    color: Colors.text,

    fontSize: 26,
    fontWeight: "800",

    marginBottom: 10,
  },

  errorText: {
    color: Colors.textSecondary,

    fontSize: 16,
    lineHeight: 23,

    textAlign: "center",

    marginBottom: 24,
  },

  detectButton: {
    alignSelf: "flex-start",
    marginTop: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.accentLight,
    backgroundColor: Colors.surface,
  },

  detectButtonText: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "700",
  },

  detectionStatus: {
    marginTop: 6,
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
});