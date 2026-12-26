import test from 'node:test';
import assert from 'node:assert/strict';
import { render, validate } from '../../lib/forge.mjs';
import { linesOf, outsidePanel, overlaps, pairsOf, pathPoints, readModel, sceneOf, textBox, textsOf, touchesBox } from '../support/boxes.mjs';

const er = (cardinality, extra = {}) => ({ type: 'er', title: 'Data', entities: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], relations: [{ from: 'a', to: 'b', cardinality, ...extra }] });
const uml = (kind, extra = {}) => ({ type: 'class', title: 'Code', classes: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], relations: [{ from: 'a', to: 'b', kind, ...extra }] });
const c4 = (nodes, edges = [], level = 'container') => ({ type: 'c4', level, title: 'System', nodes, edges });
const cardsOf = scene => scene.elements.filter(({ kind, radius }) => kind === 'rect' && radius === 'card');
const pathsOf = scene => scene.elements.filter(({ kind }) => kind === 'path');
const ringsOf = scene => scene.elements.filter(({ kind }) => kind === 'circle');

test('crow foot ends match each cardinality', () => {
  const countsFor = cardinality => {
    const scene = sceneOf(er(cardinality));
    return { paths: pathsOf(scene).length - 1, rings: ringsOf(scene).length };
  };
  assert.deepEqual(countsFor('1:1'), { paths: 4, rings: 0 });
  assert.deepEqual(countsFor('1:N'), { paths: 3, rings: 0 });
  assert.deepEqual(countsFor('N:M'), { paths: 2, rings: 0 });
  assert.deepEqual(countsFor('0..1:0..N'), { paths: 2, rings: 2 });
  assert.deepEqual(countsFor('1..N:0..M'), { paths: 3, rings: 1 });
});

test('the foot sits on the many side and touches that box', () => {
  for (const [cardinality, manyIndex] of [['1:N', 1], ['N:1', 0]]) {
    const scene = sceneOf(er(cardinality));
    const feet = pathsOf(scene).map(pathPoints).filter(points => points.length === 3);
    assert.equal(feet.length, 1);
    const box = cardsOf(scene)[manyIndex];
    assert.ok(touchesBox(feet[0][0], box) && touchesBox(feet[0][2], box) && !touchesBox(feet[0][1], box));
  }
});

test('entity rows show key, name and type inside a box that contains them', () => {
  const scene = sceneOf(readModel('test/fixtures/er.json'));
  const boxes = cardsOf(scene);
  const rows = textsOf(scene).filter(({ y, size, anchor }) => y > 170 && size >= 11 && anchor !== 'middle').map(textBox);
  assert.ok(rows.length > 40);
  for (const row of rows) assert.ok(boxes.some(box => row.x >= box.x + 12 && row.x + row.width <= box.x + box.width - 12 && row.y >= box.y && row.y + row.height <= box.y + box.height), JSON.stringify(row));
  for (const [first, second] of pairsOf(rows)) assert.ok(!overlaps(first, second));
});

test('malformed er models give indexed errors', () => {
  const [entity, other] = er('1:1').entities;
  const withAttributes = attributes => ({ ...er('1:1'), entities: [{ ...entity, attributes }, other] });
  const cardinalityError = 'relations[0].cardinality must be two sides joined by ":", each 1, 0..1, N, 1..N or 0..N (for example "1:N").';
  const cases = [
    ...['1', '1:2', '1:N:1', undefined, 5, 'toString:1'].map(cardinality => [er(cardinality), cardinalityError]),
    [er('1:1', { to: 'x' }), 'relations[0].to references unknown id "x".'],
    [er('1:1', { label: {} }), 'relations[0].label must be text.'],
    [withAttributes('id'), 'entities[0].attributes must be an array.'],
    [withAttributes(['id']), 'entities[0].attributes[0] must be an object.'],
    [withAttributes([{ type: 'int' }]), 'entities[0].attributes[0] needs a name.'],
    [withAttributes([{ name: 'id', key: 'pk' }]), 'entities[0].attributes[0].key must be one of: PK, FK, UK.'],
    [withAttributes([{ name: 'id', type: [] }]), 'entities[0].attributes[0].type must be text.'],
    [withAttributes(Array.from({ length: 25 }, () => ({ name: 'x' }))), 'entities[0] supports at most 24 attributes, got 25.'],
    [{ ...er('1:1'), entities: Array.from({ length: 25 }, (_, id) => ({ id, label: 'x' })), relations: [] }, 'er supports at most 24 entities, got 25.'],
    [{ ...er('1:1'), relations: {} }, 'relations must be an array.'],
    [{ ...er('1:1'), entities: [entity, { ...other, id: 'a' }], relations: [] }, 'Duplicate id "a" at entities[1].']
  ];
  for (const [model, message] of cases) assert.deepEqual(validate(model), [message]);
});

test('er description names both cardinalities', () => {
  const model = er('1:0..N', { label: 'owns' });
  assert.equal(sceneOf(model).description, 'er diagram. Entities: Alpha; Beta. Relations: Alpha (exactly one) to Beta (zero or more): owns.');
});

test('uml ends follow the relation kind', () => {
  const shapeOf = kind => {
    const scene = sceneOf(uml(kind));
    const [line, end] = pathsOf(scene);
    const [alpha, beta] = cardsOf(scene);
    const tip = pathPoints(end)[kind === 'association' || kind === 'dependency' ? 1 : 0];
    return { dashed: Boolean(line.dash), fill: end.fill ?? null, points: pathPoints(end).length, at: touchesBox(tip, alpha) ? 'from' : touchesBox(tip, beta) ? 'to' : 'nowhere' };
  };
  assert.deepEqual(shapeOf('inheritance'), { dashed: false, fill: 'panel', points: 3, at: 'to' });
  assert.deepEqual(shapeOf('implementation'), { dashed: true, fill: 'panel', points: 3, at: 'to' });
  assert.deepEqual(shapeOf('composition'), { dashed: false, fill: 'muted', points: 4, at: 'from' });
  assert.deepEqual(shapeOf('aggregation'), { dashed: false, fill: 'panel', points: 4, at: 'from' });
  assert.deepEqual(shapeOf('association'), { dashed: false, fill: null, points: 3, at: 'to' });
  assert.deepEqual(shapeOf('dependency'), { dashed: true, fill: null, points: 3, at: 'to' });
});

test('parents are drawn above their children', () => {
  const [child, parent] = cardsOf(sceneOf(uml('inheritance')));
  assert.ok(parent.y + parent.height < child.y);
});

test('malformed class models give indexed errors', () => {
  const [first, second] = uml('association').classes;
  const withClass = extra => ({ ...uml('association'), classes: [{ ...first, ...extra }, second] });
  const cases = [
    [uml('extends'), 'relations[0].kind must be one of: inheritance, implementation, composition, aggregation, association, dependency.'],
    [uml('inheritance', { to: 'a' }), 'relations[0] cannot make a class its own parent.'],
    [withClass({ methods: 'run()' }), 'classes[0].methods must be an array.'],
    [withClass({ attributes: ['ok', 3] }), 'classes[0].attributes[1] must be a non-empty string.'],
    [withClass({ methods: Array(21).fill('+ run()') }), 'classes[0] supports at most 20 methods, got 21.'],
    [withClass({ stereotype: {} }), 'classes[0].stereotype must be text.']
  ];
  for (const [model, message] of cases) assert.deepEqual(validate(model), [message]);
  assert.deepEqual(validate(uml('association', { to: 'a' })), []);
});

test('class description reads relations as sentences', () => {
  const model = { ...uml('composition', { label: '1..*' }), classes: [{ id: 'a', label: 'Order', stereotype: 'entity', attributes: ['+ id'], methods: ['+ pay()'] }, { id: 'b', label: 'Line' }] };
  assert.equal(sceneOf(model).description, 'class diagram. Classes: Order [entity] (attributes + id; methods + pay()); Line. Relations: Order is composed of Line (1..*).');
});

test('a long member keeps its full text in an escaped title', () => {
  const member = `+ render(${'options: Partial<Options>, '.repeat(6)}): void`;
  const model = { ...uml('association'), classes: [{ id: 'a', label: 'A', methods: [member] }, { id: 'b', label: 'B' }] };
  assert.ok(render(model).includes(`<title>${member.replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</title>`));
});

const PEOPLE = [{ id: 'p', label: 'User', kind: 'person' }, { id: 's', label: 'Shop', kind: 'container', technology: 'Go', boundary: 'Store' }, { id: 'd', label: 'Orders', kind: 'database', boundary: 'Store' }];

test('a c4 boundary is a dashed box around exactly its members', () => {
  const scene = sceneOf(c4(PEOPLE, [{ from: 'p', to: 's' }, { from: 's', to: 'd' }]));
  const [boundary] = scene.elements.filter(({ dash }) => dash === '8 6');
  const [person, shop] = cardsOf(scene);
  const contains = box => box.x > boundary.x && box.y > boundary.y && box.x + box.width < boundary.x + boundary.width && box.y + box.height < boundary.y + boundary.height;
  assert.ok(contains(shop) && !overlaps(boundary, person));
  assert.ok(linesOf(scene).includes('Store') && linesOf(scene).includes('[Software System]'));
});

test('c4 arrows end on the box they point to', () => {
  const scene = sceneOf(c4(PEOPLE.slice(0, 2), [{ from: 'p', to: 's', label: 'Buys', technology: 'HTTPS' }]));
  const [arrow] = scene.elements.filter(element => element.arrow);
  const points = pathPoints(arrow);
  const [person, shop] = cardsOf(scene);
  assert.ok(touchesBox(points[0], person) && touchesBox(points.at(-1), shop));
  assert.ok(linesOf(scene).includes('[HTTPS]') && linesOf(scene).includes('[Container: Go]'));
});

test('malformed c4 models give indexed errors', () => {
  const kinds = 'person, system, container, component, database, external';
  const cases = [
    [c4(PEOPLE, [], 'code'), 'level must be one of: context, container, component.'],
    [c4([{ id: 'a', label: 'A' }]), `nodes[0].kind must be one of: ${kinds}.`],
    [c4([{ id: 'a', label: 'A', kind: 'system', boundary: 4 }]), 'nodes[0].boundary must be a non-empty string.'],
    [c4([{ id: 'a', label: 'A', kind: 'system', description: {} }]), 'nodes[0].description must be text.'],
    [c4(PEOPLE, [{ from: 'p', to: 'p' }]), 'edges[0] links "p" to itself; self-links are not supported.'],
    [c4(PEOPLE, [{ from: 'p', to: 's', technology: [] }]), 'edges[0].technology must be text.'],
    [{ ...c4(PEOPLE), nodes: null }, 'nodes must be an array.']
  ];
  for (const [model, message] of cases) assert.deepEqual(validate(model), [message]);
});

test('c4 description covers kind, technology, boundary and connections', () => {
  const { description } = sceneOf(c4(PEOPLE.slice(0, 2), [{ from: 'p', to: 's', label: 'Buys', technology: 'HTTPS' }]));
  assert.equal(description, 'c4 container diagram. Elements: User (person); Shop (container, Go, inside Store). Connections: User → Shop (Buys via HTTPS).');
});

test('examples and fixtures keep cards apart and everything inside the panel', () => {
  for (const type of ['er', 'class', 'c4']) {
    for (const file of [`examples/${type}.json`, `test/fixtures/${type}.json`]) {
      const scene = sceneOf(readModel(file));
      assert.deepEqual(outsidePanel(scene), [], file);
      for (const [first, second] of pairsOf(cardsOf(scene))) assert.ok(!overlaps(first, second), file);
    }
  }
});

test('one entity without relations renders', () => {
  assert.equal(cardsOf(sceneOf({ type: 'er', title: 'One', entities: [{ id: 'a', label: 'A' }] })).length, 1);
});
