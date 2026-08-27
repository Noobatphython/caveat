"""
Build Caveat's bundled datasets from the published source spreadsheets.

Sources
  f_2022_24.xlsx  MHCLG, Statutory homelessness flows, England, Apr 2022 - Mar 2024
                  (reference year 2022-23, published October 2024)
  f_2023_25.xlsx  MHCLG, Statutory homelessness flows, England, Apr 2023 - Mar 2025
                  (reference year 2023-24, published 27 November 2025)
  lha.xlsx        Local Housing Allowance rates by Broad Rental Market Area, 2012 onwards

Everything written here is derived mechanically from those files. Nothing is invented.
Run:  python3 scripts/build_data.py
"""
import json
import math
import re
from pathlib import Path

import pandas as pd

HERE = Path(__file__).parent
OUT = HERE.parent / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)


def clean(v):
    """Excel cell -> int | None. '..' and '-' are suppression markers, not zeros."""
    if v is None:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    if isinstance(v, str):
        s = v.strip()
        if s in ("", "..", "-", ":", "n/a", "N/A"):
            return None
        s = s.replace(",", "")
        try:
            return int(round(float(s)))
        except ValueError:
            return None
    if isinstance(v, (int, float)):
        return int(round(v))
    return None


def clean_f(v):
    if v is None:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    if isinstance(v, str):
        s = v.strip().replace(",", "").replace("%", "")
        if s in ("", "..", "-", ":"):
            return None
        try:
            return float(s)
        except ValueError:
            return None
    if isinstance(v, (int, float)):
        return float(v)
    return None


# --------------------------------------------------------------------------
# Measures. Column indices are the F2 sheet layout, identical in both vintages.
# --------------------------------------------------------------------------
MEASURES = [
    dict(id="total_owed_duty", col=4, label="Households assessed as owed a duty",
         short="Owed a duty",
         definition="Households initially assessed as owed a homelessness duty in the reference "
                    "year whose case had routed to completion at the time of publication.",
         stage="assessment"),
    dict(id="prevention_owed", col=5, label="Owed a Prevention duty",
         short="Prevention owed",
         definition="Of those assessed, households threatened with homelessness within 56 days.",
         stage="assessment"),
    dict(id="relief_owed", col=6, label="Owed a Relief duty",
         short="Relief owed",
         definition="Of those assessed, households already homeless at the point of assessment.",
         stage="assessment"),
    dict(id="prevention_secured", col=8, label="Accommodation secured at end of Prevention duty",
         short="Prevention secured",
         definition="Households whose Prevention duty ended with accommodation secured for six "
                    "months or more.",
         stage="prevention"),
    dict(id="prevention_secured_prs", col=9, label="Prevention outcome, private rented sector",
         short="Prevention to PRS",
         definition="Of prevention outcomes, accommodation secured in the private rented sector "
                    "(self contained, HMO or lodging, not with family or friends).",
         stage="prevention"),
    dict(id="prevention_secured_social", col=10, label="Prevention outcome, council or registered provider",
         short="Prevention to social",
         definition="Of prevention outcomes, a council or registered provider tenancy.",
         stage="prevention"),
    dict(id="prevention_other_reason", col=15, label="Prevention duty ended for another reason",
         short="Prevention ended other",
         definition="Prevention duties that ended for a reason other than accommodation secured "
                    "or homelessness, including loss of contact and withdrawal.",
         stage="prevention"),
    dict(id="prevention_to_relief", col=16, label="Homeless at end of Prevention duty",
         short="Prevention failed",
         definition="Households that became homeless at the end of the Prevention duty and were "
                    "then owed a Relief duty.",
         stage="prevention"),
    dict(id="relief_secured", col=18, label="Accommodation secured at end of Relief duty",
         short="Relief secured",
         definition="Households whose Relief duty ended with accommodation secured for six months "
                    "or more.",
         stage="relief"),
    dict(id="relief_secured_prs", col=19, label="Relief outcome, private rented sector",
         short="Relief to PRS",
         definition="Of relief outcomes, accommodation secured in the private rented sector.",
         stage="relief"),
    dict(id="relief_secured_social", col=20, label="Relief outcome, council or registered provider",
         short="Relief to social",
         definition="Of relief outcomes, a council or registered provider tenancy.",
         stage="relief"),
    dict(id="relief_other_reason", col=25, label="Relief duty ended for another reason",
         short="Relief ended other",
         definition="Relief duties that ended for a reason other than accommodation secured or a "
                    "main duty decision.",
         stage="relief"),
    dict(id="relief_to_main", col=26, label="Homeless at end of Relief duty",
         short="Relief failed",
         definition="Households still homeless when the Relief duty ended, due a Main duty decision.",
         stage="relief"),
    dict(id="main_duty_accepted", col=28, label="Main duty acceptance",
         short="Main duty accepted",
         definition="Households assessed as unintentionally homeless and in priority need, so owed "
                    "the main housing duty.",
         stage="main"),
    dict(id="no_main_duty", col=30, label="No main duty owed",
         short="No main duty",
         definition="Households given a main duty decision that did not result in a main duty.",
         stage="main"),
    dict(id="no_priority_need", col=31, label="Homeless and no priority need",
         short="No priority need",
         definition="Of households not owed a main duty, those found homeless but not in priority need.",
         stage="main"),
    dict(id="intentionally_homeless", col=32, label="Intentionally homeless and priority need",
         short="Intentionally homeless",
         definition="Of households not owed a main duty, those found intentionally homeless while "
                    "in priority need.",
         stage="main"),
]

VINTAGES = [
    dict(id="2022-23", file="f_2022_24.xlsx",
         reference_year="April 2022 to March 2023",
         published="October 2024",
         release="Statutory homelessness flows, England, April 2022 to March 2024"),
    dict(id="2023-24", file="f_2023_25.xlsx",
         reference_year="April 2023 to March 2024",
         published="27 November 2025",
         release="Statutory homelessness flows, England, April 2023 to March 2025"),
]

AREA_TYPE = {
    "E92": "country",
    "E12": "region",
}


def area_type(code):
    return AREA_TYPE.get(code[:3], "local-authority")


def read_f2(path):
    """F2 -> {code: {name, values:{measure_id: n}}}"""
    d = pd.read_excel(path, sheet_name="F2", header=None)
    rows = {}
    for i in range(6, len(d)):
        code = d.iloc[i, 0]
        name = d.iloc[i, 1]
        if not isinstance(code, str) or not re.fullmatch(r"E\d{8}", code.strip()):
            continue
        code = code.strip()
        vals = {}
        for m in MEASURES:
            v = clean(d.iloc[i, m["col"]])
            if v is not None:
                vals[m["id"]] = v
        rows[code] = dict(name=str(name).strip(), values=vals)
    return rows


def read_f3(path):
    """F3 -> {code: {coverage, duties_reported, duties_included, prevention_omitted, relief_omitted}}"""
    d = pd.read_excel(path, sheet_name="F3", header=None)
    rows = {}
    for i in range(3, len(d)):
        code = d.iloc[i, 0]
        if not isinstance(code, str) or not re.fullmatch(r"E\d{8}", code.strip()):
            continue
        code = code.strip()
        rows[code] = dict(
            coverage=clean_f(d.iloc[i, 4]),
            duties_reported=clean(d.iloc[i, 5]),
            duties_included=clean(d.iloc[i, 6]),
            prevention_omitted=clean(d.iloc[i, 10]),
            relief_omitted=clean(d.iloc[i, 17]),
        )
    return rows


def read_f1_categories(path):
    """F1 row 2 holds the household-type category labels. Used to detect the rename."""
    d = pd.read_excel(path, sheet_name="F1", header=None)
    labels = []
    for v in d.iloc[2].tolist():
        if isinstance(v, str) and v.strip():
            labels.append(re.sub(r"\d+$", "", v.strip()).strip())
    return labels


def build_homelessness():
    areas = {}
    vintage_data = {}
    for v in VINTAGES:
        p = HERE / v["file"]
        f2 = read_f2(p)
        f3 = read_f3(p)
        for code, row in f2.items():
            if code not in areas:
                areas[code] = dict(code=code, name=row["name"], type=area_type(code))
        vintage_data[v["id"]] = dict(
            meta={k: v[k] for k in ("id", "reference_year", "published", "release")},
            values={c: r["values"] for c, r in f2.items()},
            coverage={c: f3.get(c, {}).get("coverage") for c in f2},
            omissions={c: dict(reported=f3.get(c, {}).get("duties_reported"),
                               included=f3.get(c, {}).get("duties_included"),
                               prevention_omitted=f3.get(c, {}).get("prevention_omitted"),
                               relief_omitted=f3.get(c, {}).get("relief_omitted"))
                       for c in f2},
            household_categories=read_f1_categories(p),
        )

    # region lookup for local authorities is not carried in F2; leave null rather than guess.
    ordered = sorted(areas.values(), key=lambda a: (a["type"] != "country", a["type"] != "region", a["name"]))

    return dict(
        id="homelessness",
        title="Statutory homelessness case flows, England",
        publisher="Ministry of Housing, Communities and Local Government",
        licence="Open Government Licence v3.0",
        url="https://www.gov.uk/government/collections/homelessness-statistics",
        accreditation="Accredited Official Statistics",
        unit="households",
        rounding=10,
        geography="England, 296 local authorities plus 9 regions and a national total",
        areas=ordered,
        measures=[{k: m[k] for k in ("id", "label", "short", "definition", "stage")} for m in MEASURES],
        vintages=vintage_data,
    )


def build_lha():
    d = pd.read_excel(HERE / "lha.xlsx", sheet_name=0, header=0)
    d.columns = [str(c).strip() for c in d.columns]
    d = d[d["country"] == "England"]
    d["year"] = pd.to_numeric(d["year"], errors="coerce")
    d["beds"] = pd.to_numeric(d["beds"], errors="coerce")
    d["lha"] = pd.to_numeric(d["lha"], errors="coerce")
    d = d.dropna(subset=["year", "beds", "lha"])
    d = d[(d["year"] >= 2012) & (d["beds"] <= 4)]

    brmas = {}
    for _, r in d.iterrows():
        bid = str(int(r["brma"]))
        if bid not in brmas:
            brmas[bid] = dict(code=bid, name=str(r["brma_name"]).strip(), type="brma")

    values = {}
    for _, r in d.iterrows():
        bid = str(int(r["brma"]))
        yr = str(int(r["year"]))
        bd = str(int(r["beds"]))
        values.setdefault(bid, {}).setdefault(yr, {})[bd] = round(float(r["lha"]), 2)

    years = sorted({str(int(y)) for y in d["year"].unique()})

    return dict(
        id="lha",
        title="Local Housing Allowance rates by Broad Rental Market Area, England",
        publisher="Valuation Office Agency / Department for Work and Pensions",
        licence="Open Government Licence v3.0",
        url="https://www.gov.uk/government/collections/local-housing-allowance-lha-rates",
        accreditation="Official Statistics",
        unit="pounds per week",
        rounding=0,
        geography="England, Broad Rental Market Areas",
        years=years,
        bedroom_categories=[
            dict(id="0", label="Shared accommodation rate"),
            dict(id="1", label="One bedroom"),
            dict(id="2", label="Two bedrooms"),
            dict(id="3", label="Three bedrooms"),
            dict(id="4", label="Four bedrooms"),
        ],
        areas=sorted(brmas.values(), key=lambda a: a["name"]),
        values=values,
    )


def build_caveats(homelessness):
    """Caveat rules. Every one is traceable to something the publisher states."""
    v22 = homelessness["vintages"]["2022-23"]["household_categories"]
    v23 = homelessness["vintages"]["2023-24"]["household_categories"]
    renamed = [dict(was=a, now=b) for a, b in zip(v22, v23) if a != b]

    return [
        dict(
            id="coverage",
            kind="coverage",
            severity="blocking",
            dataset="homelessness",
            title="Reported coverage varies by local authority",
            body="Table F3 of the release records, for each local authority, the share of "
                 "prevention and relief duties that made it into the flow statistics. Coverage "
                 "ranges widely. Counts from an authority reporting 60 per cent of its duties are "
                 "not comparable with counts from one reporting 98 per cent, and a ranking by raw "
                 "count will place low-coverage authorities too low.",
            source="Table F3, homelessness case flows release",
            threshold=0.85,
        ),
        dict(
            id="definitional_break",
            kind="comparability",
            severity="blocking",
            dataset="homelessness",
            title="Household categories were redefined between the two publications",
            body="The October 2024 release and the November 2025 release use different household "
                 "type categories. The labels changed and so did what they cover, so a like-for-like "
                 "comparison of these categories across the two vintages is not valid.",
            source="Table F1 column headings, both releases",
            changes=renamed,
        ),
        dict(
            id="routing",
            kind="basis",
            severity="advisory",
            dataset="homelessness",
            title="Only completed cases are counted",
            body="The starting number of households includes only cases that have routed to "
                 "completion. Cases still open when the release was compiled are absent, which "
                 "depresses the most recent reference year relative to earlier ones.",
            source="Table F1 note 1",
        ),
        dict(
            id="rounding",
            kind="precision",
            severity="advisory",
            dataset="homelessness",
            title="Figures are rounded to the nearest ten households",
            body="Differences smaller than ten households are inside the rounding and carry no "
                 "meaning. Totals may not equal the sum of their components.",
            source="Table F1 footer",
            grain=10,
        ),
        dict(
            id="suppression",
            kind="precision",
            severity="advisory",
            dataset="homelessness",
            title="Small values are suppressed",
            body="Cells shown as '..' in the source are suppressed rather than zero. Caveat "
                 "carries them as missing and will not treat them as zero in a sum.",
            source="Table F2 notes",
        ),
        dict(
            id="lha_freeze",
            kind="comparability",
            severity="blocking",
            dataset="lha",
            title="Local Housing Allowance rates were frozen in cash terms in several years",
            body="LHA rates are not re-set to a percentile of local rents every year. In frozen "
                 "years the published rate reflects an earlier rent distribution, not the current "
                 "one, so a year-on-year change is a policy decision rather than a movement in "
                 "market rents. Treat a flat rate as a freeze, not as stable rents.",
            source="Published LHA rate series, cash-terms movement between years",
        ),
    ]


def main():
    hom = build_homelessness()
    lha = build_lha()
    ta = build_temporary_accommodation()
    cav = build_caveats(hom) + [denominator_caveat(), currency_caveat()]

    (OUT / "homelessness.json").write_text(json.dumps(hom, separators=(",", ":")))
    (OUT / "lha.json").write_text(json.dumps(lha, separators=(",", ":")))
    (OUT / "caveats.json").write_text(json.dumps(cav, separators=(",", ":")))
    if ta:
        (OUT / "ta.json").write_text(json.dumps(ta, separators=(",", ":")))
        rated = [m["id"] for m in ta["measures"] if m["rate"]]
        print(f"temporary-accommodation: {len(ta['areas'])} areas, "
              f"{len(ta['measures'])} measures, {len(rated)} with a published rate")
        eng = ta["values"].get("E92000001", {})
        print(f"  England TA total {eng.get('ta_total')}, children {eng.get('children_in_ta')}, "
              f"per thousand {eng.get('ta_per_thousand')}")

    cov = [c for c in hom["vintages"]["2023-24"]["coverage"].values() if c]
    print(f"homelessness: {len(hom['areas'])} areas, {len(hom['measures'])} measures, "
          f"{len(hom['vintages'])} vintages")
    print(f"  coverage 2023-24: min {min(cov):.3f}  max {max(cov):.3f}  "
          f"below 0.85: {sum(1 for c in cov if c < 0.85)}")
    print(f"lha: {len(lha['areas'])} BRMAs, {len(lha['years'])} years")
    print(f"caveats: {len(cav)}")
    print("renamed categories:", json.dumps(cav[1]['changes'], indent=1))
    for f in sorted(OUT.iterdir()):
        print(f"  {f.name}  {f.stat().st_size/1024:.0f} KB")




# --------------------------------------------------------------------------
# Temporary accommodation, the current quarterly release.
#
# q_202603.xlsx is LibreOffice's conversion of the .ods published at
# https://www.gov.uk/government/statistics/statutory-homelessness-in-england-january-to-march-2026
# (Statutory Homelessness Detailed Local Authority Data, January to March 2026,
# first published 13 August 2026). The .ods is downloaded rather than vendored;
# see the README for the URL.
#
# This series carries a different trap from the flows tables. The publisher gives both a
# count and a rate per thousand households in the area. Ranking authorities by the count
# ranks them largely by how many households they contain.
# --------------------------------------------------------------------------

TA_MEASURES = [
    dict(id="ta_total", col=2, label="Households in temporary accommodation",
         short="In TA", rate_of=None, rate="ta_per_thousand",
         definition="Households in temporary accommodation arranged by the local authority "
                    "on the last day of the quarter."),
    dict(id="ta_per_thousand", col=4, label="Households in temporary accommodation per thousand",
         short="TA per 1,000", rate_of="ta_total", rate=None,
         definition="Households in temporary accommodation for every thousand households in "
                    "the area. The publisher's own rate, not one computed here."),
    dict(id="households_in_area", col=3, label="Households in the area (thousands)",
         short="Households", rate_of=None, rate=None,
         definition="Estimated households in the local authority area, in thousands. The "
                    "denominator behind every rate in this table."),
    dict(id="ta_with_children", col=5, label="Households in temporary accommodation with children",
         short="TA with children", rate_of=None, rate=None,
         definition="Of households in temporary accommodation, those with dependent children."),
    dict(id="children_in_ta", col=6, label="Children in temporary accommodation",
         short="Children in TA", rate_of=None, rate=None,
         definition="Dependent children living in temporary accommodation on the last day of "
                    "the quarter."),
    dict(id="ta_bed_and_breakfast", col=7, label="Households in bed and breakfast",
         short="In B&B", rate_of=None, rate=None,
         definition="Households in bed and breakfast accommodation, including shared annexes."),
    dict(id="ta_bb_children_6wk", col=9,
         label="Families in bed and breakfast beyond six weeks",
         short="B&B over 6 weeks", rate_of=None, rate=None,
         definition="Households with children resident in bed and breakfast for more than six "
                    "weeks. The statutory limit is six weeks, so this measure counts breaches."),
    dict(id="ta_nightly_paid", col=12, label="Households in nightly paid accommodation",
         short="Nightly paid", rate_of=None, rate=None,
         definition="Households in nightly paid, privately managed, self-contained accommodation."),
    dict(id="ta_hostels", col=14, label="Households in hostels and refuges",
         short="Hostels", rate_of=None, rate=None,
         definition="Households in hostels, reception centres, emergency units and refuges."),
    dict(id="ta_la_ha_stock", col=18, label="Households in council or housing association stock",
         short="Council or HA stock", rate_of=None, rate=None,
         definition="Households placed in local authority or housing association owned stock."),
    dict(id="ta_out_of_area", col=22, label="Households placed in another local authority",
         short="Placed out of area", rate_of=None, rate=None,
         definition="Households owed a temporary accommodation duty by this authority but "
                    "housed in a different one."),
    dict(id="ta_no_accommodation", col=23, label="Owed a duty with no accommodation secured",
         short="No accommodation", rate_of=None, rate=None,
         definition="Households owed a temporary accommodation duty for whom no accommodation "
                    "had been secured."),
]

A1_MEASURES = [
    dict(id="initial_assessments", col=2, label="Initial assessments", short="Assessments",
         rate_of=None, rate=None,
         definition="Households given an initial homelessness assessment during the quarter."),
    dict(id="owed_a_duty", col=3, label="Assessed as owed a prevention or relief duty",
         short="Owed a duty", rate_of=None, rate=None,
         definition="Households assessed during the quarter as owed a prevention or a relief duty."),
    dict(id="prevention_duty", col=4, label="Owed a prevention duty", short="Prevention",
         rate_of=None, rate="threatened_per_thousand",
         definition="Households threatened with homelessness within 56 days."),
    dict(id="relief_duty", col=6, label="Owed a relief duty", short="Relief",
         rate_of=None, rate="homeless_per_thousand",
         definition="Households already homeless at the point of assessment."),
    dict(id="threatened_per_thousand", col=11,
         label="Threatened with homelessness per thousand households", short="Threatened per 1,000",
         rate_of="prevention_duty", rate=None,
         definition="Households assessed as threatened with homelessness for every thousand "
                    "households in the area."),
    dict(id="homeless_per_thousand", col=12, label="Homeless per thousand households",
         short="Homeless per 1,000", rate_of="relief_duty", rate=None,
         definition="Households assessed as homeless for every thousand households in the area."),
]

QUARTER = dict(
    id="2026-Q1",
    reference_period="January to March 2026",
    published="13 August 2026",
    release="Statutory homelessness in England: January to March 2026",
    source_url="https://www.gov.uk/government/statistics/"
               "statutory-homelessness-in-england-january-to-march-2026",
    govuk_content_path="/government/statistics/"
                       "statutory-homelessness-in-england-january-to-march-2026",
)


def read_quarter_sheet(path, sheet, measures):
    d = pd.read_excel(path, sheet_name=sheet, header=None)
    rows = {}
    for i in range(6, len(d)):
        code = d.iloc[i, 0]
        name = d.iloc[i, 1]
        if not isinstance(code, str) or not re.fullmatch(r"E\d{8}", code.strip()):
            continue
        vals = {}
        for m in measures:
            raw = d.iloc[i, m["col"]]
            v = clean_f(raw) if ("per_thousand" in m["id"] or m["id"] == "households_in_area") else clean(raw)
            if v is not None:
                vals[m["id"]] = round(v, 3) if isinstance(v, float) else v
        rows[code] = dict(name=str(name).strip(), values=vals)
    return rows


def build_temporary_accommodation():
    path = HERE / "q_202603.xlsx"
    if not path.exists():
        print("q_202603.xlsx not present, skipping the temporary accommodation series.")
        return None

    ta = read_quarter_sheet(path, "TA1", TA_MEASURES)
    a1 = read_quarter_sheet(path, "A1", A1_MEASURES)

    areas = {}
    values = {}
    for code, row in {**a1, **ta}.items():
        areas[code] = dict(code=code, name=row["name"], type=area_type(code))
    for code in areas:
        merged = {}
        merged.update(a1.get(code, {}).get("values", {}))
        merged.update(ta.get(code, {}).get("values", {}))
        values[code] = merged

    return dict(
        id="temporary-accommodation",
        title="Households in temporary accommodation and homelessness assessments, England",
        publisher="Ministry of Housing, Communities and Local Government",
        licence="Open Government Licence v3.0",
        url=QUARTER["source_url"],
        accreditation="Accredited Official Statistics",
        unit="households",
        rounding=10,
        geography="England, local authorities plus regions and a national total",
        period=QUARTER,
        areas=sorted(areas.values(), key=lambda a: (a["type"] != "country", a["type"] != "region", a["name"])),
        measures=[{k: m[k] for k in ("id", "label", "short", "definition", "rate_of", "rate")}
                  for m in (TA_MEASURES + A1_MEASURES)],
        values=values,
    )


def denominator_caveat():
    return dict(
        id="denominator",
        kind="comparability",
        severity="blocking",
        dataset="temporary-accommodation",
        title="Counts and rates rank authorities differently",
        body="The publisher gives both a count and a rate per thousand households in the area. "
             "A ranking by the count is close to a ranking by how many households an authority "
             "contains, and puts large authorities at the top whatever their situation. Where a "
             "rate exists for a measure, rank on the rate and quote the count beside it.",
        source="Table TA1, columns for households in the area and per thousand",
    )


def currency_caveat():
    return dict(
        id="currency",
        kind="basis",
        severity="advisory",
        dataset="all",
        title="A figure from a superseded release is a figure that will mislead",
        body="These tables are a snapshot of what the publisher had released when this workbench "
             "was built. Statistical releases are revised and superseded. Call "
             "check_release_currency to ask gov.uk what the newest homelessness release is now, "
             "and say which release a figure came from whenever you publish it.",
        source="gov.uk content API, homelessness statistics collection",
    )


if __name__ == "__main__":
    main()
