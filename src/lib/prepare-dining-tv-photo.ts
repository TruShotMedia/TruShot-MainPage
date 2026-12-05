import { decodePhotoSource } from "./prepare-profile-photo";
import { TV_MAX_EDGE, TV_MAX_IMAGE_BYTES } from "./dining-room-tv";

export async function prepareDiningTvPhoto(file: File, onProgress?: (message: string) => void) {
  const photo = await decodePhotoSource(file, { onProgress }, true);
  const canvas = document.createElement("canvas");
  try {
    if (!photo.width || !photo.height) throw new Error("This photo is empty. Choose another file.");
    for (const limit of [TV_MAX_EDGE, 3200, 2560, 1920]) {
      const scale = Math.min(1, limit / Math.max(photo.width, photo.height));
      canvas.width = Math.max(1, Math.round(photo.width * scale));
      canvas.height = Math.max(1, Math.round(photo.height * scale));
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Photo preparation isn’t available in this browser.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo.source, 0, 0, canvas.width, canvas.height);
      onProgress?.("Preparing for the TV…");
      for (const quality of [0.94, 0.88, 0.8]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob?.type === "image/jpeg" && blob.size > 0 && blob.size <= TV_MAX_IMAGE_BYTES - 20_000) {
          return new File([blob], "tv-photo.jpg", { type: "image/jpeg" });
        }
      }
    }
    throw new Error("This photo could not be prepared for the TV. Try a JPG copy.");
  } finally { photo.release(); canvas.width = canvas.height = 1; }
}
