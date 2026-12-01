import { describe, expect, it } from 'vitest';
import {
  erInnenforDatoGrenser,
  formaterLokalDatoYYYYMMDD,
  hentDatoGrenser,
  leggTilKalendermånederMedMånedsslutt,
  osloDato,
} from './dates.js';

describe('datoer for tilgangsskjemaet', () => {
  it('bruker Oslo-dato rundt midnatt selv når UTC-datoen avviker', () => {
    expect(formaterLokalDatoYYYYMMDD(osloDato(new Date('2026-01-30T22:59:59Z')))).toBe('2026-01-30');
    expect(formaterLokalDatoYYYYMMDD(osloDato(new Date('2026-01-30T23:00:00Z')))).toBe('2026-01-31');
  });

  it('legger til tre kalendermåneder og avkorter ved månedsslutt', () => {
    const january31 = new Date(2026, 0, 31, 12);
    expect(formaterLokalDatoYYYYMMDD(leggTilKalendermånederMedMånedsslutt(january31, 3))).toBe('2026-04-30');

    const leapJanuary31 = new Date(2024, 0, 31, 12);
    expect(formaterLokalDatoYYYYMMDD(leggTilKalendermånederMedMånedsslutt(leapJanuary31, 1))).toBe('2024-02-29');
  });

  it('formaterer den lokale kalenderdagen uten UTC-drift', () => {
    const localDate = new Date(2026, 2, 1, 0, 5);
    expect(formaterLokalDatoYYYYMMDD(localDate)).toBe('2026-03-01');
  });

  it('flytter begge datogrensene ved Oslo-midnatt og månedsskifte', () => {
    const before = hentDatoGrenser(new Date('2026-01-31T22:59:59Z'));
    const after = hentDatoGrenser(new Date('2026-01-31T23:00:00Z'));
    const february1 = new Date(2026, 1, 1, 0);
    const april30 = new Date(2026, 3, 30, 23, 59);
    const may1 = new Date(2026, 4, 1, 12);

    expect(erInnenforDatoGrenser(february1, before)).toBe(true);
    expect(erInnenforDatoGrenser(february1, after)).toBe(false);
    expect(erInnenforDatoGrenser(april30, before)).toBe(true);
    expect(erInnenforDatoGrenser(may1, before)).toBe(false);
    expect(erInnenforDatoGrenser(may1, after)).toBe(true);
  });

  it('avviser manglende eller uleselig dato uten å bruke et tidligere valg', () => {
    const bounds = hentDatoGrenser(new Date('2026-01-31T12:00:00Z'));
    expect(erInnenforDatoGrenser(undefined, bounds)).toBe(false);
    expect(erInnenforDatoGrenser(new Date(Number.NaN), bounds)).toBe(false);
  });
});
