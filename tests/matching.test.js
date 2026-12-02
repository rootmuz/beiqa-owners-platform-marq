import { describe, it, expect } from 'vitest';
import { compareProperties } from '../src/matching/index.js';

// Ubicación común para todos los casos.
const LOCATION = { lat: 19.427, lng: -99.1676, locationPrecision: 'exact' };

const office = (overrides = {}) => ({
  type: 'office',
  ...LOCATION,
  address: 'Av. Reforma 222',
  areaM2: 500,
  priceMonthly: 200000,
  currency: 'MXN',
  ...overrides,
});

const addressReason = (result) => result.reasons.find((reason) => reason.signal === 'address');

describe('compareProperties: casos difíciles', () => {
  it('otra unidad del mismo edificio', () => {
    const owner = { rfc: 'ABC010101XYZ' };
    const result = compareProperties(
      office({ unitId: 'Piso 3', owner }),
      office({ unitId: 'Piso 5', owner }),
    );

    expect(result.decision).toBe('distinct');
    expect(result.score).toBe(0);
  });

  it('misma ubicación y solo uno tiene unitId', () => {
    const result = compareProperties(
      { type: 'warehouse', ...LOCATION, unitId: 'Bodega 4' },
      { type: 'warehouse', ...LOCATION },
    );

    expect(result.score).toBeLessThan(60);
    expect(result.decision).toBe('review');
  });

  describe('limitación conocida: dirección escrita distinto', () => {
    const candidate = { address: 'Av. Reforma 222' };
    const existing = { address: 'Avenida Paseo de la Reforma 222' };

    it('con el mismo RFC queda en revisión, sin puntos por dirección', () => {
      const owner = { rfc: 'ABC010101XYZ' };
      const result = compareProperties(
        office({ ...candidate, owner }),
        office({ ...existing, owner }),
      );

      expect(result.decision).toBe('review');
      expect(addressReason(result).points).toBe(0);
    });

    it('sin owner se considera nuevo', () => {
      // Limitación conocida: la similitud de texto no reconoce la dirección; se resolvería con
      // libpostal (Anexo B). No cambiar esta expectativa sin aprobar antes un cambio a D-010.
      const result = compareProperties(office(candidate), office(existing));

      expect(result.decision).toBe('new');
      expect(result.score).toBe(50);
    });
  });
});
