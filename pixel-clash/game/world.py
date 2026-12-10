import pygame


WORLDS = [
    ("GREENWOOD FOREST", (70, 138, 92), (180, 220, 150)),
    ("DARK CAVES", (48, 48, 78), (120, 100, 150)),
    ("FROZEN KINGDOM", (80, 140, 180), (210, 240, 255)),
    ("BURNING CASTLE", (130, 52, 48), (245, 150, 80)),
]


def draw_background(surface, world_index, time):
    top, bottom = WORLDS[world_index % len(WORLDS)][1:]
    for y in range(surface.get_height()):
        t = y / surface.get_height()
        color = tuple(int(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
        pygame.draw.line(surface, color, (0, y), (surface.get_width(), y))
    pygame.draw.rect(surface, (24, 28, 36), (0, surface.get_height() - 34, surface.get_width(), 34))
    for x in range(-20, surface.get_width() + 20, 32):
        offset = int((time * 8) % 32)
        pygame.draw.rect(surface, (55, 64, 66), (x - offset, surface.get_height() - 34, 30, 34))
    name = WORLDS[world_index % len(WORLDS)][0]
    pygame.font.Font(None, 12)
