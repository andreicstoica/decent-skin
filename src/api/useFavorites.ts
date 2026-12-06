import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { readSkinStoreKey, writeSkinStoreKey } from "./skinStore";
import type { ProfileRecord } from "./useProfiles";
import { writeWorkflow, type WorkflowContext } from "./useWorkflow";
import { favoriteRecipeContext, resolveFavoriteRecipe } from "./favoriteRecipe";

export const MAX_FAVORITES = 5;

export interface Favorites {
  favoriteIds: string[];
  oneOffReturnId: string | null;
}

interface SelectProfileInput {
  record: ProfileRecord;
  returnToId?: string | null;
  recallFrom?: WorkflowContext;
}

const DEFAULT_FAVORITES: Favorites = { favoriteIds: [], oneOffReturnId: null };
const favoritesKey = ["favorites"] as const;
const favoritesScope = { id: "favorites" };

async function readFavorites(): Promise<Favorites> {
  const saved = await readSkinStoreKey("favorites");
  if (saved === undefined) return DEFAULT_FAVORITES;
  return { ...DEFAULT_FAVORITES, ...(saved as Partial<Favorites>) };
}

async function saveFavorites(favorites: Favorites) {
  await writeSkinStoreKey("favorites", favorites);
}

export function useFavorites(): Favorites {
  const { data } = useQuery({ queryKey: favoritesKey, queryFn: readFavorites });
  return data ?? DEFAULT_FAVORITES;
}

export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    scope: favoritesScope,
    mutationFn: async (profileId: string) => {
      const current = await readFavorites();
      const { favoriteIds } = current;
      if (favoriteIds.includes(profileId)) {
        await saveFavorites({ ...current, favoriteIds: favoriteIds.filter((id) => id !== profileId) });
        return;
      }
      if (favoriteIds.length >= MAX_FAVORITES) throw new Error("Maximum 5 favorites");
      await saveFavorites({ ...current, favoriteIds: [...favoriteIds, profileId] });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: favoritesKey }),
  });
}

export function useSelectProfile() {
  const client = useQueryClient();
  return useMutation({
    scope: favoritesScope,
    mutationFn: async ({ record, returnToId = null, recallFrom }: SelectProfileInput) => {
      const current = await readFavorites();
      const context = recallFrom
        ? await resolveFavoriteRecipe(record.profile, recallFrom)
        : favoriteRecipeContext(record.profile);
      // The workflow profile is also the copy Decaid attaches to the shot.
      await writeWorkflow({
        profile: record.profile,
        context,
      });
      if (current.oneOffReturnId !== returnToId) {
        await saveFavorites({ ...current, oneOffReturnId: returnToId });
      }
    },
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: ["workflow"] }),
      client.invalidateQueries({ queryKey: favoritesKey }),
    ]),
  });
}
