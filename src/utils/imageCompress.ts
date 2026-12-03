import { mediaApi } from '../services/apiService';

export async function compressImageFile(
  file: File,
  maxDimension = 640,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবিটি পড়া যায়নি'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('অবৈধ ছবি ফাইল'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxDimension) / width));
            width = maxDimension;
          } else {
            width = Math.max(1, Math.round((width * maxDimension) / height));
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ক্যানভাস প্রস্তুত করা যায়নি'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export type AllowedProfilePhotoScope =
  | 'profile_photo'
  | 'member_photo'
  | 'nominee_photo'
  | 'guarantor_photo';

export async function compressAndUploadImage(
  file: File,
  scope: AllowedProfilePhotoScope
): Promise<{ url: string; uploadedToCloud: boolean }> {
  const maxDim = 480;
  const quality = 0.74;
  const dataUrl = await compressImageFile(file, maxDim, quality);

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      const res = await mediaApi.upload(dataUrl, scope);
      if (res?.url) {
        return { url: res.url, uploadedToCloud: true };
      }
    } catch (err) {
      console.warn('Media upload fallback to compressed dataUrl:', err);
    }
  }

  return { url: dataUrl, uploadedToCloud: false };
}
