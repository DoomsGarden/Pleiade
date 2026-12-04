// Match the native sector size and signed address range.
export const sectorMeters = 2 ** 32;
export const halfSectorMeters = sectorMeters / 2;
const minimumSector = -(2n ** 63n);
const maximumSector = -minimumSector - 1n;
const maximumLocal = halfSectorMeters - 2 ** -22;
const anchorMargin = 8192;
const zeroSector = [0n, 0n, 0n];
const zeroLocal = [0, 0, 0];

const vector = (values, valid) =>
    Array.isArray(values) && values.length === 3 &&
    valid(values[0]) && valid(values[1]) && valid(values[2]);
const boundedSector = value =>
    typeof value === 'bigint' && value >= minimumSector && value <= maximumSector;
const boundedLocal = value =>
    Number.isFinite(value) && value >= -halfSectorMeters && value < halfSectorMeters;

function split(metres) {
    if (boundedLocal(metres)) return [0n, metres];
    if (!Number.isFinite(metres)) throw new RangeError('Desplazamiento espacial no finito.');
    let sectors = Math.trunc(metres / sectorMeters);
    let local = metres - sectors * sectorMeters;
    if (local >= halfSectorMeters) {
        ++sectors;
        local -= sectorMeters;
    } else if (local < -halfSectorMeters) {
        --sectors;
        local += sectorMeters;
    }
    if (sectors < -(2 ** 63) || sectors >= 2 ** 63)
        throw new RangeError('Desplazamiento espacial fuera de rango.');
    return [BigInt(sectors), local];
}

export class SpacePosition {
    #sector;
    #local;

    constructor(sector = zeroSector, local = zeroLocal) {
        if (!vector(sector, boundedSector) || !vector(local, boundedLocal))
            throw new RangeError('Posición espacial fuera de rango.');
        this.#sector = [...sector];
        this.#local = [...local];
    }

    translated(metres) {
        if (!vector(metres, Number.isFinite)) throw new RangeError('Desplazamiento espacial inválido.');
        const sector = [], local = [];
        for (let axis = 0; axis < 3; axis++) {
            // Add sector addresses separately so a long move preserves the local offset.
            const [sectors, remainder] = split(metres[axis]);
            const [carry, offset] = split(this.#local[axis] + remainder);
            const shift = sectors === 0n ? carry : sectors + carry;
            sector.push(shift === 0n ? this.#sector[axis] : this.#sector[axis] + shift);
            local.push(offset);
        }
        return new SpacePosition(sector, local);
    }

    relativeTo(origin) {
        return this.#local.map((local, axis) => {
            const originLocal = origin.#local[axis];
            if (this.#sector[axis] === origin.#sector[axis]) return local - originLocal;
            const sectors = this.#sector[axis] - origin.#sector[axis];
            // Across a boundary, add the two small distances to the sector edge.
            if (sectors === 1n) return (halfSectorMeters - originLocal) + (local + halfSectorMeters);
            if (sectors === -1n) return -((halfSectorMeters - local) + (originLocal + halfSectorMeters));
            return Number(sectors) * sectorMeters + (local - originLocal);
        });
    }

    flightAltitudeLimit(requested) {
        const altitude = this.#local[1];
        if (this.#sector[1] !== maximumSector || altitude + requested <= maximumLocal) return requested;
        // Use the last representable local coordinate so rounding cannot enter a new sector.
        return Math.floor(maximumLocal - altitude);
    }

    toJSON() {
        return {sector: this.#sector.map(String), local: [...this.#local]};
    }
}

const origin = new SpacePosition();
const decimalSector = value =>
    typeof value === 'string' && value.length <= 20 && /^(?:0|-?[1-9][0-9]*)$/.test(value);

export function readFlightAnchor(data) {
    if (data === undefined) return origin;
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        !vector(data.sector, decimalSector) || !vector(data.local, boundedLocal))
        throw new RangeError('Ancla de vuelo inválida.');
    const sectors = data.sector.map(value => BigInt(value));
    if (!vector(sectors, boundedSector)) throw new RangeError('Sector del ancla de vuelo fuera de rango.');
    // Keep the local flight volume representable even at the global address limits.
    for (let axis = 0; axis < 3; axis++) {
        const tooLow = sectors[axis] === minimumSector && data.local[axis] < -halfSectorMeters + anchorMargin;
        const tooHigh = sectors[axis] === maximumSector && data.local[axis] >= halfSectorMeters - anchorMargin;
        if (tooLow || tooHigh)
            throw new RangeError('El ancla de vuelo no deja margen para la escena.');
    }
    return new SpacePosition(sectors, data.local);
}
