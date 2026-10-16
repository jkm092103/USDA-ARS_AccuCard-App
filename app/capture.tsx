import { useRef, useState } from "react";

import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { Colors } from "@/constants/colors";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  CameraType,
  CameraView,
  useCameraPermissions,
} from "expo-camera";
import { useLocalSearchParams, useRouter } from "expo-router";

export default function CaptureScreen() {
  const router = useRouter();

  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>("back");
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const cameraRef = useRef<CameraView>(null);

  const params = useLocalSearchParams<{
    cardWidth?: string;
    cardHeight?: string;
    cardUnits?: "mm" | "in";
  }>();

  const cardWidth = Number(params.cardWidth);
  const cardHeight = Number(params.cardHeight);
  const cardUnits = params.cardUnits ?? "mm";

  const hasCardDimensions =
    Number.isFinite(cardWidth) &&
    Number.isFinite(cardHeight) &&
    cardWidth > 0 &&
    cardHeight > 0;

  const cardAspectRatio = hasCardDimensions
    ? cardWidth / cardHeight
    : 1;

  // Actual size of the camera overlay
  const [overlaySize, setOverlaySize] = useState({
    width: 0,
    height: 0,
  });

  // Keep the guide within the camera viewport
  const maxGuideWidth = overlaySize.width * 0.90;
  const maxGuideHeight = overlaySize.height * 0.55;

  // Fit the card's aspect ratio within both limits
  const finalGuideWidth = Math.min(
    maxGuideWidth,
    maxGuideHeight * cardAspectRatio
  );

  const finalGuideHeight =
    cardAspectRatio > 0
      ? finalGuideWidth / cardAspectRatio
      : 0;

  // ---------------------------------------------------------
  // Camera permission
  // ---------------------------------------------------------

  if (!permission) {
    return (
      <SafeAreaView style={styles.centered}>
        <Text style={styles.message}>Checking camera permissions...</Text>
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.centered}>
        <Text style={styles.title}>Camera Access Required</Text>

        <Text style={styles.message}>
          AccuCard needs access to your camera to photograph spray cards.
        </Text>

        <TouchableOpacity
          style={styles.permissionButton}
          onPress={requestPermission}
        >
          <Text style={styles.buttonText}>Allow Camera Access</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------
  // Photo review screen
  // ---------------------------------------------------------

  if (photoUri) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.previewContainer}>
          <Image
            source={{ uri: photoUri }}
            style={styles.previewImage}
            resizeMode="contain"
          />
        </View>

        <View style={styles.reviewControls}>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => setPhotoUri(null)}
          >
            <Text style={styles.buttonText}>Retake</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => {
              // For now, simply log the accepted image.
              // Later this will send the image into
              // card detection / perspective correction.
              console.log("Accepted photo:", photoUri);
            }}
          >
            <Text style={styles.buttonText}>Use Photo</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------
  // Camera screen
  // ---------------------------------------------------------

  async function takePhoto() {
    if (!cameraRef.current) {
      return;
    }

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 1,
      });

      if (photo?.uri) {
        setPhotoUri(photo.uri);
        const imageUri = photo.uri;
        router.push({
          pathname: "/normalize",
          params: {
            imageUri,
            cardWidth: cardWidth.toString(),
            cardHeight: cardHeight.toString(),
            cardUnits,
          },
        });
      }
    } catch (error) {
      console.error("Failed to take photo:", error);
    }
  }
  
  function toggleCamera() {
    setFacing((current) => (current === "back" ? "front" : "back"));
  }

  return (
    <SafeAreaView style={styles.cameraContainer}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
      />

      {/* Camera guidance overlay */}
      <View
        style={styles.overlay}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;

          setOverlaySize({ width, height });
        }}
      >
        <View
          style={[
            styles.cardGuide,
            {
              width: finalGuideWidth,
              height: finalGuideHeight,
            },
          ]}
        >
          <Text style={styles.guideText}>
            Position spray card inside frame
          </Text>
        </View>
      </View>

      {/* Camera controls */}
      <View style={styles.controls}>
        <TouchableOpacity
          style={styles.controlButton}
          onPress={toggleCamera}
        >
          <Text style={styles.controlText}>Flip</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.captureButton}
          onPress={takePhoto}
        >
          <View style={styles.captureButtonInner} />
        </TouchableOpacity>

        <View style={styles.controlPlaceholder} />
      </View>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------
// Styles
// ---------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  cameraContainer: {
    flex: 1,
    backgroundColor: "#000",
  },

  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 30,
    backgroundColor: "#111",
  },

  title: {
    fontSize: 24,
    fontWeight: "700",
    color: Colors.text,
    marginBottom: 15,
    textAlign: "center",
  },

  message: {
    fontSize: 17,
    color: "#ddd",
    textAlign: "center",
    marginBottom: 25,
    lineHeight: 24,
  },

  permissionButton: {
    backgroundColor: "#2f80ed",
    paddingVertical: 15,
    paddingHorizontal: 25,
    borderRadius: 10,
  },

  buttonText: {
    color: Colors.background,
    fontSize: 17,
    fontWeight: "600",
  },

  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
  },

  cardGuide: {
    borderWidth: 3,
    borderColor: Colors.accentLight,
    borderRadius: 8,

    justifyContent: "flex-start",
    alignItems: "center",
  },

  guideText: {
    color: Colors.text,
    backgroundColor: "rgba(67, 61, 62, 0.75)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },

  controls: {
    position: "absolute",
    bottom: 30,
    left: 0,
    right: 0,
    height: 90,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
  },

  controlButton: {
    width: 70,
    height: 45,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
  },

  controlText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },

  controlPlaceholder: {
    width: 70,
  },

  captureButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
  },

  captureButtonInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: "#000",
  },

  previewContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#000",
  },

  previewImage: {
    width: "100%",
    height: "100%",
  },

  reviewControls: {
    height: 100,
    paddingHorizontal: 25,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#111",
  },

  secondaryButton: {
    backgroundColor: "#555",
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 10,
  },

  primaryButton: {
    backgroundColor: "#2f80ed",
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 10,
  },
});
