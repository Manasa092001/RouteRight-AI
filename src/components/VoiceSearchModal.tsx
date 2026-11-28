import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Mic, RotateCcw, Square, X } from 'lucide-react';
import { SupportedLanguageCode } from '../types';
import { SPEECH_LOCALE_BY_LANG } from '../services/speechService';

interface Props {
  open: boolean;
  fieldRole: 'start' | 'dest';
  language: SupportedLanguageCode;
  onResult: (transcript: string) => void;
  onClose: () => void;
}

const VOICE_PROMPTS: Record<
  SupportedLanguageCode,
  {
    listening: string;
    hearing: string;
    finalizing: string;
    speakStart: string;
    speakDest: string;
    stop: string;
    retry: string;
    cancel: string;
    unsupported: string;
    denied: string;
    noSpeech: string;
    networkErr: string;
    langUnsupported: string;
  }
> = {
  en: {
    listening: 'Listening...',
    hearing: 'Hearing speech...',
    finalizing: 'Finalizing...',
    speakStart: 'Speak your starting location',
    speakDest: 'Speak your destination',
    stop: 'Stop Recording',
    retry: 'Try Again',
    cancel: 'Cancel',
    unsupported: 'Voice search is not supported in this browser. Please type your location.',
    denied: 'Microphone permission denied. Allow microphone access or type your location.',
    noSpeech: 'No speech detected within 9 seconds. Tap Try Again and speak clearly, or type manually.',
    networkErr: 'Speech recognition service error. Check your internet connection or type manually.',
    langUnsupported: 'Speech recognition for this language is not supported by your browser. Try English or type manually.',
  },
  kn: {
    listening: 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ...',
    hearing: 'ಧ್ವನಿ ಕೇಳಿಸುತ್ತಿದೆ...',
    finalizing: 'ಪೂರ್ಣಗೊಳಿಸಲಾಗುತ್ತಿದೆ...',
    speakStart: 'ನಿಮ್ಮ ಪ್ರಾರಂಭದ ಸ್ಥಳವನ್ನು ಹೇಳಿ',
    speakDest: 'ನಿಮ್ಮ ಗಮ್ಯಸ್ಥಾನವನ್ನು ಹೇಳಿ',
    stop: 'ರೆಕಾರ್ಡಿಂಗ್ ನಿಲ್ಲಿಸಿ',
    retry: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    cancel: 'ರದ್ದುಮಾಡಿ',
    unsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಹುಡುಕಾಟ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಥಳವನ್ನು ಟೈಪ್ ಮಾಡಿ.',
    denied: 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಅನುಮತಿ ನೀಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
    noSpeech: 'ಯಾವುದೇ ಧ್ವನಿ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
    networkErr: 'ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ನೆಟ್‌ವರ್ಕ್ ದೋಷ. ದಯವಿಟ್ಟು ಟೈಪ್ ಮಾಡಿ.',
    langUnsupported: 'ಈ ಭಾಷೆಯ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಬೆಂಬಲಿತವಾಗಿಲ್ಲ. ಟೈಪ್ ಮಾಡಿ.',
  },
  hi: {
    listening: 'सुन रहा है...',
    hearing: 'आवाज़ सुन रहा है...',
    finalizing: 'पूरा हो रहा है...',
    speakStart: 'अपना प्रारंभिक स्थान बोलें',
    speakDest: 'अपना गंतव्य स्थान बोलें',
    stop: 'रिकॉर्डिंग रोकें',
    retry: 'पुनः प्रयास करें',
    cancel: 'रद्द करें',
    unsupported: 'इस ब्राउज़र में वॉयस सर्च समर्थित नहीं है। कृपया स्थान टाइप करें।',
    denied: 'माइक्रोफ़ोन अनुमति अस्वीकृत। अनुमति दें या स्थान टाइप करें।',
    noSpeech: 'कोई आवाज़ नहीं मिली। पुनः प्रयास करें या स्थान टाइप करें।',
    networkErr: 'वॉयस पहचान नेटवर्क त्रुटि। कृपया स्थान टाइप करें।',
    langUnsupported: 'इस भाषा के लिए वॉयस पहचान समर्थित नहीं है। कृपया टाइप करें।',
  },
  ta: {
    listening: 'கேட்கிறது...',
    hearing: 'குரல் கேட்கிறது...',
    finalizing: 'நிறைவு செய்கிறது...',
    speakStart: 'உங்கள் தொடக்க இடத்தைச் சொல்லுங்கள்',
    speakDest: 'உங்கள் சேருமிடத்தைச் சொல்லுங்கள்',
    stop: 'பதிவை நிறுத்து',
    retry: 'மீண்டும் முயற்சி',
    cancel: 'ரத்து செய்',
    unsupported: 'இந்த உலாவியில் குரல் தேடல் ஆதரிக்கப்படவில்லை.',
    denied: 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது.',
    noSpeech: 'பேச்சு எதுவும் கண்டறியப்படவில்லை. மீண்டும் முயற்சிக்கவும்.',
    networkErr: 'குரல் அங்கீகார பிணையப் பிழை.',
    langUnsupported: 'இந்த மொழிக்கான குரல் அங்கீகாரம் ஆதரிக்கப்படவில்லை.',
  },
  te: {
    listening: 'వింటోంది...',
    hearing: 'మాట వినిపిస్తోంది...',
    finalizing: 'పూర్తవుతోంది...',
    speakStart: 'మీ ప్రారంభ స్థానాన్ని చెప్పండి',
    speakDest: 'మీ గమ్యాన్ని చెప్పండి',
    stop: 'రికార్డింగ్ ఆపండి',
    retry: 'మళ్ళీ ప్రయత్నించండి',
    cancel: 'రద్దు చేయి',
    unsupported: 'ఈ బ్రౌజర్‌లో వాయిస్ సెర్చ్ అందుబాటులో లేదు.',
    denied: 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది.',
    noSpeech: 'మాట వినిపించలేదు. మళ్ళీ ప్రయత్నించండి.',
    networkErr: 'వాయిస్ గుర్తింపు నెట్‌వర్క్ లోపం.',
    langUnsupported: 'ఈ భాషకు వాయిస్ గుర్తింపు అందుబాటులో లేదు.',
  },
  mr: {
    listening: 'ऐकत आहे...',
    hearing: 'आवाज ऐकू येत आहे...',
    finalizing: 'पूर्ण होत आहे...',
    speakStart: 'तुमचे प्रारंभिक ठिकाण सांगा',
    speakDest: 'तुमचे गंतव्यस्थान सांगा',
    stop: 'रेकॉर्डिंग थांबवा',
    retry: 'पुन्हा प्रयत्न करा',
    cancel: 'रद्द करा',
    unsupported: 'या ब्राउझरमध्ये व्हॉइस सर्च समर्थित नाही.',
    denied: 'मायक्रोफोन परवानगी नाकारली गेली.',
    noSpeech: 'कोणताही आवाज आढळला नाही. पुन्हा प्रयत्न करा.',
    networkErr: 'व्हॉइस ओळख नेटवर्क त्रुटी.',
    langUnsupported: 'या भाषेसाठी व्हॉइस ओळख समर्थित नाही.',
  },
  ar: {
    listening: 'جارٍ الاستماع...',
    hearing: 'جارٍ التقاط الصوت...',
    finalizing: 'جارٍ الإنهاء...',
    speakStart: 'تحدث بنقطة الانطلاق',
    speakDest: 'تحدث بوجهتك',
    stop: 'إيقاف التسجيل',
    retry: 'إعادة المحاولة',
    cancel: 'إلغاء',
    unsupported: 'البحث الصوتي غير مدعوم في هذا المتصفح.',
    denied: 'تم رفض إذن الميكروفون.',
    noSpeech: 'لم يتم اكتشاف صوت. حاول مرة أخرى.',
    networkErr: 'حدث خطأ في شبكة التعرف على الصوت.',
    langUnsupported: 'التعرف الصوتي غير مدعوم لهذه اللغة في المتصفح.',
  },
};

const BAR_COUNT = 9;
const NO_SPEECH_TIMEOUT_MS = 9000;

/**
 * Reliable Voice-Search Popup:
 * - Gives SpeechRecognition EXCLUSIVE microphone access (no competing getUserMedia lock).
 * - Implements a 9-second no-speech timeout so it NEVER hangs in "Listening..." indefinitely.
 * - Preserves final buffered results when Stop Recording is clicked instead of discarding them.
 */
export const VoiceSearchModal: React.FC<Props> = ({
  open,
  fieldRole,
  language,
  onResult,
  onClose,
}) => {
  const strings = VOICE_PROMPTS[language] ?? VOICE_PROMPTS.en;
  const locale = SPEECH_LOCALE_BY_LANG[language] ?? 'en-IN';

  const [phase, setPhase] = useState<'idle' | 'listening' | 'hearing' | 'finalizing'>('idle');
  const [interimText, setInterimText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(20));

  const recognitionRef = useRef<any>(null);
  const rafRef = useRef<number | null>(null);
  const noSpeechTimerRef = useRef<number | null>(null);
  const finalizeTimerRef = useRef<number | null>(null);
  const latestTranscriptRef = useRef('');
  const committedRef = useRef(false);
  const hearingRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (noSpeechTimerRef.current !== null) {
      window.clearTimeout(noSpeechTimerRef.current);
      noSpeechTimerRef.current = null;
    }
    if (finalizeTimerRef.current !== null) {
      window.clearTimeout(finalizeTimerRef.current);
      finalizeTimerRef.current = null;
    }
  }, []);

  const abortRecognition = useCallback(() => {
    clearTimers();
    hearingRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    setPhase('idle');
  }, [clearTimers]);

  const startWaveAnimation = useCallback(() => {
    let tick = 0;
    const step = () => {
      tick += hearingRef.current ? 0.24 : 0.12;
      const amp = hearingRef.current ? 78 : 42;
      const next = Array.from({ length: BAR_COUNT }, (_, idx) => {
        const w = Math.abs(Math.sin(tick + idx * 0.72));
        return Math.round(18 + w * amp);
      });
      setBars(next);
      rafRef.current = window.requestAnimationFrame(step);
    };
    step();
  }, []);

  const commitTranscript = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned || committedRef.current) return;
      committedRef.current = true;
      abortRecognition();
      onResult(cleaned);
      onClose();
    },
    [abortRecognition, onClose, onResult]
  );

  const startListening = useCallback(() => {
    abortRecognition();
    setErrorMsg(null);
    setInterimText('');
    latestTranscriptRef.current = '';
    committedRef.current = false;

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg(strings.unsupported);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = locale;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      // Guard against Chrome hanging indefinitely without firing onresult or onerror
      noSpeechTimerRef.current = window.setTimeout(() => {
        if (!committedRef.current && !latestTranscriptRef.current) {
          abortRecognition();
          setErrorMsg(strings.noSpeech);
        }
      }, NO_SPEECH_TIMEOUT_MS);

      recognition.onstart = () => {
        setPhase('listening');
        startWaveAnimation();
      };

      recognition.onaudiostart = () => {
        setPhase('listening');
      };

      recognition.onspeechstart = () => {
        hearingRef.current = true;
        setPhase('hearing');
        if (noSpeechTimerRef.current !== null) {
          window.clearTimeout(noSpeechTimerRef.current);
          noSpeechTimerRef.current = null;
        }
      };

      recognition.onresult = (event: any) => {
        if (noSpeechTimerRef.current !== null) {
          window.clearTimeout(noSpeechTimerRef.current);
          noSpeechTimerRef.current = null;
        }
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i]?.[0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += chunk;
          } else {
            interim += chunk;
          }
        }
        const combined = (finalText || interim).trim();
        if (combined) {
          latestTranscriptRef.current = combined;
          setInterimText(combined);
        }
        if (finalText.trim()) {
          commitTranscript(finalText.trim());
        }
      };

      recognition.onerror = (event: any) => {
        const err = event?.error;
        const captured = latestTranscriptRef.current;
        if (captured && !committedRef.current) {
          commitTranscript(captured);
          return;
        }
        abortRecognition();
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          setErrorMsg(strings.denied);
        } else if (err === 'no-speech') {
          setErrorMsg(strings.noSpeech);
        } else if (err === 'network') {
          setErrorMsg(strings.networkErr);
        } else if (err === 'language-not-supported') {
          setErrorMsg(strings.langUnsupported);
        } else if (err !== 'aborted') {
          setErrorMsg(strings.noSpeech);
        }
      };

      recognition.onend = () => {
        const captured = latestTranscriptRef.current;
        clearTimers();
        hearingRef.current = false;
        setPhase('idle');
        if (captured && !committedRef.current) {
          commitTranscript(captured);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      abortRecognition();
      setErrorMsg(strings.unsupported);
    }
  }, [
    abortRecognition,
    clearTimers,
    commitTranscript,
    locale,
    startWaveAnimation,
    strings.denied,
    strings.langUnsupported,
    strings.networkErr,
    strings.noSpeech,
    strings.unsupported,
  ]);

  // Graceful Stop Recording: let Chrome flush final buffered speech before closing!
  const handleStopRecording = () => {
    setPhase('finalizing');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    finalizeTimerRef.current = window.setTimeout(() => {
      if (!committedRef.current) {
        const captured = latestTranscriptRef.current;
        if (captured) {
          commitTranscript(captured);
        } else {
          abortRecognition();
          setErrorMsg(strings.noSpeech);
        }
      }
    }, 700);
  };

  useEffect(() => {
    if (open) {
      startListening();
    } else {
      abortRecognition();
    }
    return () => {
      abortRecognition();
    };
  }, [open, startListening, abortRecognition]);

  if (!open) return null;

  const isListening = phase === 'listening' || phase === 'hearing';
  const promptText = fieldRole === 'start' ? strings.speakStart : strings.speakDest;
  const statusText =
    phase === 'hearing'
      ? strings.hearing
      : phase === 'finalizing'
      ? strings.finalizing
      : phase === 'listening'
      ? strings.listening
      : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={promptText}
      data-testid="voice-search-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={() => {
        abortRecognition();
        onClose();
      }}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            {locale}
          </span>
          <button
            type="button"
            data-testid="voice-modal-close-btn"
            aria-label="Close voice search"
            onClick={() => {
              abortRecognition();
              onClose();
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h3
          data-testid="voice-modal-prompt"
          className="text-base font-extrabold text-slate-900 dark:text-white"
        >
          {promptText}
        </h3>
        <p className="mt-1 min-h-[16px] text-xs font-semibold text-blue-600 dark:text-blue-400">
          {statusText}
        </p>

        {/* Pulsing Microphone + Decorative Waveform */}
        <div className="my-5 flex flex-col items-center gap-4">
          <div className="relative flex h-20 w-20 items-center justify-center">
            {isListening && (
              <>
                <span className="absolute inset-0 animate-ping rounded-full bg-blue-500/25" />
                <span className="absolute -inset-2 animate-pulse rounded-full bg-blue-500/15" />
              </>
            )}
            <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg shadow-blue-600/30">
              <Mic className="h-7 w-7" />
            </span>
          </div>

          <div
            data-testid="voice-waveform"
            aria-label="Listening animation"
            className="flex h-12 items-center justify-center gap-1.5"
          >
            {bars.map((heightPct, idx) => (
              <span
                key={idx}
                style={{ height: `${isListening ? heightPct : 18}%` }}
                className="w-1.5 rounded-full bg-blue-600 transition-all duration-75 dark:bg-blue-400"
              />
            ))}
          </div>
        </div>

        {/* Real-time interim speech transcript */}
        <div
          data-testid="voice-interim-transcript"
          className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100"
        >
          {interimText || (isListening ? '...' : '—')}
        </div>

        {errorMsg && (
          <div
            role="alert"
            data-testid="voice-modal-error"
            className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-left text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {isListening ? (
            <button
              type="button"
              data-testid="voice-stop-recording-btn"
              onClick={handleStopRecording}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              {strings.stop}
            </button>
          ) : (
            <button
              type="button"
              data-testid="voice-retry-btn"
              onClick={startListening}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {strings.retry}
            </button>
          )}

          <button
            type="button"
            data-testid="voice-cancel-btn"
            onClick={() => {
              abortRecognition();
              onClose();
            }}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {strings.cancel}
          </button>
        </div>
      </div>
    </div>
  );
};
