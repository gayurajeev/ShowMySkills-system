"use client";

import { useEffect, useRef, useState } from "react";
import Cropper from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import { RotateCcw, X, ZoomIn } from "lucide-react";
import { detectHumanFaceInFile } from "@/lib/faceDetection";

function createImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load the selected image."));
    image.src = url;
  });
}

function getRotatedSize(width, height, degrees) {
  const radians = (degrees * Math.PI) / 180;
  return {
    width: Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians)),
    height: Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians)),
  };
}

async function createCroppedFile(imageSrc, pixelCrop, rotation, originalFile) {
  const image = await createImage(imageSrc);
  const radians = (rotation * Math.PI) / 180;
  const rotatedSize = getRotatedSize(image.naturalWidth, image.naturalHeight, rotation);
  const rotatedCanvas = document.createElement("canvas");

  rotatedCanvas.width = Math.ceil(rotatedSize.width);
  rotatedCanvas.height = Math.ceil(rotatedSize.height);

  const rotatedContext = rotatedCanvas.getContext("2d");
  rotatedContext.translate(rotatedCanvas.width / 2, rotatedCanvas.height / 2);
  rotatedContext.rotate(radians);
  rotatedContext.drawImage(
    image,
    -image.naturalWidth / 2,
    -image.naturalHeight / 2,
    image.naturalWidth,
    image.naturalHeight
  );

  if (!pixelCrop || pixelCrop.width <= 0 || pixelCrop.height <= 0) {
    throw new Error("Could not determine crop dimensions. Please adjust the crop and try again.");
  }

  const outputType =
    originalFile.type === "image/png"
      ? "image/png"
      : originalFile.type === "image/webp"
        ? "image/webp"
        : originalFile.type === "image/svg+xml"
          ? "image/png"
          : "image/jpeg";

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = 1024;
  outputCanvas.height = 1024;
  const outputContext = outputCanvas.getContext("2d");
  if (!outputContext) {
    throw new Error("Could not initialize image canvas.");
  }
  if (outputType === "image/jpeg") {
    outputContext.fillStyle = "#ffffff";
    outputContext.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
  }
  outputContext.drawImage(
    rotatedCanvas,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    1024,
    1024
  );

  const blob = await new Promise((resolve) => outputCanvas.toBlob(resolve, outputType, 0.92));
  if (!blob) throw new Error("Could not prepare the cropped image.");

  const extension =
    outputType === "image/png" ? "png" : outputType === "image/webp" ? "webp" : "jpg";
  const baseName = originalFile.name.replace(/\.[^/.]+$/, "") || "profile-photo";
  return new File([blob], `${baseName}-cropped.${extension}`, {
    type: outputType,
  });
}

export default function ProfileImageEditor({ file, onCancel, onApply }) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [imageUrl, setImageUrl] = useState("");
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState("");
  const closeButtonRef = useRef(null);

  useEffect(() => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
    setCroppedAreaPixels(null);
    setError("");
    setIsImageLoaded(false);

    if (!file) {
      setImageUrl("");
      return undefined;
    }

    // Create and revoke the object URL inside useEffect so React StrictMode
    // remounts always receive an active, unrevoked blob URL.
    const nextUrl = URL.createObjectURL(file);
    setImageUrl(nextUrl);

    return () => {
      URL.revokeObjectURL(nextUrl);
    };
  }, [file]);

  useEffect(() => {
    if (file) {
      closeButtonRef.current?.focus();
    }
  }, [file]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !isPreparing) onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPreparing, onCancel]);

  const handleCropComplete = (_, nextCrop) => setCroppedAreaPixels(nextCrop);

  const handleMediaLoaded = (mediaSize) => {
    if (!mediaSize?.naturalWidth || !mediaSize?.naturalHeight) {
      setIsImageLoaded(false);
      setError("Could not read this image. Please select a valid JPG, PNG, or WebP file.");
      return;
    }
    setError("");
    setIsImageLoaded(true);
  };

  const handleMediaError = () => {
    setIsImageLoaded(false);
    setError("Could not load this image. The file may be corrupted or unsupported.");
  };

  const handleApply = async () => {
    if (!croppedAreaPixels || !isImageLoaded || !imageUrl) return;
    setError("");
    setIsPreparing(true);
    try {
      const croppedFile = await createCroppedFile(
        imageUrl,
        croppedAreaPixels,
        rotation,
        file
      );
      const faceCheck = await detectHumanFaceInFile(croppedFile);
      if (!faceCheck.hasFace) {
        setError(
          "Please upload a clear photo of yourself (a human face is required). Non-human or fake images are not allowed."
        );
        return;
      }
      await onApply(croppedFile);
    } catch (applyError) {
      setError(applyError?.message || "Could not prepare the cropped image.");
    } finally {
      setIsPreparing(false);
    }
  };

  if (!file) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-image-editor-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPreparing) onCancel();
      }}
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 id="profile-image-editor-title" className="font-bold text-slate-900">
              Adjust profile photo
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">Drag the image to set the crop.</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onCancel}
            disabled={isPreparing}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed"
            aria-label="Cancel image editing"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative w-full h-[360px] min-h-[260px] max-h-[55vh] overflow-hidden bg-slate-950">
          {imageUrl && !error && (
            <Cropper
              image={imageUrl}
              crop={crop}
              zoom={zoom}
              rotation={rotation}
              aspect={1}
              cropShape="round"
              showGrid={false}
              disableAutomaticStylesInjection
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={handleCropComplete}
              onMediaLoaded={handleMediaLoaded}
              mediaProps={{ onError: handleMediaError }}
            />
          )}
          {!isImageLoaded && !error && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-xs font-medium text-slate-300">
              Loading image preview...
            </div>
          )}
          {error && !isImageLoaded && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-medium text-red-300">
              {error}
            </div>
          )}
        </div>

        <div className="space-y-4 px-5 py-5">
          <label className="flex items-center gap-3 text-sm text-slate-600">
            <ZoomIn className="h-4 w-4 shrink-0" />
            <span className="w-12 text-xs font-semibold">Zoom</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="h-2 flex-1 cursor-pointer accent-[#4B9C93]"
            />
          </label>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setRotation((current) => (current + 90) % 360)}
              disabled={isPreparing}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed"
            >
              <RotateCcw className="h-4 w-4" />
              Rotate
            </button>
            <button
              type="button"
              onClick={() => {
                setCrop({ x: 0, y: 0 });
                setZoom(1);
                setRotation(0);
              }}
              disabled={isPreparing}
              className="text-sm font-semibold text-slate-500 hover:text-slate-800 disabled:cursor-not-allowed"
            >
              Reset
            </button>
          </div>

          {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onCancel}
              disabled={isPreparing}
              className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={isPreparing || !isImageLoaded || !croppedAreaPixels}
              className="rounded-lg bg-[#4B9C93] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3d867e] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPreparing ? "Preparing..." : "Apply"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
