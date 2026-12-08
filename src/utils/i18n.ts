export type Language = 'hi' | 'en' | 'bho' | 'mai';

export interface LanguageOption {
  code: Language;
  nativeLabel: string;
  subLabel: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'hi', nativeLabel: 'हिंदी', subLabel: 'Hindi' },
  { code: 'en', nativeLabel: 'English', subLabel: 'अंग्रेज़ी' },
  { code: 'bho', nativeLabel: 'भोजपुरी', subLabel: 'Bhojpuri' },
  { code: 'mai', nativeLabel: 'मैथिली', subLabel: 'Maithili' },
];

export const TRANSLATIONS: Record<Language, Record<string, string>> = {
  hi: {
    brandName: 'विद्यासेतु कोचिंग',
    welcomeHeading: 'आपका स्वागत है',
    welcomeQuote: 'ज्ञान ही सफलता की कुंजी है',
    welcomeSubtext: 'अभिभावकों और कोचिंग संस्थान के लिए सरल, सुरक्षित और पारदर्शी फीस प्रबंधन पोर्टल।',
    selectLanguageLabel: 'अपनी भाषा चुनें',
    continueBtn: 'आगे बढ़ें (CONTINUE)',
    parentPortalBtn: 'अभिभावक / छात्र लॉगिन',
    ownerPortalBtn: 'संस्थान संचालक (Owner) लॉगिन',
    backToWelcome: 'मुख्य पृष्ठ पर वापस जाएँ',
    parentLoginTitle: 'अभिभावक लॉगिन',
    parentLoginSubtitle: 'अपना पंजीकृत मोबाइल नंबर दर्ज करें और OTP द्वारा सुरक्षित लॉगिन करें।',
    mobileLabel: 'पंजीकृत मोबाइल नंबर (10 अंक)',
    mobilePlaceholder: 'जैसे: 9876543210',
    sendOtpBtn: 'OTP भेजें',
    enterOtpLabel: '6 अंकों का OTP दर्ज करें',
    verifyOtpBtn: 'OTP सत्यापित करें और आगे बढ़ें',
    resendOtpBtn: 'दोबारा OTP भेजें',
    changeNumberBtn: 'मोबाइल नंबर बदलें',
    parentPrivacyNote: 'आप केवल अपने पंजीकृत मोबाइल नंबर से जुड़े बच्चों की जानकारी ही देख सकते हैं।',
    ownerLoginTitle: 'संचालक (Owner) लॉगिन',
    ownerLoginSubtitle: 'केवल अधिकृत कोचिंग संचालक के लिए सुरक्षित प्रवेश।',
    usernameLabel: 'यूज़रनेम (Username)',
    passwordLabel: 'पासवर्ड (Password)',
    loginBtn: 'लॉगिन करें',
    forgotPasswordBtn: 'पासवर्ड भूल गए? सुरक्षित रिकवरी',
    googleOwnerBtn: 'Google से संचालक लॉगिन करें',
    logoutBtn: 'लॉगआउट',
    parentDashboardTitle: 'अभिभावक डैशबोर्ड',
    selectChildLabel: 'बच्चे को चुनें',
    studentName: 'छात्र का नाम',
    fatherName: 'पिता का नाम',
    village: 'गाँव / पता',
    classLabel: 'कक्षा',
    admissionDate: 'नामांकन तारीख',
    monthlyFee: 'मासिक फीस',
    totalFeeDue: 'कुल देय फीस',
    totalFeePaid: 'जमा की गई फीस',
    remainingFee: 'बाकी फीस',
    pendingApproval: 'सत्यापन लंबित',
    nextDueDate: 'अगली फीस तारीख',
    studentId: 'छात्र आईडी',
    btnPayFees: 'फीस जमा करें',
    btnPayPhonePe: 'PhonePe से फीस जमा करें',
    btnViewDue: 'बाकी फीस देखें',
    btnPaymentHistory: 'पेमेंट हिस्ट्री',
    btnDownloadReceipt: 'रसीद डाउनलोड करें',
    btnContactCoaching: 'कोचिंग से संपर्क करें',
    btnIdCard: 'डिजिटल छात्र आईडी कार्ड',
    btnAttendance: 'उपस्थिति देखें',
    btnFeeCalendar: 'स्मार्ट फीस कैलेंडर',
    btnAnnouncements: 'छुट्टी एवं सूचनाएँ',
    btnAiAssistant: 'AI वॉयस सहायक',
    phonePeTitle: 'PhonePe QR कोड से फीस जमा करें',
    phonePeSubtitle: 'नीचे दिए गए PhonePe QR कोड को स्कैन करें और भुगतान के बाद UTR / ट्रांजेक्शन आईडी दर्ज करें।',
    accountHolderLabel: 'खाता धारक का नाम',
    enterAmountLabel: 'भुगतान राशि (₹) — आंशिक भुगतान संभव है',
    enterUtrLabel: 'UPI ट्रांजेक्शन आईडी / UTR नंबर (12 अंक)',
    utrPlaceholder: 'जैसे: 432619847512',
    submitPaymentBtn: 'भुगतान विवरण भेजें',
    manualVerifyNotice: 'सुरक्षा सूचना: यह स्टैटिक PhonePe QR कोड है। आपके द्वारा विवरण भेजने के बाद संचालक (Owner) सत्यापन करेंगे, तभी आपकी बाकी फीस अपडेट होगी।',
    paymentHistoryTitle: 'संपूर्ण पेमेंट हिस्ट्री',
    paymentId: 'रसीद / पेमेंट आईडी',
    amount: 'राशि',
    date: 'तारीख',
    time: 'समय',
    method: 'माध्यम',
    status: 'स्थिति',
    balanceAfter: 'बाकी बैलेंस',
    statusPending: 'Awaiting Verification · सत्यापन लंबित',
    statusVerified: 'सत्यापित (Verified)',
    statusRejected: 'अस्वीकृत (Rejected)',
    statusActive: 'सक्रिय',
    statusInactive: 'निष्क्रिय',
    ownerDashboard: 'संचालक डैशबोर्ड',
    totalStudents: 'कुल छात्र',
    activeStudents: 'सक्रिय छात्र',
    totalFees: 'कुल फीस',
    feesReceived: 'प्राप्त फीस',
    remainingFees: 'बाकी फीस',
    todaysPayments: 'आज का भुगतान',
    pendingPayments: 'लंबित सत्यापन',
    newAdmissions: 'नए नामांकन (इस माह)',
    addNewStudent: 'नया छात्र जोड़ें',
    navOverview: 'डैशबोर्ड',
    navStudents: 'छात्र सूची',
    navVerification: 'पेमेंट सत्यापन',
    navPayments: 'पेमेंट हिस्ट्री',
    navAttendance: 'उपस्थिति',
    navReports: 'मासिक रिपोर्ट',
    navAiVoice: 'AI वॉयस कॉल व SMS',
    navAnnouncements: 'छुट्टी व सूचनाएँ',
    navAudit: 'ऑडिट व बैकअप',
    navSettings: 'सेटिंग्स',
    navCalculator: 'वित्तीय कैलकुलेटर',
    searchPlaceholder: 'नाम, पिता का नाम, मोबाइल, गाँव, आईडी या कक्षा से खोजें...',
    verifyBtn: 'सत्यापित करें',
    rejectBtn: 'अस्वीकार करें',
    saveBtn: 'सहेजें',
    cancelBtn: 'रद्द करें',
    printReceipt: 'रसीद प्रिंट / PDF डाउनलोड करें',
    darkMode: 'डार्क मोड',
    lightMode: 'लाइट मोड',
    noRecords: 'अभी कोई रिकॉर्ड उपलब्ध नहीं है।',
  },
  en: {
    brandName: 'VidyaSetu Coaching',
    welcomeHeading: 'आपका स्वागत है',
    welcomeQuote: 'ज्ञान ही सफलता की कुंजी है',
    welcomeSubtext: 'Simple, transparent, and secure fee management for parents and coaching institutes.',
    selectLanguageLabel: 'Choose Your Language',
    continueBtn: 'CONTINUE',
    parentPortalBtn: 'Parent / Student Login',
    ownerPortalBtn: 'Owner / Admin Login',
    backToWelcome: 'Back to Welcome Page',
    parentLoginTitle: 'Parent Login',
    parentLoginSubtitle: 'Enter your registered mobile number to sign in securely with OTP.',
    mobileLabel: 'Registered Mobile Number (10 digits)',
    mobilePlaceholder: 'e.g. 9876543210',
    sendOtpBtn: 'Send OTP',
    enterOtpLabel: 'Enter 6-Digit OTP',
    verifyOtpBtn: 'Verify OTP & Continue',
    resendOtpBtn: 'Resend OTP',
    changeNumberBtn: 'Change Mobile Number',
    parentPrivacyNote: 'You can only view children linked to your verified mobile number.',
    ownerLoginTitle: 'Owner / Admin Login',
    ownerLoginSubtitle: 'Restricted secure access for the authorized coaching owner.',
    usernameLabel: 'Username',
    passwordLabel: 'Password',
    loginBtn: 'Sign In',
    forgotPasswordBtn: 'Forgot Password? Secure Recovery',
    googleOwnerBtn: 'Sign in as Owner with Google',
    logoutBtn: 'Logout',
    parentDashboardTitle: 'Parent Dashboard',
    selectChildLabel: 'Select Child',
    studentName: 'Student Name',
    fatherName: "Father's Name",
    village: 'Village',
    classLabel: 'Class',
    admissionDate: 'Admission Date',
    monthlyFee: 'Monthly Fee',
    totalFeeDue: 'Total Fee Due',
    totalFeePaid: 'Total Fee Paid',
    remainingFee: 'Remaining Fee',
    pendingApproval: 'Pending Verification',
    nextDueDate: 'Next Due Date',
    studentId: 'Student ID',
    btnPayFees: 'Pay Fees',
    btnPayPhonePe: 'Pay Fees Using PhonePe',
    btnViewDue: 'View Remaining Fees',
    btnPaymentHistory: 'Payment History',
    btnDownloadReceipt: 'Download Receipt',
    btnContactCoaching: 'Contact Coaching',
    btnIdCard: 'Digital Student ID Card',
    btnAttendance: 'Attendance',
    btnFeeCalendar: 'Smart Fee Calendar',
    btnAnnouncements: 'Holidays & Notices',
    btnAiAssistant: 'AI Voice Assistant',
    phonePeTitle: 'Pay Fees Using PhonePe QR Code',
    phonePeSubtitle: 'Scan the PhonePe QR code below, pay any full or partial amount, and submit your UTR / Transaction ID.',
    accountHolderLabel: 'Account Name',
    enterAmountLabel: 'Payment Amount (₹) — Partial payment allowed',
    enterUtrLabel: 'UPI Transaction ID / UTR Number',
    utrPlaceholder: 'e.g. 432619847512',
    submitPaymentBtn: 'Submit Payment Details',
    manualVerifyNotice: 'Security Notice: This is a static PhonePe QR code. Your paid balance updates only after the Owner verifies your UTR transaction.',
    paymentHistoryTitle: 'Complete Payment History',
    paymentId: 'Receipt / Payment ID',
    amount: 'Amount',
    date: 'Date',
    time: 'Time',
    method: 'Method',
    status: 'Status',
    balanceAfter: 'Remaining Balance',
    statusPending: 'Awaiting Verification',
    statusVerified: 'Verified',
    statusRejected: 'Rejected',
    statusActive: 'Active',
    statusInactive: 'Inactive',
    ownerDashboard: 'Owner Dashboard',
    totalStudents: 'Total Students',
    activeStudents: 'Active Students',
    totalFees: 'Total Fees',
    feesReceived: 'Fees Received',
    remainingFees: 'Remaining Fees',
    todaysPayments: "Today's Payments",
    pendingPayments: 'Pending Payments',
    newAdmissions: 'New Admissions',
    addNewStudent: 'Add New Student',
    navOverview: 'Overview',
    navStudents: 'Students',
    navVerification: 'Payment Verification',
    navPayments: 'Payment History',
    navAttendance: 'Attendance',
    navReports: 'Monthly Reports',
    navAiVoice: 'AI Voice & SMS',
    navAnnouncements: 'Holidays & Notices',
    navAudit: 'Audit & Backup',
    navSettings: 'Settings',
    navCalculator: 'Financial Calculator',
    searchPlaceholder: 'Search by name, father name, mobile, village, ID, or class...',
    verifyBtn: 'Verify',
    rejectBtn: 'Reject',
    saveBtn: 'Save',
    cancelBtn: 'Cancel',
    printReceipt: 'Print / Download PDF Receipt',
    darkMode: 'Dark Mode',
    lightMode: 'Light Mode',
    noRecords: 'No records found yet.',
  },
  bho: {
    brandName: 'विद्यासेतु कोचिंग',
    welcomeHeading: 'आपका स्वागत है',
    welcomeQuote: 'ज्ञान ही सफलता की कुंजी है',
    welcomeSubtext: 'गाँव आ शहर के अभिभावक लोगन खातिर आसान आ सुरक्षित फीस प्रबंधन पोर्टल।',
    selectLanguageLabel: 'आपन भाषा चुनीं',
    continueBtn: 'आगे बढ़ीं (CONTINUE)',
    parentPortalBtn: 'अभिभावक / छात्र लॉगिन',
    ownerPortalBtn: 'संचालक (Owner) लॉगिन',
    backToWelcome: 'पहिलका पन्ना पर जाईं',
    parentLoginTitle: 'अभिभावक लॉगिन',
    parentLoginSubtitle: 'आपन रजिस्टर मोबाइल नंबर डालीं आ OTP से सुरक्षित लॉगिन करीं।',
    mobileLabel: 'रजिस्टर मोबाइल नंबर (10 अंक)',
    mobilePlaceholder: 'जइसे: 9876543210',
    sendOtpBtn: 'OTP भेजीं',
    enterOtpLabel: '6 अंक के OTP डालीं',
    verifyOtpBtn: 'OTP जाँचीं आ आगे बढ़ीं',
    resendOtpBtn: 'फिर से OTP भेजीं',
    changeNumberBtn: 'मोबाइल नंबर बदलीं',
    parentPrivacyNote: 'रउआ खाली अपना मोबाइल नंबर से जुड़ल लइकन के जानकारी देख सकेनी।',
    ownerLoginTitle: 'संचालक (Owner) लॉगिन',
    ownerLoginSubtitle: 'खाली कोचिंग संचालक खातिर सुरक्षित लॉगिन।',
    usernameLabel: 'यूज़रनेम',
    passwordLabel: 'पासवर्ड',
    loginBtn: 'लॉगिन करीं',
    forgotPasswordBtn: 'पासवर्ड भुला गइनी? रिकवरी करीं',
    googleOwnerBtn: 'Google से संचालक लॉगिन करीं',
    logoutBtn: 'लॉगआउट',
    parentDashboardTitle: 'अभिभावक डैशबोर्ड',
    selectChildLabel: 'लइका चुनीं',
    studentName: 'छात्र के नाम',
    fatherName: 'पिता के नाम',
    village: 'गाँव',
    classLabel: 'कक्षा',
    admissionDate: 'दाखिला तारीख',
    monthlyFee: 'महीना के फीस',
    totalFeeDue: 'कुल बनल फीस',
    totalFeePaid: 'जमा भइल फीस',
    remainingFee: 'बाकी फीस',
    pendingApproval: 'जाँच बाकी बा',
    nextDueDate: 'अगिला फीस तारीख',
    studentId: 'छात्र आईडी',
    btnPayFees: 'फीस जमा करीं',
    btnPayPhonePe: 'PhonePe से फीस जमा करीं',
    btnViewDue: 'बाकी फीस देखीं',
    btnPaymentHistory: 'पेमेंट हिस्ट्री',
    btnDownloadReceipt: 'रसीद डाउनलोड करीं',
    btnContactCoaching: 'कोचिंग से संपर्क करीं',
    btnIdCard: 'डिजिटल छात्र आईडी कार्ड',
    btnAttendance: 'हाजिरी देखीं',
    btnFeeCalendar: 'फीस कैलेंडर',
    btnAnnouncements: 'छुट्टी आ सूचना',
    btnAiAssistant: 'AI वॉयस सहायक',
    phonePeTitle: 'PhonePe QR कोड से फीस जमा करीं',
    phonePeSubtitle: 'नीचे दिहल PhonePe QR स्कैन करीं आ पैसा भेज के UTR / ट्रांजेक्शन आईडी डालीं।',
    accountHolderLabel: 'खाता धारक के नाम',
    enterAmountLabel: 'राशि (₹) — थोड़ा-थोड़ा भी जमा कर सकेनी',
    enterUtrLabel: 'UPI ट्रांजेक्शन आईडी / UTR नंबर',
    utrPlaceholder: 'जइसे: 432619847512',
    submitPaymentBtn: 'भुगतान जानकारी भेजीं',
    manualVerifyNotice: 'जरूरी सूचना: संचालक (Owner) के जाँच के बाद ही रउआ के जमा फीस आ बाकी हिसाब अपडेट होई।',
    paymentHistoryTitle: 'पूरा पेमेंट हिस्ट्री',
    paymentId: 'रसीद आईडी',
    amount: 'राशि',
    date: 'तारीख',
    time: 'समय',
    method: 'माध्यम',
    status: 'स्थिति',
    balanceAfter: 'बाकी बैलेंस',
    statusPending: 'Awaiting Verification · जाँच बाकी बा',
    statusVerified: 'सत्यापित (Verified)',
    statusRejected: 'अस्वीकृत (Rejected)',
    statusActive: 'चालू',
    statusInactive: 'बंद',
    ownerDashboard: 'संचालक डैशबोर्ड',
    totalStudents: 'कुल छात्र',
    activeStudents: 'सक्रिय छात्र',
    totalFees: 'कुल फीस',
    feesReceived: 'आइल फीस',
    remainingFees: 'बाकी फीस',
    todaysPayments: 'आज के जमा',
    pendingPayments: 'जाँच खातिर लंबित',
    newAdmissions: 'नया दाखिला',
    addNewStudent: 'नया छात्र जोड़ीं',
    navOverview: 'डैशबोर्ड',
    navStudents: 'छात्र सूची',
    navVerification: 'पेमेंट जाँच',
    navPayments: 'पेमेंट हिस्ट्री',
    navAttendance: 'हाजिरी',
    navReports: 'महीना रिपोर्ट',
    navAiVoice: 'AI वॉयस कॉल व SMS',
    navAnnouncements: 'छुट्टी आ सूचना',
    navAudit: 'ऑडिट आ बैकअप',
    navSettings: 'सेटिंग्स',
    navCalculator: 'वित्तीय कैलकुलेटर',
    searchPlaceholder: 'नाम, पिता के नाम, मोबाइल, गाँव, आईडी भा कक्षा से खोजीं...',
    verifyBtn: 'सत्यापित करीं',
    rejectBtn: 'रद्द करीं',
    saveBtn: 'सेव करीं',
    cancelBtn: 'बंद करीं',
    printReceipt: 'रसीद प्रिंट / PDF करीं',
    darkMode: 'डार्क मोड',
    lightMode: 'लाइट मोड',
    noRecords: 'अभी कवनो रिकॉर्ड नइखे।',
  },
  mai: {
    brandName: 'विद्यासेतु कोचिंग',
    welcomeHeading: 'आपका स्वागत है',
    welcomeQuote: 'ज्ञान ही सफलता की कुंजी है',
    welcomeSubtext: 'अभिभावक आ कोचिंग संस्थान लेल सरल, सुरक्षित आ पारदर्शी फीस प्रबंधन पोर्टल।',
    selectLanguageLabel: 'अपन भाषा चुनू',
    continueBtn: 'आगाँ बढ़ू (CONTINUE)',
    parentPortalBtn: 'अभिभावक / छात्र लॉगिन',
    ownerPortalBtn: 'संचालक (Owner) लॉगिन',
    backToWelcome: 'मुख्य पृष्ठ पर घूरू',
    parentLoginTitle: 'अभिभावक लॉगिन',
    parentLoginSubtitle: 'अपन पंजीकृत मोबाइल नंबर दियौ आ OTP सँ सुरक्षित लॉगिन करू।',
    mobileLabel: 'पंजीकृत मोबाइल नंबर (10 अंक)',
    mobilePlaceholder: 'जेना: 9876543210',
    sendOtpBtn: 'OTP पठाऊ',
    enterOtpLabel: '6 अंकक OTP दियौ',
    verifyOtpBtn: 'OTP सत्यापित करू',
    resendOtpBtn: 'फेर सँ OTP पठाऊ',
    changeNumberBtn: 'मोबाइल नंबर बदलू',
    parentPrivacyNote: 'अहाँ केवल अपन मोबाइल नंबर सँ जुड़ल बच्चाक जानकारी देख सकैत छी।',
    ownerLoginTitle: 'संचालक (Owner) लॉगिन',
    ownerLoginSubtitle: 'केवल अधिकृत कोचिंग संचालक लेल सुरक्षित प्रवेश।',
    usernameLabel: 'यूज़रनेम',
    passwordLabel: 'पासवर्ड',
    loginBtn: 'लॉगिन करू',
    forgotPasswordBtn: 'पासवर्ड बिसरि गेलहुँ? रिकवरी करू',
    googleOwnerBtn: 'Google सँ संचालक लॉगिन करू',
    logoutBtn: 'लॉगआउट',
    parentDashboardTitle: 'अभिभावक डैशबोर्ड',
    selectChildLabel: 'बच्चा चुनू',
    studentName: 'छात्रक नाम',
    fatherName: 'पिताक नाम',
    village: 'गाम',
    classLabel: 'कक्षा',
    admissionDate: 'नामांकन तिथि',
    monthlyFee: 'मासिक फीस',
    totalFeeDue: 'कुल देय फीस',
    totalFeePaid: 'जमा भेल फीस',
    remainingFee: 'बाकी फीस',
    pendingApproval: 'सत्यापन बाकी अछि',
    nextDueDate: 'अगिला फीस तिथि',
    studentId: 'छात्र आईडी',
    btnPayFees: 'फीस जमा करू',
    btnPayPhonePe: 'PhonePe सँ फीस जमा करू',
    btnViewDue: 'बाकी फीस देखू',
    btnPaymentHistory: 'पेमेंट हिस्ट्री',
    btnDownloadReceipt: 'रसीद डाउनलोड करू',
    btnContactCoaching: 'कोचिंग सँ संपर्क करू',
    btnIdCard: 'डिजिटल छात्र आईडी कार्ड',
    btnAttendance: 'उपस्थिति देखू',
    btnFeeCalendar: 'फीस कैलेंडर',
    btnAnnouncements: 'छुट्टी आ सूचना',
    btnAiAssistant: 'AI वॉयस सहायक',
    phonePeTitle: 'PhonePe QR कोड सँ फीस जमा करू',
    phonePeSubtitle: 'नीचाँ देल PhonePe QR स्कैन करू आ भुगतानक बाद UTR / ट्रांजेक्शन आईडी दियौ।',
    accountHolderLabel: 'खाता धारकक नाम',
    enterAmountLabel: 'राशि (₹) — आंशिक भुगतान संभव अछि',
    enterUtrLabel: 'UPI ट्रांजेक्शन आईडी / UTR नंबर',
    utrPlaceholder: 'जेना: 432619847512',
    submitPaymentBtn: 'भुगतान विवरण पठाऊ',
    manualVerifyNotice: 'सुरक्षा सूचना: संचालक द्वारा सत्यापन भेलाक बादहि अहाँक जमा फीस आ बाकी बैलेंस अपडेट होयत।',
    paymentHistoryTitle: 'संपूर्ण पेमेंट हिस्ट्री',
    paymentId: 'रसीद आईडी',
    amount: 'राशि',
    date: 'तिथि',
    time: 'समय',
    method: 'माध्यम',
    status: 'स्थिति',
    balanceAfter: 'बाकी बैलेंस',
    statusPending: 'Awaiting Verification · सत्यापन बाकी',
    statusVerified: 'सत्यापित (Verified)',
    statusRejected: 'अस्वीकृत (Rejected)',
    statusActive: 'सक्रिय',
    statusInactive: 'निष्क्रिय',
    ownerDashboard: 'संचालक डैशबोर्ड',
    totalStudents: 'कुल छात्र',
    activeStudents: 'सक्रिय छात्र',
    totalFees: 'कुल फीस',
    feesReceived: 'प्राप्त फीस',
    remainingFees: 'बाकी फीस',
    todaysPayments: 'आइक भुगतान',
    pendingPayments: 'लंबित सत्यापन',
    newAdmissions: 'नव नामांकन',
    addNewStudent: 'नव छात्र जोड़ू',
    navOverview: 'डैशबोर्ड',
    navStudents: 'छात्र सूची',
    navVerification: 'पेमेंट सत्यापन',
    navPayments: 'पेमेंट हिस्ट्री',
    navAttendance: 'उपस्थिति',
    navReports: 'मासिक रिपोर्ट',
    navAiVoice: 'AI वॉयस कॉल आ SMS',
    navAnnouncements: 'छुट्टी आ सूचना',
    navAudit: 'ऑडिट आ बैकअप',
    navSettings: 'सेटिंग्स',
    navCalculator: 'वित्तीय कैलकुलेटर',
    searchPlaceholder: 'नाम, पिताक नाम, मोबाइल, गाम, आईडी वा कक्षा सँ खोजू...',
    verifyBtn: 'सत्यापित करू',
    rejectBtn: 'अस्वीकार करू',
    saveBtn: 'सहेजू',
    cancelBtn: 'रद्द करू',
    printReceipt: 'रसीद प्रिंट / PDF डाउनलोड करू',
    darkMode: 'डार्क मोड',
    lightMode: 'लाइट मोड',
    noRecords: 'अखन कोनो रिकॉर्ड नहि अछि।',
  },
};

export function t(lang: Language, key: string): string {
  return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.hi[key] ?? key;
}

export function formatDateDDMMYYYY(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function buildPaymentSuccessSms(params: {
  studentName: string;
  paidNow: number;
  totalFee: number;
  totalPaid: number;
  remainingFee: number;
  paymentDate: string; // YYYY-MM-DD
  paymentTime: string;
  instituteName: string;
  language?: Language;
}): string {
  const dateFormatted = formatDateDDMMYYYY(params.paymentDate);
  if (params.language === 'en') {
    return (
      `Namaskar! Fee of ₹${params.paidNow} for ${params.studentName} has been successfully verified.\n` +
      `Total Fee: ₹${params.totalFee}\n` +
      `Paid Now: ₹${params.paidNow} (Total Paid: ₹${params.totalPaid})\n` +
      `Remaining Fee: ₹${params.remainingFee}\n` +
      `Payment Date: ${dateFormatted}\n` +
      `Payment Time: ${params.paymentTime}\n` +
      `Thank you!\n${params.instituteName}`
    );
  }
  return (
    `नमस्कार! आपके बच्चे (${params.studentName}) की ₹${params.paidNow} फीस सफलतापूर्वक जमा हो गई है।\n` +
    `कुल फीस: ₹${params.totalFee}\n` +
    `जमा फीस: ₹${params.totalPaid}\n` +
    `बाकी फीस: ₹${params.remainingFee}\n` +
    `भुगतान की तारीख: ${dateFormatted}\n` +
    `भुगतान का समय: ${params.paymentTime}\n` +
    `धन्यवाद!\n${params.instituteName}`
  );
}

export function buildAiVoiceReminderScript(params: {
  studentName: string;
  remainingFee: number;
  instituteName: string;
  language: Language;
}): string {
  const { studentName, remainingFee, instituteName, language } = params;
  switch (language) {
    case 'en':
      return `Namaskar! We are calling from ${instituteName}. The monthly fee for your child ${studentName} is now due. Kindly deposit the remaining fee of ₹${remainingFee}. Thank you.`;
    case 'bho':
      return `नमस्कार! हम ${instituteName} से बोलत बानी। रउआ के बच्चा ${studentName} के ई महीना के फीस जमा करे के तारीख आ गइल बा। कृपया ₹${remainingFee} के बाकी फीस जमा कर दीं। धन्यवाद।`;
    case 'mai':
      return `नमस्कार! हम ${instituteName} सँ बाजि रहल छी। अहाँक बच्चा ${studentName} के ई मासक फीस जमा करबाक तिथि आबि गेल अछि। कृपया ₹${remainingFee} के बाकी फीस जमा कय दियौ। धन्यवाद।`;
    case 'hi':
    default:
      return `नमस्कार! हम ${instituteName} से बोल रहे हैं। आपके बच्चे ${studentName} की इस महीने की फीस जमा करने की तारीख आ गई है। कृपया ₹${remainingFee} की फीस जमा कर दें। धन्यवाद।`;
  }
}

export function buildConsecutiveAbsenceSms(params: {
  studentName: string;
  className: string;
  streakDays: number;
  streakDates: string[]; // ascending YYYY-MM-DD
  instituteName: string;
  contactPhone?: string;
  language?: Language;
}): string {
  const { studentName, className, streakDays, streakDates, instituteName, contactPhone, language } = params;
  const formattedDates = streakDates.map(formatDateDDMMYYYY).join(', ');
  const phoneLineEn = contactPhone ? `\nContact: ${contactPhone}` : '';
  const phoneLineHi = contactPhone ? `\nसंपर्क: ${contactPhone}` : '';

  switch (language) {
    case 'en':
      return (
        `Attendance Alert (${instituteName}):\n` +
        `Dear Parent, ${studentName} (${className}) has been marked ABSENT for ${streakDays} consecutive days (${formattedDates}).\n` +
        `Please inform the coaching institute and ensure regular attendance.${phoneLineEn}`
      );
    case 'bho':
      return (
        `उपस्थिति सूचना (${instituteName}):\n` +
        `नमस्कार! रउआ के बच्चा ${studentName} (${className}) लगातार ${streakDays} दिन (${formattedDates}) से कोचिंग में अनुपस्थित बाड़न।\n` +
        `कृपया कारण बताईं आ बच्चा के नियमित कक्षा भेजीं।${phoneLineHi}`
      );
    case 'mai':
      return (
        `उपस्थिति सूचना (${instituteName}):\n` +
        `नमस्कार! अहाँक बच्चा ${studentName} (${className}) लगातार ${streakDays} दिन (${formattedDates}) सँ कोचिंग मे अनुपस्थित छथि।\n` +
        `कृपया कारण सूचित करू आ नियमित कक्षा भेजबाक व्यवस्था करू।${phoneLineHi}`
      );
    case 'hi':
    default:
      return (
        `उपस्थिति सूचना (${instituteName}):\n` +
        `नमस्कार! आपका बच्चा ${studentName} (${className}) लगातार ${streakDays} दिनों (${formattedDates}) से कोचिंग में अनुपस्थित है।\n` +
        `कृपया अनुपस्थिति का कारण बताएं और नियमित कक्षा में भेजें।${phoneLineHi}`
      );
  }
}
