export const DOC_MIX = `Rose Garden
Safety Data Sheet
SECTION 1: Identification
Product name: Rose Garden [EN]
Product form: Mixture
UFI: abcd-1234-efgh-5678
1.3 Details of the supplier
-
Tel +31 123
Acme Fragrances BV
SECTION 2: Hazards
Allergenic fragrances > 0.01 %: 0,5839 TERPINOLENE.
0,2 Linalool
not a number line
SECTION 3: Composition
Name Product identifier % Classification
Linalool CAS-No.: 78-70-6 1 - < 5 % H317
Geraniol 106-24-1 2%, Citronellol 106-22-9 1%
SECTION 4: First aid
Relative density: 0,985
Odour: rosy floral.
IFRA Class
1 Products applied to the lips. : 0,5 %
4 Fine fragrance
: 2,3 %
Please note
INGREDIENT NAME CAS NUMBER
LIMONENE:138-86-37705-14-85989-27-5:27.00
LINALOOL:78-70-6:-
These values are fine
METHYLEUGENOL 93-15-2 :0.3530 %
51st amendment`;

export const DOC_IFRA = `Linalool
IFRA Certificate
Category 4: 1.5 %
Category 5A no restriction
Category 6 prohibited
Category 7A
0.8
Category 9 max 2%
Category 10A : 3
Category 11A acute toxicity 3%`;

export const DOC_SUBSTANCE = `SECTION 1
Trade name: Bergamot essential oil
CAS No.: 8007-75-8
IUPAC name: not available
Molecular formula: C10H18O
Density at 20 °C: 0,875
Substance type: mono-constituent
Supplier: Good Oils Ltd
SECTION 2
SECTION 3
3.1 Substances
Limonene 5989-27-5 30 - 40
Linalool 78-70-6 <= 20
SECTION 4`;

/** 1Doc table rows that exercise every allergen lookup path. */
export const DOC_TABLE = `Fragrance allergens
AMYL:-:1.5
AMYLCINNAMAL::2
MYSTERY:64-17-5:0.4
NOTHING:12-34-5:0.4
NOTHING::0.4
LIMONENE::0
LIMONENE::150
CITRAL:1-5392-40-5:3
CITRAL::1
IFRA standard
Allergenic fragrances > 0.01 %:
0,3 Geraniol`;

/** A page-one address block without a supplier label. */
export const DOC_ADDRESS = `Lovely Oil
Safety data sheet
Acme Perfumes
X
${'L'.repeat(90)}
Spoorstraat 57
Nederland
1234 AB Amsterdam
info@acme.nl`;

export const DOC_ADDRESS_BREAK = `Safety data sheet according to REACH
T +31 20 1234567`;

/** Section 3 table with a "%" header so bare numbers count, plus naming fallbacks. */
export const DOC_COMP = `Safety data sheet
SECTION 3: Composition
Name CAS Conc. (%)
Foo 78-70-6 1 - 5
Bar 5989-27-5 <= 20
Zero 106-24-1 0 - 0
Big 106-22-9 150 7
Word 5392-40-5 abc
Dhm 18479-58-8 3 - 4
Mystery thing 4567-89-9 2 - 3
No. 2345-67-7 2 - 3
Hydroxy-
thing name
3456-78-8 4 - 6
Cont 5989-
27-5 3 - 4
Isoeugenol CAS-No.: 5932-68-3; 97-54-1
1 - 5 %
Thing CAS-No.: 4567-89-9; 5932-68-3 2 - 3
Other CAS-No.: 12-34-0; 2345-67-7
3 - 4
Full text of H-statements
SECTION 4`;

export const DOC_SELF = `Safety data sheet
Elemi resinoid 8023-89-0 100%
Limonene 5989-27-5 1-2%
METHYLEUGENOL 93-15-2 :0 %
METHYLEUGENOL 12-34-5 :1 %
METHYLEUGENOL 8023-89-0 :1 %
LIMONENE NEW 4567-89-9 :1 %`;

export const DOC_DECLARED_OVER_COMP = `SECTION 3
Limonene 5989-27-5 1 - 5 %
Citral 5392-40-5 1 - 2 %
SECTION 4
Fragrance allergens
LIMONENE:138-86-3:5`;

export const DOC_SEC31 = `SECTION 1
Product name: Thing
SECTION 2
3.1 Substances
CAS: 12-34-5
CAS No: 54464-57-2
Name Product identifier
SECTION 4`;

export const DOC_CAS_EU = `SECTION 1
Product name: Thing
SECTION 2
CAS No. EU: 12-34-5
CAS No. EU: 64-17-5`;
