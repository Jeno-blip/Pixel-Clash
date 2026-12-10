import pygame

from .combat import Fighter


ROSTER = [
    {
        "name": "BLAZE",
        "style": "Balanced Martial Artist",
        "color": (72, 196, 255),
        "accent": (248, 166, 65),
        "speed": 92,
        "damage": 0,
        "defense": 0.05,
        "special": "Flame Strike",
    },
    {
        "name": "SHADOW",
        "style": "Fast Assassin",
        "color": (142, 110, 216),
        "accent": (230, 215, 255),
        "speed": 110,
        "damage": -1,
        "defense": 0.0,
        "special": "Shadow Dash",
    },
    {
        "name": "TITAN",
        "style": "Heavy Brawler",
        "color": (190, 85, 68),
        "accent": (250, 199, 98),
        "speed": 78,
        "damage": 3,
        "defense": 0.15,
        "special": "Ground Slam",
    },
]


class Player(Fighter):
    def __init__(self, x=70, y=180, fighter_id=0):
        fighter = ROSTER[fighter_id % len(ROSTER)]
        super().__init__(
            x, y, color=fighter["color"], name=fighter["name"],
            accent=fighter["accent"], damage_bonus=fighter["damage"],
            speed=fighter["speed"],
        )
        self.fighter_id = fighter_id % len(ROSTER)
        self.special_name = fighter["special"]
        self.damage_reduction = fighter["defense"]
        self.controls = {
            "left": pygame.K_a,
            "right": pygame.K_d,
            "jump": pygame.K_w,
            "crouch": pygame.K_s,
            "light_punch": pygame.K_j,
            "heavy_punch": pygame.K_k,
            "kick": pygame.K_l,
            "block": pygame.K_SPACE,
            "special": pygame.K_u,
            "ultimate": pygame.K_i,
            "dash": pygame.K_LSHIFT,
        }

    def start_attack(self, kind):
        if not super().start_attack(kind):
            return False
        if kind == "special" and self.fighter_id == 1:
            self.dash_timer = 0.18
            self.vx = self.move_speed * 2.2 * self.facing
            self.attack_range += 10
        elif kind == "special" and self.fighter_id == 2:
            self.attack_shape = "sweep"
            self.attack_range += 8
            self.attack_damage += 2
        return True

    def handle(self, keys, dt):
        if self.dead or self.hit_timer > 0 or self.attack:
            if self.attack or self.hit_timer > 0:
                self.blocking = False
            return
        direction = 0
        if keys[self.controls["left"]]:
            direction -= 1
        if keys[self.controls["right"]]:
            direction += 1
        self.blocking = bool(keys[self.controls["block"]])
        self.crouching = bool(keys[self.controls["crouch"]]) and self.on_ground
        speed = self.move_speed * (0.55 if self.blocking or self.crouching else 1)
        if self.dash_timer > 0:
            self.vx = self.move_speed * 2.4 * self.facing
        else:
            self.vx = direction * speed
        if direction:
            self.facing = direction
