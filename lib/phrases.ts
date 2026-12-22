export const PHRASES = [
  "Halo",
  "Terima kasih",
  "Permisi, maaf",
  "Berapa harganya?",
  "Di mana toiletnya?",
  "Tolong antar saya ke alamat ini",
  "Saya tidak makan babi",
  "Saya alergi kacang tanah dan kacang pohon",
  "Boleh saya memotret?",
  "Saya tersesat",
  "Tolong!",
  "Tolong panggilkan ambulans",
] as const;

/** Indeks "Tolong antar saya ke alamat ini", dipakai kartu untuk sopir. */
export const TAKE_ME = 5;

type P = [native: string, latin?: string];

export const PHRASEBOOK: Record<string, P[]> = {
  ja: [
    ["こんにちは", "konnichiwa"], ["ありがとうございます", "arigatō gozaimasu"], ["すみません", "sumimasen"],
    ["いくらですか？", "ikura desu ka"], ["トイレはどこですか？", "toire wa doko desu ka"],
    ["この住所までお願いします", "kono jūsho made onegaishimasu"], ["豚肉は食べません", "butaniku wa tabemasen"],
    ["ピーナッツとナッツのアレルギーがあります", "pīnattsu to nattsu no arerugī ga arimasu"],
    ["写真を撮ってもいいですか？", "shashin o totte mo ii desu ka"], ["道に迷いました", "michi ni mayoimashita"],
    ["助けて！", "tasukete"], ["救急車を呼んでください", "kyūkyūsha o yonde kudasai"],
  ],
  ko: [
    ["안녕하세요", "annyeonghaseyo"], ["감사합니다", "gamsahamnida"], ["실례합니다", "sillyehamnida"],
    ["얼마예요?", "eolmayeyo"], ["화장실이 어디예요?", "hwajangsiri eodiyeyo"],
    ["이 주소로 가 주세요", "i jusoro ga juseyo"], ["저는 돼지고기를 안 먹어요", "jeoneun dwaejigogireul an meogeoyo"],
    ["저는 땅콩과 견과류 알레르기가 있어요", "jeoneun ttangkonggwa gyeongwaryu allereugiga isseoyo"],
    ["사진 찍어도 돼요?", "sajin jjigeodo dwaeyo"], ["길을 잃었어요", "gireul ireosseoyo"],
    ["도와주세요!", "dowajuseyo"], ["구급차를 불러 주세요", "gugeupchareul bulleo juseyo"],
  ],
  zh: [
    ["你好", "nǐ hǎo"], ["谢谢", "xièxie"], ["不好意思", "bù hǎoyìsi"], ["多少钱？", "duōshao qián"],
    ["洗手间在哪里？", "xǐshǒujiān zài nǎlǐ"], ["请送我到这个地址", "qǐng sòng wǒ dào zhège dìzhǐ"],
    ["我不吃猪肉", "wǒ bù chī zhūròu"], ["我对花生和坚果过敏", "wǒ duì huāshēng hé jiānguǒ guòmǐn"],
    ["可以拍照吗？", "kěyǐ pāizhào ma"], ["我迷路了", "wǒ mílù le"], ["救命！", "jiùmìng"],
    ["请叫救护车", "qǐng jiào jiùhùchē"],
  ],
  "zh-TW": [
    ["你好", "nǐ hǎo"], ["謝謝", "xièxie"], ["不好意思", "bù hǎoyìsi"], ["多少錢？", "duōshao qián"],
    ["洗手間在哪裡？", "xǐshǒujiān zài nǎlǐ"], ["請送我到這個地址", "qǐng sòng wǒ dào zhège dìzhǐ"],
    ["我不吃豬肉", "wǒ bù chī zhūròu"], ["我對花生和堅果過敏", "wǒ duì huāshēng hé jiānguǒ guòmǐn"],
    ["可以拍照嗎？", "kěyǐ pāizhào ma"], ["我迷路了", "wǒ mílù le"], ["救命！", "jiùmìng"],
    ["請叫救護車", "qǐng jiào jiùhùchē"],
  ],
  th: [
    ["สวัสดี", "sawatdi"], ["ขอบคุณ", "khop khun"], ["ขอโทษ", "kho thot"], ["ราคาเท่าไหร่", "rakha thao rai"],
    ["ห้องน้ำอยู่ที่ไหน", "hong nam yu thi nai"], ["ช่วยพาไปที่อยู่นี้หน่อย", "chuai pha pai thi yu ni noi"],
    ["ฉันไม่กินหมู", "chan mai kin mu"], ["ฉันแพ้ถั่วลิสงและถั่วเปลือกแข็ง", "chan phae thua lisong lae thua plueak khaeng"],
    ["ถ่ายรูปได้ไหม", "thai rup dai mai"], ["ฉันหลงทาง", "chan long thang"], ["ช่วยด้วย!", "chuai duai"],
    ["ช่วยเรียกรถพยาบาลด้วย", "chuai riak rot phayaban duai"],
  ],
  vi: [
    ["Xin chào"], ["Cảm ơn"], ["Xin lỗi"], ["Bao nhiêu tiền?"], ["Nhà vệ sinh ở đâu?"],
    ["Làm ơn đưa tôi đến địa chỉ này"], ["Tôi không ăn thịt lợn"], ["Tôi bị dị ứng đậu phộng và các loại hạt"],
    ["Tôi chụp ảnh được không?"], ["Tôi bị lạc đường"], ["Cứu tôi với!"], ["Làm ơn gọi xe cứu thương"],
  ],
  ar: [
    ["مرحبا", "marhaban"], ["شكرا", "shukran"], ["عفوا", "ʿafwan"], ["بكم هذا؟", "bikam hādhā"],
    ["أين الحمام؟", "ayna al-hammām"], ["خذني إلى هذا العنوان من فضلك", "khudhnī ilā hādhā al-ʿunwān min fadlik"],
    ["أنا لا آكل لحم الخنزير", "anā lā ākul lahm al-khinzīr"],
    ["لدي حساسية من الفول السوداني والمكسرات", "ladayya hasāsiyya min al-fūl as-sūdānī wal-mukassarāt"],
    ["هل يمكنني التصوير؟", "hal yumkinunī at-taswīr"], ["لقد ضللت الطريق", "laqad dalaltu at-tarīq"],
    ["ساعدوني!", "sāʿidūnī"], ["اتصل بالإسعاف من فضلك", "ittasil bil-isʿāf min fadlik"],
  ],
  tr: [
    ["Merhaba"], ["Teşekkür ederim"], ["Affedersiniz"], ["Ne kadar?"], ["Tuvalet nerede?"],
    ["Lütfen beni bu adrese götürün"], ["Domuz eti yemiyorum"], ["Yer fıstığına ve kuruyemişe alerjim var"],
    ["Fotoğraf çekebilir miyim?"], ["Kayboldum"], ["İmdat!"], ["Lütfen ambulans çağırın"],
  ],
  fr: [
    ["Bonjour"], ["Merci"], ["Excusez-moi"], ["C'est combien ?"], ["Où sont les toilettes ?"],
    ["Emmenez-moi à cette adresse, s'il vous plaît"], ["Je ne mange pas de porc"],
    ["Je suis allergique aux arachides et aux fruits à coque"], ["Puis-je prendre une photo ?"],
    ["Je suis perdu(e)"], ["Au secours !"], ["Appelez une ambulance, s'il vous plaît"],
  ],
  en: [
    ["Hello"], ["Thank you"], ["Excuse me"], ["How much is this?"], ["Where is the toilet?"],
    ["Please take me to this address"], ["I don't eat pork"], ["I'm allergic to peanuts and tree nuts"],
    ["May I take a photo?"], ["I'm lost"], ["Help!"], ["Please call an ambulance"],
  ],
  ms: [
    ["Helo"], ["Terima kasih"], ["Maafkan saya"], ["Berapa harganya?"], ["Tandas di mana?"],
    ["Tolong hantar saya ke alamat ini"], ["Saya tidak makan babi"], ["Saya alah kepada kacang tanah dan kekacang"],
    ["Boleh saya ambil gambar?"], ["Saya sesat jalan"], ["Tolong!"], ["Tolong panggil ambulans"],
  ],
};
