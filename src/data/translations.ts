import { SupportedLanguageCode, VehicleId } from '../types';

export interface UiStrings {
  appSubtitle: string;
  roadScan: string;
  startingLocation: string;
  useCurrentLocation: string;
  refreshLocation: string;
  startPlaceholder: string;
  destinationIndia: string;
  destPlaceholder: string;
  mapPin: string;
  clickMap: string;
  importMapsLink: string;
  mapsLinkPlaceholder: string;
  importBtn: string;
  importing: string;
  vehicleCategory: string;
  vehicles: Record<VehicleId, string>;
  findSuitableRoutes: string;
  evaluatingRoutes: string;
  tryGoogleCampusDemo: string;
  startNavigation: string;
  stopNavigation: string;
  backToRoutes: string;
  simulateNavigation: string;
  stopSimulation: string;
  liveGpsTracking: string;
  simulatedDemoMode: string;
  recommended: string;
  greenSuitable: string;
  orangeCaution: string;
  redIncompatible: string;
  confidenceLabel: string;
  confidence: {
    Verified: string;
    Likely: string;
    Uncertain: string;
  };
  explainRating: string;
  openInGoogleMaps: string;
  googleMapsWarning: string;
  emptyPrompt: string;
  nextTurn: string;
  remainingDistance: string;
  remainingTime: string;
  destinationLabel: string;
  arrivedAtDestination: string;
  basicGuidanceNote: string;
  emergencyTitle: string;
  emergencyOptIn: string;
  emergencyNote: string;
  startDemoCorridor: string;
  endCorridor: string;
  autoMoveAmbulance: string;
  pauseMovement: string;
  ambulanceProgress: string;
  replayVoice: string;
  twoTabTitle: string;
  twoTabDesc: string;
  placementAhead: string;
  placementBehind: string;
  placementUnrelated: string;
  gpsPermissionDenied: string;
  gpsTimeout: string;
  gpsUnavailable: string;
  gpsOutsideIndia: string;
  gpsApproxNote: string;
  loadingRoutes: string;
  routeErrorFallback: string;
}

const EN: UiStrings = {
  appSubtitle: 'Vehicle accessibility layer · India',
  roadScan: 'Road Scan',
  startingLocation: 'Starting location',
  useCurrentLocation: 'Use Current Location',
  refreshLocation: 'Refresh location',
  startPlaceholder: 'Search Indian city, town, hospital, address, or PIN',
  destinationIndia: 'Destination (India)',
  destPlaceholder: 'City, village, hospital, tech park, or PIN code',
  mapPin: 'Map pin',
  clickMap: 'Click map...',
  importMapsLink: 'Import Google Maps Link',
  mapsLinkPlaceholder: 'Paste Google Maps URL (maps.google.com / maps.app.goo.gl)',
  importBtn: 'Import',
  importing: 'Importing...',
  vehicleCategory: 'Vehicle category',
  vehicles: {
    bike: 'Motorcycle',
    auto: 'Auto-rickshaw',
    car: 'Car / SUV',
    bus: 'Bus',
    truck: 'Truck',
    ambulance: 'Ambulance',
  },
  findSuitableRoutes: 'Find Suitable Routes',
  evaluatingRoutes: 'Evaluating routes...',
  tryGoogleCampusDemo: 'Try Google Campus Demo',
  startNavigation: 'Start Navigation',
  stopNavigation: 'Stop Navigation',
  backToRoutes: 'Back to Routes',
  simulateNavigation: 'Simulate Navigation (Demo)',
  stopSimulation: 'Stop Simulation',
  liveGpsTracking: 'Live GPS Guidance',
  simulatedDemoMode: 'Simulated Route Guidance (Demo)',
  recommended: 'Recommended',
  greenSuitable: 'GREEN · Suitable',
  orangeCaution: 'ORANGE · Caution / Uncertain',
  redIncompatible: 'RED · Incompatible',
  confidenceLabel: 'Confidence',
  confidence: {
    Verified: 'Verified',
    Likely: 'Likely',
    Uncertain: 'Uncertain',
  },
  explainRating: 'Explain rating',
  openInGoogleMaps: 'Open in Google Maps',
  googleMapsWarning:
    'Google Maps may recalculate this route and may not preserve RouteRight AI vehicle accessibility constraints. Official Google Maps integration is future work requiring authorization.',
  emptyPrompt:
    'Tap Use Current Location, Try Google Campus Demo, or search any Indian origin & destination to find suitable routes.',
  nextTurn: 'Next instruction',
  remainingDistance: 'Remaining',
  remainingTime: 'Est. time',
  destinationLabel: 'Destination',
  arrivedAtDestination: 'Arrived at destination',
  basicGuidanceNote:
    'Basic route guidance prototype (no live traffic or turn-by-turn voice). Follow road signs and local laws.',
  emergencyTitle: 'Smart Emergency Corridor (Demo Mode)',
  emergencyOptIn: 'Opt-in only',
  emergencyNote:
    'Selecting Ambulance never broadcasts alerts automatically. Real-world emergency dispatch is disabled.',
  startDemoCorridor: 'Start Demo Corridor',
  endCorridor: 'End Corridor',
  autoMoveAmbulance: 'Auto-move ambulance',
  pauseMovement: 'Pause movement',
  ambulanceProgress: 'Ambulance progress',
  replayVoice: 'Replay voice',
  twoTabTitle: 'Two-Tab Emergency Corridor Driver Simulation',
  twoTabDesc:
    'Select this tab’s simulated driver position to verify selective route-aware notifications. Only drivers ahead on the active route receive alerts.',
  placementAhead: 'Ahead on same route (Alerted)',
  placementBehind: 'Behind ambulance (Excluded)',
  placementUnrelated: 'Unrelated road (Excluded)',
  gpsPermissionDenied:
    'Location permission denied. Allow location access in your browser or enter your starting address manually.',
  gpsTimeout:
    'GPS request timed out. Tap Refresh location to retry, or enter your starting address manually.',
  gpsUnavailable:
    'Location is currently unavailable from your device. Retry or enter your starting location manually.',
  gpsOutsideIndia:
    'Detected GPS location is outside India. RouteRight AI currently supports navigation within India only.',
  gpsApproxNote:
    'Desktop / Wi-Fi location can be approximate. You can type to correct your starting address manually.',
  loadingRoutes: 'Evaluating routes...',
  routeErrorFallback: 'Failed to calculate routes. Check your locations.',
};

const KN: UiStrings = {
  appSubtitle: 'ವಾಹನ ಪ್ರವೇಶ್ಯತೆ ಮಾರ್ಗದರ್ಶಿ · ಭಾರತ',
  roadScan: 'ರಸ್ತೆ ಸ್ಕ್ಯಾನ್',
  startingLocation: 'ಪ್ರಾರಂಭದ ಸ್ಥಳ',
  useCurrentLocation: 'ಪ್ರಸ್ತುತ ಸ್ಥಳ ಬಳಸಿ',
  refreshLocation: 'ಸ್ಥಳ ನವೀಕರಿಸಿ',
  startPlaceholder: 'ಭಾರತದ ನಗರ, ಊರು, ಆಸ್ಪತ್ರೆ, ವಿಳಾಸ ಅಥವಾ ಪಿನ್ ಹುಡುಕಿ',
  destinationIndia: 'ಗಮ್ಯಸ್ಥಾನ (ಭಾರತ)',
  destPlaceholder: 'ನಗರ, ಗ್ರಾಮ, ಆಸ್ಪತ್ರೆ, ಟೆಕ್ ಪಾರ್ಕ್ ಅಥವಾ ಪಿನ್ ಕೋಡ್',
  mapPin: 'ನಕ್ಷೆ ಪಿನ್',
  clickMap: 'ನಕ್ಷೆ ಕ್ಲಿಕ್ ಮಾಡಿ...',
  importMapsLink: 'Google Maps ಲಿಂಕ್ ಆಮದು',
  mapsLinkPlaceholder: 'Google Maps ಲಿಂಕ್ ಅಂಟಿಸಿ (maps.google.com)',
  importBtn: 'ಆಮದು',
  importing: 'ಆಮದು ಆಗುತ್ತಿದೆ...',
  vehicleCategory: 'ವಾಹನ ವರ್ಗ',
  vehicles: {
    bike: 'ಮೋಟಾರ್‌ಸೈಕಲ್',
    auto: 'ಆಟೋ-ರಿಕ್ಷಾ',
    car: 'ಕಾರ್ / SUV',
    bus: 'ಬಸ್',
    truck: 'ಟ್ರಕ್',
    ambulance: 'ಆಂಬ್ಯುಲೆನ್ಸ್',
  },
  findSuitableRoutes: 'ಸೂಕ್ತ ಮಾರ್ಗಗಳನ್ನು ಹುಡುಕಿ',
  evaluatingRoutes: 'ಮಾರ್ಗಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
  tryGoogleCampusDemo: 'Google ಕ್ಯಾಂಪಸ್ ಡೆಮೊ ಪ್ರಯತ್ನಿಸಿ',
  startNavigation: 'ನ್ಯಾವಿಗೇಷನ್ ಪ್ರಾರಂಭಿಸಿ',
  stopNavigation: 'ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಿ',
  backToRoutes: 'ಮಾರ್ಗಗಳಿಗೆ ಹಿಂತಿರುಗಿ',
  simulateNavigation: 'ನ್ಯಾವಿಗೇಷನ್ ಸಿಮ್ಯುಲೇಟ್ (ಡೆಮೊ)',
  stopSimulation: 'ಸಿಮ್ಯುಲೇಶನ್ ನಿಲ್ಲಿಸಿ',
  liveGpsTracking: 'ಲೈವ್ GPS ಮಾರ್ಗದರ್ಶನ',
  simulatedDemoMode: 'ಸಿಮ್ಯುಲೇಟೆಡ್ ಮಾರ್ಗದರ್ಶನ (ಡೆಮೊ)',
  recommended: 'ಶಿಫಾರಸು ಮಾಡಲಾಗಿದೆ',
  greenSuitable: 'ಹಸಿರು · ಸೂಕ್ತವಾಗಿದೆ',
  orangeCaution: 'ಕಿತ್ತಳೆ · ಎಚ್ಚರಿಕೆ / ಅನಿಶ್ಚಿತ',
  redIncompatible: 'ಕೆಂಪು · ಸೂಕ್ತವಲ್ಲ',
  confidenceLabel: 'ವಿಶ್ವಾಸ',
  confidence: {
    Verified: 'ದೃಢೀಕರಿಸಲಾಗಿದೆ',
    Likely: 'ಸಂಭವನೀಯ',
    Uncertain: 'ಅನಿಶ್ಚಿತ',
  },
  explainRating: 'ರೇಟಿಂಗ್ ವಿವರಿಸಿ',
  openInGoogleMaps: 'Google Maps ನಲ್ಲಿ ತೆರೆಯಿರಿ',
  googleMapsWarning:
    'Google Maps ಈ ಮಾರ್ಗವನ್ನು ಮರು-ಲೆಕ್ಕಾಚಾರ ಮಾಡಬಹುದು ಮತ್ತು RouteRight AI ವಾಹನ ನಿರ್ಬಂಧಗಳನ್ನು ಉಳಿಸಿಕೊಳ್ಳದಿರಬಹುದು.',
  emptyPrompt:
    'ಪ್ರಸ್ತುತ ಸ್ಥಳ ಬಳಸಿ, Google ಕ್ಯಾಂಪಸ್ ಡೆಮೊ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಭಾರತದ ಯಾವುದೇ ಸ್ಥಳ ಹುಡುಕಿ.',
  nextTurn: 'ಮುಂದಿನ ಸೂಚನೆ',
  remainingDistance: 'ಉಳಿದ ದೂರ',
  remainingTime: 'ಅಂದಾಜು ಸಮಯ',
  destinationLabel: 'ಗಮ್ಯಸ್ಥಾನ',
  arrivedAtDestination: 'ಗಮ್ಯಸ್ಥಾನ ತಲುಪಿದ್ದೀರಿ',
  basicGuidanceNote:
    'ಮೂಲ ಮಾರ್ಗದರ್ಶನ ಮಾದರಿ. ರಸ್ತೆ ಚಿಹ್ನೆಗಳು ಮತ್ತು ಸಂಚಾರ ನಿಯಮಗಳನ್ನು ಪಾಲಿಸಿ.',
  emergencyTitle: 'ಸ್ಮಾರ್ಟ್ ತುರ್ತು ಕಾರಿಡಾರ್ (ಡೆಮೊ)',
  emergencyOptIn: 'ಐಚ್ಛಿಕ ಮಾತ್ರ',
  emergencyNote:
    'ಆಂಬ್ಯುಲೆನ್ಸ್ ಆಯ್ಕೆ ಮಾಡುವುದರಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸುವುದಿಲ್ಲ. ನಿಜವಾದ ತುರ್ತು ಪ್ರಸಾರ ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.',
  startDemoCorridor: 'ಡೆಮೊ ಕಾರಿಡಾರ್ ಪ್ರಾರಂಭಿಸಿ',
  endCorridor: 'ಕಾರಿಡಾರ್ ಮುಕ್ತಾಯ',
  autoMoveAmbulance: 'ಆಂಬ್ಯುಲೆನ್ಸ್ ಚಲಿಸಿ',
  pauseMovement: 'ಚಲನೆ ನಿಲ್ಲಿಸಿ',
  ambulanceProgress: 'ಆಂಬ್ಯುಲೆನ್ಸ್ ಪ್ರಗತಿ',
  replayVoice: 'ಧ್ವನಿ ಮತ್ತೆ ಕೇಳಿ',
  twoTabTitle: 'ಎರಡು-ಟ್ಯಾಬ್ ತುರ್ತು ಕಾರಿಡಾರ್ ಚಾಲಕ ಸಿಮ್ಯುಲೇಶನ್',
  twoTabDesc:
    'ಸಕ್ರಿಯ ಮಾರ್ಗದಲ್ಲಿ ಮುಂದಿರುವ ಚಾಲಕರಿಗೆ ಮಾತ್ರ ಎಚ್ಚರಿಕೆ ಬರುತ್ತದೆ; ಹಿಂದಿರುವ ಅಥವಾ ಬೇರೆ ರಸ್ತೆಯ ಚಾಲಕರಿಗೆ ಬರುವುದಿಲ್ಲ.',
  placementAhead: 'ಮುಂದೆ ಇರುವ ಚಾಲಕ (ಎಚ್ಚರಿಕೆ)',
  placementBehind: 'ಹಿಂದೆ ಇರುವ ಚಾಲಕ (ಹೊರತುಪಡಿಸಲಾಗಿದೆ)',
  placementUnrelated: 'ಬೇರೆ ರಸ್ತೆ (ಹೊರತುಪಡಿಸಲಾಗಿದೆ)',
  gpsPermissionDenied:
    'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅನುಮತಿ ನೀಡಿ ಅಥವಾ ವಿಳಾಸವನ್ನು ಟೈಪ್ ಮಾಡಿ.',
  gpsTimeout: 'GPS ಸಮಯ ಮೀರಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ವಿಳಾಸವನ್ನು ಟೈಪ್ ಮಾಡಿ.',
  gpsUnavailable: 'ಸಾಧನದ ಸ್ಥಳ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ವಿಳಾಸವನ್ನು ಟೈಪ್ ಮಾಡಿ.',
  gpsOutsideIndia: 'ಪತ್ತೆಯಾದ GPS ಸ್ಥಳ ಭಾರತದ ಹೊರಗಿದೆ. ಸದ್ಯ ಭಾರತದಲ್ಲಿ ಮಾತ್ರ ಬೆಂಬಲವಿದೆ.',
  gpsApproxNote: 'ಡೆಸ್ಕ್‌ಟಾಪ್ / ವೈ-ಫೈ ಸ್ಥಳ ಅಂದಾಜು ಆಗಿರಬಹುದು. ಅಗತ್ಯವಿದ್ದರೆ ಕೈಯಾರೆ ಸರಿಪಡಿಸಿ.',
  loadingRoutes: 'ಮಾರ್ಗಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
  routeErrorFallback: 'ಮಾರ್ಗ ಲೆಕ್ಕಾಚಾರ ವಿಫಲವಾಗಿದೆ. ಸ್ಥಳಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
};

const HI: UiStrings = {
  appSubtitle: 'वाहन सुलभता मार्गदर्शिका · भारत',
  roadScan: 'रोड स्कैन',
  startingLocation: 'प्रारंभिक स्थान',
  useCurrentLocation: 'वर्तमान स्थान उपयोग करें',
  refreshLocation: 'स्थान रीफ़्रेश करें',
  startPlaceholder: 'भारतीय शहर, कस्बा, अस्पताल, पता या पिन कोड खोजें',
  destinationIndia: 'गंतव्य (भारत)',
  destPlaceholder: 'शहर, गाँव, अस्पताल, टेक पार्क या पिन कोड',
  mapPin: 'मैप पिन',
  clickMap: 'मैप पर क्लिक करें...',
  importMapsLink: 'Google Maps लिंक आयात करें',
  mapsLinkPlaceholder: 'Google Maps लिंक पेस्ट करें (maps.google.com)',
  importBtn: 'आयात करें',
  importing: 'आयात हो रहा है...',
  vehicleCategory: 'वाहन श्रेणी',
  vehicles: {
    bike: 'मोटरसाइकिल',
    auto: 'ऑटो-रिक्शा',
    car: 'कार / SUV',
    bus: 'बस',
    truck: 'ट्रक',
    ambulance: 'एम्बुलेंस',
  },
  findSuitableRoutes: 'उपयुक्त मार्ग खोजें',
  evaluatingRoutes: 'मार्गों का मूल्यांकन हो रहा है...',
  tryGoogleCampusDemo: 'Google कैंपस डेमो आज़माएं',
  startNavigation: 'नेविगेशन शुरू करें',
  stopNavigation: 'नेविगेशन रोकें',
  backToRoutes: 'मार्गों पर वापस जाएं',
  simulateNavigation: 'नेविगेशन सिम्युलेट करें (डेमो)',
  stopSimulation: 'सिम्युलेशन रोकें',
  liveGpsTracking: 'लाइव GPS मार्गदर्शन',
  simulatedDemoMode: 'सिम्युलेटेड मार्गदर्शन (डेमो)',
  recommended: 'अनुशंसित',
  greenSuitable: 'हरा · उपयुक्त',
  orangeCaution: 'नारंगी · सावधानी / अनिश्चित',
  redIncompatible: 'लाल · अनुपयुक्त',
  confidenceLabel: 'विश्वास',
  confidence: {
    Verified: 'सत्यापित',
    Likely: 'संभावित',
    Uncertain: 'अनिश्चित',
  },
  explainRating: 'रेटिंग समझाएं',
  openInGoogleMaps: 'Google Maps में खोलें',
  googleMapsWarning:
    'Google Maps मार्ग को दोबारा गणना कर सकता है और RouteRight AI की वाहन शर्तों को सुरक्षित नहीं रख सकता।',
  emptyPrompt:
    'वर्तमान स्थान उपयोग करें, Google कैंपस डेमो आज़माएं, या भारत में कोई भी स्थान खोजें।',
  nextTurn: 'अगला निर्देश',
  remainingDistance: 'शेष दूरी',
  remainingTime: 'अनुमानित समय',
  destinationLabel: 'गंतव्य',
  arrivedAtDestination: 'गंतव्य पर पहुँच गए',
  basicGuidanceNote:
    'बुनियादी मार्ग मार्गदर्शन प्रोटोटाइप। यातायात नियमों और सड़क संकेतों का पालन करें।',
  emergencyTitle: 'स्मार्ट आपातकालीन कॉरिडोर (डेमो)',
  emergencyOptIn: 'केवल वैकल्पिक',
  emergencyNote:
    'एम्बुलेंस चुनने से स्वचालित रूप से अलर्ट नहीं जाता। वास्तविक आपातकालीन प्रसारण अक्षम है।',
  startDemoCorridor: 'डेमो कॉरिडोर शुरू करें',
  endCorridor: 'कॉरिडोर समाप्त करें',
  autoMoveAmbulance: 'एम्बुलेंस चलाएं',
  pauseMovement: 'रोकें',
  ambulanceProgress: 'एम्बुलेंस प्रगति',
  replayVoice: 'आवाज़ फिर सुनें',
  twoTabTitle: 'टू-टैब आपातकालीन कॉरिडोर चालक सिम्युलेशन',
  twoTabDesc:
    'सक्रिय मार्ग पर आगे के चालकों को ही सूचना मिलती है; पीछे या अन्य सड़क पर चालकों को नहीं।',
  placementAhead: 'आगे का चालक (सूचित)',
  placementBehind: 'पीछे का चालक (बाहर)',
  placementUnrelated: 'अन्य सड़क (बाहर)',
  gpsPermissionDenied:
    'लोकेशन अनुमति अस्वीकृत। ब्राउज़र में अनुमति दें या प्रारंभिक पता मैन्युअल रूप से लिखें।',
  gpsTimeout: 'GPS समय समाप्त। पुनः प्रयास करें या पता मैन्युअल रूप से लिखें।',
  gpsUnavailable: 'डिवाइस से लोकेशन उपलब्ध नहीं है। पुनः प्रयास करें या पता लिखें।',
  gpsOutsideIndia: 'पता लगाया गया GPS भारत के बाहर है। वर्तमान में केवल भारत समर्थित है।',
  gpsApproxNote: 'डेस्कटॉप / वाई-फ़ाई लोकेशन अनुमानित हो सकती है। आप इसे मैन्युअल रूप से बदल सकते हैं।',
  loadingRoutes: 'मार्गों का मूल्यांकन हो रहा है...',
  routeErrorFallback: 'मार्ग गणना विफल रही। कृपया स्थान जांचें।',
};

const TA: UiStrings = {
  ...EN,
  appSubtitle: 'வாகன அணுகல் வழிகாட்டி · இந்தியா',
  roadScan: 'சாலை ஸ்கேன்',
  startingLocation: 'தொடக்க இடம்',
  useCurrentLocation: 'தற்போதைய இடத்தைப் பயன்படுத்து',
  refreshLocation: 'இடத்தைப் புதுப்பி',
  destinationIndia: 'சேருமிடம் (இந்தியா)',
  importMapsLink: 'Google Maps இணைப்பு',
  vehicleCategory: 'வாகன வகை',
  vehicles: {
    bike: 'மோட்டார் சைக்கிள்',
    auto: 'ஆட்டோ ரிக்ஷா',
    car: 'கார் / SUV',
    bus: 'பேருந்து',
    truck: 'லாரி / டிரக்',
    ambulance: 'ஆம்புலன்ஸ்',
  },
  findSuitableRoutes: 'பொருத்தமான வழிகளைக் கண்டறி',
  tryGoogleCampusDemo: 'Google வளாக டெமோ',
  startNavigation: 'வழிகாட்டலைத் தொடங்கு',
  stopNavigation: 'வழிகாட்டலை நிறுத்து',
  backToRoutes: 'வழிகளுக்குத் திரும்பு',
  simulateNavigation: 'வழிகாட்டல் சிமுலேஷன் (டெமோ)',
  recommended: 'பரிந்துரைக்கப்பட்டது',
  greenSuitable: 'பச்சை · பொருத்தமானது',
  orangeCaution: 'ஆரஞ்சு · எச்சரிக்கை / நிச்சயமற்றது',
  redIncompatible: 'சிவப்பு · பொருத்தமற்றது',
  confidenceLabel: 'நம்பிக்கை',
  confidence: { Verified: 'சரிபார்க்கப்பட்டது', Likely: 'சாத்தியம்', Uncertain: 'நிச்சயமற்றது' },
  explainRating: 'மதிப்பீட்டை விளக்கு',
  openInGoogleMaps: 'Google Maps-இல் திற',
  nextTurn: 'அடுத்த வழிகாட்டல்',
  remainingDistance: 'மீதமுள்ள தூரம்',
  remainingTime: 'மதிப்பிடப்பட்ட நேரம்',
  startDemoCorridor: 'டெமோ வழித்தடத்தைத் தொடங்கு',
  endCorridor: 'வழித்தடத்தை முடி',
  replayVoice: 'குரலை மீண்டும் கேள்',
};

const TE: UiStrings = {
  ...EN,
  appSubtitle: 'వాహన మార్గదర్శిని · భారతదేశం',
  roadScan: 'రోడ్ స్కాన్',
  startingLocation: 'ప్రారంభ స్థానం',
  useCurrentLocation: 'ప్రస్తుత స్థానం ఉపయోగించండి',
  refreshLocation: 'స్థానాన్ని రిఫ్రెష్ చేయండి',
  destinationIndia: 'గమ్యం (భారతదేశం)',
  importMapsLink: 'Google Maps లింక్',
  vehicleCategory: 'వాహన వర్గం',
  vehicles: {
    bike: 'మోటార్‌సైకిల్',
    auto: 'ఆటో-రిక్షా',
    car: 'కారు / SUV',
    bus: 'బస్సు',
    truck: 'ట్రక్',
    ambulance: 'అంబులెన్స్',
  },
  findSuitableRoutes: 'తగిన మార్గాలను కనుగొనండి',
  tryGoogleCampusDemo: 'Google క్యాంపస్ డెమో',
  startNavigation: 'నావిగేషన్ ప్రారంభించండి',
  stopNavigation: 'నావిగేషన్ ఆపండి',
  backToRoutes: 'మార్గాలకు తిరిగి వెళ్ళు',
  simulateNavigation: 'నావిగేషన్ సిమ్యులేట్ (డెమో)',
  recommended: 'సిఫార్సు చేయబడింది',
  greenSuitable: 'ఆకుపచ్చ · అనుకూలం',
  orangeCaution: 'నారింజ · జాగ్రత్త / అనిశ్చితం',
  redIncompatible: 'ఎరుపు · అనుకూలం కాదు',
  confidenceLabel: 'నమ్మకం',
  confidence: { Verified: 'ధృవీకరించబడింది', Likely: 'సంభావ్యం', Uncertain: 'అనిశ్చితం' },
  explainRating: 'రేటింగ్ వివరించండి',
  openInGoogleMaps: 'Google Maps లో తెరవండి',
  nextTurn: 'తదుపరి సూచన',
  remainingDistance: 'మిగిలిన దూరం',
  remainingTime: 'అంచనా సమయం',
  startDemoCorridor: 'డెమో కారిడార్ ప్రారంభించండి',
  endCorridor: 'కారిడార్ ముగించండి',
  replayVoice: 'వాయిస్ మళ్లీ వినండి',
};

const MR: UiStrings = {
  ...EN,
  appSubtitle: 'वाहन मार्गदर्शक · भारत',
  roadScan: 'रस्ता स्कॅन',
  startingLocation: 'प्रारंभिक ठिकाण',
  useCurrentLocation: 'सध्याचे ठिकाण वापरा',
  refreshLocation: 'ठिकाण रीफ्रेश करा',
  destinationIndia: 'गंतव्यस्थान (भारत)',
  importMapsLink: 'Google Maps लिंक',
  vehicleCategory: 'वाहन प्रकार',
  vehicles: {
    bike: 'मोटारसायकल',
    auto: 'ऑटो-रिक्षा',
    car: 'कार / SUV',
    bus: 'बस',
    truck: 'ट्रक',
    ambulance: 'रुग्णवाहिका',
  },
  findSuitableRoutes: 'योग्य मार्ग शोधा',
  tryGoogleCampusDemo: 'Google कॅम्पस डेमो',
  startNavigation: 'नेव्हिगेशन सुरू करा',
  stopNavigation: 'नेव्हिगेशन थांबवा',
  backToRoutes: 'मार्गांवर परत जा',
  simulateNavigation: 'नेव्हिगेशन सिम्युलेट (डेमो)',
  recommended: 'शिफारस केलेले',
  greenSuitable: 'हिरवा · योग्य',
  orangeCaution: 'केशरी · सावधगिरी / अनिश्चित',
  redIncompatible: 'लाल · अयोग्य',
  confidenceLabel: 'विश्वास',
  confidence: { Verified: 'सत्यापित', Likely: 'संभाव्य', Uncertain: 'अनिश्चित' },
  explainRating: 'रेटिंग समजावून सांगा',
  openInGoogleMaps: 'Google Maps मध्ये उघडा',
  nextTurn: 'पुढील सूचना',
  remainingDistance: 'उर्वरित अंतर',
  remainingTime: 'अंदाजे वेळ',
  startDemoCorridor: 'डेमो कॉरिडॉर सुरू करा',
  endCorridor: 'कॉरिडॉर बंद करा',
  replayVoice: 'आवाज पुन्हा ऐका',
};

const AR: UiStrings = {
  ...EN,
  appSubtitle: 'طبقة ملاءمة المركبات · الهند',
  roadScan: 'فحص الطريق',
  startingLocation: 'نقطة الانطلاق',
  useCurrentLocation: 'استخدام الموقع الحالي',
  refreshLocation: 'تحديث الموقع',
  destinationIndia: 'الوجهة (الهند)',
  importMapsLink: 'استيراد رابط خرائط جوجل',
  vehicleCategory: 'فئة المركبة',
  vehicles: {
    bike: 'دراجة نارية',
    auto: 'توك توك',
    car: 'سيارة / دفع رباعي',
    bus: 'حافلة',
    truck: 'شاحنة',
    ambulance: 'سيارة إسعاف',
  },
  findSuitableRoutes: 'ابحث عن المسارات المناسبة',
  tryGoogleCampusDemo: 'تجربة عرض حرم جوجل',
  startNavigation: 'بدء الملاحة',
  stopNavigation: 'إيقاف الملاحة',
  backToRoutes: 'العودة إلى المسارات',
  simulateNavigation: 'محاكاة الملاحة (تجريبي)',
  recommended: 'موصى به',
  greenSuitable: 'أخضر · مناسب',
  orangeCaution: 'برتقالي · حذر / غير مؤكد',
  redIncompatible: 'أحمر · غير مناسب',
  confidenceLabel: 'الثقة',
  confidence: { Verified: 'موثق', Likely: 'مرجح', Uncertain: 'غير مؤكد' },
  explainRating: 'شرح التقييم',
  openInGoogleMaps: 'فتح في خرائط جوجل',
  nextTurn: 'التعليمات التالية',
  remainingDistance: 'المسافة المتبقية',
  remainingTime: 'الوقت المتبقي',
  startDemoCorridor: 'بدء الممر التجريبي',
  endCorridor: 'إنهاء الممر',
  replayVoice: 'إعادة الصوت',
};

export const UI_TRANSLATIONS: Record<SupportedLanguageCode, UiStrings> = {
  en: EN,
  kn: KN,
  hi: HI,
  ta: TA,
  te: TE,
  mr: MR,
  ar: AR,
};

export function getUiStrings(lang: SupportedLanguageCode): UiStrings {
  return UI_TRANSLATIONS[lang] ?? EN;
}
