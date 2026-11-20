
import { useCallback, useRef, useState } from "react";

import type { CardCorners } from "@/types/card";

import {
  detectYellowCardFromPixels,
} from "@/utils/cardDetection/yellowCard";

import {
  loadDownscaledRgba,
} from "@/utils/cardDetection/imagePixels";

import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import {
  WebView,
  type WebViewMessageEvent
} from "react-native-webview";

import { File, Paths } from "expo-file-system";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Colors } from "@/constants/colors";

// ---------------------------------------------------------
// Message types exchanged between WebView and React Native
// ---------------------------------------------------------

interface CameraMessage {
  type: string;
  message?: string;
  secureContext?: boolean;
  mediaDevicesAvailable?: boolean;
  videoWidth?: number;
  videoHeight?: number;
  trackWidth?: number;
  trackHeight?: number;
  frameWidth?: number;
  frameHeight?: number;
  dataUrl?: string;
  facingMode?: string;
  corners?: CardCorners;
  confidence?: number;
  automatic?: boolean;
}

const CAMERA_TEST_HTML = String.raw`
<!DOCTYPE html>
<html>
<head>
  <meta
    name="viewport"
    content="width=device-width, initial-scale=1, maximum-scale=1"
  />

  <meta charset="UTF-8" />

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 16px;
      background: #433D3E;
      color: #F4F1E8;
      font-family: -apple-system, sans-serif;
    }

    h2 {
      font-size: 20px;
      margin: 0 0 8px;
    }

    p {
      font-size: 13px;
      color: #D8D3C5;
      line-height: 1.5;
    }

    .camera-container {
      width: 100%;
      background: #000;
      border-radius: 14px;
      overflow: hidden;
      margin-top: 16px;
      position: relative;
    }

    video {
      display: block;
      width: 100%;
      height: auto;
      background: #000;
      object-fit: contain;
    }

    #overlayCanvas {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }

    button {
      width: 100%;
      min-height: 48px;
      border: 0;
      border-radius: 10px;
      margin-top: 12px;
      padding: 12px;
      background: #E0D4AE;
      color: #433D3E;
      font-size: 15px;
      font-weight: 700;
    }

    button:disabled {
      opacity: 0.4;
    }

    .secondary {
      background: #59546F;
      color: #F4F1E8;
    }

    .status {
      margin-top: 14px;
      padding: 12px;
      background: #59546F;
      border-radius: 10px;
      font-size: 13px;
      line-height: 1.5;
    }
  </style>
</head>

<body>
  <h2>AccuCard Camera Test</h2>

  <p>
    This screen tests iPhone camera access through an embedded
    web interface.
  </p>

  <div class="camera-container">
    <video
      id="video"
      autoplay
      muted
      playsinline
      webkit-playsinline
    ></video>

    <canvas id="overlayCanvas"></canvas>
  </div>

  <button id="startButton" onclick="startCamera()">
    Start Camera
  </button>

  <button
    id="captureButton"
    class="secondary"
    onclick="captureFrame()"
    disabled
  >
    Capture Test Frame
  </button>

  <button
    id="stopButton"
    class="secondary"
    onclick="stopCamera()"
    disabled
  >
    Stop Camera
  </button>

  <div class="status" id="status">
    Checking browser camera support...
  </div>

  <script>  
    const video = document.getElementById("video");
    const statusBox = document.getElementById("status");

    const startButton = document.getElementById("startButton");
    const captureButton = document.getElementById("captureButton");
    const stopButton = document.getElementById("stopButton");

    const overlayCanvas = document.getElementById("overlayCanvas");
    const overlayContext = overlayCanvas.getContext("2d");

    let cameraStream = null;
    let scanTimer = null;
    let waitingForNative = false;
    let captureInProgress = false;

    let latestDetectedCorners = null;

    function sendMessage(payload) {
      if (
        window.ReactNativeWebView &&
        window.ReactNativeWebView.postMessage
      ) {
        window.ReactNativeWebView.postMessage(
          JSON.stringify(payload)
        );
      }
    }

    function updateStatus(message) {
      statusBox.textContent = message;

      sendMessage({
        type: "STATUS",
        message,
      });
    }

    function reportCapabilities() {
      sendMessage({
        type: "PAGE_READY",
        secureContext: window.isSecureContext,
        mediaDevicesAvailable: !!(
          navigator.mediaDevices &&
          navigator.mediaDevices.getUserMedia
        ),
      });

      if (!window.isSecureContext) {
        updateStatus("Page is not recognized as a secure context.");
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        updateStatus("Camera API unavailable.");
        return;
      }

      updateStatus("Camera API available. Ready to start.");
    }

    // ---------------------------------------------------------
    // CAMERA INITIALIZATION
    // ---------------------------------------------------------

    
    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        updateStatus("Camera access is not supported.");
        return;
      }

      try {
        updateStatus("Requesting camera permission...");

        // Stop any previous camera stream.
        if (cameraStream) {
          cameraStream.getTracks().forEach(track => track.stop());
          cameraStream = null;
        }

        if (window.cameraStream) {
          window.cameraStream.getTracks().forEach(track => track.stop());
          window.cameraStream = null;
        }

        // Step 1: Request initial camera access.
        // This allows iOS to expose camera device labels and IDs.
        updateStatus("Requesting initial camera access...");

        const initialStream =
          await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: true,
          });

        cameraStream = initialStream;
        window.cameraStream = initialStream;

        // Step 2: Enumerate available cameras.
        updateStatus("Identifying available cameras...");

        const devices =
          await navigator.mediaDevices.enumerateDevices();

        const cameras = devices.filter(
          device => device.kind === "videoinput"
        );

        console.log(
          "Available cameras:",
          cameras.map(camera => ({
            label: camera.label,
            deviceId: camera.deviceId,
          }))
        );

        sendMessage({
          type: "CAMERA_DEVICES",
          devices: cameras.map(camera => ({
            label: camera.label,
            deviceId: camera.deviceId,
          })),
        });

        // Step 3: Find the standard rear camera.
        const rearCamera =
          cameras.find(camera =>
            /back camera/i.test(camera.label)
          ) ||
          cameras.find(camera =>
            /back|rear|environment/i.test(camera.label)
          );

        if (!rearCamera || !rearCamera.deviceId) {
          throw new Error(
            "No usable rear-facing camera was found."
          );
        }

        console.log(
          "Selected rear camera:",
          rearCamera.label
        );

        // Step 4: Stop the initial stream.
        cameraStream.getTracks().forEach(
          track => track.stop()
        );

        cameraStream = null;
        window.cameraStream = null;

        // Step 5: Request the selected rear camera.
        updateStatus(
          "Starting rear camera: " + rearCamera.label
        );

        cameraStream =
          await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              deviceId: {
                exact: rearCamera.deviceId,
              },
              width: {
                ideal: 1920,
              },
              height: {
                ideal: 1080,
              },
              frameRate: {
                ideal: 30,
              },
            },
          });

        window.cameraStream = cameraStream;

        // Step 6: Verify the selected camera.
        const track = cameraStream.getVideoTracks()[0];
        const settings = track.getSettings();

        console.log("Active camera:", track.label);
        console.log("Camera settings:", settings);

        // Step 7: Attach the stream to the existing video element.
        video.srcObject = cameraStream;

        await video.play();

        // Wait until the video dimensions are available.
        if (!video.videoWidth || !video.videoHeight) {
          await new Promise(resolve => {
            video.addEventListener(
              "loadedmetadata",
              resolve,
              { once: true }
            );
          });
        }

        updateStatus("Rear camera ready!");

        // Enable camera controls.
        captureButton.disabled = false;
        stopButton.disabled = false;
        startButton.disabled = true;

        // Initialize detection overlay dimensions.
        overlayCanvas.width = video.videoWidth;
        overlayCanvas.height = video.videoHeight;

        updateStatus(
          "Camera active: " +
          video.videoWidth + " × " +
          video.videoHeight +
          ". Searching for WSP card..."
        );

        // Notify React Native.
        sendMessage({
          type: "CAMERA_READY",

          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,

          trackWidth: settings.width || video.videoWidth,
          trackHeight: settings.height || video.videoHeight,

          facingMode: settings.facingMode || "unknown",
        });

        // Start the existing live detection workflow.
        startLiveDetection();

      } catch (error) {
        console.error("Camera initialization failed:", error);

        // Clean up any partially initialized stream.
        if (cameraStream) {
          cameraStream.getTracks().forEach(
            track => track.stop()
          );
        }

        cameraStream = null;
        window.cameraStream = null;

        video.srcObject = null;

        captureButton.disabled = true;
        stopButton.disabled = true;
        startButton.disabled = false;

        updateStatus(
          "Camera error: " +
          error.name + " — " + error.message
        );

        sendMessage({
          type: "CAMERA_ERROR",
          message: error.name + ": " + error.message,
        });
      }
    }


    // ---------------------------------------------------------
    // LIVE FRAME TRANSFER
    // ---------------------------------------------------------

    function startLiveDetection() {
      if (!cameraStream) return;

      waitingForNative = false;

      requestLiveFrame();
    }

    function requestLiveFrame() {
      if (!cameraStream || waitingForNative) return;

      if (!video.videoWidth || !video.videoHeight) {
        scanTimer = setTimeout(requestLiveFrame, 500);
        return;
      }

      // Small frame used ONLY for card detection.
      const maxSide = 320;

      const scale = Math.min(
        1,
        maxSide / Math.max(
          video.videoWidth,
          video.videoHeight
        )
      );

      const width = Math.round(video.videoWidth * scale);
      const height = Math.round(video.videoHeight * scale);

      const canvas = document.createElement("canvas");

      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext("2d");

      if (!context) return;

      context.drawImage(video, 0, 0, width, height);

      const dataUrl = canvas.toDataURL(
        "image/jpeg",
        0.55
      );

      waitingForNative = true;

      sendMessage({
        type: "LIVE_FRAME",

        dataUrl,

        frameWidth: width,
        frameHeight: height,
      });
    }

    // React Native calls this after processing each frame.
    window.resumeLiveDetection = function () {
      waitingForNative = false;

      if (cameraStream) {
        scanTimer = setTimeout(
          requestLiveFrame,
          250
        );
      }
    };

    // ---------------------------------------------------------
    // DETECTION OVERLAY
    // ---------------------------------------------------------

    function drawDetection(corners, stable) {
      if (!overlayContext) return;

      overlayContext.clearRect(
        0,
        0,
        overlayCanvas.width,
        overlayCanvas.height
      );

      latestDetectedCorners = corners;

      if (!corners) return;

      const points = [
        corners.topLeft,
        corners.topRight,
        corners.bottomRight,
        corners.bottomLeft,
      ];

      overlayContext.beginPath();

      overlayContext.moveTo(
        points[0].x * overlayCanvas.width,
        points[0].y * overlayCanvas.height
      );

      for (let i = 1; i < points.length; i++) {
        overlayContext.lineTo(
          points[i].x * overlayCanvas.width,
          points[i].y * overlayCanvas.height
        );
      }

      overlayContext.closePath();

      overlayContext.lineWidth = Math.max(
        4,
        overlayCanvas.width * 0.003
      );

      overlayContext.strokeStyle = stable
        ? "#00E676"
        : "#FFD740";

      overlayContext.fillStyle = stable
        ? "rgba(0, 230, 118, 0.12)"
        : "rgba(255, 215, 64, 0.08)";

      overlayContext.fill();
      overlayContext.stroke();

      // Draw corner markers.
      for (const point of points) {
        overlayContext.beginPath();

        overlayContext.arc(
          point.x * overlayCanvas.width,
          point.y * overlayCanvas.height,
          overlayCanvas.width * 0.008,
          0,
          Math.PI * 2
        );

        overlayContext.fillStyle = "#FFFFFF";
        overlayContext.fill();
      }

      statusBox.textContent = stable
        ? "Card locked. Capturing..."
        : "Card detected. Hold steady...";
    }

    window.updateDetection = function (
      corners,
      stable
    ) {
      drawDetection(corners, stable);
    };

    // ---------------------------------------------------------
    // IMAGE CAPTURE
    // ---------------------------------------------------------

    function captureFrame(
      automatic = false,
      suppliedCorners = null
    ) {
      if (
        !cameraStream ||
        !video.videoWidth ||
        !video.videoHeight ||
        captureInProgress
      ) {
        return;
      }

      try {
        captureInProgress = true;

        if (scanTimer) {
          clearTimeout(scanTimer);
          scanTimer = null;
        }

        // Preserve the entire camera frame.
        // This is separate from the low-resolution
        // live-detection frames.
        const sourceWidth = video.videoWidth;
        const sourceHeight = video.videoHeight;

        const maxSide = 2400;

        const scale = Math.min(
          1,
          maxSide / Math.max(sourceWidth, sourceHeight)
        );

        const outputWidth = Math.round(sourceWidth * scale);
        const outputHeight = Math.round(sourceHeight * scale);

        const canvas = document.createElement("canvas");

        canvas.width = outputWidth;
        canvas.height = outputHeight;

        const context = canvas.getContext("2d");

        if (!context) {
          throw new Error("Could not create capture canvas.");
        }

        context.drawImage(
          video,
          0,
          0,
          outputWidth,
          outputHeight
        );

        const dataUrl = canvas.toDataURL(
          "image/jpeg",
          0.94
        );

        const corners =
          suppliedCorners || latestDetectedCorners;

        sendMessage({
          type: "FRAME_CAPTURED",

          automatic,

          videoWidth: sourceWidth,
          videoHeight: sourceHeight,

          frameWidth: outputWidth,
          frameHeight: outputHeight,

          corners,

          dataUrl,
        });

        updateStatus(
          automatic
            ? "Automatic capture complete."
            : "Photograph captured."
        );

      } catch (error) {
        captureInProgress = false;

        updateStatus(
          "Capture failed: " + error.message
        );

        sendMessage({
          type: "CAPTURE_ERROR",
          message: error.message,
        });
      }
    }

    // ---------------------------------------------------------
    // RESET / STOP
    // ---------------------------------------------------------

    window.resetScanner = function () {
      captureInProgress = false;
      latestDetectedCorners = null;

      if (overlayContext) {
        overlayContext.clearRect(
          0,
          0,
          overlayCanvas.width,
          overlayCanvas.height
        );
      }

      startLiveDetection();
    };

    function stopCamera() {
      if (scanTimer) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }

      if (cameraStream) {
        cameraStream.getTracks().forEach(
          track => track.stop()
        );

        cameraStream = null;
      }

      video.srcObject = null;

      captureButton.disabled = true;
      stopButton.disabled = true;
      startButton.disabled = false;

      updateStatus("Camera stopped.");
    }

    window.addEventListener("pagehide", stopCamera);

    reportCapabilities();
  </script>
</body>
</html>
`;


const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Convert a Base64 JPEG payload to raw bytes.
 */
function base64ToBytes(base64: string): Uint8Array {
  const clean = base64
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/\s/g, "")
    .replace(/=+$/, "");

  const output = new Uint8Array(
    Math.floor((clean.length * 3) / 4)
  );

  let buffer = 0;
  let bits = 0;
  let outputIndex = 0;

  for (let i = 0; i < clean.length; i++) {
    const value = BASE64_ALPHABET.indexOf(clean[i]);

    if (value < 0) {
      throw new Error("Invalid Base64 image data.");
    }

    buffer = (buffer << 6) | value;
    bits += 6;

    if (bits >= 8) {
      bits -= 8;

      output[outputIndex++] =
        (buffer >> bits) & 0xff;
    }
  }

  return output.subarray(0, outputIndex);
}

function getCornerMovement(
  a: CardCorners,
  b: CardCorners
): number {
  const keys: (keyof CardCorners)[] = [
    "topLeft",
    "topRight",
    "bottomRight",
    "bottomLeft",
  ];

  let totalMovement = 0;

  for (const key of keys) {
    const dx = a[key].x - b[key].x;
    const dy = a[key].y - b[key].y;

    totalMovement += Math.hypot(dx, dy);
  }

  return totalMovement / keys.length;
}

// ---------------------------------------------------------
// React Native screen
// ---------------------------------------------------------

export default function WebCameraTestScreen() {
  const [status, setStatus] = useState(
    "Loading camera test..."
  );

  const [cameraDetails, setCameraDetails] = useState("");

  const [capturedFrame, setCapturedFrame] =
    useState<string | null>(null);

  const [browserCapabilities, setBrowserCapabilities] =
    useState<string>("");

  const router = useRouter();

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
  
  const [capturedFrameUri, setCapturedFrameUri] =
  useState<string | null>(null);

  const [frameDimensions, setFrameDimensions] =
    useState<{ width: number; height: number } | null>(null);

  const [savingFrame, setSavingFrame] = useState(false);

  const webViewRef = useRef<WebView<{}> | null>(null);

  const processingFrameRef = useRef(false);

  const previousCornersRef = useRef<CardCorners | null>(null);

  const stableFrameCountRef = useRef(0);

  const stableCornersRef = useRef<CardCorners | null>(null);

  const autoCaptureRequestedRef = useRef(false);

  const [capturedCorners, setCapturedCorners] =
    useState<CardCorners | null>(null);

  const saveCapturedFrame = useCallback(
    async (data: CameraMessage) => {
      if (
        !data.dataUrl ||
        !data.dataUrl.startsWith("data:image/jpeg;base64,")
      ) {
        setStatus("Invalid captured image.");
        return;
      }

      setSavingFrame(true);
      setStatus("Saving photograph locally...");

      try {
        const base64 = data.dataUrl.split(",")[1];
        const bytes = base64ToBytes(base64);

        const filename = `accucard-live-${Date.now()}.jpg`;

        // Use Documents rather than Cache for study images.
        // Cache files can be removed by the operating system.
        const file = new File(Paths.document, filename);

        file.create();
        await file.write(bytes);

        const width = data.frameWidth ?? data.videoWidth ?? 0;
        const height = data.frameHeight ?? data.videoHeight ?? 0;

        // Automatically advance when this was a live auto-capture.
        if (data.automatic) {
          router.push({
            pathname: "/normalize",
            params: {
              imageUri: file.uri,
              cardWidth: cardWidth.toString(),
              cardHeight: cardHeight.toString(),
              cardUnits,
              autoDetect: "true",
              ...(data.corners
                ? {
                    initialCorners: JSON.stringify(data.corners),
                  }
                : {}),
            },
          });

          return;
        }

        // Manual captures retain the preview/confirmation workflow.
        setCapturedFrameUri(file.uri);
        setFrameDimensions({ width, height });
        setCapturedCorners(data.corners ?? null);
        setStatus("Photograph saved successfully.");
        
        console.log("Saved live capture:", {
          uri: file.uri,
          width,
          height,
          bytes: bytes.length,
        });
      } catch (error) {
        console.error("Failed to save live frame:", error);
        setStatus("Could not save the captured photograph.");
      } finally {
        setSavingFrame(false);
      }
    },
    [
      router,
      cardWidth,
      cardHeight,
      cardUnits,
    ]
  );

  const processLiveFrame = useCallback(
    async (data: CameraMessage) => {
      if (
        processingFrameRef.current ||
        !data.dataUrl ||
        !data.frameWidth ||
        !data.frameHeight
      ) {
        return;
      }

      processingFrameRef.current = true;

      try {
        if (!validCalibration) {
          throw new Error("Valid card dimensions are required.");
        }

        // Use one reusable cache file rather than
        // creating a new image file for every frame.
        const analysisFile = new File(
          Paths.cache,
          "accucard-live-analysis.jpg"
        );

        analysisFile.create({
          overwrite: true,
        });

        const base64 = data.dataUrl.split(",")[1];

        const bytes = base64ToBytes(base64);

        await analysisFile.write(bytes);

        // Convert the JPEG into the RGBA pixel data
        // expected by your existing detector.
        const analysisImage = await loadDownscaledRgba(
          analysisFile.uri,
          data.frameWidth,
          data.frameHeight,
          320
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

        let isStable = false;

        // Require a reasonably strong candidate.
        // This is a heuristic score, not a probability.
        if (
          detection &&
          detection.confidence >= 0.5
        ) {
          const previous = previousCornersRef.current;

          if (previous) {
            const movement = getCornerMovement(
              previous,
              detection.corners
            );

            if (movement < 0.02) {
              stableFrameCountRef.current += 1;
            } else {
              stableFrameCountRef.current = 1;
            }
          } else {
            stableFrameCountRef.current = 1;
          }

          previousCornersRef.current = detection.corners;

          stableCornersRef.current = detection.corners;

          // Six consecutive stable detections.
          isStable = stableFrameCountRef.current >= 4;

        } else {
          stableFrameCountRef.current = 0;

          previousCornersRef.current = null;

          stableCornersRef.current = null;
        }

        // Send the detected outline back to the WebView.
        const cornersJson = JSON.stringify(
          detection?.corners ?? null
        );

        webViewRef.current?.injectJavaScript(
          `window.updateDetection(
            ${cornersJson},
            ${isStable}
          ); true;`
        );

        if (detection) {
          setStatus(
            isStable
              ? "Card is stable. Capturing photograph..."
              : `Card detected (${Math.round(
                  detection.confidence * 100
                )}% heuristic score). Hold steady.`
          );
        } else {
          setStatus("Searching for yellow WSP card...");
        }

        // Trigger exactly one automatic capture.
        if (
          isStable &&
          !autoCaptureRequestedRef.current
        ) {
          autoCaptureRequestedRef.current = true;

          webViewRef.current?.injectJavaScript(
            `window.captureFrame(
              true,
              ${cornersJson}
            ); true;`
          );
        }

      } catch (error) {
        console.error(
          "Live card detection failed:",
          error
        );

        setStatus(
          "Live detection error. Manual capture remains available."
        );

      } finally {
        processingFrameRef.current = false;

        // Tell the WebView it can send another frame.
        webViewRef.current?.injectJavaScript(
          "window.resumeLiveDetection(); true;"
        );
      }
    },
    [
      validCalibration,
      cardWidth,
      cardHeight,
    ]
  );


  const handleWebMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(
          event.nativeEvent.data
        ) as CameraMessage;

        console.log("WebView message:", data);

        switch (data.type) {
          case "PAGE_READY": {
            const secure = data.secureContext
              ? "Secure context: Yes"
              : "Secure context: No";

            const camera = data.mediaDevicesAvailable
              ? "Camera API: Available"
              : "Camera API: Unavailable";

            setBrowserCapabilities(
              secure + " | " + camera
            );

            break;
          }

          case "STATUS": {
            if (data.message) {
              setStatus(data.message);
            }
            break;
          }

          case "CAMERA_READY": {
            setCameraDetails(
              "Video stream: " +
              data.videoWidth + " × " +
              data.videoHeight +
              "\nTrack: " +
              data.trackWidth + " × " +
              data.trackHeight +
              "\nFacing: " + data.facingMode
            );

            break;
          }

          case "LIVE_FRAME": {
            void processLiveFrame(data);
            break;
          }

          case "FRAME_CAPTURED": {
            void saveCapturedFrame(data);
            break;
          }

          case "CAMERA_ERROR":
          case "CAPTURE_ERROR": {
            setStatus(
              data.message || "An unknown camera error occurred."
            );
            break;
          }

          default: {
            console.log("Unrecognized WebView message:", data);
          }
        }
      } catch (error) {
        console.error(
          "Could not parse WebView message:",
          error
        );
      }
    },
    [
      saveCapturedFrame,
      processLiveFrame,
    ]
  );

  const handleUseCapturedFrame = useCallback(() => {
    if (!capturedFrameUri) {
      return;
    }

    if (!validCalibration) {
      setStatus("Valid card dimensions are required.");
      return;
    }

    router.push({
      pathname: "/normalize",

      params: {
        imageUri: capturedFrameUri,

        cardWidth: cardWidth.toString(),
        cardHeight: cardHeight.toString(),
        cardUnits,

        ...(capturedCorners
          ? {
              initialCorners: JSON.stringify(capturedCorners),
            }
          : {}),
      },
    });
  }, [
    capturedFrameUri,
    validCalibration,
    cardWidth,
    cardHeight,
    cardUnits,
    router,
    capturedCorners,
  ]);


  return (
    <SafeAreaView
      style={styles.container}
      edges={["left", "right", "bottom"]}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.title}>
          WebView Camera Test
        </Text>

        <Text style={styles.description}>
          Testing live camera access and image transfer
          without a native development build.
        </Text>

        <View style={styles.infoPanel}>
          <Text style={styles.infoTitle}>
            Browser capabilities
          </Text>

          <Text style={styles.infoText}>
            {browserCapabilities || "Checking..."}
          </Text>
        </View>

        <View style={styles.infoPanel}>
          <Text style={styles.infoTitle}>
            Camera status
          </Text>

          <Text style={styles.infoText}>
            {status}
          </Text>

          {cameraDetails ? (
            <Text style={styles.infoText}>
              {"\n" + cameraDetails}
            </Text>
          ) : null}
        </View>

        <View style={styles.webViewContainer}>
          <WebView<{}>
            ref={webViewRef}
            source={{
              html: CAMERA_TEST_HTML,
              baseUrl: "https://localhost/",
            }}
            style={styles.webView}
            originWhitelist={["*"]}
            javaScriptEnabled
            mediaPlaybackRequiresUserAction={false}
            allowsInlineMediaPlayback
            mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
            onMessage={handleWebMessage}
            onError={(event) => {
              setStatus(
                "WebView error: " + event.nativeEvent.description
              );
            }}
          />
        </View>

        {capturedFrameUri ? (
          <View style={styles.previewContainer}>
            <Text style={styles.infoTitle}>
              Captured WSP Card
            </Text>

            {frameDimensions ? (
              <Text style={styles.infoText}>
                Resolution: {frameDimensions.width} × {frameDimensions.height} pixels
              </Text>
            ) : null}

            <Image
              source={{ uri: capturedFrameUri }}
              style={styles.previewImage}
              resizeMode="contain"
            />

            <Pressable
              style={styles.useFrameButton}
              onPress={handleUseCapturedFrame}
              disabled={savingFrame}
            >
              <Text style={styles.useFrameButtonText}>
                Use This Card
              </Text>
            </Pressable>

            <Pressable
              style={styles.retakeButton}
              onPress={() => {
                setCapturedFrameUri(null);
                setFrameDimensions(null);
                setCapturedCorners(null);

                previousCornersRef.current = null;
                stableCornersRef.current = null;

                stableFrameCountRef.current = 0;
                autoCaptureRequestedRef.current = false;

                webViewRef.current?.injectJavaScript(
                  "window.resetScanner(); true;"
                );

                setStatus("Searching for another card...");
              }}
              disabled={savingFrame}
            >
              <Text style={styles.infoText}>
                Retake
              </Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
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

  scroll: {
    flex: 1,
  },

  content: {
    padding: 16,
    paddingBottom: 30,
  },

  title: {
    color: Colors.text,
    fontSize: 24,
    fontWeight: "800",
    marginBottom: 6,
  },

  description: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },

  infoPanel: {
    padding: 12,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    marginBottom: 10,
  },

  infoTitle: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 5,
  },

  infoText: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },

  webViewContainer: {
    height: 490,
    overflow: "hidden",
    borderRadius: 12,
    backgroundColor: "#433D3E",
    marginTop: 4,
  },

  webView: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  previewContainer: {
    marginTop: 18,
    padding: 12,
    backgroundColor: Colors.surface,
    borderRadius: 12,
  },

  previewImage: {
    width: "100%",
    height: 240,
    backgroundColor: "#292526",
    borderRadius: 8,
  },

  useFrameButton: {
    backgroundColor: Colors.accentLight,
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 12,
  },

  useFrameButtonText: {
    color: Colors.background,
    fontSize: 16,
    fontWeight: "800",
  },

  retakeButton: {
    padding: 12,
    alignItems: "center",
    marginTop: 4,
  },
});
