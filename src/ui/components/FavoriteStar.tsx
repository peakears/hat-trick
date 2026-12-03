import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "react-native";
import type { Player, Team } from "../../domain";
import { isFavoritePlayer } from "../player/favorite-players";
import { favoritesFor, isFavorite } from "../team/favorites";
import { useSettings } from "../settings/settings-context";
import { useColors } from "../theme/theme";

/** A star that adds a team to the favourites, or removes it. */
export function FavoriteStar({ team, size = 22 }: { team: Team; size?: number }) {
  const colors = useColors();
  const { settings, toggleFavoriteTeam } = useSettings();
  const favorite = isFavorite(favoritesFor(team.league, settings.favoriteTeams), team.id);

  return (
    <Pressable
      onPress={() => toggleFavoriteTeam(team.league, team.id)}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={favorite ? `Remove ${team.name} from favourites` : `Add ${team.name} to favourites`}
      accessibilityState={{ selected: favorite }}
    >
      <Ionicons name={favorite ? "star" : "star-outline"} size={size} color={favorite ? colors.accent : colors.muted} />
    </Pressable>
  );
}

/** A star that adds a player to the favourite players (golf), or removes them. */
export function FavoritePlayerStar({ player, size = 22 }: { player: Player; size?: number }) {
  const colors = useColors();
  const { settings, toggleFavoritePlayer } = useSettings();
  const favorite = isFavoritePlayer(settings.favoritePlayers, player);

  return (
    <Pressable
      onPress={() => toggleFavoritePlayer(player)}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={favorite ? `Remove ${player.name} from favourites` : `Add ${player.name} to favourites`}
      accessibilityState={{ selected: favorite }}
    >
      <Ionicons name={favorite ? "star" : "star-outline"} size={size} color={favorite ? colors.accent : colors.muted} />
    </Pressable>
  );
}
