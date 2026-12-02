import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePubChemHit } from '@/lib/ai/pubchem';

const props = { PropertyTable: { Properties: [{ CID: 323, IUPACName: 'chromen-2-one', MolecularFormula: 'C9H6O2', MolecularWeight: 146.14 }] } };
const syn = { InformationList: { Information: [{ Synonym: ['2H-1-Benzopyran-2-one', '91-64-5', 'Coumarin'] }] } };

test('leest CAS, formule en molaire massa uit een PubChem-antwoord', () => {
  const hit = parsePubChemHit(props, syn);
  assert.equal(hit?.cas, '91-64-5');
  assert.equal(hit?.formula, 'C9H6O2');
  assert.equal(hit?.molWeight, 146.14);
  assert.equal(hit?.cid, 323);
});

test('geeft null zonder bruikbaar antwoord', () => {
  assert.equal(parsePubChemHit(null, syn), null);
  assert.equal(parsePubChemHit({ PropertyTable: { Properties: [] } }, syn), null);
});

test('laat CAS leeg als PubChem er geen heeft', () => {
  const hit = parsePubChemHit(props, { InformationList: { Information: [{ Synonym: ['geen nummer'] }] } });
  assert.equal(hit?.cas, null);
});
