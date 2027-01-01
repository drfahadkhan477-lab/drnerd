"""Check a drafted claim against its own passage by rule: values, units, how often, direction, negation, advice, drugs.

A small model can approve a claim that turns its source round. These checks do not ask it. They only ever withhold,
and pass nothing by themselves: a claim that clears them can still be wrong. No model, network or file access.
"""
from typing import NamedTuple
import re

_UNITS = (
    ("%", r"%|percent\b|per cent\b"), ("mm Hg", r"mm\s?Hg\b|mmHg\b|torr\b"),
    ("mg/kg", r"mg\s?/\s?kg|milligrams? per kilogram"), ("\u03bcg/kg", r"(?:[\u03bc\u00b5]g|mcg|micrograms?)\s?(?:/|per)\s?(?:kg|kilogram)"),
    ("mg/dL", r"mg\s?/\s?dL"), ("mmol/L", r"mmol\s?/\s?L"), ("mEq/L", r"mEq\s?/\s?L"), ("ng/mL", r"ng\s?/\s?mL"),
    ("pg/mL", r"pg\s?/\s?mL"), ("ng/L", r"ng\s?/\s?L"), ("g/dL", r"g\s?/\s?dL"), ("mL/min", r"mL\s?/\s?min"),
    ("L/min", r"L\s?/\s?min"), ("m/s", r"m\s?/\s?s(?:ec)?\b|met(?:er|re)s? per second"),
    ("\u03bcg", r"(?:[\u03bc\u00b5]g|mcg|micrograms?)\b"), ("mg", r"(?:mg|milligrams?)\b"), ("kg", r"(?:kg|kilograms?)\b"),
    ("g", r"(?:g|grams?)\b"), ("units", r"(?:units?|IU|U)\b"),
    ("cm\u00b2", r"cm\s?(?:\u00b2|2\b)|square centimet(?:er|re)s?"), ("mm\u00b2", r"mm\s?(?:\u00b2|2\b)"), ("cm", r"(?:cm|centimet(?:er|re)s?)\b"),
    ("mm", r"(?:mm|millimet(?:er|re)s?)\b"),
    ("mmol", r"(?:mmol|millimoles?)\b"), ("mEq", r"mEq\b"), ("ng", r"(?:ng|nanograms?)\b"),
    ("mL", r"(?:mL|millilit(?:er|re)s?)\b"), ("L", r"(?:L|lit(?:er|re)s?)\b"), ("ms", r"(?:ms|msec|milliseconds?)\b"),
    ("bpm", r"(?:bpm\b|(?:beats?\s?)?(?:/|per)\s?min(?:ute)?\b)"), ("seconds", r"(?:s|sec|seconds?)\b"),
    ("minutes", r"(?:min|minutes?)\b"), ("hours", r"(?:h|hr|hrs|hours?)\b"), ("days", r"days?\b"),
    ("weeks", r"(?:wk|weeks?)\b"), ("months", r"(?:mo|months?)\b"), ("years", r"(?:yr|yrs|years?)\b"),
)
# "a 24-hour stay", "24 to 48 hours", "40% to 49%": the unit may stand after the last figure of a range.
_AFTER = re.compile(r"[\s-]*(?:(?:to|or|and|[\u2013-])\s*[<>\u2264\u2265]?\s*\d[\d.,]*[\s-]*)?(?:" + "|".join(
    f"(?P<u{n}>{pattern})" for n, (_, pattern) in enumerate(_UNITS)) + ")")
_VALUE = re.compile(r"(?<![\w.,])[+\u2212-]?(\d+(?:[.,]\d+)*)")

# What a value can be "per". "2.2 L/min" and "2.2 L/min/m\u00b2", or a bolus and an infusion, are different facts.
_BY = {"kg": r"(?:kg|kilograms?)\b", "m2": r"(?:m\s?(?:\u00b2|2\b)|square met(?:er|re)s?\b)", "min": r"min(?:utes?)?\b",
       "h": r"(?:h|hr|hrs|hours?)\b", "s": r"(?:s|sec|seconds?)\b", "dL": r"(?:dL|decilit(?:er|re)s?)\b", "mL": r"(?:mL|millilit(?:er|re)s?)\b",
       "L": r"(?:L|lit(?:er|re)s?)\b", "g": r"(?:g|grams?)\b", "mmol": r"mmol\b", "cm": r"cm\b", "beat": r"beats?\b"}
_ANY_BY = "|".join(f"(?P<{name}>{pattern})" for name, pattern in _BY.items())
_PER = re.compile(rf"(?:\s?/\s?|[\s-]+per\s+|\s+an?\s+(?=(?:minute|hour)\b(?!\s+(?:later|after|before|earlier|or|of|into))))(?:{_ANY_BY})")
_RAISED_PER = re.compile(r"\s?[\u00b7\u22c5.]?\s?(?P<by>kg|min|h|s|dL|mL|L|m)\s?(?:[\u207b][\u00b9\u00b2]|[\u2212-][12]\b)")
_HOURLY = re.compile(r"\s+hourly\b")
_BSA = re.compile(r"\s?(?:/|per)\s?1\.73\s?m\s?(?:\u00b2|2\b)")        # how a filtration rate is always given, so no condition
_NAMED = re.compile(r"(?:\s+(?!(?:per|and|or|to|then|over|for)\b)[A-Za-z][\w-]*){1,4}(?=\s+per\s)")     # "60 units of amber per kg"

# How often, as a rate for each day. A month is 30.4 days, so "monthly" and "every 4 weeks" meet within a tenth.
_DAYS = {"min": 1 / 1440, "hour": 1 / 24, "day": 1, "night": 1, "morning": 1, "evening": 1, "week": 7, "month": 30.44, "year": 365.25}
_LONG = r"(?:min(?:ute)?s?|h(?:ou)?rs?|h|days?|d|nights?|mornings?|evenings?|weeks?|wks?|months?|mo|years?|yrs?)"
_N = r"(?P<n>\d+(?:\.\d+)?)(?:\s*(?:to|or|[\u2013-])\s*(?P<n2>\d+(?:\.\d+)?))?"
_LY = r"(?:daily|nightly|weekly|monthly|yearly|annual(?:ly)?)"
_OFTEN = [re.compile(pattern, re.I) for pattern in (
    rf"\b(?P<times>once|twice|thrice|{_N}\s*(?:times|x|\u00d7))[\s-]*(?:(?:an?|per|each|every)[\s-]+|/\s?)?(?P<each>{_LY}|day|night|week|month|year)\b",
    rf"\bevery\s+(?:{_N}[\s-]*|(?P<other>other|second|alternate)\s+)?(?P<every>{_LONG})\b",
    rf"\b(?P<other>alternate)\s+(?P<every>days|weeks)\b",
    rf"\bq\.?\s?{_N}\s?(?P<every>h|d|wk|mo)\b",
    rf"\b{_N}[\s-](?P<every>hour|day|week|month|year)(?:ly\b|[\s-]intervals?\b)",
    rf"\bintervals? of {_N}\s*(?P<every>{_LONG})\b",
    r"\b(?P<short>q\.?o\.?d|q\.?d|b\.?i\.?d|bd|t\.?i\.?d|q\.?i\.?d|qhs)\b",
    rf"(?P<rate>/\s?|\bper\s+|\beach\s+|(?<=[\w%]\s)(?<!\bin )(?<!\bwithin )(?<!\bfor )(?<!\bover )(?<!\bafter )(?<!\bthan )(?<!\bhalf )an?\s+)(?P<each>day|d|night|week|wk|month|mo|year|yr|y)\b(?!\s+(?:later|after|before|earlier|or|of|ago))",
    rf"\b(?P<each>{_LY})\b(?!\s+(?:life|living|activit|practice|routine|care))")]
_SHORT = {"qod": 0.5, "qd": 1, "qhs": 1, "bid": 2, "bd": 2, "tid": 3, "qid": 4}

_ONES = "one two three four five six seven eight nine".split()
_TEENS = "ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
_TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split()
_WORDS = {**{w: n for n, w in enumerate(_ONES + _TEENS, 1)}, **{w: n * 10 for n, w in enumerate(_TENS, 2)}}
_SMALL = rf"(?:(?:{'|'.join(_TENS)})(?:[\s-](?:{'|'.join(_ONES)}))?|{'|'.join(_TEENS + _ONES)})"
_PART = r"(?P<part>(?:(?:one|a)[\s-])?half(?=\s+(?:of|the)\b)|(?:one|a)[\s-](?:third|quarter)(?=\s+of\b)|two[\s-]thirds|three[\s-]quarters)"
_PARTS = {"half": "50", "two-third": "67", "three-quarter": "75", "third": "33", "quarter": "25"}
_SPELLED = re.compile(
    rf"\b(?:{_PART}|(?P<hour>half an?(?=\s+(?:hour|day|year)\b))|(?P<hundred>{'|'.join(_ONES)}|a)[\s-]hundred(?:(?:\s+and)?\s+(?P<rest>{_SMALL}))?|"
    rf"(?P<small>{_SMALL}))(?P<half>\s+and\s+a\s+half)?(?:\b|(?=fold\b))|"
    r"(?<=\b(?:thin|fter|over|east|than|bout))\s(?P<a>an?)(?=\s+(?:minute|hour|day|week|month|year)\b)|(?<=\bfor)\s(?P<a2>an?)(?=\s+(?:minute|hour|day|week|month|year)\b)", re.I)
_UP = (r"(?:[>\u2265]|(?<!no )(?<!not )(?:at least|more than|greater than(?: or equal to)?|above|over|exceed(?:s|ing|ed)?|higher than|"
       r"longer than|minimum(?: of)?|older than)|no less than|not less than)")
_DOWN = (r"(?:[<\u2264]|(?<!no )(?<!not )(?:at most|less than(?: or equal to)?|fewer than|below|under|lower than|shorter than|within|"
         r"up to|maximum(?: of)?|younger than)|no more than|not more than|not exceed(?:ing)?)")
# "Do not exceed a daily dose of 5 mg": these words may stand between a limit and its figure.
_LABEL = r"(?:(?:an?|the|total|maximum|single|daily|cumulative|initial|dos(?:e|age)|infusion|rate|of)\s+){0,6}"
_BEFORE = re.compile(rf"(?:(?P<up>{_UP})|(?P<down>{_DOWN}))\s*{_LABEL}$", re.I)
_BEHIND = re.compile(r"[\s\w%\u00b2/]{0,12}?\s(?:(?P<up>or (?:more|greater|higher|above|longer|older))|"
                     r"(?P<down>or (?:less|fewer|lower|below|shorter|younger)))\b", re.I)

_NOT = re.compile(r"\b(?:not|no|never|neither|nor|cannot|without|fail(?:s|ed)? to|lack(?:s|ed|ing)?|absen(?:t|ce)|none|un(?:likely|necessary|"
                  r"changed|affected|related)|avoid(?:s|ed|ing|ance)?|refrain\w*|contraindicat\w*|withh[eo]ld\w*|discourag\w*|ineffective|"
                  r"inappropriate|harm(?:ful|s)?|discontinu\w*|stop(?:ped|ping)?|rather than|instead of|exclud\w*)\b|n[\u2019']t\b", re.I)
_AGAINST = re.compile(r"\b(?:contraindicated|(?:is|are|remains?) (?:an? )?(?:\w+ )?contraindications?|avoid(?:s|ed|ing|ance)?|refrain\w*|withh[eo]ld\w*|discourag\w*|harmful|inappropriate|"
                      r"(?:not|never|no longer|cannot|nor) (?:\w+ ){0,2}?(?:be |been )?(?:recommend\w*|indicat\w*|advis\w*|use\w*|given|"
                      r"administ\w*|start\w*|perform\w*|suitable|appropriate|safe)|should not|must not|class (?:III|3):? ?(?:harm|no benefit))\b", re.I)
# "in the absence of contraindications" is no advice against, and no "not" of the statement it stands in.
# "With or without fever" denies nothing either.
_PROVISO = re.compile(r"(?:in the )?(?:absence of|without|with no|if no) (?:\w+ )?contraindications?(?: (?:exists?|(?:is|are) present))?|"
                      r"(?:unless|if not) (?:\w+ )?contraindicated|with or without", re.I)
# "The decision to withhold, postpone or initiate it" advises neither.
_HOLD, _GIVE = r"(?:withh[eo]ld|stop(?:ped)?|avoid(?:ed)?|discontinued?)", r"(?:initiated?|start(?:ed)?|give[n]?|beg[iu]n|continued?)"
_OPEN = re.compile(rf"\b{_HOLD}(?:, \w+)*,? or {_GIVE}\b|\b{_GIVE}(?:, \w+)*,? or {_HOLD}\b", re.I)
_ACTS = re.compile(r"\b(?:withh[eo]ld\w*|stop\w*|avoid\w*|discontinu\w*|postpon\w*|initiat\w*|start\w*|give[ns]?|beg[iau]n\w*|continu\w*)\b", re.I)
# "Following exclusion of amber" and "after excluding amber" are one condition in two forms.
_RULED = re.compile(r"\b(?:exclud\w*|exclusions?|rul(?:e[sd]?|ing) out)\b", re.I)
# "No more than 5 mg" sets a limit, as "at most 5 mg" does. It denies nothing. "Not more than expected" does.
_NEXT = r"(?=\W{1,3}" + _LABEL + r"(?:\d|(?:" + "|".join(_WORDS) + r")\b))"
_LIMITS = ((re.compile(r"(?:\b(?:no|not) (?:more|greater|higher|longer|later|older|over) than\b|"
                       r"\b(?:(?:do(?:es)?|did|should|must|may|can|is|are) )?(?:not (?:to )?|cannot )exceed(?:ing|ed)?\b)" + _NEXT, re.I), "at most"),
           (re.compile(r"\b(?:no|not) (?:less|fewer|lower|shorter|earlier|younger|under) than\b" + _NEXT, re.I), "at least"))
_FOR = re.compile(r"\b(?:recommend\w*|indicated|advis(?:ed|able)|preferred|first[- ]line|(?:treatment|drug|agent|therapy|strategy) of choice|"
                  r"should (?:be|receive|undergo|have|start)|must be|is safe|are safe|appropriate|suitable|reasonable)\b", re.I)
_RISE = re.compile(r"\b(?:increas\w*|rais(?:e|es|ed|ing)|elevat\w*|higher|greater|prolong\w*|lengthen\w*|ris(?:e|es|ing)|enhanc\w*|"
                   r"accelerat\w*|louder|widen\w*|more (?:likely|common|frequent|severe))\b|\u2191", re.I)
_FALL = re.compile(r"\b(?:decreas\w*|reduc\w*|lower(?:s|ed|ing)?|diminish\w*|shorten\w*|fall(?:s|ing)?|declin\w*|attenuat\w*|"
                   r"suppress\w*|slow(?:s|ed|ing|er)?|softer|smaller|narrow\w*|less (?:likely|common|frequent|severe))\b|\u2193", re.I)
# Fewer deaths is more survival. Which of two such words was meant is left to the model's own check.
_BETTER = re.compile(r"\b(?:surviv\w*|patency|freedom from|safety|adherence|tolerance|exercise capacity)\b", re.I)
_WORSE = re.compile(r"\b(?:mortality|deaths?|die[ds]?|dying|fatal\w*|events?|failure|restenosis|occlusion|thrombos[ie]s|recurren\w*|"
                    r"complications?|bleeding|intolerance|limitation)\b", re.I)
_DRUG = re.compile(r"\b[a-z]*(?:olol|alol|dilol|pril|prilat|sartan|sartan|statin|gliflozin|gliptin|glutide|xaban|gatran|dipine|"
                   r"grel|grelor|parin|arone|cumab|limab|tinib|setron|fenacin|semide|thiazide|thalidone|renone|nolactone|"
                   r"caine|ilide|cainide|inone|entan|ciguat|prost|afil|tidine|prazole|cycline|mycin|cillin|floxacin|azole|"
                   r"triptan|barbital|azepam|dronate|platin|rubicin|taxel|teplase|streptokinase|urokinase|colchicine|digoxin|warfarin|heparin|aspirin|"
                   r"adenosine|atropine|verapamil|diltiazem|milrinone|dobutamine|dopamine|epinephrine|norepinephrine|amiodarone|"
                   r"ranolazine|ivabradine|hydralazine|nitroglycerin|insulin|metformin|mavacamten|tafamidis|quinidine|"
                   r"procainamide|lidocaine|mexiletine|disopyramide|propafenone|bivalirudin|argatroban|sacubitril|"
                   r"adrenaline|noradrenaline|phenylephrine|vasopressin|isoproterenol|isoprenaline|levosimendan|nesiritide|nitroprusside|"
                   r"isosorbide|bumetanide|frusemide|ezetimibe|niacin|fenofibrate|gemfibrozil|inclisiran|clonidine|methyldopa|minoxidil|"
                   r"cilostazol|eptifibatide|tirofiban|abciximab|fondaparinux|vorapaxar|protamine|idarucizumab|andexanet|digitoxin|"
                   r"aminophylline|theophylline|predniso(?:lo)?ne|methylprednisolone|indomethacin|ibuprofen|naproxen|anakinra|rilonacept)\b", re.I)
# Two names of one medicine. A class can be named for its member, as in "statin therapy", but never one medicine for another.
_ALIKE = [set(names.split()) for names in ("epinephrine adrenaline", "norepinephrine noradrenaline", "furosemide frusemide",
                                           "isoproterenol isoprenaline")]
_CLASS = {"statin", "thiazide", "sartan", "gliflozin", "gliptin", "triptan", "azole", "barbital", "parin", "xaban"}


class Quantity(NamedTuple):
    value: str
    unit: str | None
    way: str | None              # "up", "down" or None
    by: frozenset                # what it is per: kg, m2, min
    often: float | None          # times a day, where the text says it of this value
    rate: bool                   # that is joined to the unit, as in "240 mg/day"
    spelled: bool                # the text has it as a word
    of: frozenset                # the words that follow, such as "leads"
    drug: str | None             # the medicine named right after it, or last before it

# "Medications that reduce preload may produce profound hypotension" is a warning, not a use for them.
_TREATMENT = re.compile(_DRUG.pattern + r"|\b(?:medic(?:ation|ine)s?|drugs?|agents?|therap(?:y|ies)|infusions?|nitrates?|\w*blockers?|"
                        r"inhibitors?|diuretics?|vasodilators?|anticoagula\w+|antiarrhythmics?)\b", re.I)
_HARM = (r"(?:profound|life-threatening|fatal\w*|lethal|dangerous\w*|catastroph\w*|toxic\w*|hypotensi\w+|shock|arrest|collapse|asystole|"
         r"deaths?|bleeding|h(?:a)?emorrhage|rupture|perforation|torsades?)")
_WARNS = re.compile(r"\b(?:produc\w+|caus\w+|precipitat\w+|provok\w+|lead(?:s|ing)? to|result(?:s|ing)? in|risks?(?: of)?) (?:\w+ ){0,3}?"
                    + _HARM + r"(?: \w+)?\b|\b(?:dangerous|hazardous|cautio(?:n|us|usly))\b", re.I)
# "Reduces the risk of death" is a benefit.
_SPARED = re.compile(r"\b(?:reduc\w+|lower\w*|decreas\w+|diminish\w*|less|prevent\w*|cut(?:s|ting)?) (?:\w+ ){0,3}?risks?(?: of (?:\w+ ){0,3}?" + _HARM + r")?\b|"
                     r"\brisks? of (?:\w+ ){0,3}?" + _HARM + r" (?:\w+ ){0,3}?(?:reduced|lower(?:ed)?|decreased|less)\b", re.I)
_WARNED = re.compile(r"\b(?:" + _HARM + r"|risk\w*|hazard\w*|cautio\w*|harm\w*|adverse|complicat\w*)\b", re.I)

# "In 1948 a diet of less than 200 mg was used" answers no question about today. A year in brackets only names a paper.
_ONCE = re.compile(r"\b(?:in|during|until|before)\s+(?:the\s+)?(?:(?:early|late|mid)[\s-]+)?1[89]\d\ds?\b|\b(?:historically|formerly|in the past(?!\s+(?:\w+\s+)?(?:decade|year|month|week|day)))\b", re.I)
_DATED = re.compile(r"\b1[89]\d\ds?\b|\b(?:histor\w+|formerly|former|past|once|originally|earlier|older|century)\b", re.I)


def _figures(text):
    """Number words as figures, so that "three months" and "3 months" meet, and where each of them now stands."""
    out, last, at = [], 0, set()
    for m in _SPELLED.finditer(text):
        if m["part"]:
            words = re.sub(r"[\s-]+", "-", m["part"].casefold())
            put = next(v for k, v in _PARTS.items() if k in words) + "%"
        elif m["hour"]:
            put = "0.5"
        elif m["a"] or m["a2"]:
            put = "1"
        else:
            count = 100 * _WORDS.get(m["hundred"].casefold(), 1) if m["hundred"] else 0
            count += sum(_WORDS[w] for w in re.split(r"[\s-]+", (m["small"] or m["rest"] or "").casefold()) if w)
            put = str(count) + (".5" if m["half"] else "")
        space = " " if m[0][0].isspace() else ""
        out += [text[last:m.start()], space]
        at.add(sum(map(len, out)))
        out.append(put)
        last = m.end()
    return "".join(out) + text[last:], at


def figures(text):
    """The text with its number words as figures."""
    return _figures(text)[0]


def frequencies(text):
    """[(start, end, times a day, whether it is joined to a unit)] of a text whose numbers are figures."""
    found = []
    for pattern in _OFTEN:
        for m in pattern.finditer(text):
            if any(m.start() < end and start < m.end() for start, end, *_ in found):
                continue
            held = m.groupdict()
            if held.get("short"):
                rates = [_SHORT[held["short"].casefold().replace(".", "")]]
            else:
                numbers = [float(held[k]) for k in ("n", "n2") if held.get(k)]
                numbers = numbers or [2.0 if held.get("other") else {"twice": 2.0, "thrice": 3.0}.get((held.get("times") or "").casefold(), 1.0)]
                days = _DAYS[_period(held.get("each") or held["every"])]
                rates = [n / days if held.get("each") else 1 / (n * days) for n in numbers if n]
            found += [(m.start(), m.end(), rate, bool(held.get("rate"))) for rate in rates]
    return sorted(found)


def _period(word):
    word = word.casefold()
    if word.startswith("annual"):
        return "year"
    return next(name for name, starts in (("min", "mi"), ("month", "mo"), ("morning", "morn"), ("hour", "h"), ("day", "d"), ("night", "n"),
                                          ("evening", "e"), ("week", "w"), ("year", "y")) if word.startswith(starts))


def _same_rate(a, b):
    return abs(a - b) <= 0.1 * max(a, b)


def _base(unit):
    """"mg/kg" as its mg and what it is per."""
    first, *rest = unit.split("/")
    return first, frozenset(rest)


def _pers(text, at):
    """What the unit that ends at this place is per, and where that ends."""
    by, named = set(), _NAMED.match(text, at)
    if named and _PER.match(text, named.end()):
        at = named.end()
    while True:
        m = _BSA.match(text, at) or _PER.match(text, at) or _RAISED_PER.match(text, at) or _HOURLY.match(text, at)
        if not m:
            return by, at
        held = m.groupdict()
        if m.re is _HOURLY:
            by.add("h")
        elif m.re is _RAISED_PER:
            by.add("m2" if held["by"] == "m" else held["by"])
        elif m.re is _PER:
            by.add(m.lastgroup)
        at = m.end()


_LISTED = re.compile(r"[\s,(]*(?:(?:" + "|".join(p for _, p in _UNITS) + r")[\s,)]*)?(?:(?:to|or|and)\s*|[\u2013-]\s*)*[<>\u2264\u2265]?\s*")
_TIMES = {"seconds": 1, "minutes": 60, "hours": 3600, "days": 86400, "weeks": 604800, "months": 2629800, "years": 31557600}


def read(text):
    """Every number of a text as a Quantity, and every frequency in it."""
    text, spelled = _figures(text)
    found, often, names = [], frequencies(text), [(m.start(), m[0].casefold()) for m in _DRUG.finditer(text)]
    for match in _VALUE.finditer(text):
        rest = text[match.end():]
        after = _AFTER.match(rest)
        unit = next((name for n, (name, _) in enumerate(_UNITS) if after and after[f"u{n}"]), None)
        by, end = _pers(text, match.end() + after.end()) if unit else (set(), match.end())
        before, behind = _BEFORE.search(text[max(0, match.start() - 40):match.start()]), _BEHIND.match(rest)
        way = next((w for m in (before, behind) if m for w in ("up", "down") if m[w]), None)
        near = re.split(r"[.;:,()|\n]|^\s*of\b", rest, maxsplit=1)[0].casefold()           # "one of the leads" counts no leads
        of = frozenset(w[:6].rstrip("s") for w in re.findall(r"[a-z]+", near)[:3] if len(w) > 2 and w not in _LITTLE)
        joined = re.match(r"\s+(?:of\s+)?", text[end:])
        drug = next((name for at, name in names if joined and at == end + joined.end()), None) or next(
            (name for at, name in reversed(names) if at < match.start()), None)
        # The two of "two times a day" is no value. It is compared as a frequency.
        word = match.start(1) in spelled and not any(start <= match.start() < stop for start, stop, *_ in often)
        found.append([Quantity(match[1].replace(",", ""), unit, way, frozenset(by), None, False, word, of, drug),
                      match.start(), match.end(), end])
    # A frequency belongs to the last dose before it. One that comes first belongs to the only dose there is.
    doses = [i for i, (q, *_) in enumerate(found) if q.unit not in _TIMES and not any(s <= found[i][1] < e for s, e, *_ in often)]
    for k in range(len(doses) - 1, -1, -1):
        i = doses[k]
        q, _, number_end, end = found[i]
        following = found[doses[k + 1]] if k + 1 < len(doses) else None
        stop = following[1] if following else len(text)
        said = next((o for o in often if number_end <= o[0] < stop and not re.search(r"[.;]\s", text[number_end:o[0]])), None)
        if said:
            found[i][0] = q._replace(often=said[2], rate=said[3] and said[0] <= end + 1)
        elif following and _LISTED.fullmatch(text, number_end, stop):
            found[i][0] = q._replace(often=following[0].often, rate=following[0].rate)
        elif len(doses) == 1 and often:
            found[i][0] = q._replace(often=often[-1][2])
    return [q for q, *_ in found], [rate for _, _, rate, _ in often]


def quantities(text):
    """Every number as (value, unit or None, "up", "down" or None)."""
    return [q[:3] for q in read(text)[0]]


def sentence(passage, span):
    """The whole sentences, or the table rows, that the evidence stands in."""
    ends = [m.end() for m in re.finditer(r"[.!?][\"\u201d)\]]*\s+(?=[A-Z(\u2022])|\n", passage)]
    start = max([e for e in ends if e <= span[0]], default=0)
    return passage[start:min([e for e in ends if e >= span[1]], default=len(passage))]


def _missing(q, held, evidence):
    """Whether a number that the claim writes as a word is another number in the evidence. Figures are compared before."""
    value = float(q.value)
    if q.unit == "%":                                # "a third of" and 35% are the same statement
        shares = [float_or(h.value) for h in held if h.unit == "%"]
        return bool(shares) and not any(isinstance(s, float) and abs(s - value) <= 3 for s in shares)
    if q.unit in _TIMES:
        spans = [float_or(h.value) * _TIMES[h.unit] for h in held if h.unit in _TIMES and isinstance(float_or(h.value), float)]
        one = value == 1 and re.search(rf"\b(?:an?|the first|each|every|per)\s+{q.unit[:-1]}\b", evidence, re.I)
        return not one and not any(_same_rate(value * _TIMES[q.unit], span) for span in spans)
    if q.unit:
        return True
    return any(q.of & h.of for h in held)             # "two leads" of a passage that says three


def values(claim, evidence, around="", passage=""):
    """A value whose unit, "per", frequency or direction is not the evidence's. around may supply a table's unit."""
    (claimed, claim_rates), (held, held_rates) = read(claim), read(evidence)
    for q in claimed:
        value, unit, way = q[:3]
        same = [h for h in held if float_or(h.value) == float_or(value)]
        if not same:
            if q.spelled and _missing(q, held, evidence):
                return "a number in text is missing from its evidence"
            continue                             # one in figures is refused before this check
        if unit:
            base, inside = _base(unit)
            by = inside | q.by
            named = [h for h in same if h.unit and _base(h.unit)[0] == base]
            bare = [h for h in same if h.unit is None]
            above = _headed(around + " " + evidence, base) if bare and not named else []
            if not named and not above:
                return "a value has another unit than its evidence"
            fits = [h for h in named if _base(h.unit)[1] | h.by == by]
            if named and not fits or above and by not in above:
                return "a value is per kilogram, per area or per time in one of claim and evidence, and not in the other"
            same = fits or bare
            if all(h.rate for h in same) and not claim_rates:
                return "a rate for each day, week or year has lost its period"
        same = [h for h in same if h.drug and h.drug == q.drug] or same      # 25 mg of one is not 25 mg of the next
        if q.often and all(h.often for h in same) and not any(_same_rate(q.often, h.often) for h in same):
            return "a value is given at another frequency than in its evidence"
        ways = {h.way for h in same}
        if way and ways and way not in ways and None not in ways:
            return "a limit is turned round"
        if way is None and ways and None not in ways and _limit(claim, value) is False:
            return "a limit is given as an exact value"
    # A frequency can also stand without a dose, as in "repeat it every 2 years".
    allowed = held_rates or (read(" ".join((around, passage)))[1] if claim_rates else [])
    if any(not any(_same_rate(rate, other) for other in allowed) for rate in claim_rates):
        return "how often is not what its evidence says"
    return None


def _headed(text, base):
    """What a unit that stands without a number, as in a table's heading, is per there."""
    return [_base(name)[1] | _pers(text, m.end())[0] for m in _HEADING.finditer(text)
            for n, (name, _) in enumerate(_UNITS) if m[f"h{n}"] and _base(name)[0] == base]


_HEADING = re.compile(r"(?<![A-Za-z/])(?:" + "|".join(f"(?P<h{n}>{pattern})" for n, (_, pattern) in enumerate(_UNITS)) + ")")


def float_or(value):
    try:
        return float(value)
    except ValueError:
        return value


def _limit(claim, value):
    """False where the claim says the value outright, as in "is 40%". True where it calls it a limit in other words."""
    if re.search(r"\b(?:cut-?off|threshold|limit|criteri\w+|target|goal|begin\w*|start\w*|range|between|from|to|least|most|minimum|maximum|"
                 r"severe|significant|defin\w+|diagnos\w+)\b", claim, re.I):
        return True
    return not re.search(rf"\b(?:is|are|was|equals|of|exactly)\s+{re.escape(value)}", claim)


_LITTLE = set("the and that this with from for are was were been being have has had but its their any all which who when than then "
              "only also such into may can will should must could would does did done very more most less patients patient".split())

_HELPS = "is|are|was|were|be|been|did|does|do|has|have|had|can|could|may|might|should|would|will|must"


_LEAD = re.compile(r"(^|[.;\n]\s*)((?:for|in|among) (?:\w+ )?(?:patients?|those|people|persons?|adults?|children|women|men)\b[^,.;:()\n]*),", re.I)
_SAID = re.compile(r"\b(?:is|are|was|were|did|does|do|has|have|had|can|could|may|might|should|would|will|must)\b(?!\s+(?:not|never|been)\b)", re.I)
_WHEN = set("when where while until unless because if".split())
# A name of several words, where no word before the last can be a verb and nothing but the name follows.
_NEED = re.compile(r"\bwithout the need (?:for|of) ((?:(?![\w-]*(?:s|ed)\b)[\w-]+ ){0,4}[\w-]+)(?=\s*(?:[.,;:()]|$|(?:" + "|".join(sorted(_WHEN)) + r")\b))", re.I)


def denied(text):
    """(words that a "not" just before them denies, words that stand without one), by their first six letters.

    After "did not" or "is not" the whole clause is denied, and its words can change places ("X did not improve Y",
    "Y was not better with X"). So only the words next to that "not" count, and the rest of its clause is left open.
    """
    no, yes = set(), set()
    text = re.sub(r"\((?:\d|[a-z])\)\s*", "", text)                # the "(1)" of a list is no bracket
    # "For patients with a valve, amber is not advised" is one clause. With "and violet is advised" it is not said of which.
    text = _LEAD.sub(lambda m: m[0] if _SAID.search(re.split(r"[.;\n]", text[m.end():])[0]) else m[1] + m[2], text)
    # "Without the need for confirmatory tissue biopsy" denies each word of the name, and not only the two that come first.
    text = _NEED.sub(lambda m: ", ".join(f"without {word}" for word in m[1].split()), text)
    text = re.sub(r"\bnot unrelated\b", "related", text, flags=re.I)
    text = re.sub(r"\bnot (?:caused by|(?:due|related|attributable) to)\b", "unrelated to", text, flags=re.I)
    # "No enhancement or mid-wall enhancement" denies the first kind and gives a second.
    text = re.sub(r"\bno (\w+) or (?=(?:\w+[\s-]){1,2}\1\b)", r"no \1, ", text, flags=re.I)
    for clause in re.split(r"[.;:,()\n]|\b(?:but|whereas|although|while)\b", text, flags=re.I):
        since, noun, open_ = 9, False, re.search(rf"\b(?:{_HELPS})\s+(?:not|never)\b|\bcannot\b|n[\u2019']t\b", clause, re.I)
        for word in re.findall(r"[a-z\u2019']+", clause.casefold()):
            if word in ("not", "never", "cannot", "without", "no", "nor", "absence", "lack", "lacks", "lacked", "lacking", "unrelated", "ruled") or word.endswith(("n't", "n\u2019t")):
                since, noun = 0, word in ("without", "no")
                continue
            if word in _WHEN and since and noun:
                since = max(since, 2)            # "without a biopsy when applied well" denies no applying
            if len(word) > 2 and word not in _LITTLE:
                since += 1
                if since <= 2 or not open_:
                    (no if since <= 2 else yes).add(word[:6])
    return no, yes


def _clause(evidence, whole):
    """The part of the sentence that the evidence stands in: "bed rest was used in 1948, but amber is given today" has two."""
    at = whole.find(evidence)
    if at < 0:
        return whole
    first = re.match(r"\W*(?:although|though|while|whereas)\b[^,;]*,", whole, re.I)
    cuts = [first.end()] if first else []
    cuts += [m.start() for m in re.finditer(r";|\b(?:but|whereas|however|while)\b", whole, re.I) if m.start() > 0]
    start = max([c for c in cuts if c <= at], default=0)
    return whole[start:min([c for c in cuts if c >= at + len(evidence)], default=len(whole))]


_CHOICE = re.compile(r"\beither\b([^.;]*)\bor\b((?:(?!\b(?:is|are|was|were|be|should|may|can|has|have)\b)[^.;,])*)", re.I)
# An "or" with a verb on each side joins two statements, and not two sides of one.
_VERB = r"\b(?:is|are|was|were|be|should|must|has|have|had)\b"
_JOINED = re.compile(rf"^(?!.*{_VERB}.*\bor\b.*{_VERB}).*\bor\b", re.I | re.S)
# "Operate if A is 5 or less or B is over 9" joins two conditions of one statement.
_IF = re.compile(r"\b(?:if|when)\b[^.;,]*\bor\b(?! (?:less|more|greater|higher|lower|above|below|fewer|over|under)\b)"
                 r"(?![^.;]*\b(?:was|were|has|have|had|may|might|could)\b)", re.I)
_OPTION = re.compile(r"\b(?:options?|choices?|alternatives?|one of|can|may|could|also)\b", re.I)


def _starts(text):
    """The words of a text by their first letters, so that surgery meets surgical."""
    return {w[:4] for w in re.findall(r"[a-z]{3,}|\d+", text.casefold()) if w not in ("the", "for", "and", "with", "either")}


def _optional(claim, sides):
    """Whether the claim itself gives a side as one of several. "Amber is advised; surgery may be studied" does not."""
    clauses = [c for c in re.split(r"[;,.]|\b(?:and|but|while|whereas|although)\b", claim, flags=re.I) if c.strip()]
    meets = [c for c in clauses if any(_starts(side) & _starts(c) for side in sides)]
    return bool(_OPTION.search(claim)) and all(_OPTION.search(c) or not re.search(_VERB, c, re.I) for c in meets)


def statement(claim, evidence, before):
    """Evidence that states nothing: a bare name, or labels of a flowchart, whose arrows the text does not have."""
    if len(re.findall(r"[^\W_]+", evidence)) < 2:
        return "evidence is a bare name: quote the words that say what the claim says"
    if "In the figure:" in evidence or re.search(r"In the figure:\s*[^\n]*$", before):
        return "the labels of a flowchart do not say how they belong together: use a sentence"
    choice = _CHOICE.search(evidence)
    # "With either a count of 5 or less or a span over 9" gives two limits. "Either amber or surgery" gives two treatments, and no "if"
    # makes conditions of them. Both limits have to stand in the claim's own "if".
    limits = choice and re.search(r"\b(?:with|if|when|where|for|has|have)\s+$", evidence[:choice.start()], re.I) and all(re.search(r"\d", side) for side in choice.groups())
    condition = _IF.search(claim) if limits else None
    said = claim if _CHOICE.search(claim) or _JOINED.search(claim) else claim[condition.start():] if condition else ""
    if choice and not _optional(claim, choice.groups()) and not (said and all(_starts(side) & _starts(said) or not _starts(side) for side in choice.groups())):
        return 'evidence gives a choice ("either ... or") and text only one side of it: name both'
    return None


_POINTS = re.compile(r"\b(?:by|with|during|after|from|on|through|without|(?:response|due|owing) to) ((?:this|that|these|those|such) (?:latter )?"
                     r"(?:intervention|man(?:o)?euver|procedure|drug|agent|medication|therapy|treatment|test|measure|technique|approach|strategy|device)s?)\b", re.I)


_EFFECT = re.compile(r"\b(?:chang|affect|alter|influenc|improv|worsen|help|caus|treat|prevent|act|work)\w*\b", re.I)


def pointer(question, claim, passage, span):
    """"Both are softer with this intervention": the claim names the one of the question, and its sentence names it nowhere.

    In a passage on two interventions the nearer one is meant, and a small model takes the one that it was asked about.
    Where nothing stands before "with this", the sentence before says which.
    """
    evidence, whole = passage[slice(*span)], sentence(passage, span)
    found = _POINTS.search(evidence)
    if not found:
        return None
    start = max(0, passage.find(whole))
    lead, held = passage[start:span[0] + found.start()], _starts(whole)
    if len(_starts(lead)) < 2 and passage[:start].strip():
        held |= _starts(sentence(passage, (len(passage[:start].rstrip()) - 1,) * 2))
    # What it does is no name for it: "reduces" for a sentence that says softer is checked elsewhere.
    named = [_starts(_EFFECT.sub(" ", _FALL.sub(" ", _RISE.sub(" ", text)))) for text in (claim, question)]
    asked = named[0] & named[1] - held - {word[:4] for word in _LITTLE}
    return f'evidence says "{found[1]}" and does not name it: quote the words that do' if asked else None


_HEDGES = set("usually often generally typically become becomes becoming much change changes changed effect also during make makes made get gets getting cause causes".split())


def _covers(text, asked):
    """The words of the text beyond those asked for, or None where it does not name all of them. HCM names a "hypertrophic ... cardiomyopathy"."""
    said, held = [w for w in re.findall(r"[A-Za-z]{3,}", text) if w.casefold() not in _LITTLE | _HEDGES], set()
    beyond = set()
    for word in said:
        if word.isupper() and len(word) < 6:
            places = [i for i, w in enumerate(asked) if w[0] in word.casefold()]
            first = next((i for i in places if asked[i][0] == word[0].casefold()), None)
            if first is not None and places[-1] > first:
                held |= set(asked[first:places[-1] + 1])
                continue
        if not _RISE.fullmatch(word) and not _FALL.fullmatch(word):
            (held if word[:6].casefold() in asked else beyond).add(word[:6].casefold())
    return beyond if held >= set(asked) else None


def opposed(question, claims):
    """The places of two claims that answer the whole question in opposite directions: one says louder and one says softer."""
    asked = [w[:6] for w in re.findall(r"[a-z]{3,}", question.casefold()) if w not in _LITTLE | _HEDGES | {"how", "why", "what", "does"}]
    ways = [(bool(_RISE.search(c)), bool(_FALL.search(c)), _covers(c, asked)) if not _NOT.search(c) else (0, 0, None) for c in claims]
    for i, (up, down, more) in enumerate(ways):
        for k in range(i + 1, len(ways)):
            other_up, other_down, other = ways[k]
            # A word that only one of them has can say when it holds, or of what. One such word is allowed, and two are not.
            if (len(set(asked)) > 1 and more is not None and other is not None and up != down and other_up != other_down and up == other_down
                    and min(len(more), len(other)) == 0 and max(len(more), len(other)) <= 1):
                return i, k
    return ()


_ASKS = re.compile(r"\bhow many\b|\b(?:what|which) (?:is|are|was|were) (?:the )?normal\b[^?]*\b(?:pressures?|values?|ranges?|rates?|levels?|"
                   r"areas?|volumes?|intervals?|durations?|counts?)\b", re.I)


def valueless(question, claims):
    """A question for a number, and an answer that has none."""
    return bool(_ASKS.search(question)) and not any(re.search(r"\d", figures(c)) or re.search(r"\b(?:no|none|zero|single|both)\b", c, re.I) for c in claims)


def meaning(claim, evidence, whole):
    """A claim that says the opposite of its sentence: advice for and against, a dropped or added "not", up and down."""
    claim, evidence, whole = (_PROVISO.sub(" ", text) for text in (claim, evidence, whole))
    if _OPEN.search(evidence) and not _OPEN.search(claim):
        # What is open there may not be settled here. The claim can still be about what the decision rests on.
        settled = "evidence leaves open whether to do it and text does not: keep both sides, or say what the choice depends on"
        rest = _OPEN.sub(" ", evidence)
        if {m[0][:4].casefold() for m in _ACTS.finditer(claim)} - {m[0][:4].casefold() for m in _ACTS.finditer(rest)} or any(
                p.search(claim) and not p.search(rest) for p in (_FOR, _AGAINST)):
            return settled
        # "Testing is reasonable when the use of amber is uncertain" advises the test. "Amber is advised" settles it.
        of = re.findall(r"[a-z]{3,}", evidence[_OPEN.search(evidence).end():].casefold())[:1]
        main = re.sub(r"\b(?:when|if|where|while)\b[^,.;]*", " ", claim, flags=re.I)
        if of and of[0][:6] in main.casefold() and not re.search(r"\bdeci[ds]", main, re.I) and (_FOR.search(main) or _AGAINST.search(main)):
            return settled
    claim, evidence, whole = (_OPEN.sub(" decide on ", text) for text in (claim, evidence, whole))
    if _RULED.search(claim) and _RULED.search(evidence):
        claim, evidence, whole = (_RULED.sub(" ruled ", text) for text in (claim, evidence, whole))
    first = re.search(r"\b(?:after|following|upon|with) (?:the )?exclusion of\b", evidence, re.I)
    if first and not _NOT.search(claim):
        return f'evidence says "{first[0]}" and text does not: keep that condition, or quote only the part that is used'
    for pattern, words in _LIMITS:
        claim, evidence, whole = (pattern.sub(words, text) for text in (claim, evidence, whole))
    # A sentence can advise one thing and warn of another. Then only the quoted part says which of them is claimed.
    advice = evidence if _AGAINST.search(whole) and _FOR.search(_AGAINST.sub(" ", whole)) else whole
    if _AGAINST.search(advice) and not _AGAINST.search(claim) and _FOR.search(_AGAINST.sub(" ", claim)) and not _NOT.search(claim):
        return "advice against is given as advice for"
    if _AGAINST.search(claim) and _FOR.search(advice) and not _NOT.search(advice):
        return "advice for is given as advice against"
    if bool(_NOT.search(claim)) != bool(_NOT.search(evidence)):
        # The evidence may stop just short of its "not", and a claim may put "avoid" for a fact without one.
        said = _NOT.search(evidence)
        if said:
            return f'evidence says "{said[0]}" and text does not: keep that condition or negation, or quote only the part that is used'
        if not _NOT.search(whole):
            return "text has a negation that its evidence does not"
    warns = _WARNS.search(_SPARED.sub(" ", evidence))
    if warns and _TREATMENT.search(evidence) and not _WARNED.search(claim) and not _NOT.search(claim):
        return f'evidence warns of "{warns[0]}" and text does not: keep the warning, or quote only the part that is used'
    once = _ONCE.search(_clause(evidence, whole))
    if once and not _DATED.search(claim):
        return f'evidence tells what was done "{once[0]}" and text does not: say when it was, or use a part about the present'
    if not _NOT.search(evidence):
        near = whole[max(0, whole.find(evidence) - 40):max(0, whole.find(evidence))] if evidence in whole else ""
        if re.search(r"\b(?:not|no|never|without|cannot|avoid(?:ing)?)\W+(?:\w+\W+){0,3}$", near, re.I) and not _NOT.search(claim):
            return "the evidence leaves out the negation before it"
    (not_there, there), (not_here, here) = denied(evidence), denied(claim)
    if (not_there - there) & (here - not_here) or (there - not_there) & (not_here - here):
        return "what is denied is not the same in claim and evidence"
    up, down = bool(_RISE.search(claim)), bool(_FALL.search(claim))
    if up != down and not _NOT.search(evidence):
        other_up, other_down = bool(_RISE.search(evidence)), bool(_FALL.search(evidence))
        good, bad = (bool(p.search(claim)) - bool(p.search(evidence)) for p in (_BETTER, _WORSE))
        if other_up != other_down and up == other_down and not (good and good == -bad):
            return "a rise is given as a fall, or a fall as a rise"
    return None


def _names(text):
    return {m[0].casefold() for m in _DRUG.finditer(text)}


def _held(name, names):
    alike = next((group for group in _ALIKE if name in group), {name})
    return bool(alike & names) or name in _CLASS and any(other.endswith(name) for other in names)


def drugs(claim, evidence, passage):
    """A medicine that the claim names and its own passage does not, or that takes the place of the evidence's own.

    Whole names are compared: "norepinephrine" holds the letters of another medicine.
    """
    claimed, near, held = _names(claim), _names(evidence), _names(passage)
    for name in claimed:
        if not _held(name, held):
            return "a medicine in the claim is not in its passage"
        if not _held(name, near) and any(not _held(other, claimed) for other in near):
            return "the evidence is about another medicine"
    return None


_STUDY = re.compile(r"\b([A-Z][A-Z0-9]{2,}(?:[ \u2010-\u2013-](?:[A-Z][A-Z0-9]*|[0-9]+)\b)*)[\s-]+(?:trials?|stud(?:y|ies)|registry)\b")


def names_study(name, text):
    """Whether the text has this very name, also as LANTERN HF or LANTERN-HF 9. LANTERN-HF9 does not name LANTERN-HF."""
    parts = re.findall(r"[A-Za-z]+|\d+", name)
    return bool(re.search(r"(?<![A-Za-z0-9])(?i:" + r"\W{0,3}".join(map(re.escape, parts)) + r")(?![A-Za-z0-9]|[-\u2010-\u2013][A-Z0-9])", text))


# What reads as a trial: LANTERN-HF, HARBOR 2, or a long name after "in". NSTE-ACS and COVID-19 do not.
_TRIAL = re.compile(r"\b(?!N?STE|COVID|HF)(?:[A-Z]{4,}(?:[-\u2010-\u2013 ](?:[A-Z]{2,}|\d+)\b)+|(?<=\bin )[A-Z]{5,}\b)")


def study(claim, passage, span, heading=""):
    """A result given to a trial that its passage names only after it, or not at all: the figure is another trial's.

    The name may follow in the same clause, unless the clause has named a trial for the result by then.
    """
    whole = sentence(passage, span)
    start = passage.index(whole) if whole in passage else span[0]
    clause = _clause(passage[slice(*span)], whole)
    said = passage[start:span[1]]
    end = span[1] if _STUDY.search(said) or _TRIAL.search(said) else start + whole.find(clause) + len(clause)
    before = f"{heading} {passage[:end]}"
    if any(not names_study(m[1], before) for m in _STUDY.finditer(claim)):
        return "the evidence is not said to be about that trial"
    return None


def cells(line):
    """A row's cells. Only markdown's outer pipes are dropped: a bare closing pipe marks an empty last cell."""
    line = line.strip()
    if line.startswith("|"):
        line = line[1:].removesuffix("|")
    return [cell.strip() for cell in line.split("|")]


def first_value(lines):
    """Which line of a table is the first row that holds a value, or 0 where none does."""
    # A heading in capitals can name a "95% CI".
    capitals = lambda line: all(cell.upper() == cell and len(re.findall(r"[A-Z]", cell)) > 3 for cell in cells(line) if cell)
    return next((i for i, line in enumerate(lines) if i and any(re.search(r"\d", cell) for cell in cells(line)[1:]) and not capitals(line)), 0)


def heads(lines):
    """How many lines of a table stand above the first row that holds a value. At least the title and the line under it."""
    return max(2, min(first_value(lines), 6))


def contradiction(claim, evidence, passage, span, heading="", table=False):
    """The first reason to withhold this claim, or None."""
    whole = sentence(passage, span)
    empty = statement(claim, evidence, passage[:span[0]])
    if empty:
        return empty
    other = study(claim, passage, span, heading)
    if other:
        return other
    if table:
        # The units of a row stand above it. Its neighbors are other subjects, so only the quoted part speaks for it.
        lines = passage.split("\n")
        above = " ".join([*lines[:heads(lines)], heading])
        return values(claim, evidence, above, passage) or meaning(claim, evidence, evidence) or drugs(claim, evidence, f"{passage} {heading}")
    return values(claim, evidence, "", passage) or meaning(claim, evidence, whole) or drugs(claim, evidence, f"{passage} {heading}")
