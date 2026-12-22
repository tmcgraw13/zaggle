# Character art

Every character is a 32x32 pixel animation drawn in Python and scaled up 7x.

```sh
pip3 install Pillow
make characters        # rebuilds the GIFs in frontend/public/characters
```

| File | Draws |
|---|---|
| `draw.py` | Shared drawing helpers, plus cat, frog, ghost, robot, octopus, ufo |
| `draw2.py` | panda, dino, shark, unicorn, bee, cactus, pizza, astronaut |
| `draw3.py` | owl, turtle, crab, chick, snowman, mushroom, donut, wizard, ninja, volcano |
| `draw4.py` | water (wave), computer (laptop) and the 15 limited editions |
| `draw5.py` | dog (schnauzer), christmas (tree) |
| `sheet.py` | Preview grid: `python3 sheet.py preview.png path/to/*.gif` |

`fire.gif` and `penguin.gif` are the original artwork and aren't built here.

A new character also has to be added to `frontend/src/utils/randomIcon.ts`,
`AVAILABLE_ICONS` in `backend/main.py`, and the `profiles.icon` check
constraint (in a new migration).
