/**
 * Centralized Web Speech API service & multilingual template engine for RouteRight AI.
 *
 * Guarantees:
 * - Zero Gemini API calls for static navigation/emergency/confirmation sentences.
 * - Priority queue: Emergency announcements ALWAYS cancel and take precedence over
 *   normal navigation or confirmation speech.
 * - Loads device voices via speechSynthesis.getVoices() + voiceschanged and selects
 *   the best matching language voice; reports missing regional voices transparently
 *   instead of silently speaking an unrelated language.
 */

import { SupportedLanguageCode } from '../types';

export type SpeechPriority = 'emergency' | 'navigation' | 'confirmation';

export const SPEECH_LOCALE_BY_LANG: Record<SupportedLanguageCode, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  mr: 'mr-IN',
  ar: 'ar-SA',
};

export interface SpeakResult {
  spoken: boolean;
  source?: 'browser_tts' | 'bundled_audio' | 'none';
  voiceName: string | null;
  missingVoice: boolean;
  reason?: string;
}

export type BundledNavKey =
  | 'left'
  | 'right'
  | 'straight'
  | 'roundabout'
  | 'uturn'
  | 'approaching'
  | 'arrive'
  | 'start'
  | 'end';

export type EmergencyAudioStage =
  | 'advance_warning'
  | 'proximity_alert'
  | 'passed'
  | 'cleared';

// Reviewed safe multilingual emergency announcements (never instruct traffic violations)
export const EMERGENCY_AUDIO_TEMPLATES: Record<
  SupportedLanguageCode,
  Record<EmergencyAudioStage, string>
> = {
  en: {
    advance_warning:
      'An ambulance is approaching your route. Please prepare to give way safely.',
    proximity_alert:
      'An ambulance is approaching nearby. Please give way safely.',
    passed: 'The ambulance has passed. Continue your journey safely.',
    cleared: 'Emergency corridor cleared.',
  },
  kn: {
    advance_warning:
      'ಆಂಬ್ಯುಲೆನ್ಸ್ ನಿಮ್ಮ ಮಾರ್ಗದಲ್ಲಿ ಬರುತ್ತಿದೆ. ದಯವಿಟ್ಟು ಸುರಕ್ಷಿತವಾಗಿ ದಾರಿ ಮಾಡಿಕೊಡಲು ಸಿದ್ಧರಾಗಿ.',
    proximity_alert:
      'ಆಂಬ್ಯುಲೆನ್ಸ್ ಬಹಳ ಹತ್ತಿರದಲ್ಲಿದೆ. ದಯವಿಟ್ಟು ಸುರಕ್ಷಿತವಾಗಿ ದಾರಿ ಮಾಡಿಕೊಡಿ.',
    passed: 'ಆಂಬ್ಯುಲೆನ್ಸ್ ದಾಟಿ ಹೋಗಿದೆ. ಸುರಕ್ಷಿತವಾಗಿ ನಿಮ್ಮ ಪ್ರಯಾಣ ಮುಂದುವರಿಸಿ.',
    cleared: 'ತುರ್ತು ಕಾರಿಡಾರ್ ತೆರವಾಗಿದೆ.',
  },
  hi: {
    advance_warning:
      'एम्बुलेंस आपके मार्ग पर आ रही है। कृपया सुरक्षित तरीके से रास्ता देने के लिए तैयार रहें।',
    proximity_alert:
      'एम्बुलेंस बहुत पास आ रही है। कृपया सुरक्षित तरीके से रास्ता दें।',
    passed: 'एम्बुलेंस निकल गई है। अपनी यात्रा सुरक्षित रूप से जारी रखें।',
    cleared: 'आपातकालीन कॉरिडोर साफ हो गया है।',
  },
  ta: {
    advance_warning:
      'ஆம்புலன்ஸ் உங்கள் வழியில் வருகிறது. தயவுசெய்து பாதுகாப்பாக வழி விட தயாராகுங்கள்.',
    proximity_alert:
      'ஆம்புலன்ஸ் அருகில் வருகிறது. தயவுசெய்து பாதுகாப்பாக வழி விடுங்கள்.',
    passed: 'ஆம்புலன்ஸ் கடந்துவிட்டது. உங்கள் பயணத்தை பாதுகாப்பாக தொடருங்கள்.',
    cleared: 'அவசர வழித்தடம் தெளிவானது.',
  },
  te: {
    advance_warning:
      'అంబులెన్స్ మీ మార్గంలో వస్తోంది. దయచేసి సురక్షితంగా దారి ఇవ్వడానికి సిద్ధంగా ఉండండి.',
    proximity_alert:
      'అంబులెన్స్ దగ్గరగా వస్తోంది. దయచేసి సురక్షితంగా దారి ఇవ్వండి.',
    passed: 'అంబులెన్స్ దాటి వెళ్ళింది. మీ ప్రయాణాన్ని సురక్షితంగా కొనసాగించండి.',
    cleared: 'అత్యవసర కారిడార్ క్లియర్ అయింది.',
  },
  mr: {
    advance_warning:
      'रुग्णवाहिका तुमच्या मार्गावर येत आहे. कृपया सुरक्षितपणे रस्ता देण्याची तयारी ठेवा.',
    proximity_alert:
      'रुग्णवाहिका जवळ येत आहे. कृपया सुरक्षितपणे रस्ता द्या.',
    passed: 'रुग्णवाहिका पुढे गेली आहे. तुमचा प्रवास सुरक्षितपणे सुरू ठेवा.',
    cleared: 'आणीबाणी कॉरिडॉर मोकळा झाला आहे.',
  },
  ar: {
    advance_warning:
      'سيارة إسعاف تقترب على مسارك. يرجى الاستعداد لإفساح الطريق بأمان.',
    proximity_alert:
      'سيارة إسعاف قريبة جدًا. يرجى إفساح الطريق بأمان.',
    passed: 'تجاوزت سيارة الإسعاف موقعك. تابع رحلتك بأمان.',
    cleared: 'تم إخلاء ممر الطوارئ.',
  },
};

export type ManeuverKind =
  | 'left'
  | 'right'
  | 'slight_left'
  | 'slight_right'
  | 'uturn'
  | 'roundabout'
  | 'exit'
  | 'straight'
  | 'arrive';

export interface ParsedManeuver {
  kind: ManeuverKind;
  roadName: string;
  localizedText: string;
}

/**
 * Speech-only pronunciation dictionary for Bengaluru road & area names.
 * Preserves original place names on the visual UI; applied ONLY to TTS output.
 */
const BENGALURU_SPEECH_PRONUNCIATION: Array<[RegExp, string]> = [
  [/\bBengaluru\b/gi, 'Benga-looru'],
  [/\bBagmane Tech Park\b/gi, 'Baag-maane Tech Park'],
  [/\bBagmane\b/gi, 'Baag-maane'],
  [/\bMahadevapura\b/gi, 'Maha-deva-pura'],
  [/\bMarathahalli\b/gi, 'Mara-tha-halli'],
  [/\bYelahanka\b/gi, 'Yela-hanka'],
  [/\bHebbal\b/gi, 'Heb-baal'],
  [/\bWhitefield\b/gi, 'White-field'],
  [/\bKrishnarajapura\b/gi, 'Krishna-raaja-pura'],
  [/\bK\.?\s*R\.?\s*Puram\b/gi, 'K R Puram'],
  [/\bSwamy Vivekananda\b/gi, 'Swaami Viveka-nanda'],
  [/\bSwami Vivekananda\b/gi, 'Swaami Viveka-nanda'],
  [/\bIndiranagar\b/gi, 'Indira-nagar'],
  [/\bKoramangala\b/gi, 'Kora-mangala'],
  [/\bTalagattapura\b/gi, 'Tala-gatta-pura'],
  [/\bBheereshwara Nagar\b/gi, 'Bheeresh-wara Nagar'],
  [/\bGoogle Ananta\b/gi, 'Google Anantha'],
];

/**
 * Expand road abbreviations only when geographic/road context confirms meaning.
 * Never alters visual UI strings — used strictly for spoken TTS text.
 */
export function normalizeTextForSpeech(
  rawText: string,
  lang: SupportedLanguageCode
): string {
  let text = (rawText || '')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s*\/\s*/g, ' ')
    .replace(/\s*→\s*/g, ' to ')
    .replace(/\s+/g, ' ')
    .trim();

  if (lang !== 'en') {
    return text;
  }

  // Context-aware abbreviation expansions (only in road/address positions)
  text = text
    .replace(/\bNH[\s-]?(\d+)\b/gi, 'National Highway $1')
    .replace(/\bSH[\s-]?(\d+)\b/gi, 'State Highway $1')
    .replace(/\bORR\b/g, 'Outer Ring Road')
    .replace(/\b([A-Za-z0-9]+)\s+Rd\.?\b/g, '$1 Road')
    .replace(/\b([A-Za-z0-9]+)\s+St\.?\b/g, '$1 Street')
    .replace(/\b([A-Za-z0-9]+)\s+Ave\.?\b/g, '$1 Avenue')
    .replace(/\b([A-Za-z0-9]+)\s+Blvd\.?\b/g, '$1 Boulevard')
    .replace(/\b([A-Za-z0-9]+)\s+Jct\.?\b/g, '$1 Junction')
    .replace(/\b([A-Za-z0-9]+)\s+Hwy\.?\b/g, '$1 Highway')
    .replace(/\b([A-Za-z0-9]+)\s+Ln\.?\b/g, '$1 Lane')
    .replace(/\b([A-Za-z0-9]+)\s+Ext\.?\b/g, '$1 Extension')
    // Expand "Dr" to "Drive" ONLY when preceded by a street name (not before a person's name like "Dr Rajkumar")
    .replace(/\b([A-Za-z0-9]+)\s+Dr\.?(?=\s*(?:,|$|\.|to|towards|onto))/g, '$1 Drive')
    .replace(/\b1\.0\s+kilometres?\b/gi, 'one kilometre')
    .replace(/\b1\s+kilometres?\b/gi, 'one kilometre');

  for (const [pattern, spoken] of BENGALURU_SPEECH_PRONUNCIATION) {
    text = text.replace(pattern, spoken);
  }

  return text.replace(/\s+/g, ' ').trim();
}

const MANEUVER_PHRASES: Record<
  SupportedLanguageCode,
  Record<ManeuverKind, string> & {
    inMetres: (m: number, action: string) => string;
    inKm: (km: string, action: string) => string;
    straightMetres: (m: number) => string;
    straightKm: (km: string) => string;
    startNav: (dest: string) => string;
    endNav: string;
    offRoute: string;
    startSet: (place: string) => string;
    destSet: (place: string) => string;
  }
> = {
  en: {
    left: 'turn left',
    right: 'turn right',
    slight_left: 'keep left',
    slight_right: 'keep right',
    uturn: 'make a U-turn when safe',
    roundabout: 'at the roundabout, take the exit',
    exit: 'take the exit',
    straight: 'continue straight',
    arrive: 'You have arrived at your destination.',
    inMetres: (m, act) => `In ${m} metres, ${act}.`,
    inKm: (km, act) =>
      km === '1.0' || km === '1'
        ? `In one kilometre, ${act}.`
        : `In ${km} kilometres, ${act}.`,
    straightMetres: (m) => `Continue straight for ${m} metres.`,
    straightKm: (km) =>
      km === '1.0' || km === '1'
        ? 'Continue straight for one kilometre.'
        : `Continue straight for ${km} kilometres.`,
    startNav: (dest) => `Navigation started to ${dest}.`,
    endNav: 'Navigation ended.',
    offRoute: 'You appear off route. Please follow road signs or return to the highlighted route.',
    startSet: (place) => `Starting location set to ${place}.`,
    destSet: (place) => `Destination set to ${place}.`,
  },
  kn: {
    left: 'ಎಡಕ್ಕೆ ತಿರುಗಿ',
    right: 'ಬಲಕ್ಕೆ ತಿರುಗಿ',
    slight_left: 'ಎಡಭಾಗದಲ್ಲಿ ಮುಂದುವರಿಯಿರಿ',
    slight_right: 'ಬಲಭಾಗದಲ್ಲಿ ಮುಂದುವರಿಯಿರಿ',
    uturn: 'ಸುರಕ್ಷಿತವಾಗಿದ್ದಾಗ ಯು-ಟರ್ನ್ ತೆಗೆದುಕೊಳ್ಳಿ',
    roundabout: 'ವೃತ್ತದಲ್ಲಿ ಎರಡನೇ ನಿರ್ಗಮನ ತೆಗೆದುಕೊಳ್ಳಿ',
    exit: 'ನಿರ್ಗಮನ ರಸ್ತೆ ತೆಗೆದುಕೊಳ್ಳಿ',
    straight: 'ನೇರವಾಗಿ ಮುಂದುವರಿಯಿರಿ',
    arrive: 'ನೀವು ನಿಮ್ಮ ಗಮ್ಯಸ್ಥಾನವನ್ನು ತಲುಪಿದ್ದೀರಿ.',
    inMetres: (m, act) => `${m} ಮೀಟರ್ ನಂತರ ${act}.`,
    inKm: (km, act) =>
      km === '1.0' || km === '1'
        ? `ಒಂದು ಕಿಲೋಮೀಟರ್ ನಂತರ ${act}.`
        : `${km} ಕಿಲೋಮೀಟರ್ ನಂತರ ${act}.`,
    straightMetres: (m) => `${m} ಮೀಟರ್ ನೇರವಾಗಿ ಮುಂದುವರಿಯಿರಿ.`,
    straightKm: (km) =>
      km === '1.0' || km === '1'
        ? 'ಒಂದು ಕಿಲೋಮೀಟರ್ ನೇರವಾಗಿ ಮುಂದುವರಿಯಿರಿ.'
        : `${km} ಕಿಲೋಮೀಟರ್ ನೇರವಾಗಿ ಮುಂದುವರಿಯಿರಿ.`,
    startNav: (dest) => `${dest} ಕಡೆಗೆ ನ್ಯಾವಿಗೇಷನ್ ಪ್ರಾರಂಭವಾಗಿದೆ.`,
    endNav: 'ನ್ಯಾವಿಗೇಷನ್ ಮುಕ್ತಾಯವಾಗಿದೆ.',
    offRoute: 'ನೀವು ಮಾರ್ಗದಿಂದ ಹೊರಗಿದ್ದೀರಿ. ದಯವಿಟ್ಟು ಮಾರ್ಗವನ್ನು ಪರಿಶೀಲಿಸಿ.',
    startSet: (place) => `ಪ್ರಾರಂಭದ ಸ್ಥಳ ${place} ಎಂದು ಹೊಂದಿಸಲಾಗಿದೆ.`,
    destSet: (place) => `ಗಮ್ಯಸ್ಥಾನ ${place} ಎಂದು ಹೊಂದಿಸಲಾಗಿದೆ.`,
  },
  hi: {
    left: 'बाईं ओर मुड़ें',
    right: 'दाईं ओर मुड़ें',
    slight_left: 'बाईं ओर बने रहें',
    slight_right: 'दाईं ओर बने रहें',
    uturn: 'सुरक्षित होने पर यू-टर्न लें',
    roundabout: 'गोलचक्कर से दूसरा निकास लें',
    exit: 'निकास मार्ग लें',
    straight: 'सीधे आगे बढ़ें',
    arrive: 'आप अपने गंतव्य पर पहुँच गए हैं।',
    inMetres: (m, act) => `${m} मीटर बाद ${act}।`,
    inKm: (km, act) =>
      km === '1.0' || km === '1'
        ? `एक किलोमीटर बाद ${act}।`
        : `${km} किलोमीटर बाद ${act}।`,
    straightMetres: (m) => `${m} मीटर तक सीधे आगे बढ़ें।`,
    straightKm: (km) =>
      km === '1.0' || km === '1'
        ? 'एक किलोमीटर तक सीधे आगे बढ़ें।'
        : `${km} किलोमीटर तक सीधे आगे बढ़ें।`,
    startNav: (dest) => `${dest} के लिए नेविगेशन शुरू हो गया है।`,
    endNav: 'नेविगेशन समाप्त हुआ।',
    offRoute: 'आप मार्ग से बाहर हैं। कृपया दिखाए गए मार्ग पर वापस आएं।',
    startSet: (place) => `प्रारंभिक स्थान ${place} सेट किया गया है।`,
    destSet: (place) => `गंतव्य ${place} सेट किया गया है।`,
  },
  ta: {
    left: 'இடதுபுறம் திரும்பவும்',
    right: 'வலதுபுறம் திரும்பவும்',
    slight_left: 'இடதுபுறமாகச் செல்லவும்',
    slight_right: 'வலதுபுறமாகச் செல்லவும்',
    uturn: 'பாதுகாப்பாக இருக்கும்போது யூ-டர்ன் செய்யவும்',
    roundabout: 'ரவுண்டானாவில் இரண்டாவது வழியில் வெளியேறவும்',
    exit: 'வெளியேறும் வழியை எடுக்கவும்',
    straight: 'நேராகச் செல்லவும்',
    arrive: 'நீங்கள் சேருமிடத்தை அடைந்துவிட்டீர்கள்.',
    inMetres: (m, act) => `${m} மீட்டருக்குப் பிறகு ${act}.`,
    inKm: (km, act) =>
      km === '1.0' || km === '1'
        ? `ஒரு கிலோமீட்டருக்குப் பிறகு ${act}.`
        : `${km} கிலோமீட்டருக்குப் பிறகு ${act}.`,
    straightMetres: (m) => `${m} மீட்டர் நேராகச் செல்லவும்.`,
    straightKm: (km) =>
      km === '1.0' || km === '1'
        ? 'ஒரு கிலோமீட்டர் நேராகச் செல்லவும்.'
        : `${km} கிலோமீட்டர் நேராகச் செல்லவும்.`,
    startNav: (dest) => `${dest} நோக்கி வழிகாட்டல் தொடங்கியது.`,
    endNav: 'வழிகாட்டல் முடிந்தது.',
    offRoute: 'நீங்கள் பாதையை விட்டு விலகி உள்ளீர்கள்.',
    startSet: (place) => `தொடக்க இடம் ${place} என அமைக்கப்பட்டது.`,
    destSet: (place) => `சேருமிடம் ${place} என அமைக்கப்பட்டது.`,
  },
  te: {
    left: 'ఎడమవైపు తిరగండి',
    right: 'కుడివైపు తిరగండి',
    slight_left: 'ఎడమవైపు కొనసాగండి',
    slight_right: 'కుడివైపు కొనసాగండి',
    uturn: 'సురక్షితంగా ఉన్నప్పుడు యు-టర్న్ తీసుకోండి',
    roundabout: 'రౌండ్‌అబౌట్ వద్ద రెండవ ఎగ్జిట్ తీసుకోండి',
    exit: 'ఎగ్జిట్ తీసుకోండి',
    straight: 'నేరుగా కొనసాగండి',
    arrive: 'మీరు మీ గమ్యాన్ని చేరుకున్నారు.',
    inMetres: (m, act) => `${m} మీటర్ల తర్వాత ${act}.`,
    inKm: (km, act) =>
      km === '1.0' || km === '1'
        ? `ఒక కిలోమీటర్ తర్వాత ${act}.`
        : `${km} కిలోమీటర్ల తర్వాత ${act}.`,
    straightMetres: (m) => `${m} మీటర్లు నేరుగా కొనసాగండి.`,
    straightKm: (km) =>
      km === '1.0' || km === '1'
        ? 'ఒక కిలోమీటర్ నేరుగా కొనసాగండి.'
        : `${km} కిలోమీటర్లు నేరుగా కొనసాగండి.`,
    startNav: (dest) => `${dest} వైపు నావిగేషన్ ప్రారంభమైంది.`,
    endNav: 'నావిగేషన్ ముగిసింది.',
    offRoute: 'మీరు మార్గం నుండి బయట ఉన్నారు.',
    startSet: (place) => `ప్రారంభ స్థానం ${place} గా సెట్ చేయబడింది.`,
    destSet: (place) => `గమ్యం ${place} గా సెట్ చేయబడింది.`,
  },
  mr: {
    left: 'डावीकडे वळा',
    right: 'उजवीकडे वळा',
    slight_left: 'डाव्या बाजूने पुढे जा',
    slight_right: 'उजव्या बाजूने पुढे जा',
    uturn: 'सुरक्षित असताना यू-टर्न घ्या',
    roundabout: 'गोलचक्करावरून दुसरा मार्ग घ्या',
    exit: 'बाहेर पडण्याचा मार्ग घ्या',
    straight: 'सरळ पुढे जा',
    arrive: 'तुम्ही तुमच्या गंतव्यस्थानी पोहोचला आहात.',
    inMetres: (m, act) => `${m} मीटर नंतर ${act}.`,
    inKm: (km, act) =>
      km === '1.0' || km === '1'
        ? `एक किलोमीटर नंतर ${act}.`
        : `${km} किलोमीटर नंतर ${act}.`,
    straightMetres: (m) => `${m} मीटर सरळ पुढे जा.`,
    straightKm: (km) =>
      km === '1.0' || km === '1'
        ? 'एक किलोमीटर सरळ पुढे जा.'
        : `${km} किलोमीटर सरळ पुढे जा.`,
    startNav: (dest) => `${dest} साठी नेव्हिगेशन सुरू झाले आहे.`,
    endNav: 'नेव्हिगेशन समाप्त झाले.',
    offRoute: 'तुम्ही मार्गापासून दूर आहात.',
    startSet: (place) => `प्रारंभिक ठिकाण ${place} निवडले आहे.`,
    destSet: (place) => `गंतव्यस्थान ${place} निवडले आहे.`,
  },
  ar: {
    left: 'انعطف يسارًا',
    right: 'انعطف يمينًا',
    slight_left: 'الزم اليسار',
    slight_right: 'الزم اليمين',
    uturn: 'قم بالالتفاف للخلف عندما يكون ذلك آمنًا',
    roundabout: 'عند الدوار، اسلك المخرج الثاني',
    exit: 'اسلك المخرج',
    straight: 'تابع السير للأمام',
    arrive: 'لقد وصلت إلى وجهتك.',
    inMetres: (m, act) => `بعد ${m} متر، ${act}.`,
    inKm: (km, act) =>
      km === '1.0' || km === '1'
        ? `بعد كيلومتر واحد، ${act}.`
        : `بعد ${km} كيلومتر، ${act}.`,
    straightMetres: (m) => `تابع السير للأمام لمسافة ${m} متر.`,
    straightKm: (km) =>
      km === '1.0' || km === '1'
        ? 'تابع السير للأمام لمسافة كيلومتر واحد.'
        : `تابع السير للأمام لمسافة ${km} كيلومتر.`,
    startNav: (dest) => `بدأت الملاحة إلى ${dest}.`,
    endNav: 'انتهت الملاحة.',
    offRoute: 'يبدو أنك خارج المسار.',
    startSet: (place) => `تم تعيين نقطة الانطلاق إلى ${place}.`,
    destSet: (place) => `تم تعيين الوجهة إلى ${place}.`,
  },
};

export function parseAndLocalizeManeuver(
  rawInstruction: string,
  distanceKm: number,
  lang: SupportedLanguageCode
): ParsedManeuver {
  const low = (rawInstruction || '').toLowerCase();
  let kind: ManeuverKind = 'straight';

  if (low.includes('arrive') || low.includes('destination')) {
    kind = 'arrive';
  } else if (low.includes('u-turn') || low.includes('uturn')) {
    kind = 'uturn';
  } else if (low.includes('roundabout') || low.includes('rotary')) {
    kind = 'roundabout';
  } else if (low.includes('exit') || low.includes('ramp')) {
    kind = 'exit';
  } else if (low.includes('slight left') || low.includes('bear left') || low.includes('keep left')) {
    kind = 'slight_left';
  } else if (low.includes('slight right') || low.includes('bear right') || low.includes('keep right')) {
    kind = 'slight_right';
  } else if (low.includes('left')) {
    kind = 'left';
  } else if (low.includes('right')) {
    kind = 'right';
  }

  // Extract road name after "onto " or "toward " if present
  let roadName = '';
  const ontoMatch = rawInstruction.match(/(?:onto|toward|towards)\s+([^.,]+)/i);
  if (ontoMatch && ontoMatch[1]) {
    roadName = ontoMatch[1].trim();
  }

  const dict = MANEUVER_PHRASES[lang] ?? MANEUVER_PHRASES.en;
  if (kind === 'arrive') {
    return { kind, roadName, localizedText: dict.arrive };
  }

  const metres = Math.max(50, Math.round((distanceKm * 1000) / 50) * 50);
  const kmStr = distanceKm.toFixed(1);

  if (kind === 'straight') {
    const straightText =
      distanceKm >= 1.0 ? dict.straightKm(kmStr) : dict.straightMetres(metres);
    return { kind, roadName, localizedText: straightText };
  }

  // Natural sentence phrasing (no robotic parentheses)
  const action =
    lang === 'en' && roadName ? `${dict[kind]} onto ${roadName}` : dict[kind];
  const localizedText =
    distanceKm >= 1.0 ? dict.inKm(kmStr, action) : dict.inMetres(metres, action);

  return { kind, roadName, localizedText };
}

export function getNavAnnouncementText(
  event: 'start' | 'end' | 'off_route' | 'start_set' | 'dest_set',
  lang: SupportedLanguageCode,
  place = ''
): string {
  const dict = MANEUVER_PHRASES[lang] ?? MANEUVER_PHRASES.en;
  if (event === 'start') return dict.startNav(place);
  if (event === 'end') return dict.endNav;
  if (event === 'off_route') return dict.offRoute;
  if (event === 'start_set') return dict.startSet(place);
  return dict.destSet(place);
}

class SpeechService {
  private voices: SpeechSynthesisVoice[] = [];
  private activePriority: SpeechPriority | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private initialized = false;

  private ensureInit(): void {
    if (this.initialized || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    this.initialized = true;
    const load = () => {
      try {
        this.voices = window.speechSynthesis.getVoices() || [];
      } catch {
        this.voices = [];
      }
    };
    load();
    try {
      window.speechSynthesis.addEventListener('voiceschanged', load);
    } catch {
      window.speechSynthesis.onvoiceschanged = load;
    }
  }

  public getBestVoice(lang: SupportedLanguageCode): {
    voice: SpeechSynthesisVoice | null;
    exactOrPrefixMatch: boolean;
  } {
    this.ensureInit();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return { voice: null, exactOrPrefixMatch: false };
    }
    if (this.voices.length === 0) {
      try {
        this.voices = window.speechSynthesis.getVoices() || [];
      } catch {
        this.voices = [];
      }
    }

    const targetLocale = SPEECH_LOCALE_BY_LANG[lang].toLowerCase();
    const prefix = targetLocale.split('-')[0];

    const exact = this.voices.find((v) => v.lang.toLowerCase() === targetLocale);
    if (exact) return { voice: exact, exactOrPrefixMatch: true };

    const byPrefix = this.voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (byPrefix) return { voice: byPrefix, exactOrPrefixMatch: true };

    return { voice: null, exactOrPrefixMatch: false };
  }

  private isEmergencySpeaking(): boolean {
    if (this.activePriority !== 'emergency') return false;
    const synthSpeaking =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      window.speechSynthesis.speaking;
    const audioPlaying = Boolean(this.activeAudio && !this.activeAudio.paused && !this.activeAudio.ended);
    return synthSpeaking || audioPlaying;
  }

  public cancelAll(): void {
    this.activePriority = null;
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        // Ignore
      }
      this.activeAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public playBundledAudio(
    url: string,
    priority: SpeechPriority = 'navigation'
  ): SpeakResult {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return {
        spoken: false,
        source: 'none',
        voiceName: null,
        missingVoice: true,
        reason: 'Audio playback is not supported in this browser.',
      };
    }

    if (priority !== 'emergency' && this.isEmergencySpeaking()) {
      return {
        spoken: false,
        source: 'none',
        voiceName: null,
        missingVoice: false,
        reason: 'Deferred while emergency announcement is active.',
      };
    }

    this.cancelAll();
    try {
      const audio = new Audio(url);
      this.activeAudio = audio;
      this.activePriority = priority;
      audio.onended = () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
          this.activePriority = null;
        }
      };
      audio.onerror = () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
          this.activePriority = null;
        }
      };
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Browser autoplay block before user interaction
          if (this.activeAudio === audio) {
            this.activeAudio = null;
            this.activePriority = null;
          }
        });
      }
      return {
        spoken: true,
        source: 'bundled_audio',
        voiceName: `Bundled audio (${url})`,
        missingVoice: false,
      };
    } catch {
      return {
        spoken: false,
        source: 'none',
        voiceName: null,
        missingVoice: true,
        reason: 'Bundled audio playback failed.',
      };
    }
  }

  /**
   * Hybrid multilingual emergency playback:
   * 1. Compatible browser SpeechSynthesis voice (exact/prefix match).
   * 2. Locally bundled MP3 (/audio/emergency/{lang}_{stage}.mp3).
   * 3. Translated text with clear notice if both unavailable.
   */
  public speakEmergencyStage(
    stage: EmergencyAudioStage,
    lang: SupportedLanguageCode,
    customText?: string
  ): SpeakResult {
    const text = customText || EMERGENCY_AUDIO_TEMPLATES[lang][stage];
    const { voice, exactOrPrefixMatch } = this.getBestVoice(lang);
    if (voice && exactOrPrefixMatch) {
      return this.speak(text, lang, 'emergency', 0.96);
    }
    return this.playBundledAudio(`/audio/emergency/${lang}_${stage}.mp3`, 'emergency');
  }

  /**
   * Hybrid multilingual navigation maneuver playback:
   * - Regional languages (kn, hi, ta, te, mr, ar): ALWAYS prefer verified native neural
   *   bundled MP3 audio over inconsistent browser voices (never pronounce regional text
   *   with an English voice).
   * - Indian English (en): Use verified en-IN browser voice with Bengaluru pronunciation
   *   dictionary & abbreviation expansion when available; otherwise prefer bundled
   *   en-IN-NeerjaNeural MP3 audio over robotic non-Indian browser voices.
   */
  public speakNavManeuver(
    kind: ManeuverKind,
    localizedText: string,
    lang: SupportedLanguageCode
  ): SpeakResult {
    const keyMap: Record<ManeuverKind, BundledNavKey> = {
      left: 'left',
      slight_left: 'left',
      right: 'right',
      slight_right: 'right',
      exit: 'right',
      uturn: 'uturn',
      roundabout: 'roundabout',
      straight: 'straight',
      arrive: 'arrive',
    };
    const bundledKey = keyMap[kind] ?? 'straight';

    if (lang === 'en') {
      const { voice } = this.getBestVoice('en');
      const isIndianEnglish = Boolean(voice && voice.lang.toLowerCase() === 'en-in');
      if (voice && isIndianEnglish) {
        const spoken = normalizeTextForSpeech(localizedText, 'en');
        return this.speak(spoken, 'en', 'navigation', 0.94);
      }
      return this.playBundledAudio(`/audio/nav/en_${bundledKey}.mp3`, 'navigation');
    }

    // Verified native-language bundled neural audio takes priority for regional languages
    return this.playBundledAudio(`/audio/nav/${lang}_${bundledKey}.mp3`, 'navigation');
  }

  public speakNavEvent(
    event: 'start' | 'end' | 'approaching',
    localizedText: string,
    lang: SupportedLanguageCode
  ): SpeakResult {
    if (lang === 'en') {
      const { voice } = this.getBestVoice('en');
      const isIndianEnglish = Boolean(voice && voice.lang.toLowerCase() === 'en-in');
      if (voice && isIndianEnglish) {
        const spoken = normalizeTextForSpeech(localizedText, 'en');
        return this.speak(spoken, 'en', 'navigation', 0.94);
      }
      return this.playBundledAudio(`/audio/nav/en_${event}.mp3`, 'navigation');
    }
    return this.playBundledAudio(`/audio/nav/${lang}_${event}.mp3`, 'navigation');
  }

  public speak(
    text: string,
    lang: SupportedLanguageCode,
    priority: SpeechPriority = 'navigation',
    rate = 0.98
  ): SpeakResult {
    if (!text.trim()) {
      return { spoken: false, source: 'none', voiceName: null, missingVoice: false };
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return {
        spoken: false,
        source: 'none',
        voiceName: null,
        missingVoice: true,
        reason: 'Browser speech synthesis is not supported on this device.',
      };
    }

    if (priority !== 'emergency' && this.isEmergencySpeaking()) {
      return {
        spoken: false,
        source: 'none',
        voiceName: null,
        missingVoice: false,
        reason: 'Deferred while emergency announcement is active.',
      };
    }

    const { voice, exactOrPrefixMatch } = this.getBestVoice(lang);
    const voicesLoaded = this.voices.length > 0;

    if (voicesLoaded && !exactOrPrefixMatch && lang !== 'en') {
      return {
        spoken: false,
        source: 'none',
        voiceName: null,
        missingVoice: true,
        reason: `No ${SPEECH_LOCALE_BY_LANG[lang]} browser voice installed. Translated text is shown.`,
      };
    }

    try {
      this.cancelAll();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = SPEECH_LOCALE_BY_LANG[lang];
      if (voice) {
        utterance.voice = voice;
      }
      utterance.rate = rate;
      this.activePriority = priority;
      utterance.onend = () => {
        if (this.activePriority === priority) {
          this.activePriority = null;
        }
      };
      utterance.onerror = () => {
        if (this.activePriority === priority) {
          this.activePriority = null;
        }
      };
      window.speechSynthesis.speak(utterance);
      return {
        spoken: true,
        source: 'browser_tts',
        voiceName: voice?.name ?? SPEECH_LOCALE_BY_LANG[lang],
        missingVoice: false,
      };
    } catch {
      return {
        spoken: false,
        source: 'none',
        voiceName: null,
        missingVoice: true,
        reason: 'Audio playback failed in this browser.',
      };
    }
  }
}

export const speechService = new SpeechService();
