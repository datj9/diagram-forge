import { inflateSync } from 'node:zlib';

function readObjects(bytes) {
  const source = bytes.toString('latin1');
  return new Map([...source.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)].map(([, id, body]) => {
    const streamAt = body.indexOf('stream\n');
    if (streamAt < 0) return [id, { dictionary: body, content: '' }];
    const raw = Buffer.from(body.slice(streamAt + 7, body.lastIndexOf('\nendstream')), 'latin1');
    const dictionary = body.slice(0, streamAt);
    return [id, { dictionary, content: (dictionary.includes('/FlateDecode') ? inflateSync(raw) : raw).toString('latin1') }];
  }));
}

const decodeUtf16 = hex => Buffer.from(hex.replaceAll(' ', ''), 'hex').swap16().toString('utf16le');

function readCharacterMap(cmap) {
  const entries = [...cmap.matchAll(/<([0-9a-f]{4})> <[0-9a-f]{4}> \[([^\]]*)\]/g)];
  return new Map(entries.flatMap(([, first, list]) => [...list.matchAll(/<([0-9a-f ]*)>/g)]
    .map(([, hex], index) => [parseInt(first, 16) + index, decodeUtf16(hex)])));
}

/** Text objects of a one-page PDF written by pdfkit, decoded through each font's ToUnicode map as a viewer does. */
export function readPdf(bytes) {
  const objects = readObjects(bytes);
  const dictionaries = [...objects.values()].map(object => object.dictionary);
  const page = dictionaries.find(dictionary => dictionary.includes('/Type /Page\n'));
  const resources = objects.get(page.match(/\/Resources (\d+) 0 R/)[1]).dictionary;
  const fontMaps = new Map([...resources.matchAll(/\/(F\d+) (\d+) 0 R/g)].map(([, name, id]) => {
    const [, cmapId] = objects.get(id).dictionary.match(/\/ToUnicode (\d+) 0 R/);
    return [name, readCharacterMap(objects.get(cmapId).content)];
  }));
  const { content } = objects.get(page.match(/\/Contents (\d+) 0 R/)[1]);
  const texts = [...content.matchAll(/BT\n([\s\S]*?)ET/g)].map(([, block]) => {
    const characters = fontMaps.get(block.match(/\/(F\d+) /)[1]);
    return [...block.matchAll(/<([0-9a-f]+)>/g)].flatMap(([, hex]) => hex.match(/.{4}/g)).map(glyph => characters.get(parseInt(glyph, 16))).join('');
  });
  return { texts, content, dictionaries, mediaBox: page.match(/\/MediaBox \[([^\]]*)\]/)[1].split(' ').map(Number) };
}
