export interface DatoGrenser {
  iDag: Date;
  fraDato: Date;
  tilDato: Date;
}

function lokalDato(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 12);
}

export function osloDato(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Oslo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);

  return lokalDato(part('year'), part('month'), part('day'));
}

export function leggTilKalendermånederMedMånedsslutt(date: Date, months: number): Date {
  if (!Number.isInteger(months) || Number.isNaN(date.getTime())) {
    return new Date(Number.NaN);
  }

  const year = date.getFullYear();
  const month = date.getMonth() + months;
  const day = date.getDate();
  const lastDay = new Date(year, month + 1, 0).getDate();

  return new Date(year, month, Math.min(day, lastDay), 12);
}

export function hentDatoGrenser(now: Date = new Date()): DatoGrenser {
  const iDag = osloDato(now);
  const fraDato = new Date(iDag.getFullYear(), iDag.getMonth(), iDag.getDate() + 1, 12);

  return {
    iDag,
    fraDato,
    tilDato: leggTilKalendermånederMedMånedsslutt(iDag, 3),
  };
}

export function formaterLokalDatoYYYYMMDD(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function erInnenforDatoGrenser(date: Date | undefined, bounds: DatoGrenser): date is Date {
  const value = date ? formaterLokalDatoYYYYMMDD(date) : '';
  return (
    value !== '' &&
    value >= formaterLokalDatoYYYYMMDD(bounds.fraDato) &&
    value <= formaterLokalDatoYYYYMMDD(bounds.tilDato)
  );
}
