export interface Player {
    username: string;
    score: number;
    hand: string[]; // Assuming hand is an array of strings
    word_history: string[]; // Assuming word_history is an array of strings
    isLeader: boolean;
    icon: string; // Assuming the icon property is passed as part of the player object
    words?: { word: string; points: number }[]; // same words, with what each one scored
    next?: string[]; // the letters that will be dealt next
    badges?: string[];
    combo?: number;
    max_combo?: number;
  }