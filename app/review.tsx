import React, { 
  useRef, 
  useState, 
  useMemo,
} from "react";

import {
  Alert,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import {
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { SafeAreaView } from "react-native-safe-area-context";

import { Colors } from "@/constants/colors";
import PerspectiveCard from "@/components/PerspectiveCard";

import {
  File,
  Paths,
} from "expo-file-system";

interface ImageAreaSize {
  width: number;
  height: number;
}

export default function ReviewScreen() {
  const router = useRouter();

  const canvasRef = useRef<any>(null);

  const [isSaving, setIsSaving] =
    useState(false);

  const params = useLocalSearchParams<{
    imageUri: string;

    // We still accept sourceCorners because normalize.tsx
    // may continue passing them.
    sourceCorners?: string;

    // Homography values calculated during normalization.
    homography?: string;
    inverseHomography?: string;

    outputWidth: string;
    outputHeight: string;

    cardWidth?: string;
    cardHeight?: string;
    cardUnits?: "mm" | "in";
  }>();

  // ----------------------------------------
  // Parse transformation parameters
  // ----------------------------------------

  const inverseHomography = params.inverseHomography
    ? JSON.parse(params.inverseHomography)
    : null;

  const outputWidth = Number(params.outputWidth);
  const outputHeight = Number(params.outputHeight);

  const cardWidth = Number(params.cardWidth);
  const cardHeight = Number(params.cardHeight);

  const units = params.cardUnits ?? "mm";

  // ----------------------------------------
  // Image-area dimensions
  // ----------------------------------------

  const [imageAreaSize, setImageAreaSize] =
    useState<ImageAreaSize>({
      width: 0,
      height: 0,
    });

  const handleImageAreaLayout = (
    event: LayoutChangeEvent
  ) => {
    const { width, height } = event.nativeEvent.layout;

    setImageAreaSize({
      width,
      height,
    });
  };

  // ----------------------------------------
  // Calculate display dimensions
  // ----------------------------------------

  const displayDimensions = useMemo(() => {
    if (
      imageAreaSize.width <= 0 ||
      imageAreaSize.height <= 0 ||
      !Number.isFinite(outputWidth) ||
      !Number.isFinite(outputHeight) ||
      outputWidth <= 0 ||
      outputHeight <= 0
    ) {
      return {
        width: 0,
        height: 0,
      };
    }

    const aspectRatio =
      outputHeight / outputWidth;

    /*
     * Start by fitting the corrected card to the
     * available width.
     */
    let width = imageAreaSize.width;
    let height = width * aspectRatio;

    /*
     * If that would exceed the available height,
     * fit to the height instead.
     */
    if (height > imageAreaSize.height) {
      height = imageAreaSize.height;
      width = height / aspectRatio;
    }

    return {
      width,
      height,
    };
  }, [
    imageAreaSize.width,
    imageAreaSize.height,
    outputWidth,
    outputHeight,
  ]);

  // ----------------------------------------
  // Button handlers
  // ----------------------------------------

  const handleAdjustCorners = () => {
    if (!params.imageUri) {
      Alert.alert(
        "Image Missing",
        "The original image could not be found."
      );

      return;
    }

    router.push({
      pathname: "/normalize",

      params: {
        imageUri: params.imageUri,
        cardWidth: params.cardWidth,
        cardHeight: params.cardHeight,
        cardUnits: units,
      },
    });
  };

  const handleUseCard = async () => {
    if (isSaving) {
      return;
    }

    if (!canvasRef.current) {
      Alert.alert(
        "Snapshot Error",
        "The corrected card preview is not ready yet."
      );

      return;
    }

    if (
      !Number.isFinite(outputWidth) ||
      !Number.isFinite(outputHeight) ||
      outputWidth <= 0 ||
      outputHeight <= 0
    ) {
      Alert.alert(
        "Invalid Image Size",
        "The corrected card dimensions could not be determined."
      );

      return;
    }

    try {
      setIsSaving(true);

      /*
      * Capture the current Skia canvas.
      *
      * We use the asynchronous version because our
      * perspective renderer contains an image texture.
      */
      const snapshot =
        await canvasRef.current
          .makeImageSnapshotAsync();

      if (!snapshot) {
        throw new Error(
          "Skia returned no snapshot."
        );
      }

      /*
      * Encode as PNG.
      *
      * encodeToBytes() uses PNG by default.
      */
      const bytes =
        snapshot.encodeToBytes();

      if (!bytes || bytes.length === 0) {
        throw new Error(
          "The snapshot contained no image data."
        );
      }

      /*
      * Save the corrected image into the app's
      * cache directory.
      *
      * Use a unique name so repeated tests don't
      * collide with one another.
      */
      const filename =
        `accucard-corrected-${Date.now()}.png`;

      const outputFile =
        new File(
          Paths.cache,
          filename
        );

      outputFile.create();

      outputFile.write(bytes);

      console.log(
        "Corrected card saved:",
        outputFile.uri
      );

      console.log(
        "Snapshot dimensions:",
        snapshot.width(),
        "x",
        snapshot.height()
      );

      /*
      * Hand the corrected image to the future
      * analysis page.
      */
      router.push({
        pathname: "/results",
        params: {
          correctedImageUri:
            outputFile.uri,

          cardWidth:
            params.cardWidth,

          cardHeight:
            params.cardHeight,

          cardUnits:
            params.cardUnits ?? "mm",

          outputWidth:
            outputWidth.toString(),

          outputHeight:
            outputHeight.toString(),
        },
      });
    } catch (error) {
      console.error(
        "Failed to create corrected card:",
        error
      );

      Alert.alert(
        "Normalization Failed",
        "The corrected card image could not be saved."
      );
    } finally {
      setIsSaving(false);
    }
  };

  // ----------------------------------------
  // Validate rendering state
  // ----------------------------------------

  const canRenderPerspective =
    Boolean(params.imageUri) &&
    Array.isArray(inverseHomography) &&
    inverseHomography.length === 9 &&
    inverseHomography.every(
      (value: unknown) =>
        typeof value === "number" &&
        Number.isFinite(value)
    ) &&
    Number.isFinite(outputWidth) &&
    Number.isFinite(outputHeight) &&
    outputWidth > 0 &&
    outputHeight > 0 &&
    displayDimensions.width > 0 &&
    displayDimensions.height > 0;

  // ----------------------------------------
  // UI
  // ----------------------------------------

  return (
    <SafeAreaView style={styles.container}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>
          Review Card
        </Text>

        <Text style={styles.subtitle}>
          Verify that the card has been correctly
          straightened before continuing.
        </Text>
      </View>

      {/* ===================================== */}
      {/* CORRECTED CARD PREVIEW                 */}
      {/* ===================================== */}

      <View
        style={styles.imageArea}
        onLayout={handleImageAreaLayout}
      >
        {canRenderPerspective ? (
          <PerspectiveCard
            imageUri={params.imageUri}
            inverseHomography={inverseHomography}
            outputWidth={outputWidth}
            outputHeight={outputHeight}
            displayWidth={displayDimensions.width}
            displayHeight={displayDimensions.height}
            canvasRef={canvasRef}
          />
        ) : (
          <Text style={styles.missingImageText}>
            Unable to generate corrected card.
          </Text>
        )}
      </View>

      {/* Card information */}
      <View style={styles.infoCard}>

        <Text style={styles.infoTitle}>
          Card Dimensions
        </Text>

        <Text style={styles.infoValue}>
          {Number.isFinite(cardWidth)
            ? cardWidth
            : "—"}{" "}
          {units}
          {" × "}
          {Number.isFinite(cardHeight)
            ? cardHeight
            : "—"}{" "}
          {units}
        </Text>

        <Text style={styles.infoDescription}>
          These dimensions establish the physical scale
          used for subsequent image analysis.
        </Text>

      </View>

      {/* Buttons */}
      <View style={styles.buttonArea}>

        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={handleAdjustCorners}
        >
          <Text style={styles.secondaryButtonText}>
            Adjust Corners
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.primaryButton}
          onPress={handleUseCard}
          disabled={isSaving}
        >
          <Text style={styles.primaryButtonText}>
            {isSaving
              ? "Saving Card..."
              : "Use This Card"}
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
    paddingHorizontal: 20,
  },

  header: {
    paddingTop: 12,
    paddingBottom: 16,
  },

  title: {
    color: Colors.text,
    fontSize: 28,
    fontWeight: "700",
  },

  subtitle: {
    color: Colors.textSecondary,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
  },

  imageArea: {
    flex: 1,
    minHeight: 250,
    backgroundColor: "#222",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: "hidden",

    alignItems: "center",
    justifyContent: "center",
  },

  missingImageText: {
    color: Colors.textSecondary,
    fontSize: 16,
    textAlign: "center",
    paddingHorizontal: 20,
  },

  infoCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 16,
    marginTop: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },

  infoTitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },

  infoValue: {
    color: Colors.text,
    fontSize: 21,
    fontWeight: "700",
    marginTop: 5,
  },

  infoDescription: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
  },

  buttonArea: {
    paddingTop: 14,
    paddingBottom: 10,
    gap: 10,
  },

  primaryButton: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
  },

  primaryButtonText: {
    color: Colors.text,
    fontSize: 17,
    fontWeight: "700",
  },

  secondaryButton: {
    backgroundColor: Colors.surfaceLight,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },

  secondaryButtonText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "600",
  },
});