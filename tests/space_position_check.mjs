import assert from 'node:assert/strict';
import {SpacePosition, halfSectorMeters as half, readFlightAnchor, sectorMeters as size} from '../dist/space_position.js';

const lightYearMetres = 9460730472580800n;
const distantSector = 2500000n * lightYearMetres / BigInt(size);
const origin = new SpacePosition([distantSector, -distantSector, 0n], [half - 1/64, -half + 1/64, .015625]);
const moved = origin.translated([1/32, -1/32, .125]);
assert.deepEqual(moved.relativeTo(origin), [1/32, -1/32, .125]);
assert.deepEqual(origin.relativeTo(moved), [-1/32, 1/32, -.125]);
assert.deepEqual(moved.toJSON(), {
    sector: [String(distantSector + 1n), String(-distantSector - 1n), '0'],
    local: [-half + 1/64, half - 1/64, .140625],
});
assert.deepEqual(moved.translated([-1/32, 1/32, -.125]).toJSON(), origin.toJSON());

const longMove = new SpacePosition([0n, 0n, 0n], [.01, 0, 0]).translated([size * 2**60, 0, 0]);
assert.deepEqual(longMove.toJSON(), {sector: [String(2n**60n), '0', '0'], local: [.01, 0, 0]});
assert.equal(new SpacePosition().translated([half, -half, 0]).toJSON().sector[0], '1');
assert.equal(new SpacePosition().translated([half, -half, 0]).toJSON().sector[1], '0');
assert.throws(() => new SpacePosition().translated([Infinity, 0, 0]), RangeError);
assert.throws(() => new SpacePosition().translated([size * 2**63, 0, 0]), RangeError);

const minimum = '-9223372036854775808', maximum = '9223372036854775807';
const zero = {sector: ['0','0','0'], local: [0,0,0]};
assert.deepEqual(readFlightAnchor().toJSON(), zero);
assert.deepEqual(readFlightAnchor(JSON.parse(JSON.stringify(origin))).toJSON(), origin.toJSON());
const edge = readFlightAnchor({sector: [minimum,maximum,'0'], local: [-half+8192,half-8193,0]});
assert.deepEqual(edge.translated([-8192,8192,0]).relativeTo(edge), [-8192,8192,0]);
assert.throws(() => edge.translated([-8193,0,0]), RangeError);
assert.throws(() => edge.translated([0,8193,0]), RangeError);
const highestFlightAnchor = readFlightAnchor({sector: ['0',maximum,'0'], local: [0,half-8192-2**-22,0]});
assert.equal(highestFlightAnchor.flightAltitudeLimit(6000),6000);
assert.equal(highestFlightAnchor.flightAltitudeLimit(120000),8192);
assert.equal(highestFlightAnchor.translated([0,8192,0]).relativeTo(highestFlightAnchor)[1],8192);
assert.equal(edge.flightAltitudeLimit(120000),8192);
assert.equal(readFlightAnchor({sector: ['0',minimum,'0'], local: [0,-half+8192,0]}).flightAltitudeLimit(120000),120000);
const crossing = readFlightAnchor({sector: ['0',String(BigInt(maximum)-1n),'0'], local: [0,half-2,0]});
assert.equal(crossing.flightAltitudeLimit(120000),120000);
assert.deepEqual(crossing.translated([0,120000,0]).toJSON(), {sector: ['0',maximum,'0'], local: [0,-half+119998,0]});
for (const data of [
    null, [], {sector: [0,'0','0'], local: [0,0,0]},
    {sector: ['00','0','0'], local: [0,0,0]}, {sector: ['-0','0','0'], local: [0,0,0]},
    {sector: ['9223372036854775808','0','0'], local: [0,0,0]},
    {sector: ['-9223372036854775809','0','0'], local: [0,0,0]},
    {sector: ['9'.repeat(200),'0','0'], local: [0,0,0]},
    {sector: [minimum,maximum,'0'], local: [-half+8191,half-8193,0]},
    {sector: [minimum,maximum,'0'], local: [-half+8192,half-8192,0]},
    {sector: zero.sector, local: [half,0,0]}, {sector: zero.sector, local: [NaN,0,0]},
]) assert.throws(() => readFlightAnchor(data), RangeError);
console.log('PASS: signed sectors, reversible sub-metre crossing, long translations and representable flight ceilings.');
