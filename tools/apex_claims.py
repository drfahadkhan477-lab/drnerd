"""Check a drafted claim against its own passage by rule: values, units, direction, negation, advice and drug names.

A small model can approve a claim that turns its source round. These checks do not ask it. They only ever withhold,
and pass nothing by themselves: a claim that clears them can still be wrong. No model, network or file access.
"""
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
    ("mm", r"(?:mm|millimet(?:er|re)s?)\b"), ("mL", r"(?:mL|millilit(?:er|re)s?)\b"), ("ms", r"(?:ms|msec|milliseconds?)\b"),
    ("bpm", r"(?:bpm\b|beats?\s?(?:/|per)\s?min(?:ute)?)"), ("seconds", r"(?:s|sec|seconds?)\b"),
    ("minutes", r"(?:min|minutes?)\b"), ("hours", r"(?:h|hr|hrs|hours?)\b"), ("days", r"days?\b"),
    ("weeks", r"(?:wk|weeks?)\b"), ("months", r"(?:mo|months?)\b"), ("years", r"(?:yr|yrs|years?)\b"),
)
# "a 24-hour stay", "24 to 48 hours", "40% to 49%": the unit may stand after the last figure of a range.
_AFTER = re.compile(r"[\s-]*(?:(?:to|or|and|[\u2013-])\s*[<>\u2264\u2265]?\s*\d[\d.,]*[\s-]*)?(?:" + "|".join(
    f"(?P<u{n}>{pattern})" for n, (_, pattern) in enumerate(_UNITS)) + ")")
_VALUE = re.compile(r"(?<![\w.,])[+\u2212-]?(\d+(?:[.,]\d+)*)")
_WORDS = dict(zip("one two three four five six seven eight nine ten eleven twelve".split(), "1 2 3 4 5 6 7 8 9 10 11 12".split()))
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
                   r"procainamide|lidocaine|mexiletine|disopyramide|propafenone|bivalirudin|argatroban|sacubitril)\b", re.I)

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


def _figures(text):
    """Number words as figures, so that "three months" and "3 months" meet."""
    return re.sub(r"\b(" + "|".join(_WORDS) + r")\b", lambda m: _WORDS[m[1].lower()], text, flags=re.I)


def quantities(text):
    """Every number as (value, unit or None, "up", "down" or None)."""
    text, found = _figures(text), []
    for match in _VALUE.finditer(text):
        rest = text[match.end():]
        after = _AFTER.match(rest)
        unit = next((name for n, (name, _) in enumerate(_UNITS) if after and after[f"u{n}"]), None)
        before, behind = _BEFORE.search(text[max(0, match.start() - 40):match.start()]), _BEHIND.match(rest)
        way = next((w for m in (before, behind) if m for w in ("up", "down") if m[w]), None)
        found.append((match[1].replace(",", ""), unit, way))
    return found


def sentence(passage, span):
    """The whole sentences, or the table rows, that the evidence stands in."""
    ends = [m.end() for m in re.finditer(r"[.!?][\"\u201d)\]]*\s+(?=[A-Z(\u2022])|\n", passage)]
    start = max([e for e in ends if e <= span[0]], default=0)
    return passage[start:min([e for e in ends if e >= span[1]], default=len(passage))]


def values(claim, evidence, around=""):
    """A value whose unit or direction is not the evidence's. around may supply a table's unit from its headings."""
    held = quantities(evidence)
    for value, unit, way in quantities(claim):
        same = [q for q in held if float_or(q[0]) == float_or(value)]
        if not same:
            continue                             # a figure absent from the evidence is refused before this check
        if unit:
            named = [q for q in same if q[1] == unit]
            bare = [q for q in same if q[1] is None]
            if not named and not (bare and any(re.search(p, around + " " + evidence) for u, p in _UNITS if u == unit)):
                return "a value has another unit than its evidence"
            same = named or bare
        ways = {q[2] for q in same}
        if way and ways and way not in ways and None not in ways:
            return "a limit is turned round"
        if way is None and ways and None not in ways and _limit(claim, value) is False:
            return "a limit is given as an exact value"
    return None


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


def denied(text):
    """(words that a "not" just before them denies, words that stand without one), by their first six letters.

    After "did not" or "is not" the whole clause is denied, and its words can change places ("X did not improve Y",
    "Y was not better with X"). So only the words next to that "not" count, and the rest of its clause is left open.
    """
    no, yes = set(), set()
    for clause in re.split(r"[.;:,()\n]|\b(?:but|whereas|although|while)\b", text, flags=re.I):
        since, open_ = 9, re.search(rf"\b(?:{_HELPS})\s+(?:not|never)\b|\bcannot\b|n[\u2019']t\b", clause, re.I)
        for word in re.findall(r"[a-z\u2019']+", clause.casefold()):
            if word in ("not", "never", "cannot", "without", "no", "nor", "absence", "lack", "lacks", "lacked", "lacking") or word.endswith(("n't", "n\u2019t")):
                since = 0
                continue
            if len(word) > 2 and word not in _LITTLE:
                since += 1
                if since <= 2 or not open_:
                    (no if since <= 2 else yes).add(word[:6])
    return no, yes


def meaning(claim, evidence, whole):
    """A claim that says the opposite of its sentence: advice for and against, a dropped or added "not", up and down."""
    claim, evidence, whole = (_PROVISO.sub(" ", text) for text in (claim, evidence, whole))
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


def drugs(claim, passage):
    """A medicine that the claim names and its own passage does not."""
    held = passage.casefold()
    for name in {m[0].casefold() for m in _DRUG.finditer(claim)}:
        if name.rstrip("s") not in held:
            return "a medicine in the claim is not in its passage"
    return None


def contradiction(claim, evidence, passage, span, heading="", table=False):
    """The first reason to withhold this claim, or None."""
    whole = sentence(passage, span)
    if table:
        # The units of a row stand above it. Its neighbors are other subjects, so only the quoted part speaks for it.
        above = " ".join([*passage.split("\n")[:2], heading])
        return values(claim, evidence, above) or meaning(claim, evidence, evidence) or drugs(claim, passage + heading)
    return values(claim, evidence) or meaning(claim, evidence, whole) or drugs(claim, passage + " " + heading)
