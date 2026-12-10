import pygame


def draw_bar(surface, x, y, width, value, max_value, color, background=(42, 42, 52), height=7):
    pygame.draw.rect(surface, background, (x, y, width, height))
    fill = max(0, min(width, int(width * value / max(1, max_value))))
    if fill:
        pygame.draw.rect(surface, color, (x, y, fill, height))
    pygame.draw.rect(surface, (224, 222, 205), (x, y, width, height), 1)


def draw_hud(surface, left, right, font, name_left="YOU", name_right="AI",
             timer=99, combo=0, energy=0, ultimate=0, active_skill="",
             smooth_left=None, smooth_right=None):
    left_health = left.health if smooth_left is None else smooth_left
    right_health = right.health if smooth_right is None else smooth_right
    surface.blit(font.render(name_left, True, (245, 245, 220)), (20, 5))
    surface.blit(font.render(name_right, True, (245, 245, 220)), (300, 5))
    draw_bar(surface, 20, 18, 160, left_health, left.max_health, (232, 78, 78), height=8)
    draw_bar(surface, 20, 29, 160, left.stamina, 100, (78, 184, 232), height=5)
    draw_bar(surface, 300, 18, 160, right_health, right.max_health, (232, 78, 78), height=8)
    draw_bar(surface, 300, 29, 160, right.stamina, 100, (78, 184, 232), height=5)
    clock = font.render(f"{max(0, int(timer)):02d}", True, (255, 232, 145))
    surface.blit(clock, (WIDTH_CENTER - clock.get_width() // 2, 8))
    draw_bar(surface, 20, 252, 90, energy, 100, (250, 162, 58), height=5)
    surface.blit(font.render("SPECIAL", True, (240, 218, 180)), (20, 239))
    draw_bar(surface, 370, 252, 90, ultimate, 100, (176, 112, 246), height=5)
    surface.blit(font.render("ULTIMATE", True, (220, 198, 250)), (370, 239))
    if combo >= 2:
        text = font.render(f"{combo} HIT COMBO!", True, (255, 225, 125))
        surface.blit(text, (WIDTH_CENTER - text.get_width() // 2, 238))
    if active_skill:
        text = font.render(active_skill, True, (190, 220, 245))
        surface.blit(text, (WIDTH_CENTER - text.get_width() // 2, 252))


WIDTH_CENTER = 240
