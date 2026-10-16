import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import Slider from "@react-native-community/slider";

import {
  Alert,
  LayoutChangeEvent,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";

import {
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { SafeAreaView } from "react-native-safe-area-context";

import {
  AlphaType,
  ColorType,
  Skia,
  useImage,
} from "@shopify/react-native-skia";

import { normalizeWspIllumination } from "@/utils/wspIllumination";


import { Colors } from "@/constants/colors";

import WspThresholdPreview from "@/components/WspThresholdPreview";

import {
  analyzeWsp,
  type WspAnalysisResult,
} from "@/utils/wsp";

export default function ResultsScreen() {
  const router =
    useRouter();

  const { width: screenWidth } =
    useWindowDimensions();

  const params =
    useLocalSearchParams<{
      correctedImageUri?: string;

      cardWidth?: string;
      cardHeight?: string;
      cardUnits?: "mm" | "in";

      outputWidth?: string;
      outputHeight?: string;
    }>();

  const correctedImageUri =
    params.correctedImageUri;

  const [normalizeLighting, setNormalizeLighting] = useState(false);

  const [originalPixels, setOriginalPixels] =
    useState<Uint8Array | null>(null);

  const [correctedPixels, setCorrectedPixels] =
    useState<Uint8Array | null>(null);

  const [illuminationStatus, setIlluminationStatus] =
    useState("Lighting correction is off.");

  const image =
    useImage(
      correctedImageUri ?? null
    );
  
  useEffect(() => {
    if (!image) {
      setOriginalPixels(null);
      setCorrectedPixels(null);
      return;
    }

    try {
      const width = image.width();
      const height = image.height();

      const readPixels = image.readPixels(0, 0, {
        width,
        height,
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Unpremul,
      });

      if (!(readPixels instanceof Uint8Array)) {
        throw new Error("Skia did not return an RGBA_8888 pixel buffer.");
      }

      // Save an independent copy of the original pixels.
      const source = new Uint8Array(readPixels);

      const normalized = normalizeWspIllumination(
        source,
        width,
        height,
        {
          strength: 0.75,
          maxGain: 1.5,
          minGain: 0.75,
        }
      );

      setOriginalPixels(source);
      setCorrectedPixels(normalized.pixels);

      setIlluminationStatus(
        `Correction prepared. Gain range: ` +
        `${normalized.minAppliedGain.toFixed(2)}–` +
        `${normalized.maxAppliedGain.toFixed(2)}.`
      );
    } catch (error) {
      console.error("Illumination correction failed:", error);

      setOriginalPixels(null);
      setCorrectedPixels(null);
      setIlluminationStatus("Correction unavailable for this image.");
    }
  }, [image]);

  const pixelsForAnalysis =
    normalizeLighting && correctedPixels
      ? correctedPixels
      : originalPixels;

  const outputWidth =
    Number(params.outputWidth);

  const outputHeight =
    Number(params.outputHeight);

  const cardWidth =
    Number(params.cardWidth);

  const cardHeight =
    Number(params.cardHeight);

  const units =
    params.cardUnits ?? "mm";

  /*
   * ------------------------------------------------
   * WSP settings
   * ------------------------------------------------
   */

  const [
    threshold,
    setThreshold,
  ] = useState(110);

  const [
    minStainArea,
    setMinStainArea,
  ] = useState(4);

  const [
    analysis,
    setAnalysis,
  ] = useState<WspAnalysisResult | null>(
    null
  );

  const [
    processing,
    setProcessing,
  ] = useState(false);

  const [
    imageAreaSize,
    setImageAreaSize,
    ] = useState({
    width: 0,
    height: 0,
    });

  const handleImageAreaLayout = (
    event: LayoutChangeEvent
  ) => {
    const {
        width,
        height,
    } = event.nativeEvent.layout;

    setImageAreaSize({
        width,
        height,
    });
};

  /*
   * ------------------------------------------------
   * Preview dimensions
   * ------------------------------------------------
   */

  const previewDimensions = useMemo(() => {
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

    const imageAspect =
      outputWidth /
      outputHeight;

    const areaAspect =
      imageAreaSize.width /
      imageAreaSize.height;

    let width: number;
    let height: number;

    /*
     * Image is wider than the available area.
     * Fit to width.
     */
    if (
      imageAspect > areaAspect
    ) {
      width = imageAreaSize.width;
      height =
        width / imageAspect;
    }

    /*
     * Image is taller/narrower than the
     * available area.
     * Fit to height.
     */
    else {
      height = imageAreaSize.height;
      width =
        height * imageAspect;
    }

    return {
      width,
      height,
    };
  }, [
    imageAreaSize,
    outputWidth,
    outputHeight,
  ]);

  const thresholdSourceImage = useMemo(() => {
    if (
      !image ||
      !normalizeLighting ||
      !correctedPixels
    ) {
      return image;
    }

    try {
      const data = Skia.Data.fromBytes(correctedPixels);

      const correctedImage = Skia.Image.MakeImage(
        {
          width: image.width(),
          height: image.height(),
          colorType: ColorType.RGBA_8888,
          alphaType: AlphaType.Unpremul,
        },
        data,
        image.width() * 4
      );

      return correctedImage ?? image;
    } catch (error) {
      console.error("Could not create normalized preview image:", error);
      return image;
    }
  }, [image, normalizeLighting, correctedPixels]);

  /*
   * ------------------------------------------------
   * Analyze
   * ------------------------------------------------
   */

  const handleAnalyze =
    useCallback(async () => {
      if (!image) {
        Alert.alert(
          "Image Not Ready",
          "The corrected card image is still loading."
        );

        return;
      }

      try {
        setProcessing(true);

        /*
         * Pull the corrected image pixels
         * into JavaScript.
         */
        const pixels =
          image.readPixels();

        if (!pixels) {
          throw new Error(
            "Unable to read image pixels."
          );
        }

        /*
         * Our current processing assumes
         * RGBA 8-bit output.
         *
         * Four bytes per pixel.
         */
        const expectedLength =
          image.width() *
          image.height() *
          4;

        if (
          pixels.length <
          expectedLength
        ) {
          throw new Error(
            `Unexpected pixel buffer size: ${pixels.length}`
          );
        }

        /*
         * Run the WSP engine.
         */
        const result =
          analyzeWsp(
            pixelsForAnalysis as Uint8Array,
            image.width(),
            image.height(),
            {
              threshold,
              minStainAreaPx:
                minStainArea,
            }
          );

        setAnalysis(result);

        console.log(
          "WSP analysis:",
          result
        );
      } catch (error) {
        console.error(
          "WSP analysis failed:",
          error
        );

        Alert.alert(
          "WSP Processing Failed",
          error instanceof Error
            ? error.message
            : "Unable to process the card."
        );
      } finally {
        setProcessing(false);
      }
    }, [
      image,
      threshold,
      minStainArea,
    ]);

  /*
   * ------------------------------------------------
   * Render
   * ------------------------------------------------
   */

  return (
    <SafeAreaView
      style={styles.container}
    >
      <View
        style={styles.header}
      >
        <Text
          style={styles.title}
        >
          WSP Analysis
        </Text>

        <Text
          style={styles.subtitle}
        >
          Threshold and inspect the
          corrected water-sensitive paper.
        </Text>
      </View>

      <View
        style={styles.imageArea}
        onLayout={handleImageAreaLayout}
      >
        {correctedImageUri &&
        previewDimensions.width > 0 ? (
            <WspThresholdPreview
              image={thresholdSourceImage}
              threshold={threshold}
              displayWidth={previewDimensions.width}
              displayHeight={previewDimensions.height}
            />
        ) : (
            <Text style={styles.errorText}>
            Corrected image unavailable.
            </Text>
        )}
      </View>
      
      <View style={styles.illuminationRow}>
        <View style={styles.illuminationTextContainer}>
          <Text style={styles.illuminationTitle}>
            Normalize lighting
          </Text>

          <Text style={styles.illuminationDescription}>
            Compensate for uneven illumination before thresholding.
          </Text>
        </View>

        <Switch
          value={normalizeLighting}
          onValueChange={setNormalizeLighting}
          disabled={!correctedPixels}
          trackColor={{
            false: Colors.surfaceLight,
            true: Colors.accent,
          }}
          thumbColor={
            normalizeLighting
              ? Colors.accentLight
              : Colors.textSecondary
          }
        />
      </View>

      <Text style={styles.illuminationStatus}>
        {illuminationStatus}
      </Text>

      {/* -------------------------------------- */}
      {/* Threshold                              */}
      {/* -------------------------------------- */}

      <View
        style={styles.card}
      >
        <Text
          style={styles.sectionTitle}
        >
          Threshold
        </Text>

        <Text
          style={styles.valueText}
        >
          {threshold}
        </Text>

        <View style={styles.thresholdControl}>
            
            <Slider
                style={styles.slider}
                minimumValue={0}
                maximumValue={255}
                step={1}
                value={threshold}
                onValueChange={(value) =>
                setThreshold(Math.round(value))
                }
                minimumTrackTintColor={
                Colors.accentLight
                }
                maximumTrackTintColor={
                Colors.surfaceLight
                }
                thumbTintColor={
                Colors.accentLight
                }
            />

            <View style={styles.sliderLabels}>
                <Text style={styles.sliderLabel}>
                0
                </Text>

                <Text style={styles.sliderLabel}>
                255
                </Text>
            </View>

            <Text style={styles.description}>
                Higher values require darker pixels
                to be classified as stain.
            </Text>
        </View>

        <Text
          style={styles.description}
        >
          Higher values require darker
          pixels to be classified as stain.
        </Text>
      </View>

      {/* -------------------------------------- */}
      {/* Minimum stain area                     */}
      {/* -------------------------------------- */}

      <View
        style={styles.card}
      >
        <Text
          style={styles.sectionTitle}
        >
          Minimum Stain Area
        </Text>

        <Text
          style={styles.valueText}
        >
          {minStainArea} px
        </Text>

        <View
          style={styles.thresholdRow}
        >
          <TouchableOpacity
            style={styles.smallButton}
            onPress={() =>
              setMinStainArea(
                Math.max(
                  1,
                  minStainArea - 1
                )
              )
            }
          >
            <Text
              style={styles.buttonText}
            >
              −
            </Text>
          </TouchableOpacity>

          <Text
            style={styles.description}
          >
            Remove tiny connected
            components from the result.
          </Text>

          <TouchableOpacity
            style={styles.smallButton}
            onPress={() =>
              setMinStainArea(
                minStainArea + 1
              )
            }
          >
            <Text
              style={styles.buttonText}
            >
              +
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* -------------------------------------- */}
      {/* Analyze                                */}
      {/* -------------------------------------- */}

      <TouchableOpacity
        style={styles.primaryButton}
        onPress={handleAnalyze}
        disabled={processing}
      >
        <Text
          style={
            styles.primaryButtonText
          }
        >
          {processing
            ? "Processing..."
            : "Analyze WSP Card"}
        </Text>
      </TouchableOpacity>

      {/* -------------------------------------- */}
      {/* Results                                */}
      {/* -------------------------------------- */}

      {analysis && (
        <View
          style={styles.card}
        >
          <Text
            style={styles.sectionTitle}
          >
            Analysis Results
          </Text>

          <Text
            style={styles.resultText}
          >
            Stain pixels:{" "}
            {analysis.stainPixels.toLocaleString()}
          </Text>

          <Text
            style={styles.resultText}
          >
            Coverage:{" "}
            {analysis.coveragePercent.toFixed(
              2
            )}
            %
          </Text>

          <Text
            style={styles.resultText}
          >
            Accepted stains:{" "}
            {analysis.stains.length.toLocaleString()}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={
          styles.secondaryButton
        }
        onPress={() =>
          router.back()
        }
      >
        <Text
          style={styles.buttonText}
        >
          Back to Review
        </Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles =
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor:
        Colors.background,
      paddingHorizontal: 16,
      paddingTop: 0,
    },

    header: {
      paddingTop: 0,
      paddingBottom: 8,
      alignItems: "flex-start",
    },

    title: {
      color: Colors.text,
      fontSize: 28,
      fontWeight: "800",
    },

    subtitle: {
      color:
        Colors.textSecondary,
      fontSize: 15,
      marginTop: 6,
    },

    imageArea: {
      flex: 2,

      backgroundColor:
        "#292526",

      borderRadius: 14,
      borderWidth: 1,
      borderColor:
        Colors.border,

      overflow: "hidden",

      justifyContent:
        "center",
      alignItems:
        "center",
    },

    card: {
      backgroundColor:
        Colors.surface,

      borderRadius: 14,

      padding: 14,

      marginTop: 10,

      borderWidth: 1,
      borderColor:
        Colors.border,
    },

    sectionTitle: {
      color: Colors.text,
      fontSize: 16,
      fontWeight: "700",
    },

    valueText: {
      color: Colors.text,
      fontSize: 22,
      fontWeight: "800",
      marginTop: 4,
    },

    thresholdRow: {
      flexDirection:
        "row",
      alignItems:
        "center",
      gap: 10,
      marginTop: 8,
    },

    thresholdBar: {
      flex: 1,
      height: 8,
      backgroundColor:
        Colors.background,
      borderRadius: 4,
      overflow: "hidden",
    },

    thresholdFill: {
      height: "100%",
      backgroundColor:
        Colors.accentLight,
    },

    smallButton: {
      width: 38,
      height: 38,

      borderRadius: 10,

      backgroundColor:
        Colors.surfaceLight,

      justifyContent:
        "center",
      alignItems:
        "center",
    },

    primaryButton: {
      backgroundColor:
        Colors.accent,

      borderRadius: 12,

      paddingVertical: 15,

      alignItems:
        "center",

      marginTop: 10,
    },

    secondaryButton: {
      backgroundColor:
        Colors.surfaceLight,

      borderRadius: 12,

      paddingVertical: 14,

      alignItems:
        "center",

      marginTop: 10,
    },

    primaryButtonText: {
      color: Colors.text,
      fontSize: 16,
      fontWeight: "800",
    },

    buttonText: {
      color: Colors.text,
      fontSize: 16,
      fontWeight: "700",
    },

    description: {
      color:
        Colors.textSecondary,
      fontSize: 13,
      lineHeight: 18,
      flex: 1,
      marginTop: 5,
    },

    resultText: {
      color: Colors.text,
      fontSize: 15,
      marginTop: 7,
    },

    errorText: {
      color:
        Colors.textSecondary,
      textAlign: "center",
      paddingHorizontal: 20,
    },

    thresholdControl: {
        backgroundColor: Colors.surface,

        borderRadius: 14,

        padding: 2,

        marginTop: 6,

        borderColor: Colors.border,
    },

    thresholdHeader: {
        flexDirection: "row",

        justifyContent: "space-between",
        alignItems: "center",
    },

    thresholdValue: {
        color: Colors.text,

        fontSize: 16,

        fontWeight: "800",
    },

    slider: {
        width: "100%",
        height: 20,

        marginTop: 4,
    },

    sliderLabels: {
        flexDirection: "row",

        justifyContent: "space-between",

        paddingHorizontal: 4,
    },

    sliderLabel: {
        color: Colors.textSecondary,

        fontSize: 12,

        fontWeight: "600",
    },

    illuminationRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginTop: 8,
      marginBottom: 4,
    },

    illuminationTextContainer: {
      flex: 1,
    },

    illuminationTitle: {
      color: Colors.text,
      fontSize: 15,
      fontWeight: "700",
    },

    illuminationDescription: {
      color: Colors.textSecondary,
      fontSize: 12,
      lineHeight: 16,
      marginTop: 2,
    },

    illuminationStatus: {
      color: Colors.textSecondary,
      fontSize: 11,
      lineHeight: 15,
      marginBottom: 6,
    },
  });