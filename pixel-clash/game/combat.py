import math

import pygame


ATTACKS = {
    "light_punch": {"startup": 0.08, "active": 0.09, "recovery": 0.19, "damage": 6, "range": 25, "cost": 5, "knockback": 48, "shape": "punch"},
    "fast_punch": {"startup": 0.04, "active": 0.08, "recovery": 0.16, "damage": 4, "range": 22, "cost": 4, "knockback": 35, "shape": "punch"},
    "heavy_punch": {"startup": 0.16, "active": 0.12, "recovery": 0.28, "damage": 12, "range": 27, "cost": 10, "knockback": 85, "shape": "punch"},
    "light_kick": {"startup": 0.12, "active": 0.12, "recovery": 0.22, "damage": 9, "range": 32, "cost": 8, "knockback": 65, "shape": "kick"},
    "heavy_kick": {"startup": 0.20, "active": 0.14, "recovery": 0.30, "damage": 15, "range": 36, "cost": 13, "knockback": 105, "shape": "kick"},
    "sweep": {"startup": 0.20, "active": 0.16, "recovery": 0.34, "damage": 13, "range": 38, "cost": 12, "knockback": 90, "shape": "sweep"},
    "jump_attack": {"startup": 0.08, "active": 0.13, "recovery": 0.24, "damage": 11, "range": 34, "cost": 8, "knockback": 70, "shape": "kick"},
    "crouch_attack": {"startup": 0.08, "active": 0.10, "recovery": 0.20, "damage": 8, "range": 28, "cost": 6, "knockback": 48, "shape": "punch"},
    "dash_attack": {"startup": 0.06, "active": 0.12, "recovery": 0.26, "damage": 10, "range": 33, "cost": 9, "knockback": 75, "shape": "punch"},
    "special": {"startup": 0.18, "active": 0.16, "recovery": 0.32, "damage": 20, "range": 48, "cost": 28, "knockback": 125, "shape": "special"},
    "ultimate": {"startup": 0.28, "active": 0.20, "recovery": 0.42, "damage": 32, "range": 58, "cost": 25, "knockback": 165, "shape": "ultimate"},
}

ALIASES = {"punch": "light_punch", "kick": "light_kick"}


class Fighter:
    def __init__(self, x, y, color=(72, 196, 255), ai=False, name="Fighter",
                 accent=(240, 190, 90), damage_bonus=0, speed=92):
        self.name = name
        self.ai = ai
        self.rect = pygame.Rect(int(x), int(y), 28, 50)
        self.color = color
        self.accent = accent
        self.damage_bonus = damage_bonus
        self.damage_reduction = 0.0
        self.move_speed = speed
        self.vx = 0.0
        self.vy = 0.0
        self.on_ground = False
        self.facing = 1 if not ai else -1
        self.health = 100
        self.max_health = 100
        self.stamina = 100.0
        self.ultimate_energy = 0.0
        self.attack = None
        self.attack_timer = 0.0
        self.attack_elapsed = 0.0
        self.attack_cooldown = 0.0
        self.attack_hit = False
        self.attack_damage = 0
        self.attack_range = 0
        self.attack_shape = "punch"
        self.hit_timer = 0.0
        self.blocking = False
        self.crouching = False
        self.combo = []
        self.combo_timer = 0.0
        self.combo_hits = 0
        self.dead = False
        self.victorious = False
        self.special_cooldown = 0.0
        self.ultimate_cooldown = 0.0
        self.anim_time = 0.0
        self.dash_timer = 0.0

    @property
    def animation_state(self):
        if self.dead:
            return "defeat"
        if self.victorious:
            return "victory"
        if self.hit_timer > 0:
            return "hurt"
        if self.attack:
            return self.attack
        if self.blocking:
            return "block"
        if not self.on_ground:
            return "jump"
        if self.crouching:
            return "crouch"
        if abs(self.vx) > 125:
            return "run"
        if abs(self.vx) > 5:
            return "walk"
        return "idle"

    def start_attack(self, kind):
        kind = ALIASES.get(kind, kind)
        spec = ATTACKS.get(kind)
        if not spec or self.attack or self.attack_cooldown > 0 or self.hit_timer > 0 or self.dead:
            return False
        if kind == "special" and self.special_cooldown > 0:
            return False
        if kind == "ultimate" and (self.ultimate_cooldown > 0 or self.ultimate_energy < 100):
            return False
        if self.stamina < spec["cost"]:
            return False
        self.stamina -= spec["cost"]
        self.attack = kind
        self.attack_elapsed = 0.0
        self.attack_timer = spec["startup"] + spec["active"] + spec["recovery"]
        self.attack_cooldown = self.attack_timer + 0.06
        self.attack_hit = False
        self.attack_damage = spec["damage"] + self.damage_bonus
        self.attack_range = spec["range"]
        self.attack_shape = spec["shape"]
        self.blocking = False
        if kind == "special":
            self.special_cooldown = 3.0
        elif kind == "ultimate":
            self.ultimate_cooldown = 8.0
            self.ultimate_energy = 0.0
        self.combo.append(kind)
        self.combo = self.combo[-3:]
        self.combo_timer = 0.9
        return True

    def update(self, dt, world_rect):
        self.anim_time += dt
        self.attack_cooldown = max(0.0, self.attack_cooldown - dt)
        self.special_cooldown = max(0.0, self.special_cooldown - dt)
        self.ultimate_cooldown = max(0.0, self.ultimate_cooldown - dt)
        self.hit_timer = max(0.0, self.hit_timer - dt)
        self.dash_timer = max(0.0, self.dash_timer - dt)
        self.combo_timer = max(0.0, self.combo_timer - dt)
        if self.combo_timer == 0:
            self.combo.clear()
            self.combo_hits = 0
        if self.attack:
            self.attack_elapsed += dt
            self.attack_timer = max(0.0, self.attack_timer - dt)
            spec = ATTACKS[self.attack]
            if self.attack_timer <= 0:
                self.attack = None
        self.vy += 500 * dt
        self.rect.x += int(self.vx * dt)
        self.rect.y += int(self.vy * dt)
        if self.rect.left < world_rect.left:
            self.rect.left = world_rect.left
            self.vx = 0
        if self.rect.right > world_rect.right:
            self.rect.right = world_rect.right
            self.vx = 0
        ground = world_rect.bottom - 34
        if self.rect.bottom >= ground:
            self.rect.bottom = ground
            self.vy = 0
            self.on_ground = True
        else:
            self.on_ground = False
        if self.hit_timer > 0:
            self.vx *= max(0.0, 1.0 - 4.5 * dt)
        elif self.dash_timer <= 0 and not self.attack:
            self.vx *= max(0.0, 1.0 - 5.5 * dt)
        self.stamina = min(100.0, self.stamina + 12 * dt)
        if self.health <= 0:
            self.dead = True

    def attack_is_active(self):
        if not self.attack:
            return False
        spec = ATTACKS[self.attack]
        return spec["startup"] <= self.attack_elapsed < spec["startup"] + spec["active"]

    def attack_hitbox(self):
        if not self.attack_is_active() or self.attack_hit:
            return None
        reach = self.attack_range
        width = reach
        top = self.rect.top + (27 if self.crouching else 11)
        height = 16
        if self.attack_shape in ("kick", "sweep"):
            top = self.rect.top + (32 if self.attack_shape == "sweep" else 23)
            height = 12
        if self.attack == "jump_attack":
            top = self.rect.top + 17
            height = 18
        left = self.rect.right if self.facing > 0 else self.rect.left - width
        return pygame.Rect(left, top, width, height)

    def apply_attack(self, target):
        hitbox = self.attack_hitbox()
        if hitbox is None or not hitbox.colliderect(target.rect):
            return False
        damage = self.attack_damage
        if target.blocking and target.facing == -self.facing:
            damage = max(1, damage // 4)
            target.vx = 38 * self.facing
        else:
            damage = max(1, round(damage * (1.0 - target.damage_reduction)))
            target.vx = ATTACKS[self.attack]["knockback"] * self.facing
            target.hit_timer = 0.24
            target.blocking = False
        target.health = max(0, target.health - damage)
        self.ultimate_energy = min(100.0, self.ultimate_energy + max(8, damage * 2))
        self.attack_hit = True
        self.combo_hits += 1
        self.combo_timer = 1.1
        return True

    def draw(self, surface):
        pose = pygame.Surface((32, 54), pygame.SRCALPHA)
        self._draw_pose(pose)
        if self.facing < 0:
            pose = pygame.transform.flip(pose, True, False)
        surface.blit(pose, (self.rect.x - 2, self.rect.y - 2))

    def _draw_pose(self, target):
        state = self.animation_state
        phase = self.anim_time * (14 if state in ("run", "walk") else 6)
        stride = math.sin(phase)
        bob = int(math.sin(self.anim_time * 7) * 1.2) if state == "idle" else 0
        torso_y = 14 + bob
        crouch = state == "crouch" or (state == "crouch_attack")
        if crouch:
            torso_y += 8
        if state == "hurt":
            torso_y += 2
        if state == "defeat":
            pygame.draw.polygon(target, (20, 24, 38), [(4, 43), (30, 43), (31, 51), (2, 51)])
            pygame.draw.rect(target, self.color, (8, 34, 21, 8))
            pygame.draw.circle(target, (239, 190, 146), (25, 34), 5)
            return
        if state == "victory":
            pygame.draw.line(target, (28, 34, 50), (13, 36), (9, 49), 6)
            pygame.draw.line(target, (28, 34, 50), (18, 36), (22, 49), 6)
            pygame.draw.polygon(target, self.color, [(9, 14), (23, 14), (25, 34), (7, 34)])
            pygame.draw.rect(target, (224, 172, 126), (13, 7, 6, 8))
            pygame.draw.rect(target, self.color, (10, 4, 13, 5))
            pygame.draw.line(target, self.color, (10, 18), (5, 6), 6)
            pygame.draw.line(target, (210, 156, 116), (5, 6), (7, 1), 4)
            pygame.draw.line(target, self.color, (22, 18), (27, 13), 6)
            return

        # Legs articulate at the hips and knees; all limbs remain attached to the torso.
        hip = (16, torso_y + 22)
        leg_swing = stride * (6 if state in ("walk", "run") else 2)
        if state == "kick" or (self.attack and self.attack_shape in ("kick", "sweep")):
            kick_progress = self._attack_progress()
            leg_swing = 13 + 13 * kick_progress
        if state == "jump":
            left_knee, right_knee = (10, torso_y + 29), (21, torso_y + 29)
            left_foot, right_foot = (6, torso_y + 34), (25, torso_y + 34)
        elif crouch:
            left_knee, right_knee = (9, 45), (24, 45)
            left_foot, right_foot = (6, 49), (28, 49)
        else:
            left_knee = (11 - leg_swing * .35, torso_y + 34 + abs(leg_swing) * .25)
            right_knee = (21 + leg_swing * .35, torso_y + 34 + abs(leg_swing) * .25)
            left_foot = (8 - leg_swing, 50)
            right_foot = (24 + leg_swing, 50)
        leg_color = (28, 34, 50)
        pygame.draw.line(target, leg_color, hip, left_knee, 6)
        pygame.draw.line(target, leg_color, left_knee, left_foot, 5)
        pygame.draw.line(target, leg_color, hip, right_knee, 6)
        pygame.draw.line(target, leg_color, right_knee, right_foot, 5)
        pygame.draw.rect(target, self.accent, (left_foot[0] - 3, 48, 9, 4))
        pygame.draw.rect(target, self.accent, (right_foot[0] - 3, 48, 9, 4))

        # Neck, shoulders, torso, and belt give each fighter a readable silhouette.
        pygame.draw.rect(target, (224, 172, 126), (13, torso_y - 4, 6, 7))
        pygame.draw.polygon(target, self.color, [(9, torso_y), (23, torso_y), (26, torso_y + 19), (7, torso_y + 19)])
        pygame.draw.rect(target, self.accent, (8, torso_y + 14, 17, 4))
        pygame.draw.rect(target, (238, 191, 148), (10, 1 + bob, 13, 12))
        pygame.draw.rect(target, (36, 28, 38), (9, bob, 15, 5))
        pygame.draw.rect(target, (250, 230, 202), (18, 6 + bob, 2, 2))

        shoulder_y = torso_y + 3
        arm_color = (210, 156, 116)
        front_hand = (27, torso_y + 7)
        back_hand = (7, torso_y + 10)
        if state == "block":
            front_hand = (23, torso_y - 4)
            back_hand = (15, torso_y - 6)
        elif state == "jump":
            front_hand = (25, torso_y - 3)
            back_hand = (8, torso_y - 1)
        elif state in ("light_punch", "fast_punch", "heavy_punch", "dash_attack", "special", "ultimate"):
            progress = self._attack_progress()
            reach = 7 + int(13 * progress)
            front_hand = (24 + reach, torso_y + 7)
        elif state == "hurt":
            front_hand = (22, torso_y + 1)
            back_hand = (10, torso_y + 3)
        pygame.draw.line(target, self.color, (8, shoulder_y), (6, shoulder_y + 8), 6)
        pygame.draw.line(target, arm_color, (6, shoulder_y + 8), back_hand, 4)
        pygame.draw.circle(target, self.accent, back_hand, 3)
        pygame.draw.line(target, self.color, (23, shoulder_y), (27, shoulder_y + 7), 6)
        pygame.draw.line(target, arm_color, (27, shoulder_y + 7), front_hand, 4)
        pygame.draw.circle(target, self.accent, front_hand, 3)
        if self.attack and self.attack_is_active():
            flash = (255, 242, 130) if self.attack in ("special", "ultimate") else (255, 216, 125)
            pygame.draw.rect(target, flash, (max(0, front_hand[0] - 3), front_hand[1] - 2, 7, 5))

    def _attack_progress(self):
        if not self.attack:
            return 0.0
        spec = ATTACKS[self.attack]
        return min(1.0, self.attack_elapsed / max(0.01, spec["startup"] + spec["active"]))
