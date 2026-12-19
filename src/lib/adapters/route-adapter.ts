import { placeKey, type TripPlace, type TripWeek } from '@/lib/adapters/trip-adapter';
import { APP_ROUTER } from '@/lib/constants';
import type { Trip, TripStop } from '@/lib/interfaces/recorrido';

// Algunos países se cargaron en inglés o sin tilde
const COUNTRY_NAMES: Record<string, string> = {
  'New Zealand': 'Nueva Zelanda',
  Japon: 'Japón',
  Corea: 'Corea del Sur',
  'Korea del Sur': 'Corea del Sur',
  'South Korea': 'Corea del Sur',
};

export type RouteStop = {
  id: string;
  city: string;
  country: string;
  /** ISO, sólo fecha */
  date: string | null;
  text: string;
  photo: string | null;
  mapsUrl: string | null;
  coordinates: [longitude: number, latitude: number];
  /** El lugar de los artículos que le corresponde, si se vinculó en el backend */
  placeId: number | null;
  /** Las semanas del viaje que cuentan esta parada */
  weeks: Pick<TripWeek, 'title' | 'href'>[];
  /** Los textos de "más acá en el tiempo" que pasaron acá */
  memories: PlaceText[];
};

/** Un escrito fuera de las semanas que pasó en algún lugar del recorrido */
export type PlaceText = {
  title: string;
  href: string;
  places: Pick<TripPlace, 'id' | 'name'>[];
};

/** Un tramo: las paradas seguidas en un mismo país */
export type RouteLeg = {
  country: string;
  from: string | null;
  to: string | null;
  stops: RouteStop[];
};

export type Route = {
  legs: RouteLeg[];
  stops: RouteStop[];
  countries: number;
  /** Kilómetros, redondeados */
  distance: number;
  since: string | null;
};

const countryName = (country: string) => COUNTRY_NAMES[country.trim()] ?? country.trim();

/**
 * La fecha de llegada se guarda como la medianoche del lugar donde la cargué (de UTC-3 a UTC+9),
 * así que el día es la medianoche UTC más cercana.
 */
export function arrivalDay(value: TripStop['arrivalDate']): string | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  const DAY = 86_400_000;
  return new Date(Math.round(time / DAY) * DAY).toISOString().slice(0, 10);
}

/**
 * La parada de un lugar a la que ya había llegado en `until`; si llegué más de una vez, la última.
 * Sin `until`, la última de todas. Una parada vinculada en el backend se reconoce por el id del lugar
 * (Tahawai es Katikati); las demás, por el nombre.
 */
export function stopOf(
  stops: RouteStop[],
  place: Pick<TripPlace, 'id' | 'name'>,
  until?: string | null
) {
  const key = placeKey(place.name);
  return stops
    .filter((stop) =>
      stop.placeId != null ? stop.placeId === place.id : placeKey(stop.city) === key
    )
    .filter((stop) => !until || (stop.date && stop.date <= until))
    .at(-1);
}

function weeksByStop(stops: RouteStop[], weeks: TripWeek[]) {
  const found = new Map<string, RouteStop['weeks']>();
  for (const week of weeks) {
    if (!week.to) continue;
    const seen = new Set<string>();
    for (const place of week.places) {
      const stop = stopOf(stops, place, week.to);
      if (!stop || seen.has(stop.id)) continue;
      seen.add(stop.id);
      found.set(stop.id, [...(found.get(stop.id) ?? []), { title: week.title, href: week.href }]);
    }
  }
  return found;
}

/** Cada lugar de la semana con el link a su parada en el recorrido, si la tiene */
export function linkWeekPlaces(week: TripWeek, stops: RouteStop[]): TripWeek {
  return {
    ...week,
    places: week.places.map((place) => {
      const stop = week.to ? stopOf(stops, place, week.to) : undefined;
      return { ...place, href: stop ? APP_ROUTER.TRIP_STOP(stop.id) : null };
    }),
  };
}

export function adaptRoute(
  trip: Trip | null | undefined,
  weeks: TripWeek[],
  texts: PlaceText[] = []
): Route {
  const stops: RouteStop[] = [...(trip?.stops ?? [])]
    .sort((a, b) => a.order - b.order)
    .map((stop) => ({
      id: stop.id,
      city: stop.city.trim(),
      country: countryName(stop.country),
      date: arrivalDay(stop.arrivalDate),
      text: stop.description?.trim() ?? '',
      photo: stop.stopImage || null,
      mapsUrl: stop.googleMapsUrl || null,
      coordinates: [stop.longitude, stop.latitude],
      placeId: stop.geolocationId ?? null,
      weeks: [],
      memories: [],
    }));

  const found = weeksByStop(stops, weeks);
  for (const stop of stops) stop.weeks = found.get(stop.id) ?? [];
  for (const text of texts) {
    for (const place of text.places) stopOf(stops, place)?.memories.push(text);
  }

  const legs: RouteLeg[] = [];
  for (const stop of stops) {
    const last = legs.at(-1);
    if (last && last.country === stop.country) {
      last.stops.push(stop);
      last.to = stop.date ?? last.to;
    } else {
      legs.push({ country: stop.country, from: stop.date, to: stop.date, stops: [stop] });
    }
  }

  return {
    legs,
    stops,
    countries: new Set(stops.map((stop) => stop.country)).size,
    distance: Math.round(trip?.totalDistance ?? 0),
    since: stops[0]?.date ?? null,
  };
}
