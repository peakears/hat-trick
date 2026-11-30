// NHL raw responses to domain types, one file per area. This file exports what mappers.ts used to export, no more.
export { savePctLabel } from "./common";
export { landingSpecialEvent, mapGame, mapSpecialEvents, mapStatus, mapTeam } from "./scores";
export {
  infractionLabel,
  mapBoxscoreSide,
  mapGameVideos,
  mapGoals,
  mapPenalties,
  mapThreeStars,
  nhlVideoUrl,
} from "./game";
export { mapStandings } from "./standings";
export { mapLeaders, mapSpotlight } from "./leaders";
export { mapClubStats, mapTeamSchedule } from "./team";
export { mapPlayerDetail, seasonLabel } from "./player";
export { goalTag, mapPlayByPlay } from "./plays";
