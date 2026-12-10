/* Single source of truth for the 69 Algerian wilayas and their controlled aliases. */
(function (root) {
  'use strict';

  const names = 'أدرار|الشلف|الأغواط|أم البواقي|باتنة|بجاية|بسكرة|بشار|البليدة|البويرة|تمنراست|تبسة|تلمسان|تيارت|تيزي وزو|الجزائر العاصمة|الجلفة|جيجل|سطيف|سعيدة|سكيكدة|سيدي بلعباس|عنابة|قالمة|قسنطينة|المدية|مستغانم|المسيلة|معسكر|ورقلة|وهران|البيض|إليزي|برج بوعريريج|بومرداس|الطارف|تندوف|تيسمسيلت|الوادي|خنشلة|سوق أهراس|تيبازة|ميلة|عين الدفلى|النعامة|عين تموشنت|غرداية|غليزان|تيميمون|برج باجي مختار|أولاد جلال|بني عباس|عين صالح|عين قزام|تقرت|جانت|المغير|المنيعة|أفلو|بريكة|القنطرة|بئر العاتر|العريشة|قصر الشلالة|عين وسارة|مسعد|قصر البخاري|بوسعادة|الأبيض سيدي الشيخ'.split('|');
  const aliases = {
    'أدرار':['Adrar'], 'الشلف':['Chlef','El Asnam','شلف'], 'الأغواط':['Laghouat'], 'أم البواقي':['Oum El Bouaghi','Oum Bouaghi','أم البوقي'],
    'باتنة':['Batna'], 'بجاية':['Bejaia','Béjaïa'], 'بسكرة':['Biskra'], 'بشار':['Bechar','Béchar'],
    'البليدة':['Blida'], 'البويرة':['Bouira'], 'تمنراست':['Tamanrasset','Tamanghasset','تامنغست','تمنغست','تمتراست'],
    'تبسة':['Tebessa','Tébessa'], 'تلمسان':['Tlemcen'], 'تيارت':['Tiaret'], 'تيزي وزو':['Tizi Ouzou','Tizi-Ouzou'],
    'الجزائر العاصمة':['الجزائر','Alger','Algiers'], 'الجلفة':['Djelfa','جلفة'], 'جيجل':['Jijel'], 'سطيف':['Setif','Sétif','اسطيف'],
    'سعيدة':['Saida','Saïda'], 'سكيكدة':['Skikda'], 'سيدي بلعباس':['Sidi Bel Abbes','Sidi Bel Abbès','بلعباس'],
    'عنابة':['Annaba'], 'قالمة':['Guelma'], 'قسنطينة':['Constantine'], 'المدية':['Medea','Médéa'],
    'مستغانم':['Mostaganem','مستعانم'], 'المسيلة':['M Sila','M\'Sila','Msila','مسيلة'], 'معسكر':['Mascara'],
    'ورقلة':['Ouargla','ورڤلة'], 'وهران':['Oran'], 'البيض':['El Bayadh','El-Bayadh'], 'إليزي':['Illizi','إيليزي','ايليزي'],
    'برج بوعريريج':['Bordj Bou Arreridj','Bordj Bou Arréridj','برج بوعريرج','برج بوعزريج'], 'بومرداس':['Boumerdes','Boumerdès'],
    'الطارف':['El Tarf'], 'تندوف':['Tindouf'], 'تيسمسيلت':['Tissemsilt','تسمسيلت','تيسمسلت'], 'الوادي':['El Oued','Oued Souf','وادي سوف'],
    'خنشلة':['Khenchela'], 'سوق أهراس':['Souk Ahras','سوق اهؤاس'], 'تيبازة':['Tipaza'], 'ميلة':['Mila'], 'عين الدفلى':['Ain Defla','Aïn Defla','عين الدفلة','عين دفلى','عبن الدفلى'],
    'النعامة':['Naama','Naâma'], 'عين تموشنت':['Ain Temouchent','Aïn Témouchent','عين تيموشنت'], 'غرداية':['Ghardaia','Ghardaïa'],
    'غليزان':['Relizane'], 'تيميمون':['Timimoun'], 'برج باجي مختار':['Bordj Badji Mokhtar'], 'أولاد جلال':['Ouled Djellal'],
    'بني عباس':['Beni Abbes','Béni Abbès'], 'عين صالح':['Ain Salah','Aïn Salah','إن صالح'], 'عين قزام':['In Guezzam','In-Guezzam','إن قزام'],
    'تقرت':['Touggourt','توقرت'], 'جانت':['Djanet'], 'المغير':['El Mghair','El Meghaier'], 'المنيعة':['El Menia','El Meniaa'],
    'أفلو':['Aflou'], 'بريكة':['Barika'], 'القنطرة':['El Kantara'], 'بئر العاتر':['Bir El Ater','Bir El Ater','بير العاتر'],
    'العريشة':['El Aricha'], 'قصر الشلالة':['Ksar Chellala'], 'عين وسارة':['Ain Oussera','Aïn Oussera','عين وسارا'],
    'مسعد':['Messaad'], 'قصر البخاري':['Ksar El Boukhari','قصر البوخاري'], 'بوسعادة':['Bou Saada','Boussaada','بو سعادة'],
    'الأبيض سيدي الشيخ':['El Abiodh Sidi Cheikh','El Abiod Sidi Cheikh']
  };

  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const toLatinDigits = value => String(value == null ? '' : value).replace(/[٠-٩]/g, d => String(arabicDigits.indexOf(d)));
  const stripMarks = value => String(value == null ? '' : value).normalize('NFKC')
    .replace(/[ـ\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/ڤ/g, 'ق').replace(/ک/g, 'ك').replace(/ی/g, 'ي');
  const dk = value => toLatinDigits(stripMarks(value).toLowerCase())
    .replace(/[\-_.\/،؛,:：!؟?]+/g, ' ')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const withoutDecorations = value => {
    let key = dk(value);
    for (let i = 0; i < 3; i++) {
      const next = key.replace(/^(?:ولايه|wilaya|province)\s+/i, '').replace(/^\(?\d{1,2}\)?\s+/, '').trim();
      if (next === key) break;
      key = next;
    }
    return key.replace(/[ .،؛,:]+$/g, '').trim();
  };
  const candidates = value => {
    const raw = String(value == null ? '' : value).trim();
    const beforeParen = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
    return [...new Set([withoutDecorations(raw), withoutDecorations(beforeParen)].filter(Boolean))];
  };

  const table = names.map(name => ({name, aliases: [name, ...(aliases[name] || [])]}));
  const byKey = new Map();
  for (const entry of table) {
    for (const alias of entry.aliases) {
      const key = withoutDecorations(alias);
      if (key && !byKey.has(key)) byKey.set(key, entry.name);
    }
  }

  const distance = (a, b) => {
    const prev = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
    }
    return prev[b.length];
  };
  const suggest = value => {
    const key = candidates(value)[0] || '';
    if (!key) return '';
    let best = {name:'', score:Infinity};
    for (const [candidate, name] of byKey) {
      const score = distance(key, candidate);
      if (score < best.score) best = {name, score};
    }
    return best.score <= Math.max(2, Math.floor(key.length * 0.28)) ? best.name : '';
  };
  const resolve = value => {
    const raw = String(value == null ? '' : value).trim();
    for (const key of candidates(raw)) {
      const name = byKey.get(key);
      if (name) return {raw, name, known:true, key, suggestion:name};
    }
    return {raw, name:raw, known:false, key:candidates(raw)[0] || '', suggestion:suggest(raw)};
  };
  const canon = value => resolve(value).name;
  const isKnown = value => resolve(value).known;
  const group = value => { const info = resolve(value); return info.raw ? (info.known ? info.name : 'غير معروف') : ''; };
  const api = Object.freeze({names, table, aliasesByName: aliases, dk, resolve, canon, isKnown, group, suggest, unknownLabel: value => 'غير معروف: ' + String(value == null ? '' : value).trim()});
  root.WilayaCatalog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
