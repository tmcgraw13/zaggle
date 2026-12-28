export interface Badge {
  icon: string;
  name: string;
  /** What its owner did: "Challenger: Challenged a..." */
  how: string;
}

/**
 * Badges the app knows how to draw. The database awards them (public.player_badges).
 * It also still awards game_room, which isn't drawn: the room battle count says more.
 */
export const BADGES: Record<string, Badge> = {
  challenger: {
    icon: "⚔️",
    name: "Challenger",
    how: "Challenged a friend to a word duel",
  },
};
