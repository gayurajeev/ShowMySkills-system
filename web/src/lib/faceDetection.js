"use client";

let detectorPromise = null;

async function getFaceDetector() {
  if (typeof window === "undefined") {
    throw new Error("Face detection is only available in the browser.");
  }
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
      );
      return FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.65,
      });
    })().catch((err) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

function loadImageElement(src, { crossOrigin } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image for face verification."));
    img.src = src;
  });
}

function evaluateDetections(result) {
  const detections = Array.isArray(result?.detections) ? result.detections : [];
  const scores = detections.map((d) => Number(d?.categories?.[0]?.score || 0));
  const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
  return {
    hasFace: detections.length > 0 && maxScore >= 0.65,
    faceCount: detections.length,
    maxScore,
  };
}

/**
 * Verify in-browser that an uploaded image file contains a human face.
 */
export async function detectHumanFaceInFile(file) {
  if (!file) return { hasFace: false, faceCount: 0, maxScore: 0 };
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const detector = await getFaceDetector();
    const result = detector.detect(img);
    return evaluateDetections(result);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Verify in-browser that an external profile image URL (e.g., Google avatar) contains a human face.
 */
export async function detectHumanFaceInImageUrl(url) {
  if (!url) return { hasFace: false, faceCount: 0, maxScore: 0, corsBlocked: false };
  try {
    const img = await loadImageElement(url, { crossOrigin: "anonymous" });
    const detector = await getFaceDetector();
    const result = detector.detect(img);
    return { ...evaluateDetections(result), corsBlocked: false };
  } catch (err) {
    return {
      hasFace: false,
      faceCount: 0,
      maxScore: 0,
      corsBlocked: true,
      error: err?.message || "Image could not be verified.",
    };
  }
}
