/**
 * Browser Web Speech API helper for Bangla (bn-BD) voice-to-text entry
 */

export function getSpeechRecognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export function isVoiceInputSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export function startBanglaVoiceCapture(options: {
  onResult: (transcript: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
  lang?: string;
}): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    options.onError?.('এই ব্রাউজারে ভয়েস ইনপুট সমর্থিত নয়');
    return null;
  }

  try {
    const recognition = new Ctor();
    recognition.lang = options.lang || 'bn-BD';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      const text = event?.results?.[0]?.[0]?.transcript || '';
      if (text.trim()) {
        options.onResult(text.trim());
      }
    };

    recognition.onerror = (event: any) => {
      const code = event?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        options.onError?.('মাইক্রোফোন অনুমতি দেওয়া হয়নি');
      } else if (code === 'no-speech') {
        options.onError?.('কোনো কথা শোনা যায়নি, আবার চেষ্টা করুন');
      } else {
        options.onError?.('ভয়েস ইনপুট নেওয়া যায়নি');
      }
    };

    recognition.onend = () => {
      options.onEnd?.();
    };

    recognition.start();
    return () => {
      try {
        recognition.stop();
      } catch {}
    };
  } catch {
    options.onError?.('ভয়েস ইনপুট শুরু করা যায়নি');
    return null;
  }
}
