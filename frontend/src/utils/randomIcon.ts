// utils/randomIcon.ts

// Adding a character? Also update the profiles.icon check constraint (new migration).
export const AVAILABLE_ICONS = [
  "dog",
  "water",
  "fire",
  "penguin",
  "christmas",
  "computer",
  "cat",
  "frog",
  "ghost",
  "robot",
  "octopus",
  "ufo",
  "panda",
  "dino",
  "shark",
  "unicorn",
  "bee",
  "cactus",
  "pizza",
  "astronaut",
  "owl",
  "turtle",
  "crab",
  "chick",
  "snowman",
  "mushroom",
  "donut",
  "wizard",
  "ninja",
  "volcano",
] as const;

/**
 * Limited editions sold in the character store (/characters). Never handed out
 * at random. The database decides who owns one: public.limited_characters.
 */
export const LIMITED_ICONS = [
  "starpilot",
  "lizard",
  "cargobot",
  "nebula",
  "smuggler",
  "archer",
  "blacksmith",
  "treant",
  "dragon",
  "king",
  "detective",
  "dj",
  "kite",
  "lemonade",
  "captain",
] as const;
export type LimitedIcon = (typeof LIMITED_ICONS)[number];

type BuiltInIcon = (typeof AVAILABLE_ICONS)[number] | LimitedIcon;

/** Made for one player on request: a file in the public `avatars` storage bucket. */
export type CustomIcon = `custom/${string}`;

export type IconType = BuiltInIcon | CustomIcon;

const isCustom = (icon: string): icon is CustomIcon => icon.startsWith("custom/");

export const getRandomIcon = (): IconType => {
  const randomIndex = Math.floor(Math.random() * AVAILABLE_ICONS.length);
  return AVAILABLE_ICONS[randomIndex];
};

export const getIconLabel = (icon: IconType): string => {
  if (isCustom(icon)) return "Custom avatar";
  const labels: Record<BuiltInIcon, string> = {
    dog: "Schnauzer",
    water: "Wave",
    fire: "Fire",
    penguin: "Penguin",
    christmas: "Christmas",
    computer: "Laptop",
    cat: "Cat",
    frog: "Frog",
    ghost: "Ghost",
    robot: "Robot",
    octopus: "Octopus",
    ufo: "UFO",
    panda: "Panda",
    dino: "Dino",
    shark: "Shark",
    unicorn: "Unicorn",
    bee: "Bee",
    cactus: "Cactus",
    pizza: "Pizza",
    astronaut: "Astronaut",
    owl: "Owl",
    turtle: "Turtle",
    crab: "Crab",
    chick: "Chick",
    snowman: "Snowman",
    mushroom: "Mushroom",
    donut: "Donut",
    wizard: "Wizard",
    ninja: "Ninja",
    volcano: "Volcano",
    starpilot: "Star Pilot",
    lizard: "Space Lizard",
    cargobot: "Cargo Bot",
    nebula: "Nebula Queen",
    smuggler: "Moon Smuggler",
    archer: "Elf Archer",
    blacksmith: "Dwarf Smith",
    treant: "Tree Giant",
    dragon: "Baby Dragon",
    king: "Cursed King",
    detective: "Fox Detective",
    dj: "DJ Mouse",
    kite: "Kite Bear",
    lemonade: "Lemonade Boss",
    captain: "Captain Raccoon",
  };
  return labels[icon] || icon;
};

export const ICON_SRC: Record<BuiltInIcon, string> = {
  dog: "/characters/dog.gif",
  water: "/characters/water.gif",
  fire: "/characters/fire.gif",
  penguin: "/characters/penguin.gif",
  christmas: "/characters/christmas.gif",
  computer: "/characters/computer.gif",
  cat: "/characters/cat.gif",
  frog: "/characters/frog.gif",
  ghost: "/characters/ghost.gif",
  robot: "/characters/robot.gif",
  octopus: "/characters/octopus.gif",
  ufo: "/characters/ufo.gif",
  panda: "/characters/panda.gif",
  dino: "/characters/dino.gif",
  shark: "/characters/shark.gif",
  unicorn: "/characters/unicorn.gif",
  bee: "/characters/bee.gif",
  cactus: "/characters/cactus.gif",
  pizza: "/characters/pizza.gif",
  astronaut: "/characters/astronaut.gif",
  owl: "/characters/owl.gif",
  turtle: "/characters/turtle.gif",
  crab: "/characters/crab.gif",
  chick: "/characters/chick.gif",
  snowman: "/characters/snowman.gif",
  mushroom: "/characters/mushroom.gif",
  donut: "/characters/donut.gif",
  wizard: "/characters/wizard.gif",
  ninja: "/characters/ninja.gif",
  volcano: "/characters/volcano.gif",
  starpilot: "/characters/starpilot.gif",
  lizard: "/characters/lizard.gif",
  cargobot: "/characters/cargobot.gif",
  nebula: "/characters/nebula.gif",
  smuggler: "/characters/smuggler.gif",
  archer: "/characters/archer.gif",
  blacksmith: "/characters/blacksmith.gif",
  treant: "/characters/treant.gif",
  dragon: "/characters/dragon.gif",
  king: "/characters/king.gif",
  detective: "/characters/detective.gif",
  dj: "/characters/dj.gif",
  kite: "/characters/kite.gif",
  lemonade: "/characters/lemonade.gif",
  captain: "/characters/captain.gif",
};

/** Picture for a character or custom avatar; undefined if this build doesn't know it. */
export const iconSrc = (icon: string): string | undefined =>
  isCustom(icon)
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${icon.slice("custom/".length)}`
    : ICON_SRC[icon as BuiltInIcon];
