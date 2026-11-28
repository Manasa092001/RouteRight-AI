/**
 * Purpose: Personalized multilingual language catalog and validated safety/UI translations
 * for RouteRight AI 2.0 (Phase 4).
 * Use cases: Supplies searchable Indian and international languages (including Unicode
 * regional scripts and RTL languages), cached validated urgent safety messages for
 * zero-latency emergency corridor alerts, and transparent fallback handling without
 * ever overwriting a user's saved language preference.
 */

export interface LanguageOption {
  code: string;
  englishName: string;
  nativeName: string;
  region: 'Indian' | 'International';
  dir: 'ltr' | 'rtl';
  speechLocale: string;
  hasValidatedSafetyPack: boolean;
}

export const LANGUAGE_CATALOG: readonly LanguageOption[] = [
  // Indian Languages
  { code: 'hi', englishName: 'Hindi', nativeName: 'हिन्दी', region: 'Indian', dir: 'ltr', speechLocale: 'hi-IN', hasValidatedSafetyPack: true },
  { code: 'ta', englishName: 'Tamil', nativeName: 'தமிழ்', region: 'Indian', dir: 'ltr', speechLocale: 'ta-IN', hasValidatedSafetyPack: true },
  { code: 'te', englishName: 'Telugu', nativeName: 'తెలుగు', region: 'Indian', dir: 'ltr', speechLocale: 'te-IN', hasValidatedSafetyPack: true },
  { code: 'kn', englishName: 'Kannada', nativeName: 'ಕನ್ನಡ', region: 'Indian', dir: 'ltr', speechLocale: 'kn-IN', hasValidatedSafetyPack: true },
  { code: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', region: 'Indian', dir: 'ltr', speechLocale: 'bn-IN', hasValidatedSafetyPack: true },
  { code: 'mr', englishName: 'Marathi', nativeName: 'मराठी', region: 'Indian', dir: 'ltr', speechLocale: 'mr-IN', hasValidatedSafetyPack: true },
  { code: 'ml', englishName: 'Malayalam', nativeName: 'മലയാളം', region: 'Indian', dir: 'ltr', speechLocale: 'ml-IN', hasValidatedSafetyPack: true },
  { code: 'gu', englishName: 'Gujarati', nativeName: 'ગુજરાતી', region: 'Indian', dir: 'ltr', speechLocale: 'gu-IN', hasValidatedSafetyPack: true },
  { code: 'pa', englishName: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', region: 'Indian', dir: 'ltr', speechLocale: 'pa-IN', hasValidatedSafetyPack: true },
  { code: 'ur', englishName: 'Urdu', nativeName: 'اردو', region: 'Indian', dir: 'rtl', speechLocale: 'ur-PK', hasValidatedSafetyPack: true },
  // International Languages
  { code: 'en', englishName: 'English', nativeName: 'English', region: 'International', dir: 'ltr', speechLocale: 'en-US', hasValidatedSafetyPack: true },
  { code: 'es', englishName: 'Spanish', nativeName: 'Español', region: 'International', dir: 'ltr', speechLocale: 'es-ES', hasValidatedSafetyPack: true },
  { code: 'fr', englishName: 'French', nativeName: 'Français', region: 'International', dir: 'ltr', speechLocale: 'fr-FR', hasValidatedSafetyPack: true },
  { code: 'ar', englishName: 'Arabic', nativeName: 'العربية', region: 'International', dir: 'rtl', speechLocale: 'ar-SA', hasValidatedSafetyPack: true },
  { code: 'de', englishName: 'German', nativeName: 'Deutsch', region: 'International', dir: 'ltr', speechLocale: 'de-DE', hasValidatedSafetyPack: true },
  { code: 'ja', englishName: 'Japanese', nativeName: '日本語', region: 'International', dir: 'ltr', speechLocale: 'ja-JP', hasValidatedSafetyPack: true },
  { code: 'zh', englishName: 'Chinese (Simplified)', nativeName: '简体中文', region: 'International', dir: 'ltr', speechLocale: 'zh-CN', hasValidatedSafetyPack: true },
  { code: 'pt', englishName: 'Portuguese', nativeName: 'Português', region: 'International', dir: 'ltr', speechLocale: 'pt-BR', hasValidatedSafetyPack: true },
] as const;

export interface UiTranslationPack {
  navNavigate: string;
  navRoadScan: string;
  navEmergency: string;
  navReportRoad: string;
  navIntelligence: string;
  ctaScanRoad: string;
  settingsLabel: string;
  chooseLanguageTitle: string;
  chooseLanguageSubtitle: string;
  searchLanguagePlaceholder: string;
  saveLanguageButton: string;
  requestLanguageTitle: string;
  requestLanguagePlaceholder: string;
  requestLanguageButton: string;
  // Validated Emergency Corridor Safety Messages
  emergencyHeadline: string;
  emergencyProximityHeadline?: string;
  emergencyGiveWayInstruction: string;
  emergencySafetyDisclaimer: string;
  emergencyDistanceLabel: string;
  emergencyEtaLabel: string;
  emergencyDemoTag: string;
  emergencyClearedNotice: string;
  emergencyNoAlertNotice: string;
  emergencyVoiceButton: string;
}

const EN_PACK: UiTranslationPack = {
  navNavigate: 'Navigate',
  navRoadScan: 'Road Scan',
  navEmergency: 'Emergency Corridor',
  navReportRoad: 'Report Road',
  navIntelligence: 'Road Intelligence',
  ctaScanRoad: 'Scan Road',
  settingsLabel: 'Language',
  chooseLanguageTitle: 'Choose Your Default Language',
  chooseLanguageSubtitle:
    'Select an Indian or international language. Your choice is saved across sessions and applied to navigation, road analysis, and emergency alerts.',
  searchLanguagePlaceholder: 'Search languages (e.g., Hindi, Tamil, Arabic, Spanish)...',
  saveLanguageButton: 'Save as My Default Language',
  requestLanguageTitle: 'Need another language?',
  requestLanguagePlaceholder: 'Type language name (e.g., Odia, Assamese, Swahili)...',
  requestLanguageButton: 'Save Requested Language',
  emergencyHeadline: 'Advance Warning: Ambulance Approaching on Your Route',
  emergencyProximityHeadline: 'Proximity Alert: Ambulance Nearby — Prepare to Give Way Safely',
  emergencyGiveWayInstruction:
    'When safe and lawful, gently pull toward the road edge and keep the lane clear. Do not cross red signals, enter unsafe intersections, or make sudden movements.',
  emergencySafetyDisclaimer:
    'Simulated demonstration alert only. Clearance is never guaranteed; always obey traffic signals and local law.',
  emergencyDistanceLabel: 'Est. distance (demo)',
  emergencyEtaLabel: 'Est. arrival (demo)',
  emergencyDemoTag: 'SIMULATED DEMONSTRATION CORRIDOR',
  emergencyClearedNotice: 'Emergency alert cleared — ambulance has passed or journey ended.',
  emergencyNoAlertNotice: 'No active emergency vehicle approaching on your current road segment.',
  emergencyVoiceButton: 'Play Voice Alert',
};

export const VALIDATED_TRANSLATION_PACKS: Record<string, UiTranslationPack> = {
  en: EN_PACK,
  hi: {
    ...EN_PACK,
    navNavigate: 'नेविगेट',
    navRoadScan: 'रोड स्कैन',
    navEmergency: 'आपातकालीन कॉरिडोर',
    navReportRoad: 'सड़क रिपोर्ट',
    navIntelligence: 'रोड इंटेलिजेंस',
    ctaScanRoad: 'सड़क स्कैन करें',
    settingsLabel: 'भाषा',
    chooseLanguageTitle: 'अपनी डिफ़ॉल्ट भाषा चुनें',
    chooseLanguageSubtitle:
      'भारतीय या अंतर्राष्ट्रीय भाषा चुनें। आपकी पसंद सभी सत्रों में सहेजी जाएगी और नेविगेशन, सड़क विश्लेषण व आपातकालीन अलर्ट पर लागू होगी।',
    saveLanguageButton: 'मेरी डिफ़ॉल्ट भाषा सहेजें',
    emergencyHeadline: 'आपके मार्ग पर एम्बुलेंस आ रही है',
    emergencyGiveWayInstruction:
      'सुरक्षित और वैध होने पर धीरे से सड़क के किनारे हटें और रास्ता खाली रखें। यातायात नियमों का उल्लंघन न करें।',
    emergencySafetyDisclaimer:
      'केवल डेमो अलर्ट। सड़क खाली होने की गारंटी नहीं है; लाइव ट्रैफिक और स्थानीय नियमों का पालन करें।',
    emergencyDistanceLabel: 'अनुमानित दूरी (डेमो)',
    emergencyEtaLabel: 'अनुमानित समय (डेमो)',
    emergencyDemoTag: 'सिम्युलेटेड डेमो कॉरिडोर',
    emergencyClearedNotice: 'आपातकालीन अलर्ट समाप्त — एम्बुलेंस आगे निकल गई या यात्रा समाप्त हो गई।',
    emergencyNoAlertNotice: 'आपके वर्तमान सड़क खंड पर कोई सक्रिय आपातकालीन वाहन नहीं आ रहा है।',
    emergencyVoiceButton: 'वॉइस अलर्ट सुनें',
  },
  ta: {
    ...EN_PACK,
    navNavigate: 'வழிசெலுத்தல்',
    navRoadScan: 'சாலை ஸ்கேன்',
    navEmergency: 'அவசர வழித்தடம்',
    navReportRoad: 'சாலை புகார்',
    navIntelligence: 'சாலை தகவல்',
    ctaScanRoad: 'சாலை ஸ்கேன்',
    settingsLabel: 'மொழி',
    chooseLanguageTitle: 'உங்கள் இயல்புநிலை மொழியைத் தேர்ந்தெடுக்கவும்',
    saveLanguageButton: 'இயல்புநிலை மொழியாக சேமி',
    emergencyHeadline: 'உங்கள் வழியில் ஆம்புலன்ஸ் வருகிறது',
    emergencyGiveWayInstruction:
      'பாதுகாப்பாகவும் சட்டப்பூர்வமாகவும் சாலை ஓரத்தில் ஒதுங்கி வழி விடுங்கள். போக்குவரத்து விதிகளை மீற வேண்டாம்.',
    emergencySafetyDisclaimer:
      'மாதிரி எச்சரிக்கை மட்டுமே. நேரடி போக்குவரத்து மற்றும் உள்ளூர் விதிகளைப் பின்பற்றவும்.',
    emergencyDistanceLabel: 'மதிப்பிடப்பட்ட தூரம் (டெமோ)',
    emergencyEtaLabel: 'மதிப்பிடப்பட்ட நேரம் (டெமோ)',
    emergencyDemoTag: 'மாதிரி அவசர வழித்தடம்',
    emergencyClearedNotice: 'அவசர எச்சரிக்கை முடிந்தது — ஆம்புலன்ஸ் கடந்துவிட்டது அல்லது பயணம் முடிந்தது.',
    emergencyNoAlertNotice: 'உங்கள் தற்போதைய சாலையில் அவசர வாகனம் எதுவும் வரவில்லை.',
    emergencyVoiceButton: 'குரல் எச்சரிக்கை',
  },
  te: {
    ...EN_PACK,
    navNavigate: 'నావిగేట్',
    navRoadScan: 'రోడ్ స్కాన్',
    navEmergency: 'అత్యవసర కారిడార్',
    navReportRoad: 'రోడ్ రిపోర్ట్',
    navIntelligence: 'రోడ్ ఇంటెలిజెన్స్',
    ctaScanRoad: 'రోడ్ స్కాన్',
    settingsLabel: 'భాష',
    chooseLanguageTitle: 'మీ డిఫాల్ట్ భాషను ఎంచుకోండి',
    saveLanguageButton: 'డిఫాల్ట్ భాషగా సేవ్ చేయండి',
    emergencyHeadline: 'మీ మార్గంలో అంబులెన్స్ వస్తోంది',
    emergencyGiveWayInstruction:
      'సురక్షితంగా మరియు చట్టబద్ధంగా రోడ్డు పక్కకు తప్పుకుని దారి ఇవ్వండి. ట్రాఫిక్ నియమాలను ఉల్లంఘించవద్దు.',
    emergencySafetyDisclaimer: 'డెమో హెచ్చరిక మాత్రమే. ప్రత్యక్ష ట్రాఫిక్ మరియు స్థానిక నియమాలను పాటించండి.',
    emergencyDistanceLabel: 'అంచనా దూరం (డెమో)',
    emergencyEtaLabel: 'అంచనా సమయం (డెమో)',
    emergencyDemoTag: 'సిమ్యులేటెడ్ డెమో కారిడార్',
    emergencyClearedNotice: 'అత్యవసర హెచ్చరిక ముగిసింది — అంబులెన్స్ దాటింది లేదా ప్రయాణం ముగిసింది.',
    emergencyNoAlertNotice: 'మీ ప్రస్తుత రహదారిపై అత్యవసర వాహనం ఏదీ రావడం లేదు.',
    emergencyVoiceButton: 'వాయిస్ అలర్ట్ వినండి',
  },
  kn: {
    ...EN_PACK,
    navNavigate: 'ನ್ಯಾವಿಗೇಟ್',
    navRoadScan: 'ರಸ್ತೆ ಸ್ಕ್ಯಾನ್',
    navEmergency: 'ತುರ್ತು ಕಾರಿಡಾರ್',
    navReportRoad: 'ರಸ್ತೆ ವರದಿ',
    navIntelligence: 'ರಸ್ತೆ ಮಾಹಿತಿ',
    ctaScanRoad: 'ರಸ್ತೆ ಸ್ಕ್ಯಾನ್',
    settingsLabel: 'ಭಾಷೆ',
    chooseLanguageTitle: 'ನಿಮ್ಮ ಡೀಫಾಲ್ಟ್ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    saveLanguageButton: 'ಡೀಫಾಲ್ಟ್ ಭಾಷೆಯಾಗಿ ಉಳಿಸಿ',
    emergencyHeadline: 'ನಿಮ್ಮ ಮಾರ್ಗದಲ್ಲಿ ಆಂಬ್ಯುಲೆನ್ಸ್ ಬರುತ್ತಿದೆ',
    emergencyGiveWayInstruction:
      'ಸುರಕ್ಷಿತವಾಗಿ ಮತ್ತು ಕಾನೂನುಬದ್ಧವಾಗಿ ರಸ್ತೆಯ ಬದಿಗೆ ಸರಿದು ದಾರಿ ಬಿಡಿ. ಸಂಚಾರ ನಿಯಮಗಳನ್ನು ಉಲ್ಲಂಘಿಸಬೇಡಿ.',
    emergencySafetyDisclaimer: 'ಡೆಮೋ ಎಚ್ಚರಿಕೆ ಮಾತ್ರ. ನೇರ ಸಂಚಾರ ಮತ್ತು ಸ್ಥಳೀಯ ನಿಯಮಗಳನ್ನು ಅನುಸರಿಸಿ.',
    emergencyDistanceLabel: 'ಅಂದಾಜು ದೂರ (ಡೆಮೋ)',
    emergencyEtaLabel: 'ಅಂದಾಜು ಸಮಯ (ಡೆಮೋ)',
    emergencyDemoTag: 'ಸಿಮ್ಯುಲೇಟೆಡ್ ಡೆಮೋ ಕಾರಿಡಾರ್',
    emergencyClearedNotice: 'ತುರ್ತು ಎಚ್ಚರಿಕೆ ಮುಗಿದಿದೆ — ಆಂಬ್ಯುಲೆನ್ಸ್ ದಾಟಿದೆ ಅಥವಾ ಪ್ರಯಾಣ ಮುಗಿದಿದೆ.',
    emergencyNoAlertNotice: 'ನಿಮ್ಮ ಪ್ರಸ್ತುತ ರಸ್ತೆಯಲ್ಲಿ ಯಾವುದೇ ತುರ್ತು ವಾಹನ ಬರುತ್ತಿಲ್ಲ.',
    emergencyVoiceButton: 'ಧ್ವನಿ ಎಚ್ಚರಿಕೆ',
  },
  bn: {
    ...EN_PACK,
    navNavigate: 'নেভিগেট',
    navRoadScan: 'রোড স্ক্যান',
    navEmergency: 'জরুরি করিডোর',
    navReportRoad: 'সড়ক রিপোর্ট',
    navIntelligence: 'রোড ইন্টেলিজেন্স',
    ctaScanRoad: 'সড়ক স্ক্যান',
    settingsLabel: 'ভাষা',
    emergencyHeadline: 'আপনার পথে অ্যাম্বুলেন্স আসছে',
    emergencyGiveWayInstruction:
      'নিরাপদ ও বৈধভাবে রাস্তার পাশে সরে গিয়ে পথ ছেড়ে দিন। ট্রাফিক নিয়ম লঙ্ঘন করবেন না।',
    emergencySafetyDisclaimer: 'শুধুমাত্র ডেমো সতর্কতা। লাইভ ট্রাফিক এবং স্থানীয় আইন মেনে চলুন।',
    emergencyDistanceLabel: 'আনুমানিক দূরত্ব (ডেমো)',
    emergencyEtaLabel: 'আনুমানিক সময় (ডেমো)',
    emergencyDemoTag: 'সিমুলেটেড ডেমো করিডোর',
    emergencyClearedNotice: 'জরুরি সতর্কতা শেষ হয়েছে — অ্যাম্বুলেন্স পার হয়ে গেছে বা যাত্রা শেষ হয়েছে।',
    emergencyNoAlertNotice: 'আপনার বর্তমান রাস্তায় কোনো জরুরি যান আসছে না।',
    emergencyVoiceButton: 'ভয়েস অ্যালার্ট শুনুন',
  },
  mr: {
    ...EN_PACK,
    navNavigate: 'नेव्हिगेट',
    navRoadScan: 'रोड स्कॅन',
    navEmergency: 'आपत्कालीन कॉरिडॉर',
    navReportRoad: 'रस्ता अहवाल',
    navIntelligence: 'रोड इंटेलिजन्स',
    ctaScanRoad: 'रस्ता स्कॅन करा',
    settingsLabel: 'भाषा',
    emergencyHeadline: 'तुमच्या मार्गावर रुग्णवाहिका येत आहे',
    emergencyGiveWayInstruction:
      'सुरक्षित आणि कायदेशीरपणे रस्त्याच्या कडेला होऊन मार्ग मोकळा करा. वाहतुकीचे नियम मोडू नका.',
    emergencySafetyDisclaimer: 'केवळ डेमो सूचना. थेट वाहतूक आणि स्थानिक नियमांचे पालन करा.',
    emergencyDistanceLabel: 'अंदाजे अंतर (डेमो)',
    emergencyEtaLabel: 'अंदाजे वेळ (डेमो)',
    emergencyDemoTag: 'सिम्युलेटेड डेमो कॉरिडॉर',
    emergencyClearedNotice: 'आपत्कालीन सूचना संपली — रुग्णवाहिका पुढे गेली किंवा प्रवास संपला.',
    emergencyNoAlertNotice: 'तुमच्या सध्याच्या रस्त्यावर कोणतेही आपत्कालीन वाहन येत नाही.',
    emergencyVoiceButton: 'व्हॉइस अलर्ट ऐका',
  },
  ml: {
    ...EN_PACK,
    emergencyHeadline: 'നിങ്ങളുടെ വഴിയിൽ ആംബുലൻസ് വരുന്നു',
    emergencyGiveWayInstruction:
      'സുരക്ഷിതമായും നിയമപരമായും റോഡിന്റെ അരികിലേക്ക് മാറി വഴി നൽകുക. ഗതാഗത നിയമങ്ങൾ ലംഘിക്കരുത്.',
    emergencyDistanceLabel: 'ഏകദേശ ദൂരം (ഡെമോ)',
    emergencyEtaLabel: 'ഏകദേശ സമയം (ഡെമോ)',
  },
  gu: {
    ...EN_PACK,
    emergencyHeadline: 'તમારા માર્ગ પર એમ્બ્યુલન્સ આવી રહી છે',
    emergencyGiveWayInstruction:
      'સુરક્ષિત અને કાયદેસર રીતે રસ્તાની બાજુમાં ખસીને રસ્તો ખુલ્લો રાખો. ટ્રાફિકના નિયમોનું ઉલ્લંઘન ન કરો.',
    emergencyDistanceLabel: 'અંદાજિત અંતર (ડેમો)',
    emergencyEtaLabel: 'અંદાજિત સમય (ડેમો)',
  },
  pa: {
    ...EN_PACK,
    emergencyHeadline: 'ਤੁਹਾਡੇ ਰਸਤੇ ਤੇ ਐਂਬੂਲੈਂਸ ਆ ਰਹੀ ਹੈ',
    emergencyGiveWayInstruction:
      'ਸੁਰੱਖਿਅਤ ਅਤੇ ਕਾਨੂੰਨੀ ਤੌਰ ਤੇ ਸੜਕ ਦੇ ਕਿਨਾਰੇ ਹੋ ਕੇ ਰਸਤਾ ਦਿਓ। ਟ੍ਰੈਫਿਕ ਨਿਯਮਾਂ ਦੀ ਉਲੰਘਣਾ ਨਾ ਕਰੋ।',
    emergencyDistanceLabel: 'ਅੰਦਾਜ਼ਨ ਦੂਰੀ (ਡੈਮੋ)',
    emergencyEtaLabel: 'ਅੰਦਾਜ਼ਨ ਸਮਾਂ (ਡੈਮੋ)',
  },
  ur: {
    ...EN_PACK,
    navNavigate: 'نیویگیٹ',
    navRoadScan: 'روڈ اسکین',
    navEmergency: 'ایمرجنسی کوریڈور',
    navReportRoad: 'سڑک رپورٹ',
    navIntelligence: 'روڈ انٹیلی جنس',
    ctaScanRoad: 'سڑک اسکین کریں',
    settingsLabel: 'زبان',
    chooseLanguageTitle: 'اپنی ڈیفالٹ زبان منتخب کریں',
    saveLanguageButton: 'ڈیفالٹ زبان محفوظ کریں',
    emergencyHeadline: 'آپ کے راستے پر ایمبولینس آ رہی ہے',
    emergencyGiveWayInstruction:
      'محفوظ اور قانونی طریقے سے سڑک کے کنارے ہٹ کر راستہ دیں۔ ٹریفک قوانین کی خلاف ورزی نہ کریں۔',
    emergencySafetyDisclaimer: 'صرف ڈیمو الرٹ۔ براہِ راست ٹریفک اور مقامی قوانین پر عمل کریں۔',
    emergencyDistanceLabel: 'متوقع فاصلہ (ڈیمو)',
    emergencyEtaLabel: 'متوقع وقت (ڈیمو)',
    emergencyDemoTag: 'سمولیٹڈ ڈیمو کوریڈور',
    emergencyClearedNotice: 'ایمرجنسی الرٹ ختم — ایمبولینس گزر گئی یا سفر مکمل ہو گیا۔',
    emergencyNoAlertNotice: 'آپ کی موجودہ سڑک پر کوئی ایمرجنسی گاڑی نہیں آ رہی۔',
    emergencyVoiceButton: 'آواز الرٹ سنیں',
  },
  ar: {
    ...EN_PACK,
    navNavigate: 'التنقل',
    navRoadScan: 'فحص الطريق',
    navEmergency: 'ممر الطوارئ',
    navReportRoad: 'الإبلاغ عن طريق',
    navIntelligence: 'ذكاء الطرق',
    ctaScanRoad: 'فحص الطريق',
    settingsLabel: 'اللغة',
    chooseLanguageTitle: 'اختر لغتك الافتراضية',
    chooseLanguageSubtitle:
      'اختر لغة هندية أو دولية. يتم حفظ اختيارك عبر الجلسات وتطبيقه على التنقل وتحليل الطرق وتنبيهات الطوارئ.',
    saveLanguageButton: 'حفظ كلغتي الافتراضية',
    emergencyHeadline: 'سيارة إسعاف تقترب على مسارك',
    emergencyGiveWayInstruction:
      'عندما يكون ذلك آمناً وقانونياً، انحرف بهدوء نحو جانب الطريق وأفسح المسار. لا تخالف قواعد المرور.',
    emergencySafetyDisclaimer:
      'تنبيه تجريبي فقط. لا يُضمن خلو الطريق أبداً؛ التزم بحركة المرور الحية والقوانين المحلية.',
    emergencyDistanceLabel: 'المسافة المقدرة (تجريبي)',
    emergencyEtaLabel: 'الوقت المقدر للوصول (تجريبي)',
    emergencyDemoTag: 'ممر طوارئ تجريبي محاكى',
    emergencyClearedNotice: 'انتهى تنبيه الطوارئ — مرت سيارة الإسعاف أو انتهت الرحلة.',
    emergencyNoAlertNotice: 'لا توجد مركبة طوارئ نشطة تقترب على مقطع الطريق الحالي.',
    emergencyVoiceButton: 'تشغيل التنبيه الصوتي',
  },
  es: {
    ...EN_PACK,
    navNavigate: 'Navegar',
    navRoadScan: 'Escanear Ruta',
    navEmergency: 'Corredor de Emergencia',
    navReportRoad: 'Reportar Vía',
    navIntelligence: 'Inteligencia Vial',
    ctaScanRoad: 'Escanear Vía',
    settingsLabel: 'Idioma',
    chooseLanguageTitle: 'Elige tu idioma predeterminado',
    saveLanguageButton: 'Guardar como mi idioma predeterminado',
    emergencyHeadline: 'Ambulancia aproximándose en tu ruta',
    emergencyGiveWayInstruction:
      'Cuando sea seguro y legal, apártate suavemente hacia el borde y despeja el carril. No infrinjas las normas de tráfico.',
    emergencySafetyDisclaimer:
      'Solo alerta de demostración. Nunca se garantiza paso libre; sigue el tráfico real y la ley local.',
    emergencyDistanceLabel: 'Distancia est. (demo)',
    emergencyEtaLabel: 'Llegada est. (demo)',
    emergencyDemoTag: 'CORREDOR DE DEMOSTRACIÓN SIMULADO',
    emergencyClearedNotice: 'Alerta de emergencia finalizada — la ambulancia pasó o el trayecto terminó.',
    emergencyNoAlertNotice: 'No hay ningún vehículo de emergencia aproximándose en tu tramo actual.',
    emergencyVoiceButton: 'Reproducir alerta de voz',
  },
  fr: {
    ...EN_PACK,
    navNavigate: 'Naviguer',
    navRoadScan: 'Scanner Route',
    navEmergency: 'Couloir d’Urgence',
    navReportRoad: 'Signaler Route',
    navIntelligence: 'Intelligence Routière',
    ctaScanRoad: 'Scanner',
    settingsLabel: 'Langue',
    chooseLanguageTitle: 'Choisissez votre langue par défaut',
    saveLanguageButton: 'Enregistrer ma langue par défaut',
    emergencyHeadline: 'Ambulance en approche sur votre itinéraire',
    emergencyGiveWayInstruction:
      'Lorsque cela est sûr et légal, serrez doucement sur le côté pour laisser passer. Ne violez pas le code de la route.',
    emergencySafetyDisclaimer:
      'Alerte de démonstration uniquement. La voie libre n’est jamais garantie ; respectez le trafic réel.',
    emergencyDistanceLabel: 'Distance est. (démo)',
    emergencyEtaLabel: 'Arrivée est. (démo)',
    emergencyDemoTag: 'COULOIR DE DÉMONSTRATION SIMULÉ',
    emergencyClearedNotice: 'Alerte terminée — l’ambulance est passée ou le trajet est terminé.',
    emergencyNoAlertNotice: 'Aucun véhicule d’urgence en approche sur votre tronçon actuel.',
    emergencyVoiceButton: 'Écouter l’alerte vocale',
  },
  de: {
    ...EN_PACK,
    navNavigate: 'Navigieren',
    navRoadScan: 'Straßen-Scan',
    navEmergency: 'Rettungsgasse',
    navReportRoad: 'Straße melden',
    navIntelligence: 'Straßen-Daten',
    settingsLabel: 'Sprache',
    emergencyHeadline: 'Krankenwagen nähert sich auf Ihrer Route',
    emergencyGiveWayInstruction:
      'Fahren Sie, sobald sicher und zulässig, vorsichtig an den Rand und halten Sie die Spur frei. Beachten Sie die Verkehrsregeln.',
    emergencyDistanceLabel: 'Geschätzte Distanz (Demo)',
    emergencyEtaLabel: 'Geschätzte Ankunft (Demo)',
  },
  ja: {
    ...EN_PACK,
    navNavigate: 'ナビゲート',
    navRoadScan: '道路スキャン',
    navEmergency: '緊急車両ルート',
    navReportRoad: '道路報告',
    navIntelligence: '道路情報',
    settingsLabel: '言語',
    emergencyHeadline: 'あなたのルートに救急車が接近しています',
    emergencyGiveWayInstruction:
      '安全かつ法令に従い、道路脇に寄せて進路を譲ってください。交通違反はしないでください。',
    emergencyDistanceLabel: '推定距離 (デモ)',
    emergencyEtaLabel: '推定到着 (デモ)',
  },
  zh: {
    ...EN_PACK,
    navNavigate: '导航',
    navRoadScan: '道路扫描',
    navEmergency: '应急通道',
    navReportRoad: '路况报告',
    navIntelligence: '道路情报',
    settingsLabel: '语言',
    emergencyHeadline: '救护车正在您的路线上接近',
    emergencyGiveWayInstruction:
      '在安全且合法的情况下，请平稳靠边让行并保持车道畅通。请勿违反交通规则。',
    emergencyDistanceLabel: '预计距离（演示）',
    emergencyEtaLabel: '预计到达（演示）',
  },
  pt: {
    ...EN_PACK,
    navNavigate: 'Navegar',
    navRoadScan: 'Escanear Via',
    navEmergency: 'Corredor de Emergência',
    navReportRoad: 'Reportar Via',
    navIntelligence: 'Inteligência Viária',
    settingsLabel: 'Idioma',
    emergencyHeadline: 'Ambulância se aproximando na sua rota',
    emergencyGiveWayInstruction:
      'Quando seguro e legal, encoste suavemente na lateral e libere a faixa. Não viole as leis de trânsito.',
    emergencyDistanceLabel: 'Distância est. (demo)',
    emergencyEtaLabel: 'Chegada est. (demo)',
  },
};

export interface ResolvedLanguagePack {
  requestedCode: string;
  resolvedCode: string;
  languageMeta: LanguageOption | null;
  dir: 'ltr' | 'rtl';
  speechLocale: string;
  pack: UiTranslationPack;
  fallbackUsed: boolean;
  fallbackNotice?: string;
}

/**
 * Resolves a user's saved language preference into a validated UI & safety pack without
 * ever mutating or discarding their requested preference.
 */
export function resolveLanguagePack(requestedCode: string | null | undefined): ResolvedLanguagePack {
  const cleaned = (requestedCode ?? '').trim();
  if (!cleaned) {
    return {
      requestedCode: '',
      resolvedCode: 'en',
      languageMeta: LANGUAGE_CATALOG.find((l) => l.code === 'en') ?? null,
      dir: 'ltr',
      speechLocale: 'en-US',
      pack: EN_PACK,
      fallbackUsed: false,
    };
  }

  const normalized = cleaned.toLowerCase();
  const meta =
    LANGUAGE_CATALOG.find(
      (l) =>
        l.code.toLowerCase() === normalized ||
        l.englishName.toLowerCase() === normalized ||
        l.nativeName.toLowerCase() === normalized,
    ) ?? null;

  if (meta && VALIDATED_TRANSLATION_PACKS[meta.code]) {
    return {
      requestedCode: cleaned,
      resolvedCode: meta.code,
      languageMeta: meta,
      dir: meta.dir,
      speechLocale: meta.speechLocale,
      pack: VALIDATED_TRANSLATION_PACKS[meta.code],
      fallbackUsed: false,
    };
  }

  // Custom / unsupported language: keep requestedCode intact, serve clear fallback
  return {
    requestedCode: cleaned,
    resolvedCode: 'en',
    languageMeta: null,
    dir: 'ltr',
    speechLocale: 'en-US',
    pack: EN_PACK,
    fallbackUsed: true,
    fallbackNotice: `Validated translation pack for "${cleaned}" is not yet available. Showing clear English safety fallback while preserving "${cleaned}" as your saved preference.`,
  };
}
