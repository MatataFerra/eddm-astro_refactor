import { getContentNavigate } from '@/lib/api/get-content-navigate';
import { getArticleContentFromNotion } from '@/lib/api/get-notion-content';
import { mapLimited } from '@/lib/async';
import { APP_ROUTER } from '@/lib/constants';
import { adaptWeekPlaces } from '@/lib/adapters/trip-adapter';
import type { PlaceText } from '@/lib/adapters/route-adapter';
import type { Article } from '@/lib/interfaces/articles';
import type { ContentBySlug, ContentNavigate } from '@/lib/interfaces/share';

/** Los textos de "más acá en el tiempo" con sus lugares, para ubicarlos en el recorrido */
export async function getFurtherTexts(): Promise<PlaceText[]> {
  const entries = await getContentNavigate<ContentNavigate[]>('further');
  const sorted = [...(entries?.data ?? [])].sort((a, b) => (a.order || 0) - (b.order || 0));

  const texts = await mapLimited(sorted, 3, async (entry) => {
    const content = await getArticleContentFromNotion<ContentBySlug<Article>>({
      query: entry.slug,
    });
    return {
      title: entry.title,
      href: APP_ROUTER.FURTHER_TIME_ARTICLE(entry.slug),
      places: adaptWeekPlaces(content?.data?.geolocations ?? null),
    };
  });

  return texts.filter((text) => text.places.length > 0);
}
