import { isRunningInExpoGo, requireOptionalNativeModule } from "expo";
import type {
  RNMLKitFace,
  RNMLKitFaceDetectionResult,
  RNMLKitFaceDetectorOptions,
} from "@infinitered/react-native-mlkit-face-detection";

// Only types are imported from the ML Kit package: importing its code throws in
// Expo Go, which doesn't include the native module.
type FaceDetectionModule = {
  initialize(options: RNMLKitFaceDetectorOptions): Promise<void>;
  detectFaces(imageUri: string): Promise<RNMLKitFaceDetectionResult>;
};

export type FaceCheckResult =
  | { status: "passed" }
  | { status: "skipped" }
  | { status: "failed"; message: string };

export type SelfiePhoto = { uri: string; width: number; height: number };

const MIN_FACE_RATIO = 0.25; // face width relative to the photo's shorter side
const MAX_HEAD_ANGLE = 20; // degrees
const MIN_EYE_OPEN = 0.4; // probability, 0 to 1

const failed = (message: string): FaceCheckResult => ({
  status: "failed",
  message,
});

export function evaluateFaces(
  faces: RNMLKitFace[],
  photo: Pick<SelfiePhoto, "width" | "height">,
): FaceCheckResult {
  if (faces.length === 0) {
    return failed("No face found. Face the camera in good lighting.");
  }
  if (faces.length > 1) {
    return failed("Only one person should be in the photo.");
  }

  const face = faces[0];
  const shorterSide = Math.min(photo.width, photo.height);
  if (face.frame.size.x < shorterSide * MIN_FACE_RATIO) {
    return failed("Move closer so your face fills the circle.");
  }

  const angles = [
    face.headEulerAngleX,
    face.headEulerAngleY,
    face.headEulerAngleZ,
  ];
  if (angles.some((angle) => Math.abs(angle ?? 0) > MAX_HEAD_ANGLE)) {
    return failed("Look straight at the camera and keep your head level.");
  }

  // ML Kit leaves these empty when it can't judge the eyes.
  const eyes = [face.leftEyeOpenProbability, face.rightEyeOpenProbability];
  if (eyes.some((open) => (open ?? 1) < MIN_EYE_OPEN)) {
    return failed("Keep both eyes open.");
  }

  return { status: "passed" };
}

// Checks that a photo holds one clear, forward-facing face. It does NOT prove
// the person is live or matches their BVN; that has to happen on the backend.
export async function checkSelfie(
  photo: SelfiePhoto,
): Promise<FaceCheckResult> {
  const detector = requireOptionalNativeModule<FaceDetectionModule>(
    "RNMLKitFaceDetection",
  );

  if (!detector) {
    // Only Expo Go may skip the check; a real build must never pass without it.
    return isRunningInExpoGo()
      ? { status: "skipped" }
      : failed("Face check isn't available on this device.");
  }

  try {
    await detector.initialize({
      performanceMode: "accurate",
      classificationMode: true, // needed for the eyes-open check
    });
    const result = await detector.detectFaces(photo.uri);
    return evaluateFaces(result.faces, photo);
  } catch (error) {
    console.log("Face check error", error);
    return failed("We couldn't check your photo. Please retake it.");
  }
}
