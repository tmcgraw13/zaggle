// Real Zaggle characters from tools/character-art, rewritten as instructions for
// pixelart.ts. The AI copies their style, so keep them true to the originals.
import type { Drawing } from "./pixelart.ts";

export const EXAMPLES: { description: string; name: string; story: string; drawing: Drawing }[] = [
  {
    description: "an orange cat",
    name: "Cat",
    story: "Tracks a laser dot along the floor, then goes wide-eyed.",
    drawing: {
      palette: ["o F59331", "d C9641A", "c FFE9CC", "p FF7FA5", "g D8F05A", "r FF0000", "m B3203A"],
      parts: [
        { name: "head", draw: ["poly o 4,3 4,14 13,8", "ellipse o 3 7 28 27", "px p 6,7 6,8 7,8 6,9 7,9 8,9", "rect d 15 7 15 11", "rect d 12 8 12 10", "rect d 4 17 6 17", "rect d 4 20 6 20", "ellipse c 10 18 21 26", "mirror", "outline", "rect p 15 19 16 19", "rect p 14 18 17 18"] },
        { name: "eyes", draw: ["rect g 8 12 12 17", "px o 8,12 12,12 8,17 12,17", "rect g 19 12 23 17", "px o 19,12 23,12 19,17 23,17"] },
        { name: "pupils", draw: ["rect K 9 12 10 17", "rect K 20 12 21 17"] },
        { name: "blink", draw: ["rect K 8 15 12 15", "rect K 19 15 23 15"] },
        { name: "smile", draw: ["px K 15,20 16,20 15,21 16,21 14,22 13,22 12,21 17,22 18,22 19,21"] },
        { name: "wide", draw: ["rect K 9 12 11 17", "px W 9,13", "rect K 20 12 22 17", "px W 20,13", "rect m 14 22 17 24", "rect K 14 21 17 21"] },
        { name: "dot", draw: ["rect r 1 28 2 29"] },
      ],
      frames: ["600 head eyes pupils smile", "130 head blink smile", "300 head eyes pupils smile", "220 head eyes pupils@-1,0 smile dot@0,1", "180 head eyes pupils@-1,0 smile dot@5,0", "180 head eyes pupils smile dot@10,2", "180 head eyes pupils@1,0 smile dot@16,0", "180 head eyes pupils@2,0 smile dot@22,2", "350 head eyes pupils@2,0 smile dot@27,0", "800 head eyes wide dot@14,1"],
    },
  },
  {
    description: "a fox detective",
    name: "Fox Detective",
    story: "Looks left and right, then raises a magnifying glass that makes one eye huge.",
    drawing: {
      palette: ["o F07A2E", "w FFF3E3", "k 4A2A1A", "t B98A55", "h 6B4A2F", "b 2B1B10", "l 8E6643", "r E23B3B", "y FFC93B", "g C98E14", "s D8F3FF"],
      parts: [
        { name: "fox", draw: ["poly t 6,22 25,22 29,31 2,31", "poly o 3,2 3,14 12,10", "poly o 28,2 28,14 19,10", "poly o 3,10 28,10 27,18 17,25 14,25 4,18", "poly w 4,17 12,17 15,24 14,25", "poly w 27,17 19,17 16,24 17,25", "rect h 9 2 22 8", "rect h 4 8 27 9", "outline", "rect b 9 6 22 7", "rect l 11 3 13 3", "rect K 14 22 17 24", "px W 14,22", "rect k 8 11 11 11", "rect k 20 11 23 11", "poly l 11,26 20,26 16,31", "rect r 15 27 16 30"] },
        { name: "eyes", draw: ["rect K 9 13 10 15", "rect K 21 13 22 15", "px W 9,13 21,13"] },
        { name: "shut", draw: ["rect K 9 14 10 14", "rect K 21 14 22 14"] },
        { name: "happy", draw: ["px K 8,14 9,13 10,13 11,14 20,14 21,13 22,13 23,14"] },
        { name: "glass", draw: ["line K 3 25,17 29,22", "line g 1 25,17 28,21", "ellipse K 17 9 27 19", "ellipse y 18 10 26 18", "ellipse s 19 11 25 17"] },
        { name: "shine", draw: ["px W 20,13 21,12"] },
        { name: "big", draw: ["rect W 20 12 24 16"] },
        { name: "bigpupil", draw: ["rect K 21 13 23 16", "px W 21,13"] },
      ],
      frames: ["450 fox eyes", "130 fox shut", "350 fox eyes@-1,0", "350 fox eyes@1,0", "110 fox eyes glass@4,15 shine@4,15", "110 fox eyes glass@3,12 shine@3,12", "110 fox eyes glass@2,9 shine@2,9", "110 fox eyes glass@1,6 big@1,6 bigpupil@1,6", "350 fox eyes glass big bigpupil", "350 fox eyes@-1,0 glass big bigpupil@-1,0", "350 fox eyes@1,0 glass big bigpupil@1,0", "350 fox eyes glass big bigpupil", "500 fox happy glass big bigpupil", "120 fox eyes glass@3,10 shine@3,10", "500 fox happy"],
    },
  },
  {
    description: "a red mushroom",
    name: "Mushroom",
    story: "Bounces three times, squashing flat on each landing.",
    drawing: {
      palette: ["r E5383B", "d A81E2A", "s FFF0D6", "h E3C9A0", "p FF9DAA", "m B3203A"],
      parts: [
        { name: "body", draw: ["ellipse r 3 4 28 26", "rect - 0 18 31 31", "rect s 10 17 21 28", "ellipse s 9 24 22 29", "rect h 20 18 21 27", "rect d 4 17 27 17", "outline", "ellipse W 12 5 18 10", "ellipse W 5 10 9 15", "ellipse W 22 10 26 15", "rect W 14 13 17 15", "px p 10,23 21,23"] },
        { name: "squash", draw: ["ellipse r 2 6 29 28", "rect - 0 19 31 31", "rect s 9 18 22 28", "ellipse s 8 24 23 29", "rect h 21 19 22 27", "rect d 3 18 28 18", "outline", "ellipse W 12 7 18 12", "ellipse W 5 12 9 17", "ellipse W 22 12 26 17", "rect W 14 15 17 17", "px p 10,24 21,24"] },
        { name: "eyes", draw: ["rect K 12 20 13 22", "rect K 18 20 19 22", "px W 12,20 18,20", "px K 14,24 17,24 15,25 16,25"] },
        { name: "shut", draw: ["rect K 11 21 13 21", "rect K 18 21 20 21", "rect K 15 23 16 23"] },
        { name: "happy", draw: ["px K 11,21 12,20 13,20 14,21 17,21 18,20 19,20 20,21", "rect m 15 23 16 24"] },
      ],
      frames: ["450 body eyes", "130 body shut", "300 body eyes", "110 squash shut@0,1", "110 body@0,-2 happy@0,-2", "130 body@0,-4 happy@0,-4", "110 body@0,-2 happy@0,-2", "110 squash shut@0,1", "110 body@0,-2 happy@0,-2", "130 body@0,-4 happy@0,-4", "110 body@0,-2 happy@0,-2", "110 squash shut@0,1", "110 body@0,-2 happy@0,-2", "130 body@0,-4 happy@0,-4", "110 body@0,-2 happy@0,-2", "400 body happy"],
    },
  },
  {
    description: "a king who turns into a skeleton",
    name: "Cursed King",
    story: "Gasps, flickers into a green-eyed skeleton, then turns back and smiles.",
    drawing: {
      palette: ["r A8283E", "G FFD23B", "D C98E14", "s EDBE95", "b 9A6A3A", "j FF3B5C", "u 4AA8FF", "e 6B4522", "n D9A075", "m 5E3A18", "t B3203A", "c 3A4A5E", "w DDE8E2", "g 3DF29A", "f 8FA0B0"],
      parts: [
        { name: "king", draw: ["poly r 8,20 23,20 29,31 2,31", "ellipse s 7 7 24 23", "poly b 7,16 24,16 20,27 11,27", "poly G 6,9 5,1 10,5 15,0 16,0 21,5 26,1 25,9", "outline", "rect D 7 8 24 9", "rect j 15 3 16 5", "px u 9,6 22,6", "rect e 10 10 13 10", "rect e 18 10 21 10", "rect n 15 14 16 16", "rect W 5 28 26 29", "px K 8,28 13,29 18,28 23,29"] },
        { name: "eyes", draw: ["rect K 11 12 12 14", "rect K 19 12 20 14", "px W 11,12 19,12"] },
        { name: "shut", draw: ["rect K 11 13 12 13", "rect K 19 13 20 13"] },
        { name: "happy", draw: ["px K 10,13 11,12 12,12 13,13 18,13 19,12 20,12 21,13", "rect K 13 19 18 19", "rect t 14 20 17 20"] },
        { name: "mouth", draw: ["rect m 13 19 18 19"] },
        { name: "gasp", draw: ["rect K 14 19 17 21"] },
        { name: "skull", draw: ["poly c 8,20 23,20 29,31 2,31", "ellipse w 7 7 24 23", "rect w 11 20 20 25", "poly G 6,9 5,1 10,5 15,0 16,0 21,5 26,1 25,9", "outline", "rect D 7 8 24 9", "rect g 15 3 16 5", "px g 9,6 22,6", "rect K 9 12 13 16", "rect K 18 12 22 16", "px K 15,17 16,17 15,18 16,18", "rect K 11 21 20 21", "rect K 12 20 12 24", "rect K 14 20 14 24", "rect K 17 20 17 24", "rect K 19 20 19 24", "rect f 7 27 24 27"] },
        { name: "glow", draw: ["rect g 10 13 11 14", "rect g 19 13 20 14"] },
        { name: "sparks", draw: ["px g 3,28 10,23 27,20 30,12 4,9"] },
      ],
      frames: ["600 king eyes mouth", "130 king shut mouth", "300 king eyes mouth", "250 king eyes gasp", "70 skull glow", "70 king eyes gasp", "70 skull glow", "70 king eyes gasp", "190 skull glow sparks", "190 skull glow@1,0 sparks@0,-2", "190 skull glow sparks@1,-4", "190 skull glow@1,0 sparks@0,-6", "190 skull glow sparks@1,-8", "190 skull glow@1,0 sparks@0,-10", "70 king eyes gasp", "70 skull glow", "350 king eyes gasp", "700 king happy"],
    },
  },
  {
    description: "a baby dragon",
    name: "Baby Dragon",
    story: "Flaps its wings, feels a sneeze coming and sneezes fire.",
    drawing: {
      palette: ["p D9483B", "d 96261F", "b FFD9A0", "o FFB02E", "m 7A0F1E", "k FF7A9A", "1 FF3B1F", "2 FF9A1F", "3 FFE93B"],
      parts: [
        { name: "down", draw: ["poly o 8,17 0,21 2,27 9,24", "poly o 23,17 31,21 29,27 22,24", "ellipse p 7 14 24 30", "poly b 8,7 5,0 12,4", "poly b 23,7 26,0 19,4", "ellipse p 5 3 26 19", "ellipse p 8 11 23 20", "rect d 8 29 12 30", "rect d 19 29 23 30", "outline", "ellipse b 11 20 20 29", "rect o 12 23 19 23", "rect o 12 26 19 26", "rect d 15 4 16 5", "rect d 15 7 16 8", "px K 13,13 18,13"] },
        { name: "up", draw: ["poly o 8,17 0,8 2,20 9,24", "poly o 23,17 31,8 29,20 22,24", "ellipse p 7 14 24 30", "poly b 8,7 5,0 12,4", "poly b 23,7 26,0 19,4", "ellipse p 5 3 26 19", "ellipse p 8 11 23 20", "rect d 8 29 12 30", "rect d 19 29 23 30", "outline", "ellipse b 11 20 20 29", "rect o 12 23 19 23", "rect o 12 26 19 26", "rect d 15 4 16 5", "rect d 15 7 16 8", "px K 13,13 18,13"] },
        { name: "face", draw: ["rect K 9 8 10 10", "rect K 20 8 21 10", "px W 9,8 20,8", "px K 12,16 19,16", "rect K 13 17 18 17", "px W 14,18 17,18"] },
        { name: "sniff", draw: ["rect K 9 9 12 9", "rect K 19 9 22 9", "rect K 14 16 17 17"] },
        { name: "sneeze", draw: ["px K 9,8 10,9 11,10 10,10 9,11 22,8 21,9 20,10 21,10 22,11", "rect m 12 15 19 18"] },
        { name: "happy", draw: ["px K 8,9 9,8 10,8 11,9 19,9 20,8 21,8 22,9", "rect K 13 16 18 16", "rect k 14 17 17 18"] },
        { name: "fire1", draw: ["poly 1 14,16 17,16 24,31 7,31", "poly 2 14,17 17,17 21,31 10,31", "poly 3 15,18 16,18 18,31 13,31"] },
        { name: "fire2", draw: ["poly 1 14,16 17,16 25,31 6,31", "poly 2 14,17 17,17 21,31 10,31", "poly 3 15,18 16,18 19,31 12,31"] },
      ],
      frames: ["220 down face", "220 up@0,-1 face@0,-1", "220 down face", "220 up@0,-1 face@0,-1", "250 down@0,-1 sniff@0,-1", "120 down face", "350 down@0,-2 sniff@0,-2", "90 up sneeze fire1", "90 up sneeze fire2", "90 up sneeze fire1", "90 up sneeze fire2", "90 up sneeze fire1", "90 up sneeze fire2", "200 down happy", "200 up@0,-1 happy@0,-1", "200 down happy", "200 up@0,-1 happy@0,-1"],
    },
  },
];
