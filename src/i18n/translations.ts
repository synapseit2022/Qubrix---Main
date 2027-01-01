export type SupportedLanguage = 'en' | 'bn' | 'es' | 'ar' | 'hi' | 'fr';

export interface LanguageOption {
  code: SupportedLanguage;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', dir: 'ltr' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr' },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr' },
];

export interface TranslationDict {
  hello: string;
  welcomeBack: string;
  welcomeFirst: string;
  goodMorning: string;
  goodAfternoon: string;
  goodEvening: string;
  welcomeOnline: string;
  skipEnter: string;
  signIn: string;
  createAccount: string;
  buyPlan: string;
  language: string;
  languageHelp: string;
  languageSaved: string;
  settings: string;
  branding: string;
  overview: string;
  markets: string;
  watchlists: string;
  alerts: string;
  packages: string;
  admin: string;
  logout: string;
  identityConfirmed: string;
  preparingWorkspace: string;
  everythingReady: string;
  passwordSecured: string;
  settingUpWorkspace: string;
  fullName: string;
  emailAddress: string;
  password: string;
  continueGoogle: string;
  preferredLanguage: string;
}

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDict> = {
  en: {
    hello: 'Hello',
    welcomeBack: 'Welcome back to your workspace.',
    welcomeFirst: 'Welcome to your workspace.',
    goodMorning: 'Good morning',
    goodAfternoon: 'Good afternoon',
    goodEvening: 'Good evening',
    welcomeOnline: 'Welcome online',
    skipEnter: 'Skip · Enter now',
    signIn: 'Sign In',
    createAccount: 'Create Account',
    buyPlan: 'Buy Plan',
    language: 'Language',
    languageHelp: 'Choose your preferred language across login, greetings, and settings.',
    languageSaved: 'Language updated.',
    settings: 'Settings',
    branding: 'Branding',
    overview: 'Overview',
    markets: 'Markets',
    watchlists: 'Watchlists',
    alerts: 'Alerts',
    packages: 'Packages',
    admin: 'Admin',
    logout: 'Sign Out',
    identityConfirmed: 'Identity confirmed',
    preparingWorkspace: 'Preparing your workspace',
    everythingReady: 'Everything is ready',
    passwordSecured: 'Personal password secured',
    settingUpWorkspace: 'Setting up your workspace',
    fullName: 'Full Name',
    emailAddress: 'Email Address',
    password: 'Password',
    continueGoogle: 'Continue with Google',
    preferredLanguage: 'Preferred Language',
  },
  bn: {
    hello: 'হ্যালো',
    welcomeBack: 'আপনার ওয়ার্কস্পেসে আবার স্বাগতম।',
    welcomeFirst: 'আপনার ওয়ার্কস্পেসে স্বাগতম।',
    goodMorning: 'সুপ্রভাত',
    goodAfternoon: 'শুভ অপরাহ্ন',
    goodEvening: 'শুভ সন্ধ্যা',
    welcomeOnline: 'স্বাগতম',
    skipEnter: 'এড়িয়ে যান · প্রবেশ করুন',
    signIn: 'সাইন ইন',
    createAccount: 'অ্যাকাউন্ট তৈরি করুন',
    buyPlan: 'প্ল্যান কিনুন',
    language: 'ভাষা',
    languageHelp: 'লগইন, স্বাগত বার্তা ও সেটিংসের জন্য আপনার পছন্দের ভাষা নির্বাচন করুন।',
    languageSaved: 'ভাষা পরিবর্তন করা হয়েছে।',
    settings: 'সেটিংস',
    branding: 'ব্র্যান্ডিং',
    overview: 'ওভারভিউ',
    markets: 'মার্কেট',
    watchlists: 'ওয়াচলিস্ট',
    alerts: 'অ্যালার্ট',
    packages: 'প্যাকেজ',
    admin: 'অ্যাডমিন',
    logout: 'সাইন আউট',
    identityConfirmed: 'পরিচয় নিশ্চিত হয়েছে',
    preparingWorkspace: 'আপনার ওয়ার্কস্পেস প্রস্তুত হচ্ছে',
    everythingReady: 'সবকিছু প্রস্তুত',
    passwordSecured: 'ব্যক্তিগত পাসওয়ার্ড সুরক্ষিত হয়েছে',
    settingUpWorkspace: 'ওয়ার্কস্পেস সেটআপ হচ্ছে',
    fullName: 'পূর্ণ নাম',
    emailAddress: 'ইমেইল ঠিকানা',
    password: 'পাসওয়ার্ড',
    continueGoogle: 'Google দিয়ে চালিয়ে যান',
    preferredLanguage: 'পছন্দের ভাষা',
  },
  es: {
    hello: 'Hola',
    welcomeBack: 'Bienvenido de nuevo a tu espacio de trabajo.',
    welcomeFirst: 'Bienvenido a tu espacio de trabajo.',
    goodMorning: 'Buenos días',
    goodAfternoon: 'Buenas tardes',
    goodEvening: 'Buenas noches',
    welcomeOnline: 'Bienvenido',
    skipEnter: 'Omitir · Entrar ahora',
    signIn: 'Iniciar sesión',
    createAccount: 'Crear cuenta',
    buyPlan: 'Comprar plan',
    language: 'Idioma',
    languageHelp: 'Elige tu idioma preferido para inicio de sesión, saludos y ajustes.',
    languageSaved: 'Idioma actualizado.',
    settings: 'Configuración',
    branding: 'Marca',
    overview: 'Resumen',
    markets: 'Mercados',
    watchlists: 'Listas',
    alerts: 'Alertas',
    packages: 'Planes',
    admin: 'Admin',
    logout: 'Cerrar sesión',
    identityConfirmed: 'Identidad confirmada',
    preparingWorkspace: 'Preparando tu espacio',
    everythingReady: 'Todo está listo',
    passwordSecured: 'Contraseña protegida',
    settingUpWorkspace: 'Configurando tu espacio',
    fullName: 'Nombre completo',
    emailAddress: 'Correo electrónico',
    password: 'Contraseña',
    continueGoogle: 'Continuar con Google',
    preferredLanguage: 'Idioma preferido',
  },
  ar: {
    hello: 'مرحباً',
    welcomeBack: 'أهلاً بعودتك إلى مساحة عملك.',
    welcomeFirst: 'مرحباً بك في مساحة عملك.',
    goodMorning: 'صباح الخير',
    goodAfternoon: 'مساء الخير',
    goodEvening: 'مساء الخير',
    welcomeOnline: 'مرحباً بك',
    skipEnter: 'تخطي · ادخل الآن',
    signIn: 'تسجيل الدخول',
    createAccount: 'إنشاء حساب',
    buyPlan: 'شراء خطة',
    language: 'اللغة',
    languageHelp: 'اختر لغتك المفضلة لتسجيل الدخول والترحيب والإعدادات.',
    languageSaved: 'تم تحديث اللغة.',
    settings: 'الإعدادات',
    branding: 'الهوية التجارية',
    overview: 'نظرة عامة',
    markets: 'الأسواق',
    watchlists: 'قوائم المراقبة',
    alerts: 'التنبيهات',
    packages: 'الباقات',
    admin: 'الإدارة',
    logout: 'تسجيل الخروج',
    identityConfirmed: 'تم تأكيد الهوية',
    preparingWorkspace: 'جارٍ تجهيز مساحة العمل',
    everythingReady: 'كل شيء جاهز',
    passwordSecured: 'تم تأمين كلمة المرور',
    settingUpWorkspace: 'جارٍ إعداد حسابك',
    fullName: 'الاسم الكامل',
    emailAddress: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    continueGoogle: 'المتابعة باستخدام Google',
    preferredLanguage: 'اللغة المفضلة',
  },
  hi: {
    hello: 'नमस्ते',
    welcomeBack: 'आपके वर्कस्पेस में फिर से स्वागत है।',
    welcomeFirst: 'आपके वर्कस्पेस में आपका स्वागत है।',
    goodMorning: 'सुप्रभात',
    goodAfternoon: 'शुभ दोपहर',
    goodEvening: 'शुभ संध्या',
    welcomeOnline: 'स्वागत है',
    skipEnter: 'छोड़ें · अभी प्रवेश करें',
    signIn: 'साइन इन',
    createAccount: 'खाता बनाएं',
    buyPlan: 'प्लान खरीदें',
    language: 'भाषा',
    languageHelp: 'लॉगिन, स्वागत संदेश और सेटिंग्स के लिए अपनी पसंदीदा भाषा चुनें।',
    languageSaved: 'भाषा अपडेट हो गई।',
    settings: 'सेटिंग्स',
    branding: 'ब्रांडिंग',
    overview: 'ओवरव्यू',
    markets: 'मार्केट्स',
    watchlists: 'वॉचलिस्ट',
    alerts: 'अलर्ट्स',
    packages: 'पैकेज',
    admin: 'एडमिन',
    logout: 'साइन आउट',
    identityConfirmed: 'पहचान की पुष्टि हुई',
    preparingWorkspace: 'आपका वर्कस्पेस तैयार हो रहा है',
    everythingReady: 'सब कुछ तैयार है',
    passwordSecured: 'पासवर्ड सुरक्षित हो गया',
    settingUpWorkspace: 'वर्कस्पेस सेटअप हो रहा है',
    fullName: 'पूरा नाम',
    emailAddress: 'ईमेल पता',
    password: 'पासवर्ड',
    continueGoogle: 'Google के साथ जारी रखें',
    preferredLanguage: 'पसंदीदा भाषा',
  },
  fr: {
    hello: 'Bonjour',
    welcomeBack: 'Bon retour dans votre espace de travail.',
    welcomeFirst: 'Bienvenue dans votre espace de travail.',
    goodMorning: 'Bonjour',
    goodAfternoon: 'Bon après-midi',
    goodEvening: 'Bonsoir',
    welcomeOnline: 'Bienvenue',
    skipEnter: 'Passer · Entrer',
    signIn: 'Connexion',
    createAccount: 'Créer un compte',
    buyPlan: 'Acheter un plan',
    language: 'Langue',
    languageHelp: 'Choisissez votre langue préférée pour la connexion, les salutations et les paramètres.',
    languageSaved: 'Langue mise à jour.',
    settings: 'Paramètres',
    branding: 'Image de marque',
    overview: 'Aperçu',
    markets: 'Marchés',
    watchlists: 'Listes',
    alerts: 'Alertes',
    packages: 'Forfaits',
    admin: 'Admin',
    logout: 'Déconnexion',
    identityConfirmed: 'Identité confirmée',
    preparingWorkspace: 'Préparation de votre espace',
    everythingReady: 'Tout est prêt',
    passwordSecured: 'Mot de passe sécurisé',
    settingUpWorkspace: 'Configuration de votre espace',
    fullName: 'Nom complet',
    emailAddress: 'Adresse e-mail',
    password: 'Mot de passe',
    continueGoogle: 'Continuer avec Google',
    preferredLanguage: 'Langue préférée',
  },
};

export function isSupportedLanguage(code: unknown): code is SupportedLanguage {
  return typeof code === 'string' && code in TRANSLATIONS;
}

export function getLanguageMeta(code: SupportedLanguage): LanguageOption {
  return LANGUAGE_OPTIONS.find((opt) => opt.code === code) || LANGUAGE_OPTIONS[0];
}
