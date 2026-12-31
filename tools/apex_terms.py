"""Medical wording for the tutor's search: one form for a word's variants, and the drug behind a brand name.

words() makes the terms that BM25 counts. generics(question) gives the drugs to look for beside the question's own
words. Both only widen the search. What a passage says is judged by the reranker and the answer checks, against the
question as it was typed. Writing out abbreviations and everyday phrases here was measured too and left out: it did not
bring more right passages to the reranker.
"""
from functools import lru_cache
import re

from .apex_rag import plain_words

STOP = frozenset(
    "a an the and or but if then than that this these those of in on at to for with from by as is are was were be been "
    "being it its which who whom what when where why how do does did i my me we you your he she they his her their can "
    "could should would will may might must have has had there any some into about while during so such between also "
    "other more most very patient patients".split())          # not, no, after and before change what is asked, so they stay

# Names on the box, as sold in the United States or the United Kingdom, and the drug's own name.
BRANDS = {brand: name for name, brands in {
    "apixaban": "eliquis", "rivaroxaban": "xarelto", "dabigatran": "pradaxa", "edoxaban": "savaysa lixiana",
    "warfarin": "coumadin jantoven", "enoxaparin": "lovenox clexane", "clopidogrel": "plavix", "ticagrelor": "brilinta brilique",
    "prasugrel": "effient efient", "cangrelor": "kengreal", "idarucizumab": "praxbind", "andexanet": "andexxa",
    "sacubitril valsartan": "entresto", "valsartan": "diovan", "losartan": "cozaar", "candesartan": "atacand", "telmisartan": "micardis",
    "lisinopril": "zestril prinivil", "enalapril": "vasotec", "ramipril": "altace tritace", "metoprolol": "lopressor toprol",
    "carvedilol": "coreg", "bisoprolol": "zebeta concor", "nebivolol": "bystolic", "atenolol": "tenormin", "propranolol": "inderal",
    "nadolol": "corgard", "esmolol": "brevibloc", "labetalol": "trandate normodyne", "amlodipine": "norvasc", "diltiazem": "cardizem",
    "verapamil": "calan isoptin", "nifedipine": "procardia adalat", "spironolactone": "aldactone", "eplerenone": "inspra",
    "finerenone": "kerendia", "furosemide": "lasix", "bumetanide": "bumex", "torsemide": "demadex", "metolazone": "zaroxolyn",
    "chlorthalidone": "thalitone", "empagliflozin": "jardiance", "dapagliflozin": "farxiga forxiga", "canagliflozin": "invokana",
    "semaglutide": "ozempic wegovy rybelsus", "liraglutide": "victoza saxenda", "tirzepatide": "mounjaro zepbound",
    "dulaglutide": "trulicity", "atorvastatin": "lipitor", "rosuvastatin": "crestor", "simvastatin": "zocor",
    "pravastatin": "pravachol", "ezetimibe": "zetia ezetrol", "evolocumab": "repatha", "alirocumab": "praluent",
    "inclisiran": "leqvio", "bempedoic acid": "nexletol nilemdo", "icosapent ethyl": "vascepa vazkepa", "ivabradine": "corlanor procoralan",
    "vericiguat": "verquvo", "digoxin": "lanoxin", "amiodarone": "pacerone cordarone", "dronedarone": "multaq", "sotalol": "betapace",
    "dofetilide": "tikosyn", "flecainide": "tambocor", "propafenone": "rythmol", "ranolazine": "ranexa", "hydralazine isosorbide": "bidil",
    "mavacamten": "camzyos", "tafamidis": "vyndaqel vyndamax", "patisiran": "onpattro", "inotersen": "tegsedi", "bosentan": "tracleer",
    "ambrisentan": "letairis volibris", "macitentan": "opsumit", "riociguat": "adempas", "sildenafil": "revatio viagra",
    "tadalafil": "adcirca cialis", "selexipag": "uptravi", "treprostinil": "remodulin tyvaso", "epoprostenol": "flolan",
    "sotatercept": "winrevair", "varenicline": "chantix champix", "bupropion": "zyban wellbutrin", "midodrine": "proamatine",
    "droxidopa": "northera", "cilostazol": "pletal", "regadenoson": "lexiscan", "adenosine": "adenocard", "alteplase": "activase",
    "tenecteplase": "tnkase metalyse", "trastuzumab": "herceptin", "rilonacept": "arcalyst", "anakinra": "kineret",
}.items() for brand in brands.split()}

_SPELLED = (("oedema", "edema"), ("ischaem", "ischem"), ("haem", "hem"), ("anaem", "anem"), ("oesoph", "esoph"),
            ("foet", "fet"), ("tumour", "tumor"), ("fibre", "fiber"), ("paed", "ped"), ("gynaec", "gynec"))


@lru_cache(maxsize=100_000)
def stem(word):
    """Meet amyloidosis with amyloid, ischemic with ischemia and valves with valve. A short word stays as it is."""
    for british, american in _SPELLED:
        word = word.replace(british, american)
    if len(word) <= 4:
        return word[:-1] if len(word) == 4 and word.endswith("s") and not word.endswith(("ss", "us", "is", "as")) else word
    if word.startswith("steno"):
        return "stenosis"
    short = word
    for ending, put in ((r"(osis|osed|otic)$", ""), (r"(emia|emic)$", "em"), (r"(pathy|pathic|pathies)$", "path"),
                        (r"(itis|itic|itides)$", "it"), (r"(ically|ical)$", "ic"), (r"(fication|fied|fying)$", "fi"),
                        (r"(tions?|sions?)$", "t"), (r"(ances?|ences?)$", "an"), (r"(ing|ed)$", "")):
        short = re.sub(ending, put, short)
    word = short if len(short) >= 5 else word
    if word.endswith("ies"):
        return word[:-3] + "y"
    if re.search("(ch|sh|x|ss)es$", word):
        return word[:-2]
    return word[:-1] if word.endswith("s") and not word.endswith(("us", "ss", "is")) else word


# AS is aortic stenosis and "as" is not. In a heading set in capitals the same letters are the plain word.
_SHORT = re.compile(r"(?<![A-Z]{3} )\b[A-Z]{2,4}\b(?! [A-Z]{3})")

# Words that name no medicine, disease, test or sign. A question of nothing else gets some drug's dose, not its own.
_GENERAL = ("dose doses dosage dosing safe safety normal abnormal range ranges value values long short often much many continue "
            "stop start one ones thing things treat treated treatment management diagnosis cause causes symptoms side effect effects tell "
            "explain mean means next now work works use used give given need needed take happen happens "
            # Whom it is for, how it compares and what a study did still leave open what it is.
            "child children kid kids adult adults man men woman women male female people person patient patients elderly older old younger young "
            "surgery operation procedure before after during today night day morning better best worse worst get gets double half "
            "result results outcome outcomes trial trials study studies guideline guidelines agree recommend recommended target targets level levels come comes back together other why not her him drug drugs alternative alternatives repeat")


_DASH = r"[\s\u2010-\u2013-]*"
_INFARCTION = re.compile(rf"\b(non{_DASH})?(?:st{_DASH}(?:segment{_DASH})?elevation{_DASH}(?:acute\s+)?(?:myocardial\s+infarctions?|mi)|stemi)\b", re.I)


def _infarctions(text):
    """The text with "nstemi" or "stemi" beside each full name. The two names are one "non" apart, and a passage that has only the
    name was not found by the letters. This adds no word to a question asked in letters, which is what was measured and left out."""
    def put(m):
        letters = "nstemi" if m[1] else "stemi"
        return letters if m[0].casefold().endswith("stemi") else f"{m[0]} {letters}"
    return _INFARCTION.sub(put, text)


def words(text):
    text = _infarctions(text)
    short = [w for w in (m[0].casefold() for m in _SHORT.finditer(text)) if w in STOP]
    return [stem(w) for w in plain_words(text) if w not in STOP] + short


_POINTER = re.compile(r"\b(?:it|its|they|them|their|these|those|the other|(?:is|was) (?:this|that))\b|"
                      r"^\W*(?:(?:and|so|but|then)\W+)?(?:this|that)(?:\s+(?:is|was)|[\u2019']s)\b", re.I)
_NO_SUBJECT = frozenset(stem(word) for word in _GENERAL.split())


def general(stemmed):
    return stemmed in _NO_SUBJECT


def no_subject(question):
    """True for "What is the dose?" or "Is it safe?": nothing says of what. Nor does "Is it hereditary?" say what it is."""
    found = _POINTER.search(question)
    if found and not set(words(question[:found.start()])) - _NO_SUBJECT and len(set(words(question[found.end():])) - _NO_SUBJECT) < 2:
        return True
    return not set(words(question)) - _NO_SUBJECT


def generics(question):
    """[(drug, weight)] for each brand in the question, to look for beside its own words."""
    return [(BRANDS[w], 1.0) for w in dict.fromkeys(plain_words(question)) if w in BRANDS]
